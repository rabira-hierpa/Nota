<?php
/**
 * Landing page: one last call to download, above the footer. Emptying its headline
 * hides it.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

if ( '' === trim( nota_t( 'closing_title' ) ) ) {
	return;
}

$nota_get = nota_download_url();
?>
<section class="closing" aria-labelledby="closing-title">
	<div class="wrap">
		<div class="closing__panel">
			<div class="closing__logo"><?php nota_logo(); ?></div>
			<?php nota_field( 'closing_title', 'h2', 'section-title closing__title', 'closing-title' ); ?>
			<?php nota_field( 'closing_text', 'p', 'closing__text' ); ?>
			<?php if ( '' !== $nota_get ) : ?>
				<div class="closing__actions">
					<a class="button button--primary" href="<?php echo esc_url( $nota_get ); ?>"><?php nota_text( 'cta_download' ); ?></a>
				</div>
			<?php endif; ?>
		</div>
	</div>
</section>
