<?php
/**
 * Landing page: the release files, from the folder set under Links, and what to
 * do on first launch. The visitor's own system moves to the front (site.js).
 * Emptying its headline hides it.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

if ( '' === trim( nota_t( 'download_title' ) ) ) {
	return;
}

$nota_version   = nota_opt( 'version' );
$nota_downloads = nota_download_total();
?>
<section class="download" id="download" aria-labelledby="download-title">
	<div class="wrap download__grid">
		<div class="download__head">
			<?php nota_field( 'download_title', 'h2', 'section-title', 'download-title' ); ?>
			<?php nota_field( 'download_text', 'p', 'block-text' ); ?>
			<?php if ( '' !== $nota_version && '' !== nota_t( 'download_version' ) ) : ?>
				<p class="download__version"><?php echo esc_html( str_replace( '{version}', $nota_version, nota_t( 'download_version' ) ) ); ?></p>
			<?php endif; ?>
			<?php if ( null !== $nota_downloads && '' !== trim( nota_t( 'download_count' ) ) ) : ?>
				<p class="download__count"><?php echo esc_html( str_replace( '{count}', number_format_i18n( $nota_downloads ), nota_t( 'download_count' ) ) ); ?></p>
			<?php endif; ?>
		</div>

		<div class="download__groups" data-download-groups>
			<?php foreach ( nota_downloads() as $nota_group ) : ?>
				<div class="dl-group" data-os="<?php echo esc_attr( $nota_group['os'] ); ?>">
					<div class="dl-group__os">
						<?php echo nota_icon( $nota_group['icon'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- A file shipped with the theme. ?>
						<h3 class="dl-group__name"><?php echo esc_html( $nota_group['name'] ); ?></h3>
						<span class="dl-group__yours" hidden><?php echo esc_html( nota_ui( 'yours' ) ); ?></span>
					</div>
					<ul class="dl-group__files">
						<?php foreach ( $nota_group['files'] as $nota_file ) : ?>
							<li>
								<a class="dl-file" href="<?php echo esc_url( $nota_file['url'] ); ?>"<?php echo nota_track_download( $nota_file['platform'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Escaped in nota_track_download(). ?>>
									<span class="dl-file__label"><?php nota_text( $nota_file['label'] ); ?></span>
									<span class="dl-file__meta"><?php nota_text( $nota_file['meta'] ); ?></span>
									<?php echo nota_icon( 'download-simple' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- A file shipped with the theme. ?>
								</a>
							</li>
						<?php endforeach; ?>
					</ul>
					<?php if ( '' !== nota_t( $nota_group['note'] ) ) : ?>
						<details class="dl-group__note">
							<summary>
								<?php nota_text( 'dl_first_launch' ); ?>
								<?php echo nota_icon( 'caret-down' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- A file shipped with the theme. ?>
							</summary>
							<p><?php nota_html( $nota_group['note'] ); ?></p>
						</details>
					<?php endif; ?>
				</div>
			<?php endforeach; ?>
		</div>

		<div class="download__foot">
			<?php nota_field( 'download_iphone', 'p', 'small-print' ); ?>
			<?php if ( '' !== trim( nota_t( 'download_sums' ) ) ) : ?>
				<a class="text-link" href="<?php echo esc_url( nota_download_folder() . 'SHA256SUMS.txt' ); ?>"><?php nota_text( 'download_sums' ); ?></a>
			<?php endif; ?>
		</div>
	</div>
</section>
