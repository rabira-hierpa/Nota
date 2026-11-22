<?php
/**
 * Landing page: one last call to sign up, above the footer. Emptying its headline
 * hides it.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

if ( '' === trim( nota_t( 'closing_title' ) ) ) {
	return;
}

$nota_signup = nota_beta_url();
?>
<section class="closing" aria-labelledby="closing-title">
	<div class="wrap">
		<div class="closing__panel">
			<div class="closing__logo"><?php nota_logo(); ?></div>
			<?php nota_field( 'closing_title', 'h2', 'section-title closing__title', 'closing-title' ); ?>
			<?php nota_field( 'closing_text', 'p', 'closing__text' ); ?>
			<?php if ( '' !== $nota_signup ) : ?>
				<div class="closing__actions">
					<a class="button button--primary" href="<?php echo esc_url( $nota_signup ); ?>"><?php nota_text( 'cta_signup' ); ?></a>
				</div>
			<?php endif; ?>
		</div>
	</div>
</section>
