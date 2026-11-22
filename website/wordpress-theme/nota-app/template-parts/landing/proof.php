<?php
/**
 * Landing page: why a model made for Amharic matters, with the published numbers.
 *
 * @package Nota
 */

defined( 'ABSPATH' ) || exit;
?>
<section class="proof" aria-labelledby="proof-title">
	<div class="wrap proof__grid">
		<?php nota_field( 'proof_title', 'h2', 'section-title proof__title', 'proof-title' ); ?>
		<dl class="stats">
			<div class="stat stat--good">
				<dt class="stat__number"><?php nota_text( 'proof_good' ); ?></dt>
				<dd class="stat__text"><?php nota_html( 'proof_good_text' ); ?></dd>
			</div>
			<div class="stat">
				<dt class="stat__number"><?php nota_text( 'proof_bad' ); ?></dt>
				<dd class="stat__text"><?php nota_html( 'proof_bad_text' ); ?></dd>
			</div>
		</dl>
		<div class="proof__foot">
			<?php nota_field( 'proof_note', 'p', 'proof__note' ); ?>
		</div>
	</div>
</section>
