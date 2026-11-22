<?php
/**
 * The Dashboard's "Nota beta" box: how many signed up, how many still wait for the
 * link, and buttons to the list and to the email screen.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

/**
 * Adds the box for administrators, who are the ones who see the sign-ups.
 *
 * @return void
 */
function nota_dashboard_setup() {
	if ( current_user_can( 'manage_options' ) ) {
		wp_add_dashboard_widget( 'nota_beta', 'Nota beta', 'nota_dashboard_widget' );
	}
}
add_action( 'wp_dashboard_setup', 'nota_dashboard_setup' );

/**
 * The box.
 *
 * @return void
 */
function nota_dashboard_widget() {
	$total   = nota_mail_count();
	$waiting = nota_mail_count(
		array(
			array(
				'key'     => '_nota_beta_sent',
				'compare' => 'NOT EXISTS',
			),
		)
	);
	$quiet   = count( nota_mail_quiet_addresses() );
	$latest  = get_posts(
		array(
			'post_type'      => NOTA_BETA_TYPE,
			'post_status'    => 'publish',
			'posts_per_page' => 1,
			'orderby'        => 'date',
			'order'          => 'DESC',
			'fields'         => 'ids',
			'no_found_rows'  => true,
		)
	);
	$list    = admin_url( 'edit.php?post_type=' . NOTA_BETA_TYPE );
	$rows    = array(
		array( 'Signed up', $total, $list ),
		array( 'Still waiting for the link', $waiting, add_query_arg( 'nota_waiting', '1', $list ) ),
		array( 'Asked for no emails', $quiet, '' ),
	);
	?>
	<table class="widefat striped">
		<tbody>
			<?php foreach ( $rows as $row ) : ?>
				<tr>
					<th scope="row"><?php echo esc_html( $row[0] ); ?></th>
					<td style="text-align:right">
						<?php if ( $row[2] && $row[1] ) : ?>
							<a href="<?php echo esc_url( $row[2] ); ?>"><strong><?php echo esc_html( number_format_i18n( $row[1] ) ); ?></strong></a>
						<?php else : ?>
							<strong><?php echo esc_html( number_format_i18n( $row[1] ) ); ?></strong>
						<?php endif; ?>
					</td>
				</tr>
			<?php endforeach; ?>
		</tbody>
	</table>
	<?php if ( $latest ) : ?>
		<p><?php echo esc_html( sprintf( 'The last one signed up %s ago.', human_time_diff( (int) get_post_timestamp( $latest[0] ) ) ) ); ?></p>
	<?php endif; ?>

	<p style="display:flex;flex-wrap:wrap;gap:8px">
		<a class="button" href="<?php echo esc_url( $list ); ?>">See testers</a>
		<a class="button button-primary" href="<?php echo esc_url( nota_mail_url() ); ?>">Email testers</a>
	</p>

	<?php
	// The same answer the site's buttons get from nota_beta_url().
	if ( ! nota_beta_open() ) {
		printf(
			'<p>Sign-ups are closed, so the site shows no sign-up buttons. <a href="%s">Open them</a>.</p>',
			esc_url( admin_url( 'customize.php?autofocus[section]=nota_copy_beta' ) )
		);
	} elseif ( ! nota_beta_page_id() && '' === nota_beta_url() ) {
		printf(
			'<p><strong>Nowhere to sign up:</strong> no page uses the Beta sign-up template, and the home page shows no landing page or has its beta band emptied, so the site shows no sign-up buttons. <a href="%s">Add a page</a> with the Beta sign-up template.</p>',
			esc_url( admin_url( 'post-new.php?post_type=page' ) )
		);
	} elseif ( ! nota_beta_page_id() ) {
		printf(
			'<p>No page uses the Beta sign-up template, so the form is on the home page, in the band after the phones. <a href="%s">Add a page</a> with that template to give it its own address.</p>',
			esc_url( admin_url( 'post-new.php?post_type=page' ) )
		);
	}

	if ( '' !== nota_umami_id() ) {
		echo '<p>Visits, and each new sign-up: <a href="https://cloud.umami.is/" rel="noopener">your Umami dashboard</a> (Events, Beta sign-up).</p>';
	} else {
		printf(
			'<p>To count visits and sign-ups, add an Umami website ID under <a href="%s">Appearance, Customize, Nota landing page, Visits and sign-ups</a>.</p>',
			esc_url( admin_url( 'customize.php?autofocus[section]=nota_stats' ) )
		);
	}
}
