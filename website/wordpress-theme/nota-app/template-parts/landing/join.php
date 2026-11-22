<?php
/**
 * Landing page: the beta, where the downloads used to be. With a beta page, the
 * band says how it works and its button goes there; a site with no beta page gets
 * the form right here. A sign-up posted here (from a copy of the page cached before
 * the beta page was made) gets its thank-you, or its mistakes, here all the same.
 * Emptying its headline hides it.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

if ( '' === trim( nota_t( 'join_title' ) ) ) {
	return;
}

$nota_state = nota_beta_state();
// A sign-up posted to this page shows how it went here, beta page or not.
$nota_page  = nota_beta_page_id() && ! nota_beta_thanked() && ! $nota_state['errors'];
$nota_steps = array_filter(
	array( 'beta_step_1', 'beta_step_2', 'beta_step_3' ),
	static function ( $key ) {
		return '' !== trim( nota_t( $key ) );
	}
);
$nota_steps_title = '' !== trim( nota_t( 'beta_steps_title' ) );
?>
<section class="join" id="join" aria-labelledby="join-title">
	<div class="wrap join__grid">
		<div class="join__head">
			<?php nota_field( 'join_title', 'h2', 'section-title', 'join-title' ); ?>
			<?php nota_field( 'join_text', 'p', 'block-text' ); ?>
			<?php nota_field( 'join_systems', 'p', 'join__systems' ); ?>
		</div>
		<?php if ( $nota_page ) : ?>
			<div class="join__panel beta__panel">
				<?php if ( $nota_steps ) : ?>
					<?php nota_field( 'beta_steps_title', 'h3', 'beta__steps-title', 'join-steps-title' ); ?>
					<ol class="beta__steps"<?php echo $nota_steps_title ? ' aria-labelledby="join-steps-title"' : ''; ?>>
						<?php foreach ( $nota_steps as $nota_step ) : ?>
							<li><?php nota_html( $nota_step ); ?></li>
						<?php endforeach; ?>
					</ol>
				<?php endif; ?>
				<?php if ( nota_beta_open() ) : ?>
					<a class="button button--primary" href="<?php echo esc_url( nota_beta_url() ); ?>"><?php nota_text( 'cta_signup' ); ?></a>
				<?php else : ?>
					<?php nota_field( 'beta_closed', 'p', 'beta-closed' ); ?>
				<?php endif; ?>
			</div>
		<?php else : ?>
			<div class="join__panel beta__panel" id="signup">
				<?php nota_render_beta(); ?>
			</div>
		<?php endif; ?>
	</div>
</section>
