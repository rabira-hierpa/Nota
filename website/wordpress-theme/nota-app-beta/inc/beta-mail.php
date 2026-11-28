<?php
/**
 * Beta testers, Email testers: writing to everyone who signed up, or to some of
 * them, from wp-admin.
 *
 * Each tester gets an email of their own, so nobody sees anyone else's address, in
 * the language of the page they signed up on when that language is written, and
 * {name} becomes their name. A review step shows who gets it and how it reads, and
 * a test can go to you first. Emails go out in batches of up to 20 a request, so a
 * long list never runs into the host's time limit: the page carries on by itself
 * while it stays open, and a button does the same without a script. Each email says
 * how to stop them; a tester who asks is marked in the list and left out from then on.
 *
 * Every form here posts to admin-post.php with a nonce, for administrators only, and
 * comes back to the screen, so a reload never sends anything twice.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

define( 'NOTA_MAIL_PAGE', 'nota-beta-mail' );
define( 'NOTA_MAIL_JOB', 'nota_beta_mail_job' );
define( 'NOTA_MAIL_LOG', 'nota_beta_mail_log' );
define( 'NOTA_MAIL_LOCK', 'nota_beta_mail_lock' );
define( 'NOTA_MAIL_STOP', 'nota_beta_mail_stop' );
define( 'NOTA_MAIL_BATCH', 20 );
// The screen's address names testers ticked in the list with this, not "ids", which
// wp-admin takes out of the address bar once a page loads, so a reload would lose them.
define( 'NOTA_MAIL_TICKED', 'testers' );

/**
 * The email screen's address.
 *
 * @param array<string, string|int> $args Query arguments to add.
 * @return string
 */
function nota_mail_url( $args = array() ) {
	return add_query_arg( $args, admin_url( 'edit.php?post_type=' . NOTA_BETA_TYPE . '&page=' . NOTA_MAIL_PAGE ) );
}

/**
 * Adds Email testers under Beta testers.
 *
 * @return void
 */
function nota_mail_menu() {
	add_submenu_page(
		'edit.php?post_type=' . NOTA_BETA_TYPE,
		'Email beta testers',
		'Email testers',
		'manage_options',
		NOTA_MAIL_PAGE,
		'nota_mail_screen'
	);
}
add_action( 'admin_menu', 'nota_mail_menu' );

/* --- Who gets it -------------------------------------------------------------------- */

/**
 * How many sign-ups on the list match.
 *
 * @param array<int, array<string, string>> $meta_query Extra conditions.
 * @return int
 */
function nota_mail_count( $meta_query = array() ) {
	$query = new WP_Query(
		array(
			'post_type'      => NOTA_BETA_TYPE,
			'post_status'    => 'publish',
			'posts_per_page' => 1,
			'fields'         => 'ids',
			'meta_query'     => $meta_query, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- Admin only, a few hundred rows.
		)
	);
	return (int) $query->found_posts;
}

/**
 * The addresses, lowercased, of sign-ups on the list that carry a mark: a person who
 * signed up twice is one person, so a mark on either sign-up counts for both.
 *
 * @param string $key The mark: _nota_beta_no_mail (asked for no emails) or
 *                    _nota_beta_sent (has the beta link).
 * @return array<string, true>
 */
function nota_mail_marked_addresses( $key ) {
	$ids       = get_posts(
		array(
			'post_type'      => NOTA_BETA_TYPE,
			'post_status'    => 'publish',
			'posts_per_page' => -1,
			'fields'         => 'ids',
			'no_found_rows'  => true,
			'meta_key'       => $key, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- Admin only, a few hundred rows.
		)
	);
	$addresses = array();
	foreach ( $ids as $id ) {
		$address = strtolower( (string) get_post_meta( (int) $id, '_nota_beta_email', true ) );
		if ( '' !== $address ) {
			$addresses[ $address ] = true;
		}
	}
	return $addresses;
}

/**
 * The addresses, lowercased, that asked for no emails.
 *
 * @return array<string, true>
 */
function nota_mail_quiet_addresses() {
	return nota_mail_marked_addresses( '_nota_beta_no_mail' );
}

/**
 * The testers a message goes to, oldest sign-up first: on the list (not in the
 * trash), with a working address, not asking for no emails, in the chosen group and
 * on one of the chosen devices. An address on the list twice gets one email.
 *
 * @param array<string, mixed> $draft The message, from nota_mail_read_draft().
 * @return int[]
 */
function nota_mail_recipients( $draft ) {
	$args = array(
		'post_type'      => NOTA_BETA_TYPE,
		'post_status'    => 'publish',
		'posts_per_page' => -1,
		'orderby'        => 'date',
		'order'          => 'ASC',
		'fields'         => 'ids',
		'no_found_rows'  => true,
	);
	if ( 'selected' === $draft['group'] ) {
		if ( ! $draft['ids'] ) {
			return array();
		}
		$args['post__in'] = $draft['ids'];
	}

	$ids = array_map( 'intval', get_posts( $args ) );
	if ( $ids ) {
		update_postmeta_cache( $ids );
	}
	// Left out: asked for no emails and, for those still waiting, already has the
	// link, on any of the sign-ups with that address.
	$skip   = nota_mail_quiet_addresses() + ( 'waiting' === $draft['group'] ? nota_mail_marked_addresses( '_nota_beta_sent' ) : array() );
	$wanted = $draft['devices'];
	$seen   = array();
	$picked = array();
	foreach ( $ids as $id ) {
		$address = strtolower( (string) get_post_meta( $id, '_nota_beta_email', true ) );
		if ( ! is_email( $address ) || isset( $skip[ $address ] ) || isset( $seen[ $address ] ) ) {
			continue;
		}
		if ( $wanted ) {
			$devices = array_filter( explode( ',', (string) get_post_meta( $id, '_nota_beta_devices', true ) ) );
			if ( ! array_intersect( $wanted, $devices ) ) {
				continue;
			}
		}
		$seen[ $address ] = true;
		$picked[]         = $id;
	}
	return $picked;
}

/**
 * True when a tester is still to get a message that is going out: on the list, with
 * a working address, and not asking for no emails, as of now.
 *
 * @param int                 $id    The tester.
 * @param array<string, true> $quiet From nota_mail_quiet_addresses().
 * @return bool
 */
function nota_mail_still_wanted( $id, $quiet ) {
	$address = strtolower( (string) get_post_meta( $id, '_nota_beta_email', true ) );
	return 'publish' === get_post_status( $id )
		&& NOTA_BETA_TYPE === get_post_type( $id )
		&& ! get_post_meta( $id, '_nota_beta_no_mail', true )
		&& is_email( $address )
		&& ! isset( $quiet[ $address ] );
}

/* --- The message -------------------------------------------------------------------- */

/**
 * An empty message, as the screen first shows it.
 *
 * @return array<string, mixed>
 */
function nota_mail_blank() {
	$reply = nota_opt( 'email' );
	return array(
		'group'     => 'waiting',
		'ids'       => array(),
		'devices'   => array(),
		'subject'   => array(
			'en' => '',
			'am' => '',
		),
		'body'      => array(
			'en' => '',
			'am' => '',
		),
		'reply_to'  => is_email( $reply ) ? $reply : (string) get_option( 'admin_email' ),
		'mark_sent' => false,
	);
}

/**
 * Message text as written: plain text, so nothing is taken out but what no email
 * should carry.
 *
 * @param mixed $value   The field as posted.
 * @param int   $max     Longest allowed, in characters.
 * @param bool  $one_line True for a subject.
 * @return string
 */
function nota_mail_clean( $value, $max, $one_line ) {
	$value = wp_check_invalid_utf8( wp_unslash( is_string( $value ) ? $value : '' ) );
	$value = str_replace( array( "\r\n", "\r", "\0" ), array( "\n", "\n", '' ), $value );
	if ( $one_line ) {
		$value = trim( preg_replace( '/\s+/u', ' ', $value ) );
	} else {
		$value = rtrim( $value );
		$value = preg_replace( '/^\n+/', '', $value );
	}
	return function_exists( 'mb_substr' ) ? mb_substr( $value, 0, $max ) : substr( $value, 0, $max );
}

/**
 * The message from the form. The nonce is checked before this is called.
 *
 * @return array<string, mixed>
 */
function nota_mail_read_draft() {
	// phpcs:disable WordPress.Security.NonceVerification.Missing -- Checked in nota_mail_handle().
	$draft = nota_mail_blank();

	$group = isset( $_POST['group'] ) ? sanitize_key( wp_unslash( $_POST['group'] ) ) : '';
	if ( in_array( $group, array( 'waiting', 'all', 'selected' ), true ) ) {
		$draft['group'] = $group;
	}
	$draft['ids'] = nota_mail_ids( isset( $_POST['ids'] ) ? sanitize_text_field( wp_unslash( $_POST['ids'] ) ) : '' );
	if ( 'selected' === $draft['group'] && ! $draft['ids'] ) {
		$draft['group'] = 'waiting';
	}

	$devices          = isset( $_POST['devices'] ) ? (array) wp_unslash( $_POST['devices'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Kept only if one of the known keys.
	$draft['devices'] = array_values( array_intersect( array_keys( nota_beta_devices() ), array_map( 'strval', $devices ) ) );

	foreach ( array( 'en', 'am' ) as $lang ) {
		$draft['subject'][ $lang ] = nota_mail_clean( isset( $_POST[ "subject_{$lang}" ] ) ? $_POST[ "subject_{$lang}" ] : '', 200, true ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Plain text, cleaned in nota_mail_clean().
		$draft['body'][ $lang ]    = nota_mail_clean( isset( $_POST[ "body_{$lang}" ] ) ? $_POST[ "body_{$lang}" ] : '', 20000, false ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- As above.
	}

	// Kept as typed, so a typo is shown back to fix rather than quietly dropped:
	// sanitize_email() would empty it, and the stop line in each email would point
	// nowhere.
	$draft['reply_to']  = isset( $_POST['reply_to'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['reply_to'] ) ) ) : '';
	$draft['mark_sent'] = ! empty( $_POST['mark_sent'] );
	// phpcs:enable
	return $draft;
}

/**
 * The languages with both a subject and a message.
 *
 * @param array<string, mixed> $draft The message.
 * @return string[]
 */
function nota_mail_languages( $draft ) {
	$ready = array();
	foreach ( array( 'en', 'am' ) as $lang ) {
		if ( '' !== $draft['subject'][ $lang ] && '' !== trim( $draft['body'][ $lang ] ) ) {
			$ready[] = $lang;
		}
	}
	return $ready;
}

/**
 * What is wrong with a message, as keys of nota_mail_problems().
 *
 * @param array<string, mixed> $draft The message.
 * @return string[]
 */
function nota_mail_check( $draft ) {
	$wrong = array();
	foreach ( array( 'en', 'am' ) as $lang ) {
		$has_subject = '' !== $draft['subject'][ $lang ];
		$has_body    = '' !== trim( $draft['body'][ $lang ] );
		if ( $has_subject !== $has_body ) {
			$wrong[] = "half_{$lang}";
		}
	}
	if ( ! nota_mail_languages( $draft ) && ! $wrong ) {
		$wrong[] = 'empty';
	}
	// Each email tells testers to reply to stop them, so replies must go somewhere.
	if ( ! is_email( $draft['reply_to'] ) ) {
		$wrong[] = 'reply_to';
	}
	return $wrong;
}

/**
 * The screen's words for each problem.
 *
 * @return array<string, string>
 */
function nota_mail_problems() {
	return array(
		'empty'    => 'Write a subject and a message, in English, Amharic or both.',
		'half_en'  => 'The English email needs both a subject and a message, or neither.',
		'half_am'  => 'The Amharic email needs both a subject and a message, or neither.',
		'reply_to' => 'Replies go to needs an email address you read: each email tells testers to reply to it to stop them.',
		'nobody'   => 'Nobody matches who you picked. Pick another group, or fewer devices.',
		'busy'     => 'Another email is still going out. Finish or stop it first.',
		'expired'  => 'That message was no longer here, so nothing was sent. Write it again.',
		'changed'  => 'The message was changed in another tab or window, so nothing was sent. Here it is as it is now: check it again.',
	);
}

/**
 * Which of the two emails a tester gets: their page's language when that one is
 * written, or else the other.
 *
 * @param array<string, mixed> $draft The message.
 * @param int                  $id    The tester.
 * @return string 'en' or 'am'.
 */
function nota_mail_lang_for( $draft, $id ) {
	$ready = nota_mail_languages( $draft );
	$own   = 'am' === get_post_meta( $id, '_nota_beta_lang', true ) ? 'am' : 'en';
	return in_array( $own, $ready, true ) || ! $ready ? $own : $ready[0];
}

/**
 * The line under every email, in its language: why it came, and how to stop them.
 *
 * @param string $lang 'en' or 'am'.
 * @return string
 */
function nota_mail_footer( $lang ) {
	$site = (string) wp_parse_url( home_url(), PHP_URL_HOST );
	if ( 'am' === $lang ) {
		return "-- \nይህ ኢሜይል የደረሰዎት Notaን ለመሞከር በ{$site} ስለተመዘገቡ ነው። እነዚህን ኢሜይሎች ማግኘት ካልፈለጉ፣ ለዚህ ኢሜይል መልስ ጽፈው ይንገሩን።";
	}
	return "-- \nYou're getting this because you signed up to test Nota at {$site}. If you'd rather not get these emails, reply to this one and tell us.";
}

/**
 * One email as a tester gets it.
 *
 * @param array<string, mixed> $draft The message.
 * @param string               $lang  'en' or 'am'.
 * @param string               $name  The name for {name}.
 * @return array{subject: string, body: string}
 */
function nota_mail_compose( $draft, $lang, $name ) {
	$name = trim( preg_replace( '/\s+/u', ' ', (string) $name ) );
	return array(
		'subject' => str_replace( '{name}', $name, $draft['subject'][ $lang ] ),
		'body'    => str_replace( '{name}', $name, $draft['body'][ $lang ] ) . "\n\n" . nota_mail_footer( $lang ),
	);
}

/**
 * The site's name in place of WordPress's, unless a mail plugin set a name of its own.
 *
 * @param string $name The From name so far.
 * @return string
 */
function nota_mail_from_name( $name ) {
	$site = wp_specialchars_decode( (string) get_bloginfo( 'name' ), ENT_QUOTES );
	return 'WordPress' === $name && '' !== $site ? $site : $name;
}

/**
 * Sends one email, in plain text.
 *
 * @param string               $to      Address.
 * @param array<string, mixed> $email   From nota_mail_compose().
 * @param string               $reply_to Address for replies, checked by nota_mail_check().
 * @return bool
 */
function nota_mail_deliver( $to, $email, $reply_to ) {
	if ( ! is_email( $reply_to ) ) {
		// Never sent without it: the stop line in each email asks for a reply.
		return false;
	}
	$headers = array( 'Content-Type: text/plain; charset=UTF-8', 'Reply-To: ' . $reply_to );
	add_filter( 'wp_mail_from_name', 'nota_mail_from_name' );
	$sent = wp_mail( $to, $email['subject'], $email['body'], $headers );
	remove_filter( 'wp_mail_from_name', 'nota_mail_from_name' );
	return (bool) $sent;
}

/* --- Sending ------------------------------------------------------------------------ */

/**
 * An option as the database holds it now, past this request's cache, since
 * another request may have changed it.
 *
 * @param string $name The option.
 * @return mixed False when there is none.
 */
function nota_mail_fresh( $name ) {
	global $wpdb;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Read past the cache on purpose.
	$value = $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s LIMIT 1", $name ) );
	// So update_option() compares with the database too, not an older copy, and
	// never skips a write it takes for no change.
	wp_cache_delete( $name, 'options' );
	return null === $value ? false : maybe_unserialize( $value );
}

/**
 * The message being sent, or the last one sent until it is put away.
 *
 * @param bool $fresh True to read past the cache.
 * @return array<string, mixed>|null
 */
function nota_mail_job( $fresh = false ) {
	$job = $fresh ? nota_mail_fresh( NOTA_MAIL_JOB ) : get_option( NOTA_MAIL_JOB );
	return is_array( $job ) && isset( $job['queue'], $job['draft'] ) ? $job : null;
}

/**
 * True while a message still has emails to send, or one that was going out when its
 * request died.
 *
 * @param array<string, mixed>|null $job The job.
 * @return bool
 */
function nota_mail_busy( $job ) {
	return $job && ( $job['queue'] || ! empty( $job['sending'] ) );
}

/**
 * Puts the email a dead request was sending with the failed ones: nobody can know
 * whether it arrived, so it is never sent again by itself.
 *
 * @param array<string, mixed> $job The job, read under the lock.
 * @return array<string, mixed>
 */
function nota_mail_settle( $job ) {
	if ( ! empty( $job['sending'] ) ) {
		$job['failed'][] = (int) $job['sending'];
		$job['error']    = 'The page stopped while one was going out, so it may have arrived. Try again sends it once more.';
		unset( $job['sending'] );
		update_option( NOTA_MAIL_JOB, $job, false );
	}
	return $job;
}

/**
 * Takes the lock that keeps two pages from sending the same message at once.
 * INSERT IGNORE lets only one request in, where add_option() would overwrite. The
 * lock holds the time it was taken and a token of this request's own, so only this
 * request can let it go. One older than five minutes was left by a request that
 * died, and is taken over; that request, if it was only slow, finds the token
 * changed before its next email and stops.
 *
 * @param bool $again False on the second try, after clearing a dead lock.
 * @return string The token, or nothing when another request holds the lock.
 */
function nota_mail_lock( $again = true ) {
	global $wpdb;
	$token = time() . '|' . wp_generate_uuid4();
	// phpcs:disable WordPress.DB.DirectDatabaseQuery -- A lock has to go past the cache.
	$took = $wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO {$wpdb->options} ( option_name, option_value, autoload ) VALUES ( %s, %s, 'off' )", NOTA_MAIL_LOCK, $token ) );
	if ( $took ) {
		wp_cache_delete( NOTA_MAIL_LOCK, 'options' );
		return $token;
	}
	$held = (string) nota_mail_fresh( NOTA_MAIL_LOCK );
	if ( $again && '' !== $held && time() - (int) strtok( $held, '|' ) > 5 * MINUTE_IN_SECONDS ) {
		// Only the request whose delete removes that very lock goes on.
		$cleared = $wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name = %s AND option_value = %s", NOTA_MAIL_LOCK, $held ) );
		return $cleared ? nota_mail_lock( false ) : '';
	}
	// phpcs:enable
	return '';
}

/**
 * True while the lock is still this request's.
 *
 * @param string $token From nota_mail_lock().
 * @return bool
 */
function nota_mail_holds( $token ) {
	return '' !== $token && nota_mail_fresh( NOTA_MAIL_LOCK ) === $token;
}

/**
 * Lets the next request send, if the lock is still this request's.
 *
 * @param string $token From nota_mail_lock().
 * @return void
 */
function nota_mail_unlock( $token ) {
	global $wpdb;
	$wpdb->delete( // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- As above.
		$wpdb->options,
		array(
			'option_name'  => NOTA_MAIL_LOCK,
			'option_value' => $token,
		)
	);
	wp_cache_delete( NOTA_MAIL_LOCK, 'options' );
}

/**
 * True once Stop sending was pressed, which the request sending a batch checks
 * before each email.
 *
 * @return bool
 */
function nota_mail_stopping() {
	return (bool) nota_mail_fresh( NOTA_MAIL_STOP );
}

/**
 * Ends a job that was stopped: nothing more goes out.
 *
 * @param array<string, mixed> $job The job, read under the lock.
 * @return array<string, mixed>
 */
function nota_mail_end_stopped( $job ) {
	$job['queue']   = array();
	$job['stopped'] = true;
	delete_option( NOTA_MAIL_STOP );
	return $job;
}

/**
 * Remembers why the last email failed, for the screen.
 *
 * @param WP_Error $error What wp_mail() said.
 * @return void
 */
function nota_mail_note_failure( $error ) {
	$GLOBALS['nota_mail_failure'] = $error->get_error_message();
}

/**
 * Finishes a job whose queue ran out: the time, and its line in the log.
 *
 * @param array<string, mixed> $job The job, read under the lock.
 * @return array<string, mixed>
 */
function nota_mail_finish( $job ) {
	if ( ! $job['queue'] && empty( $job['finished'] ) ) {
		$job['finished'] = time();
		update_option( NOTA_MAIL_JOB, $job, false );
		nota_mail_log( $job );
	}
	return $job;
}

/**
 * Sends the next batch: up to 20 emails, or as many as fit in 15 seconds.
 *
 * Before each email the job is saved with that tester as the one going out, and
 * after it with the result, so a request that dies part way never sends one twice:
 * the next batch finds the one it was sending and puts it with the failed ones,
 * since nobody can know whether it arrived. Try again sends it by hand.
 *
 * @return bool False when another request holds the lock.
 */
function nota_mail_run_batch() {
	if ( ! nota_mail_busy( nota_mail_job( true ) ) ) {
		return true;
	}
	$token = nota_mail_lock();
	if ( '' === $token ) {
		return false;
	}

	// Another request may have sent some, or finished, since the read above.
	$job = nota_mail_job( true );
	if ( ! nota_mail_busy( $job ) ) {
		nota_mail_unlock( $token );
		return true;
	}
	$job   = nota_mail_settle( $job );
	$quiet = nota_mail_quiet_addresses();
	$start = microtime( true );
	$count = 0;
	$lost  = false;
	add_action( 'wp_mail_failed', 'nota_mail_note_failure' );
	while ( $job['queue'] && $count < NOTA_MAIL_BATCH && microtime( true ) - $start < 15 ) {
		if ( ! nota_mail_holds( $token ) ) {
			// Taken over as a dead lock: the request that took it has the job now.
			$lost = true;
			break;
		}
		if ( nota_mail_stopping() ) {
			$job = nota_mail_end_stopped( $job );
			break;
		}
		$GLOBALS['nota_mail_failure'] = '';
		$id = (int) array_shift( $job['queue'] );
		++$count;
		// Trashed, or asked for no emails, since the message was written.
		if ( ! nota_mail_still_wanted( $id, $quiet ) ) {
			++$job['skipped'];
			update_option( NOTA_MAIL_JOB, $job, false );
			continue;
		}
		$job['sending'] = $id;
		update_option( NOTA_MAIL_JOB, $job, false );

		$email = (string) get_post_meta( $id, '_nota_beta_email', true );
		$lang  = nota_mail_lang_for( $job['draft'], $id );
		if ( nota_mail_deliver( $email, nota_mail_compose( $job['draft'], $lang, nota_beta_name( $id ) ), $job['draft']['reply_to'] ) ) {
			++$job['sent'];
			update_post_meta( $id, '_nota_beta_mailed', time() );
			if ( $job['draft']['mark_sent'] && ! get_post_meta( $id, '_nota_beta_sent', true ) ) {
				nota_beta_mark( array( $id ), true );
			}
		} else {
			$job['failed'][] = $id;
			if ( ! empty( $GLOBALS['nota_mail_failure'] ) ) {
				$job['error'] = (string) $GLOBALS['nota_mail_failure'];
			}
		}
		if ( ! nota_mail_holds( $token ) ) {
			// Taken over while this one went out (a mail server that hung for minutes):
			// the job is the other request's now, which lists this one as failed.
			$lost = true;
			break;
		}
		unset( $job['sending'] );
		update_option( NOTA_MAIL_JOB, $job, false );
	}
	remove_action( 'wp_mail_failed', 'nota_mail_note_failure' );

	if ( ! $lost ) {
		nota_mail_finish( $job );
		nota_mail_unlock( $token );
	}
	return true;
}

/**
 * Adds a finished message to the list of what was sent, newest first, twenty kept.
 *
 * @param array<string, mixed> $job The finished job.
 * @return void
 */
function nota_mail_log( $job ) {
	$log   = get_option( NOTA_MAIL_LOG );
	$log   = is_array( $log ) ? $log : array();
	$langs = nota_mail_languages( $job['draft'] );
	$key   = $job['started'] . '-' . $job['user'];
	// After Try again, the same message's line is brought up to date.
	$log = array_values(
		array_filter(
			$log,
			static function ( $entry ) use ( $key ) {
				return ! isset( $entry['key'] ) || $entry['key'] !== $key;
			}
		)
	);
	array_unshift(
		$log,
		array(
			'key'     => $key,
			'time'    => (int) $job['finished'],
			'user'    => (int) $job['user'],
			'subject' => $langs ? $job['draft']['subject'][ $langs[0] ] : '',
			'total'   => (int) $job['total'],
			'sent'    => (int) $job['sent'],
			'failed'  => count( $job['failed'] ),
			'stopped' => ! empty( $job['stopped'] ),
		)
	);
	update_option( NOTA_MAIL_LOG, array_slice( $log, 0, 20 ), false );
}

/* --- The forms ---------------------------------------------------------------------- */

/**
 * The message being written, kept per user between the screen's steps.
 *
 * @return string
 */
function nota_mail_draft_key() {
	return 'nota_beta_mail_draft_' . get_current_user_id();
}

/**
 * A fingerprint of a message, which the review's buttons carry, so Send and Test go
 * out only with the message that was reviewed, not one changed since in another tab.
 *
 * @param array<string, mixed> $draft The message.
 * @return string
 */
function nota_mail_print( $draft ) {
	return md5( (string) wp_json_encode( $draft ) );
}

/**
 * True when the posted fingerprint is this message's. The nonce is checked first.
 *
 * @param array<string, mixed> $draft The message as kept now.
 * @return bool
 */
function nota_mail_reviewed( $draft ) {
	// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Checked in nota_mail_handle().
	$print = isset( $_POST['draft'] ) ? sanitize_key( wp_unslash( $_POST['draft'] ) ) : '';
	return '' !== $print && hash_equals( nota_mail_print( $draft ), $print );
}

/**
 * Why Send or Test can't go out with the message kept now, as the screen to go back
 * to: gone (the day it is kept ran out), changed in another tab since it was
 * reviewed, with whatever is wrong with it now, or nothing when it may go.
 *
 * @param mixed $draft The message as kept now, from the transient.
 * @return array<string, string> Empty when it may go.
 */
function nota_mail_not_reviewed( $draft ) {
	if ( ! is_array( $draft ) ) {
		return array(
			'step'  => 'edit',
			'wrong' => 'expired',
		);
	}
	$wrong = nota_mail_check( $draft );
	if ( ! nota_mail_reviewed( $draft ) ) {
		return array(
			'step'  => $wrong ? 'edit' : 'review',
			'wrong' => implode( ',', array_merge( array( 'changed' ), $wrong ) ),
		);
	}
	return $wrong ? array(
		'step'  => 'edit',
		'wrong' => implode( ',', $wrong ),
	) : array();
}

/**
 * Tester IDs from a comma-separated list, as the forms and addresses carry them.
 *
 * @param string $list The list.
 * @return int[]
 */
function nota_mail_ids( $list ) {
	return array_values( array_unique( array_filter( array_map( 'absint', explode( ',', (string) $list ) ) ) ) );
}

/**
 * Handles every form on the screen, then goes back to it.
 *
 * @return void
 */
function nota_mail_handle() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( 'You can\'t email beta testers.', '', array( 'response' => 403 ) );
	}
	check_admin_referer( 'nota_beta_mail' );

	$do   = isset( $_POST['do'] ) ? sanitize_key( wp_unslash( $_POST['do'] ) ) : '';
	$back = array();
	// Testers ticked in the list while an email was going out wait for the next one.
	$ids = nota_mail_ids( isset( $_POST['ids'] ) ? sanitize_text_field( wp_unslash( $_POST['ids'] ) ) : '' );
	if ( $ids && in_array( $do, array( 'continue', 'retry', 'stop', 'done' ), true ) ) {
		$back[ NOTA_MAIL_TICKED ] = implode( ',', $ids );
	}

	switch ( $do ) {
		case 'review':
			$draft = nota_mail_read_draft();
			set_transient( nota_mail_draft_key(), $draft, DAY_IN_SECONDS );
			$wrong = nota_mail_check( $draft );
			if ( ! $wrong && ! nota_mail_recipients( $draft ) ) {
				$wrong[] = 'nobody';
			}
			$back = $wrong ? array(
				'step'  => 'edit',
				'wrong' => implode( ',', $wrong ),
			) : array( 'step' => 'review' );
			break;

		case 'edit':
			$back = array( 'step' => 'edit' );
			break;

		case 'test':
			$draft = get_transient( nota_mail_draft_key() );
			$back  = nota_mail_not_reviewed( $draft );
			if ( $back ) {
				break;
			}
			$user = wp_get_current_user();
			$sent = 0;
			$langs = nota_mail_languages( $draft );
			foreach ( $langs as $lang ) {
				$email             = nota_mail_compose( $draft, $lang, $user->display_name );
				$email['subject']  = '[Test] ' . $email['subject'];
				$sent             += nota_mail_deliver( $user->user_email, $email, $draft['reply_to'] ) ? 1 : 0;
			}
			$back = array(
				'step'   => 'review',
				'tested' => $sent === count( $langs ) ? 'ok' : 'failed',
			);
			break;

		case 'send':
			$draft = get_transient( nota_mail_draft_key() );
			$job   = nota_mail_job( true );
			if ( nota_mail_busy( $job ) ) {
				$back = array(
					'step'  => 'review',
					'wrong' => 'busy',
				);
				break;
			}
			$back = nota_mail_not_reviewed( $draft );
			if ( $back ) {
				break;
			}
			$ids = nota_mail_recipients( $draft );
			if ( ! $ids ) {
				$back = array(
					'step'  => 'edit',
					'wrong' => 'nobody',
				);
				break;
			}
			update_option(
				NOTA_MAIL_JOB,
				array(
					'draft'   => $draft,
					'queue'   => $ids,
					'total'   => count( $ids ),
					'sent'    => 0,
					'skipped' => 0,
					'failed'  => array(),
					'error'   => '',
					'started' => time(),
					'user'    => get_current_user_id(),
				),
				false
			);
			delete_transient( nota_mail_draft_key() );
			delete_option( NOTA_MAIL_STOP );
			nota_mail_run_batch();
			break;

		case 'continue':
			if ( ! nota_mail_run_batch() ) {
				$back['busy'] = '1';
			}
			// Paused stays paused: each press sends one batch.
			if ( ! empty( $_POST['paused'] ) ) {
				$back['paused'] = '1';
			}
			break;

		case 'retry':
			$token = nota_mail_lock();
			if ( '' === $token ) {
				$back['busy'] = '1';
				break;
			}
			$job = nota_mail_job( true );
			if ( $job && ! nota_mail_busy( $job ) && $job['failed'] ) {
				$job['queue']  = array_values( array_unique( array_map( 'intval', $job['failed'] ) ) );
				$job['failed'] = array();
				$job['error']  = '';
				// A stopped message stays stopped: the testers it never reached still haven't
				// had it, and the result and Sent before go on saying so.
				unset( $job['finished'] );
				update_option( NOTA_MAIL_JOB, $job, false );
			}
			delete_option( NOTA_MAIL_STOP );
			nota_mail_unlock( $token );
			nota_mail_run_batch();
			break;

		case 'stop':
			if ( nota_mail_busy( nota_mail_job( true ) ) ) {
				// A batch going out now sees this before its next email.
				update_option( NOTA_MAIL_STOP, time(), false );
				$token = nota_mail_lock();
				if ( '' !== $token ) {
					$job = nota_mail_job( true );
					if ( nota_mail_busy( $job ) ) {
						$job = nota_mail_finish( nota_mail_end_stopped( nota_mail_settle( $job ) ) );
					}
					nota_mail_unlock( $token );
				}
			}
			break;

		case 'done':
			$job = nota_mail_job( true );
			if ( $job && ! nota_mail_busy( $job ) ) {
				delete_option( NOTA_MAIL_JOB );
			}
			break;
	}

	wp_safe_redirect( nota_mail_url( $back ) );
	exit;
}
add_action( 'admin_post_nota_beta_mail', 'nota_mail_handle' );

/**
 * The fields every form here carries.
 *
 * @param string $do What the form does.
 * @return void
 */
function nota_mail_form_fields( $do ) {
	echo '<input type="hidden" name="action" value="nota_beta_mail">';
	printf( '<input type="hidden" name="do" value="%s">', esc_attr( $do ) );
	wp_nonce_field( 'nota_beta_mail' );
}

/**
 * A form with one button.
 *
 * @param string                $do     What it does.
 * @param string                $label  The button's words.
 * @param string                $class  Button classes.
 * @param string                $attrs  More attributes for the form.
 * @param array<string, string> $hidden More fields to send.
 * @return void
 */
function nota_mail_button( $do, $label, $class = 'button', $attrs = '', $hidden = array() ) {
	printf( '<form method="post" action="%s" class="nota-mail__inline"%s>', esc_url( admin_url( 'admin-post.php' ) ), $attrs ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Fixed attributes from this file.
	nota_mail_form_fields( $do );
	foreach ( $hidden as $name => $value ) {
		printf( '<input type="hidden" name="%s" value="%s">', esc_attr( $name ), esc_attr( $value ) );
	}
	printf( '<button type="submit" class="%s">%s</button></form>', esc_attr( $class ), esc_html( $label ) );
}

/* --- The screen --------------------------------------------------------------------- */

/**
 * The screen: what is going out, or the review, or the form, and what was sent.
 *
 * @return void
 */
function nota_mail_screen() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( 'You can\'t email beta testers.', '', array( 'response' => 403 ) );
	}
	// phpcs:disable WordPress.Security.NonceVerification.Recommended -- These only pick what to show.
	$step  = isset( $_GET['step'] ) ? sanitize_key( wp_unslash( $_GET['step'] ) ) : '';
	$wrong = isset( $_GET['wrong'] ) ? array_map( 'sanitize_key', explode( ',', sanitize_text_field( wp_unslash( $_GET['wrong'] ) ) ) ) : array();
	$tested = isset( $_GET['tested'] ) ? sanitize_key( wp_unslash( $_GET['tested'] ) ) : '';
	$busy  = isset( $_GET['busy'] );
	$ids   = nota_mail_ids( isset( $_GET[ NOTA_MAIL_TICKED ] ) ? sanitize_text_field( wp_unslash( $_GET[ NOTA_MAIL_TICKED ] ) ) : '' );
	// phpcs:enable

	$job   = nota_mail_job( true );
	$draft = get_transient( nota_mail_draft_key() );
	$draft = is_array( $draft ) ? $draft : null;
	?>
	<div class="wrap nota-mail">
		<h1>Email beta testers</h1>
		<style>
			.nota-mail__inline { display: inline-block; margin: 0 8px 8px 0; }
			.nota-mail fieldset { margin: 0 0 4px; }
			/* Past wp-admin's own .form-table td fieldset label, which sets them inline with a
			   margin that is !important. */
			.nota-mail .form-table fieldset.nota-mail__groups label { display: block; }
			.nota-mail .form-table .nota-mail__devices label { padding-right: 18px; }
			.nota-mail__langs { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px 24px; max-width: 1100px; }
			.nota-mail__lang h2 { margin-top: 0; }
			.nota-mail__lang input[type="text"], .nota-mail__lang textarea { width: 100%; }
			.nota-mail__lang textarea { font-family: inherit; }
			.nota-mail__preview { max-width: 720px; margin: 12px 0 20px; padding: 16px 20px; border: 1px solid #c3c4c7; background: #fff; }
			.nota-mail__preview dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; margin: 0 0 12px; }
			.nota-mail__preview dt { color: #646970; }
			.nota-mail__preview dd { margin: 0; }
			.nota-mail__body { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
			.nota-mail progress { width: 100%; max-width: 520px; height: 18px; }
		</style>
		<?php
		foreach ( $wrong as $key ) {
			$problems = nota_mail_problems();
			if ( isset( $problems[ $key ] ) ) {
				printf( '<div class="notice notice-error"><p>%s</p></div>', esc_html( $problems[ $key ] ) );
			}
		}
		if ( 'ok' === $tested ) {
			printf( '<div class="notice notice-success"><p>A test went to %s. Check that it arrived, and how it reads, before you send.</p></div>', esc_html( wp_get_current_user()->user_email ) );
		} elseif ( 'failed' === $tested ) {
			echo '<div class="notice notice-error"><p>The test couldn\'t be sent. This site may not be able to send email yet: an SMTP plugin, or your host\'s email settings, can fix that.</p></div>';
		}
		if ( $busy ) {
			echo '<div class="notice notice-warning"><p>Another page is sending this email just now. This one waits for it.</p></div>';
		}

		if ( $job && $ids ) {
			printf(
				'<div class="notice notice-info inline"><p>%s</p></div>',
				esc_html( sprintf( 'The %s you ticked in the list %s for the next email, after this one.', 1 === count( $ids ) ? 'tester' : number_format_i18n( count( $ids ) ) . ' testers', 1 === count( $ids ) ? 'waits' : 'wait' ) )
			);
		}
		if ( nota_mail_busy( $job ) ) {
			nota_mail_screen_sending( $job, $ids );
		} elseif ( $job ) {
			nota_mail_screen_sent( $job, $ids );
		} elseif ( 'review' === $step && $draft && ! nota_mail_check( $draft ) && ! $ids ) {
			nota_mail_screen_review( $draft );
		} else {
			// The message being written stays, whichever way the screen was left; testers
			// ticked in the list replace whom it goes to.
			$draft = $draft ? $draft : nota_mail_blank();
			if ( $ids ) {
				$draft['group'] = 'selected';
				$draft['ids']   = $ids;
			}
			nota_mail_screen_form( $draft );
		}
		nota_mail_screen_log();
		?>
	</div>
	<?php
}

/**
 * The form for writing a message.
 *
 * @param array<string, mixed> $draft The message so far.
 * @return void
 */
function nota_mail_screen_form( $draft ) {
	// The same people a message would reach, one per address.
	$everyone = array(
		'devices' => array(),
		'ids'     => array(),
	);
	$waiting  = count( nota_mail_recipients( array( 'group' => 'waiting' ) + $everyone ) );
	$all      = count( nota_mail_recipients( array( 'group' => 'all' ) + $everyone ) );
	$quiet    = count( nota_mail_quiet_addresses() );
	$groups   = array(
		'waiting' => sprintf( 'Everyone still waiting for the link (%s)', number_format_i18n( $waiting ) ),
		'all'     => sprintf( 'Everyone on the list (%s)', number_format_i18n( $all ) ),
	);
	if ( $draft['ids'] ) {
		$groups['selected'] = sprintf( 'The %s you ticked in the list', 1 === count( $draft['ids'] ) ? 'tester' : number_format_i18n( count( $draft['ids'] ) ) . ' testers' );
	}
	$langs = array(
		'en' => array( 'English', 'Testers who signed up on the English page get this one.' ),
		'am' => array( 'Amharic', 'Testers who signed up on the Amharic page get this one.' ),
	);
	?>
	<p>Each tester gets an email of their own, so nobody sees anyone else's address. <code>{name}</code> becomes the tester's name. Write plain text: a link works as it is. Fill in one language, and everyone gets that one.</p>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<?php nota_mail_form_fields( 'review' ); ?>
		<input type="hidden" name="ids" value="<?php echo esc_attr( implode( ',', $draft['ids'] ) ); ?>">
		<table class="form-table" role="presentation">
			<tr>
				<th scope="row">Who gets it</th>
				<td>
					<fieldset class="nota-mail__groups">
						<legend class="screen-reader-text">Who gets it</legend>
						<?php foreach ( $groups as $value => $label ) : ?>
							<label><input type="radio" name="group" value="<?php echo esc_attr( $value ); ?>"<?php checked( $draft['group'], $value ); ?>> <?php echo esc_html( $label ); ?></label>
						<?php endforeach; ?>
					</fieldset>
					<fieldset class="nota-mail__devices">
						<legend>Only those who picked one of these (leave all unticked for any device):</legend>
						<?php foreach ( nota_beta_devices() as $key => $names ) : ?>
							<label><input type="checkbox" name="devices[]" value="<?php echo esc_attr( $key ); ?>"<?php checked( in_array( $key, $draft['devices'], true ) ); ?>> <?php echo esc_html( $names['en'] ); ?></label>
						<?php endforeach; ?>
					</fieldset>
					<?php if ( $quiet ) : ?>
						<p class="description"><?php echo esc_html( sprintf( '%s asked for no more emails, and %s left out.', 1 === $quiet ? 'One tester' : number_format_i18n( $quiet ) . ' testers', 1 === $quiet ? 'is' : 'are' ) ); ?></p>
					<?php endif; ?>
				</td>
			</tr>
		</table>

		<div class="nota-mail__langs">
			<?php foreach ( $langs as $lang => $about ) : ?>
				<div class="nota-mail__lang card" lang="<?php echo esc_attr( $lang ); ?>">
					<h2><?php echo esc_html( $about[0] ); ?></h2>
					<p class="description"><?php echo esc_html( $about[1] ); ?></p>
					<p>
						<label for="nota-mail-subject-<?php echo esc_attr( $lang ); ?>">Subject</label><br>
						<input type="text" id="nota-mail-subject-<?php echo esc_attr( $lang ); ?>" name="subject_<?php echo esc_attr( $lang ); ?>" maxlength="200" value="<?php echo esc_attr( $draft['subject'][ $lang ] ); ?>">
					</p>
					<p>
						<label for="nota-mail-body-<?php echo esc_attr( $lang ); ?>">Message</label><br>
						<textarea id="nota-mail-body-<?php echo esc_attr( $lang ); ?>" name="body_<?php echo esc_attr( $lang ); ?>" rows="12"><?php echo esc_textarea( $draft['body'][ $lang ] ); ?></textarea>
					</p>
				</div>
			<?php endforeach; ?>
		</div>

		<table class="form-table" role="presentation">
			<tr>
				<th scope="row"><label for="nota-mail-reply">Replies go to</label></th>
				<td>
					<input type="email" id="nota-mail-reply" name="reply_to" class="regular-text" required value="<?php echo esc_attr( $draft['reply_to'] ); ?>">
					<p class="description">Each email ends with a line saying testers can reply to stop them, so use an address you read.</p>
				</td>
			</tr>
			<tr>
				<th scope="row">The beta link</th>
				<td>
					<label><input type="checkbox" name="mark_sent" value="1"<?php checked( $draft['mark_sent'] ); ?>> Mark the link as sent for each tester this reaches</label>
					<p class="description">Tick it when this email carries the link to the beta.</p>
				</td>
			</tr>
		</table>
		<?php submit_button( 'Review', 'primary', 'submit', false ); ?>
	</form>
	<?php
}

/**
 * The review: who gets it, how it reads, and the buttons that send it.
 *
 * @param array<string, mixed> $draft The message.
 * @return void
 */
function nota_mail_screen_review( $draft ) {
	$ids   = nota_mail_recipients( $draft );
	$langs = array(
		'en' => array(),
		'am' => array(),
	);
	foreach ( $ids as $id ) {
		$langs[ nota_mail_lang_for( $draft, $id ) ][] = $id;
	}
	$total = count( $ids );
	if ( ! $total ) {
		printf( '<div class="notice notice-error inline"><p>%s</p></div>', esc_html( nota_mail_problems()['nobody'] ) );
		echo '<p>';
		nota_mail_button( 'edit', 'Back to editing', 'button button-primary' );
		echo '</p>';
		return;
	}
	$names = array(
		'en' => 'English',
		'am' => 'Amharic',
	);
	$split = array();
	foreach ( $langs as $lang => $list ) {
		if ( $list ) {
			$split[] = number_format_i18n( count( $list ) ) . ' in ' . $names[ $lang ];
		}
	}
	?>
	<h2>
		<?php
		echo esc_html( sprintf( 'This goes to %s: %s.', 1 === $total ? 'one tester' : number_format_i18n( $total ) . ' testers', implode( ' and ', $split ) ) );
		?>
	</h2>
	<p>
		<?php
		$shown = array();
		foreach ( array_slice( $ids, 0, 12 ) as $id ) {
			$shown[] = nota_beta_name( $id ) . ' <' . get_post_meta( $id, '_nota_beta_email', true ) . '>';
		}
		echo esc_html( implode( ', ', $shown ) );
		if ( $total > 12 ) {
			echo esc_html( sprintf( ', and %s more.', number_format_i18n( $total - 12 ) ) );
		}
		?>
	</p>
	<?php if ( $draft['mark_sent'] ) : ?>
		<p>Each tester it reaches is marked as having the link.</p>
	<?php endif; ?>

	<?php foreach ( $langs as $lang => $list ) : ?>
		<?php
		if ( ! $list ) {
			continue;
		}
		$email = nota_mail_compose( $draft, $lang, nota_beta_name( $list[0] ) );
		?>
		<h3><?php echo esc_html( sprintf( 'In %s, as %s gets it', $names[ $lang ], nota_beta_name( $list[0] ) ) ); ?></h3>
		<div class="nota-mail__preview" lang="<?php echo esc_attr( $lang ); ?>">
			<dl>
				<dt>To</dt>
				<dd><?php echo esc_html( (string) get_post_meta( $list[0], '_nota_beta_email', true ) ); ?></dd>
				<dt>Replies to</dt>
				<dd><?php echo esc_html( $draft['reply_to'] ); ?></dd>
				<dt>Subject</dt>
				<dd><strong><?php echo esc_html( $email['subject'] ); ?></strong></dd>
			</dl>
			<pre class="nota-mail__body"><?php echo esc_html( $email['body'] ); ?></pre>
		</div>
	<?php endforeach; ?>

	<p>
		<?php
		$print = array( 'draft' => nota_mail_print( $draft ) );
		nota_mail_button( 'send', sprintf( 'Send to %s', 1 === $total ? 'one tester' : number_format_i18n( $total ) . ' testers' ), 'button button-primary', '', $print );
		nota_mail_button( 'test', sprintf( 'Send a test to me (%s)', wp_get_current_user()->user_email ), 'button', '', $print );
		nota_mail_button( 'edit', 'Back to editing' );
		?>
	</p>
	<?php
}

/**
 * While a message goes out: how far it got, and the page carries on by itself.
 *
 * @param array<string, mixed> $job The job.
 * @param int[]                $ids Testers ticked in the list, for the next email.
 * @return void
 */
function nota_mail_screen_sending( $job, $ids = array() ) {
	// Counted from what happened, so trying the failed ones of a stopped message again
	// doesn't count the testers Stop left out as done.
	$done = (int) $job['sent'] + count( $job['failed'] ) + (int) $job['skipped'];
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks whether the page carries on by itself.
	$paused = isset( $_GET['paused'] );
	$keep   = $ids ? array( 'ids' => implode( ',', $ids ) ) : array();
	$link   = $ids ? array( NOTA_MAIL_TICKED => implode( ',', $ids ) ) : array();
	?>
	<h2><?php echo esc_html( sprintf( 'Sending: %s of %s done', number_format_i18n( $done ), number_format_i18n( $job['total'] ) ) ); ?></h2>
	<?php if ( nota_mail_stopping() ) : ?>
		<p><strong>Stopping after the email going out now.</strong></p>
	<?php endif; ?>
	<progress max="<?php echo esc_attr( (string) $job['total'] ); ?>" value="<?php echo esc_attr( (string) $done ); ?>"></progress>
	<p>
		<?php
		echo esc_html( sprintf( '%s sent so far.', number_format_i18n( $job['sent'] ) ) );
		if ( $job['failed'] ) {
			echo ' ' . esc_html( sprintf( '%s couldn\'t be sent; you can try them again at the end.', number_format_i18n( count( $job['failed'] ) ) ) );
		}
		?>
	</p>
	<p>
		<?php
		nota_mail_button( 'continue', 'Send the next ' . max( 1, min( NOTA_MAIL_BATCH, count( $job['queue'] ) ) ), 'button button-primary', $paused ? '' : ' data-nota-mail-continue', $keep + ( $paused ? array( 'paused' => '1' ) : array() ) );
		nota_mail_button( 'stop', 'Stop sending', 'button', '', $keep );
		?>
		<?php if ( $paused ) : ?>
			<a class="button" href="<?php echo esc_url( nota_mail_url( $link ) ); ?>">Carry on by itself</a>
		<?php else : ?>
			<a class="button" href="<?php echo esc_url( nota_mail_url( $link + array( 'paused' => '1' ) ) ); ?>">Pause</a>
		<?php endif; ?>
	</p>
	<?php if ( $paused ) : ?>
		<p class="description">Paused: each press of the button sends the next <?php echo esc_html( (string) NOTA_MAIL_BATCH ); ?>.</p>
	<?php endif; ?>
	<?php if ( ! $paused ) : ?>
		<p class="description">This page sends the rest by itself, <?php echo esc_html( (string) NOTA_MAIL_BATCH ); ?> at a time, while it stays open.</p>
		<script>
			setTimeout( function () {
				var form = document.querySelector( "[data-nota-mail-continue]" );
				if ( form ) form.submit();
			}, 1500 );
		</script>
	<?php endif; ?>
	<?php
}

/**
 * After a message went out: how it went, and the failed ones to try again.
 *
 * @param array<string, mixed> $job The finished job.
 * @param int[]                $ids Testers ticked in the list, for the next email.
 * @return void
 */
function nota_mail_screen_sent( $job, $ids = array() ) {
	$failed = count( $job['failed'] );
	?>
	<div class="notice <?php echo esc_attr( $failed ? 'notice-warning' : 'notice-success' ); ?> inline">
		<p>
			<?php
			echo esc_html(
				sprintf(
					'%s %s of %s testers.',
					empty( $job['stopped'] ) ? 'Sent to' : 'Stopped. It reached',
					number_format_i18n( $job['sent'] ),
					number_format_i18n( $job['total'] )
				)
			);
			if ( $job['skipped'] ) {
				echo ' ' . esc_html( sprintf( '%s left out: trashed, or they asked for no emails, while it went out.', number_format_i18n( $job['skipped'] ) ) );
			}
			if ( $failed ) {
				echo ' ' . esc_html( sprintf( '%s couldn\'t be sent.', number_format_i18n( $failed ) ) );
				if ( '' !== $job['error'] ) {
					echo ' ' . esc_html( 'The last error: ' . $job['error'] );
				}
			}
			?>
		</p>
	</div>
	<?php if ( $failed ) : ?>
		<p>
			<?php
			$names = array();
			foreach ( array_slice( $job['failed'], 0, 12 ) as $id ) {
				$names[] = nota_beta_name( $id );
			}
			echo esc_html( 'Not sent to: ' . implode( ', ', $names ) . ( $failed > 12 ? sprintf( ', and %s more', number_format_i18n( $failed - 12 ) ) : '' ) . '.' );
			?>
		</p>
	<?php endif; ?>
	<p>
		<?php
		$keep = $ids ? array( 'ids' => implode( ',', $ids ) ) : array();
		if ( $failed ) {
			nota_mail_button( 'retry', sprintf( 'Try the %s again', 1 === $failed ? 'one that failed' : number_format_i18n( $failed ) . ' that failed' ), 'button button-primary', '', $keep );
		}
		nota_mail_button( 'done', 'Write another email', $failed ? 'button' : 'button button-primary', '', $keep );
		?>
	</p>
	<?php
}

/**
 * The emails sent from here before.
 *
 * @return void
 */
function nota_mail_screen_log() {
	$log = get_option( NOTA_MAIL_LOG );
	if ( ! is_array( $log ) || ! $log ) {
		return;
	}
	?>
	<h2>Sent before</h2>
	<table class="widefat striped" style="max-width:900px">
		<thead><tr><th scope="col">When</th><th scope="col">Subject</th><th scope="col">Sent</th><th scope="col">By</th></tr></thead>
		<tbody>
			<?php foreach ( $log as $entry ) : ?>
				<?php $user = get_userdata( (int) $entry['user'] ); ?>
				<tr>
					<td><?php echo esc_html( wp_date( get_option( 'date_format' ) . ' ' . get_option( 'time_format' ), (int) $entry['time'] ) ); ?></td>
					<td><?php echo esc_html( (string) $entry['subject'] ); ?></td>
					<td>
						<?php
						echo esc_html( sprintf( '%s of %s', number_format_i18n( (int) $entry['sent'] ), number_format_i18n( (int) $entry['total'] ) ) );
						if ( ! empty( $entry['stopped'] ) ) {
							echo ' ' . esc_html( '(stopped)' );
						}
						?>
					</td>
					<td><?php echo esc_html( $user ? $user->display_name : '' ); ?></td>
				</tr>
			<?php endforeach; ?>
		</tbody>
	</table>
	<?php
}

/* --- The list of testers ------------------------------------------------------------ */

/**
 * Email them: a bulk action that opens the screen with the ticked testers.
 *
 * @param array<string, string> $actions Bulk actions.
 * @return array<string, string>
 */
function nota_mail_bulk_action( $actions ) {
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks the view.
	if ( current_user_can( 'manage_options' ) && ! ( isset( $_REQUEST['post_status'] ) && 'trash' === $_REQUEST['post_status'] ) ) {
		$actions = array( 'nota_beta_email' => 'Email them' ) + $actions;
	}
	return $actions;
}
add_filter( 'bulk_actions-edit-' . NOTA_BETA_TYPE, 'nota_mail_bulk_action', 20 );

/**
 * Carries out Email them. WordPress has checked the nonce by now.
 *
 * @param string $redirect Where to go after.
 * @param string $action   The bulk action.
 * @param int[]  $ids      The ticked sign-ups.
 * @return string
 */
function nota_mail_handle_bulk( $redirect, $action, $ids ) {
	if ( 'nota_beta_email' !== $action || ! current_user_can( 'manage_options' ) ) {
		return $redirect;
	}
	$ids = array_filter(
		array_map( 'intval', $ids ),
		static function ( $id ) {
			return NOTA_BETA_TYPE === get_post_type( $id );
		}
	);
	return $ids ? nota_mail_url( array( NOTA_MAIL_TICKED => implode( ',', $ids ) ) ) : $redirect;
}
add_filter( 'handle_bulk_actions-edit-' . NOTA_BETA_TYPE, 'nota_mail_handle_bulk', 10, 3 );

/**
 * A row's link to stop emails to a tester, or start them again.
 *
 * @param array<string, string> $actions Row actions.
 * @param WP_Post               $post    The row's post.
 * @return array<string, string>
 */
function nota_mail_row_action( $actions, $post ) {
	if ( NOTA_BETA_TYPE !== $post->post_type || 'trash' === $post->post_status || ! current_user_can( 'manage_options' ) ) {
		return $actions;
	}
	$quiet = (bool) get_post_meta( $post->ID, '_nota_beta_no_mail', true );
	$url   = wp_nonce_url(
		add_query_arg(
			array(
				'action' => 'nota_beta_quiet',
				'id'     => $post->ID,
				'quiet'  => $quiet ? '0' : '1',
			),
			admin_url( 'admin-post.php' )
		),
		'nota_beta_quiet_' . $post->ID
	);
	$link = array( 'nota_quiet' => sprintf( '<a href="%s">%s</a>', esc_url( $url ), $quiet ? 'Email again' : 'Stop emails' ) );
	// After the link mark, before Trash.
	$first = array_slice( $actions, 0, 1, true );
	return $first + $link + array_slice( $actions, 1, null, true );
}
add_filter( 'post_row_actions', 'nota_mail_row_action', 11, 2 );

/**
 * Stops emails to one tester, or starts them again: to their address, so a person
 * who signed up twice, or again after a sign-up went to the trash, asks once.
 *
 * @return void
 */
function nota_mail_quiet() {
	$id = isset( $_GET['id'] ) ? absint( $_GET['id'] ) : 0; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Checked just below.
	check_admin_referer( 'nota_beta_quiet_' . $id );
	if ( NOTA_BETA_TYPE !== get_post_type( $id ) || ! current_user_can( 'manage_options' ) ) {
		wp_die( 'You can\'t change this sign-up.', '', array( 'response' => 403 ) );
	}
	$address = strtolower( (string) get_post_meta( $id, '_nota_beta_email', true ) );
	$same    = '' !== $address ? nota_beta_find( $address, array( 'any', 'trash' ) ) : array();
	$time    = time();
	foreach ( array_unique( array_merge( array( $id ), $same ) ) as $one ) {
		if ( empty( $_GET['quiet'] ) ) {
			delete_post_meta( $one, '_nota_beta_no_mail' );
		} else {
			update_post_meta( $one, '_nota_beta_no_mail', $time );
		}
	}
	wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'edit.php?post_type=' . NOTA_BETA_TYPE ) );
	exit;
}
add_action( 'admin_post_nota_beta_quiet', 'nota_mail_quiet' );

/**
 * The Email testers button beside Download CSV.
 *
 * @param string $which 'top' or 'bottom'.
 * @return void
 */
function nota_mail_list_button( $which ) {
	$screen = get_current_screen();
	if ( 'top' !== $which || ! $screen || NOTA_BETA_TYPE !== $screen->post_type || ! current_user_can( 'manage_options' ) ) {
		return;
	}
	printf( '<div class="alignleft actions"><a class="button" href="%s">Email testers</a></div>', esc_url( nota_mail_url() ) );
}
add_action( 'manage_posts_extra_tablenav', 'nota_mail_list_button', 11 );
