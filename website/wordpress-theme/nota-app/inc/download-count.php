<?php
/**
 * How many times Nota was downloaded, for the line under the download links.
 *
 * Two sources, which never overlap:
 * - nota.et's own buttons, which lead to the files on models.nota.et. Umami counts
 *   each click as a Download event (analytics.php), and its API reads the total
 *   back with an API key from Umami Cloud.
 * - GitHub's releases, which count each file downloaded from GitHub.
 * R2 itself counts nothing per file, so someone following a direct models.nota.et
 * link isn't counted, nor is anyone logged in to this site.
 *
 * Umami Cloud's free plan keeps events for a limited time, so the clicks are read
 * month by month and a month that is over is kept here for good: the total never
 * shrinks when Umami lets old events go.
 *
 * Nothing is fetched while a page is being made. A page only reads what is kept
 * here; when that is over an hour old, it asks WP-Cron to fetch it again.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

define( 'NOTA_COUNT_OPTION', 'nota_download_count' );
define( 'NOTA_COUNT_FRESH', 'nota_download_count_fresh' );
define( 'NOTA_COUNT_EVENT', 'nota_download_count_refresh' );
define( 'NOTA_UMAMI_API', 'https://api.umami.is/v1' );
define( 'NOTA_COUNT_REPO', 'rabira-hierpa/Nota' );

/*
 * Nota 1.0's release day. Before theme 1.5.0 the buttons led to GitHub, whose
 * counts already hold those clicks, and 1.5.0 had no buttons; so only clicks from
 * here on are added to GitHub's numbers.
 */
define( 'NOTA_COUNT_SINCE', '2026-11-28' );

/**
 * An Umami API key, or nothing.
 *
 * @param string $value The field's value.
 * @return string
 */
function nota_sanitize_api_key( $value ) {
	$value = trim( (string) $value );
	return preg_match( '/^[A-Za-z0-9_.-]{8,200}$/', $value ) ? $value : '';
}

/**
 * A GitHub repository as owner/name, or nothing.
 *
 * @param string $value The field's value.
 * @return string
 */
function nota_sanitize_repo( $value ) {
	$value = trim( preg_replace( '#^https?://github\.com/#i', '', trim( (string) $value ) ), '/' );
	return preg_match( '#^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$#', $value ) ? $value : '';
}

/**
 * The Umami API key.
 *
 * @return string
 */
function nota_umami_api_key() {
	return nota_sanitize_api_key( (string) get_theme_mod( 'nota_umami_api_key', '' ) );
}

/**
 * The GitHub repository whose releases are counted, or nothing.
 *
 * @return string
 */
function nota_count_repo() {
	return nota_sanitize_repo( (string) get_theme_mod( 'nota_count_repo', NOTA_COUNT_REPO ) );
}

/**
 * True when Umami's clicks can be read: a website ID, an API key, and Umami Cloud
 * (a server of your own signs in differently).
 *
 * @return bool
 */
function nota_count_reads_umami() {
	$src = (string) get_theme_mod( 'nota_umami_src', NOTA_UMAMI_SCRIPT );
	return '' !== nota_umami_id() && '' !== nota_umami_api_key() && ( '' === $src || NOTA_UMAMI_SCRIPT === $src );
}

/**
 * True when there is anything to count from.
 *
 * @return bool
 */
function nota_count_has_source() {
	return nota_count_reads_umami() || '' !== nota_count_repo();
}

/**
 * True when the site shows the count.
 *
 * @return bool
 */
function nota_show_downloads() {
	return (bool) get_theme_mod( 'nota_show_downloads', false );
}

/**
 * What the counts are taken from. When it changes, what was kept is thrown away.
 *
 * @return string
 */
function nota_count_signature() {
	return md5( implode( '|', array( nota_count_reads_umami() ? nota_umami_id() : '', nota_count_repo(), NOTA_COUNT_SINCE ) ) );
}

/**
 * What is kept: the clicks per month, GitHub's total, the sum, when it was
 * checked, and what went wrong last time.
 *
 * @return array{sig: string, months: array<string, array{n: int, final: bool}>, github: int, total: int, at: int, error: string}
 */
function nota_count_stored() {
	$empty  = array(
		'sig'    => nota_count_signature(),
		'months' => array(),
		'github' => 0,
		'total'  => 0,
		'at'     => 0,
		'error'  => '',
	);
	$stored = get_option( NOTA_COUNT_OPTION );
	if ( ! is_array( $stored ) || ! isset( $stored['sig'] ) || $stored['sig'] !== $empty['sig'] ) {
		return $empty;
	}
	return array_merge( $empty, $stored );
}

/**
 * Asks WP-Cron to fetch the counts again, when they are over an hour old.
 *
 * @return void
 */
function nota_count_schedule() {
	if ( nota_count_has_source() && ! get_transient( NOTA_COUNT_FRESH ) && ! wp_next_scheduled( NOTA_COUNT_EVENT ) ) {
		wp_schedule_single_event( time(), NOTA_COUNT_EVENT );
	}
}
add_action( 'admin_init', 'nota_count_schedule' );

/**
 * The number to show, or null when there's none: switched off, nothing counted
 * yet, or nowhere to count from.
 *
 * @return int|null
 */
function nota_download_total() {
	if ( ! nota_show_downloads() || ! nota_count_has_source() ) {
		return null;
	}
	nota_count_schedule();
	$stored = nota_count_stored();
	return $stored['at'] > 0 && $stored['total'] > 0 ? $stored['total'] : null;
}

/**
 * Fetches both counts and keeps them. A source that fails keeps its last number.
 *
 * @return void
 */
function nota_count_refresh() {
	set_transient( NOTA_COUNT_FRESH, 1, HOUR_IN_SECONDS );
	$stored = nota_count_stored();
	$before = $stored['total'];
	$errors = array();

	if ( nota_count_reads_umami() ) {
		$months = nota_count_umami_months( $stored['months'] );
		if ( is_string( $months ) ) {
			$errors[] = $months;
		} else {
			$stored['months'] = $months;
		}
	} else {
		$stored['months'] = array();
	}

	if ( '' !== nota_count_repo() ) {
		$github = nota_count_github();
		if ( is_string( $github ) ) {
			$errors[] = $github;
		} else {
			$stored['github'] = $github;
		}
	} else {
		$stored['github'] = 0;
	}

	$stored['total'] = $stored['github'] + array_sum( wp_list_pluck( $stored['months'], 'n' ) );
	$stored['at']    = time();
	$stored['error'] = implode( ' ', $errors );
	update_option( NOTA_COUNT_OPTION, $stored, false );

	if ( $stored['total'] !== $before && nota_show_downloads() ) {
		nota_count_purge();
	}
}
add_action( NOTA_COUNT_EVENT, 'nota_count_refresh' );

/**
 * Fetches again soon after the settings are saved.
 *
 * @return void
 */
function nota_count_settings_saved() {
	delete_transient( NOTA_COUNT_FRESH );
	wp_clear_scheduled_hook( NOTA_COUNT_EVENT );
	nota_count_schedule();
}
add_action( 'customize_save_after', 'nota_count_settings_saved' );

/**
 * The Download clicks per month since NOTA_COUNT_SINCE. Months that were over a
 * day before they were last read are kept as they are.
 *
 * @param array<string, array{n: int, final: bool}> $known What is kept so far.
 * @return array<string, array{n: int, final: bool}>|string The months, or what went wrong.
 */
function nota_count_umami_months( $known ) {
	$utc    = new DateTimeZone( 'UTC' );
	$now    = time();
	$months = array();
	$from   = new DateTimeImmutable( NOTA_COUNT_SINCE, $utc );

	while ( $from->getTimestamp() < $now ) {
		$key  = $from->format( 'Y-m' );
		$next = $from->modify( 'first day of next month' )->setTime( 0, 0 );
		if ( ! empty( $known[ $key ]['final'] ) ) {
			$months[ $key ] = $known[ $key ];
		} else {
			$count = nota_count_umami_clicks( $from->getTimestamp(), min( $next->getTimestamp(), $now ) );
			if ( is_string( $count ) ) {
				return $count;
			}
			$months[ $key ] = array(
				'n'     => $count,
				'final' => $next->getTimestamp() + DAY_IN_SECONDS < $now,
			);
		}
		$from = $next;
	}
	return $months;
}

/**
 * How many Download events Umami has between two times.
 *
 * @param int $start From, in seconds.
 * @param int $end   Until, in seconds.
 * @return int|string The count, or what went wrong.
 */
function nota_count_umami_clicks( $start, $end ) {
	$url      = add_query_arg(
		array(
			'type'    => 'event',
			'startAt' => $start * 1000,
			'endAt'   => $end * 1000,
		),
		NOTA_UMAMI_API . '/websites/' . rawurlencode( nota_umami_id() ) . '/metrics'
	);
	$response = wp_remote_get(
		$url,
		array(
			'timeout' => 10,
			'headers' => array(
				'Accept'          => 'application/json',
				'x-umami-api-key' => nota_umami_api_key(),
			),
		)
	);
	$code     = (int) wp_remote_retrieve_response_code( $response );
	if ( is_wp_error( $response ) || 200 !== $code ) {
		return 'Umami: ' . ( is_wp_error( $response ) ? 'no answer.' : 'HTTP ' . $code . ( 401 === $code || 403 === $code ? ', so check the API key.' : '.' ) );
	}
	$rows = json_decode( wp_remote_retrieve_body( $response ), true );
	if ( is_array( $rows ) && isset( $rows['data'] ) && is_array( $rows['data'] ) ) {
		$rows = $rows['data'];
	}
	if ( ! is_array( $rows ) ) {
		return 'Umami: an answer the theme can\'t read.';
	}
	foreach ( $rows as $row ) {
		if ( is_array( $row ) && isset( $row['x'], $row['y'] ) && 'Download' === $row['x'] ) {
			return max( 0, (int) $row['y'] );
		}
	}
	return 0;
}

/**
 * How many times the installers on the repository's releases were downloaded
 * from GitHub. Checksums and update files aren't counted.
 *
 * @return int|string The count, or what went wrong.
 */
function nota_count_github() {
	$response = wp_remote_get(
		'https://api.github.com/repos/' . nota_count_repo() . '/releases?per_page=100',
		array(
			'timeout' => 10,
			'headers' => array(
				'Accept'               => 'application/vnd.github+json',
				'X-GitHub-Api-Version' => '2022-11-28',
			),
		)
	);
	$code     = (int) wp_remote_retrieve_response_code( $response );
	if ( is_wp_error( $response ) || 200 !== $code ) {
		return 'GitHub: ' . ( is_wp_error( $response ) ? 'no answer.' : 'HTTP ' . $code . ( 403 === $code || 429 === $code ? ', probably its hourly limit; it tries again in an hour.' : '.' ) );
	}
	$releases = json_decode( wp_remote_retrieve_body( $response ), true );
	if ( ! is_array( $releases ) ) {
		return 'GitHub: an answer the theme can\'t read.';
	}
	$total = 0;
	foreach ( $releases as $release ) {
		if ( ! is_array( $release ) || ! empty( $release['draft'] ) || empty( $release['assets'] ) || ! is_array( $release['assets'] ) ) {
			continue;
		}
		foreach ( $release['assets'] as $asset ) {
			if ( is_array( $asset ) && isset( $asset['name'], $asset['download_count'] ) && preg_match( '/\.(dmg|exe|appimage|apk|zip|deb|rpm|gz)$/i', (string) $asset['name'] ) ) {
				$total += max( 0, (int) $asset['download_count'] );
			}
		}
	}
	return $total;
}

/**
 * Lets LiteSpeed Cache drop its copies of the home page, so the new number shows.
 * Hostinger's CDN keeps its own copy until it expires.
 *
 * @return void
 */
function nota_count_purge() {
	$home = home_url( '/' );
	do_action( 'litespeed_purge_url', $home );
	do_action( 'litespeed_purge_url', add_query_arg( 'lang', 'am', $home ) );
}

/**
 * One line on where the count stands, for the Customizer.
 *
 * @return string
 */
function nota_count_status() {
	if ( ! nota_count_has_source() ) {
		return 'Nothing to count from yet: add the Umami website ID and API key, or a GitHub repository.';
	}
	$stored = nota_count_stored();
	if ( 0 === $stored['at'] ) {
		return 'Not counted yet. The first count comes within a few minutes of saving, when someone visits the site.';
	}
	$parts = array();
	if ( nota_count_reads_umami() ) {
		$parts[] = number_format_i18n( array_sum( wp_list_pluck( $stored['months'], 'n' ) ) ) . ' from nota.et';
	}
	if ( '' !== nota_count_repo() ) {
		$parts[] = number_format_i18n( $stored['github'] ) . ' from GitHub';
	}
	$line = sprintf(
		'Now %1$s (%2$s), checked %3$s ago.',
		number_format_i18n( $stored['total'] ),
		implode( ', ', $parts ),
		human_time_diff( $stored['at'] )
	);
	return '' !== $stored['error'] ? $line . ' Last time: ' . $stored['error'] : $line;
}
