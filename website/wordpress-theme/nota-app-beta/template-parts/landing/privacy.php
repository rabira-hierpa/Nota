<?php
/**
 * Landing page: where the notes live.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

$nota_items = array(
	array( 'wifi-slash', 'privacy_net_title', 'privacy_net_text' ),
	array( 'folder-open', 'privacy_files_title', 'privacy_files_text' ),
	array( 'lock-key', 'privacy_lock_title', 'privacy_lock_text' ),
	array( 'device-mobile', 'privacy_backup_title', 'privacy_backup_text' ),
);
?>
<section class="privacy" id="privacy" aria-labelledby="privacy-title">
	<div class="wrap privacy__grid">
		<?php nota_field( 'privacy_title', 'h2', 'section-title privacy__title', 'privacy-title' ); ?>
		<ul class="privacy__list">
			<?php foreach ( $nota_items as $nota_item ) : ?>
				<li class="privacy__item">
					<span class="icon-badge"><?php echo nota_icon( $nota_item[0] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- A file shipped with the theme. ?></span>
					<div>
						<?php nota_field( $nota_item[1], 'h3', 'block-title' ); ?>
						<?php nota_field( $nota_item[2], 'p', 'block-text' ); ?>
					</div>
				</li>
			<?php endforeach; ?>
		</ul>
	</div>
</section>
