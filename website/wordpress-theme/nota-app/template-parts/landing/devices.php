<?php
/**
 * Landing page: desktop and phone, and exactly what the phone takes today.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;

$nota_signup = nota_beta_url();
?>
<section class="devices" id="devices" aria-labelledby="devices-title">
	<div class="wrap devices__grid">
		<div class="devices__text">
			<?php nota_field( 'devices_title', 'h2', 'section-title', 'devices-title' ); ?>

			<div class="device">
				<span class="icon-badge"><?php echo nota_icon( 'desktop' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- A file shipped with the theme. ?></span>
				<div>
					<?php nota_field( 'desktop_title', 'h3', 'block-title' ); ?>
					<?php nota_field( 'desktop_text', 'p', 'block-text' ); ?>
					<?php nota_field( 'desktop_needs', 'p', 'small-print' ); ?>
				</div>
			</div>

			<div class="device">
				<span class="icon-badge"><?php echo nota_icon( 'device-mobile' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- A file shipped with the theme. ?></span>
				<div>
					<?php nota_field( 'phone_title', 'h3', 'block-title' ); ?>
					<?php nota_field( 'phone_text', 'p', 'block-text' ); ?>
					<?php nota_field( 'phone_status', 'p', 'caveat' ); ?>
					<?php if ( '' !== $nota_signup && '' !== nota_t( 'phone_beta' ) ) : ?>
						<a class="text-link" href="<?php echo esc_url( $nota_signup ); ?>"><?php nota_text( 'phone_beta' ); ?></a>
					<?php endif; ?>
				</div>
			</div>
		</div>

		<div class="phones">
			<figure class="phone phone--back">
				<?php nota_shot( 'phone-home', nota_plain( 'phone_home_alt' ), array( 'sizes' => '(min-width: 900px) 280px, 42vw' ) ); ?>
			</figure>
			<figure class="phone phone--front">
				<?php nota_shot( 'phone-note', nota_plain( 'phone_note_alt' ), array( 'sizes' => '(min-width: 900px) 280px, 42vw' ) ); ?>
			</figure>
		</div>
	</div>
</section>
