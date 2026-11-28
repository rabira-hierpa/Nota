=== Nota ===
Contributors: rzcodes
Requires at least: 6.2
Tested up to: 7.1
Requires PHP: 7.4
License: MIT
License URI: https://opensource.org/license/mit

The marketing site for Nota, offline Amharic notes you can write or speak.

== Description ==

A bilingual landing page (English and Amharic) for the Nota app, in its green and
gold, in light and dark. Upload it, activate it, and the home page is done. There
are no required plugins.

Change the words, links and pictures under Appearance, Customize, Nota landing
page. Each piece of text has an English and an Amharic field.

Nota is in beta, so the site has no downloads and no links to the source: every
button asks people to sign up as a beta tester. The buttons go to the page that
uses the Nota beta sign-up template, or a page at /beta/, or, with no such page, to
the band after the phones on the home page, which then holds the form. Old
addresses of the release notes page, such as /releases/, lead to the same place.
Sign-ups can be closed under Appearance, Customize, Nota landing page, Beta
sign-up page, Take sign-ups, and the buttons go with them.

Sign-ups are listed under Beta testers in wp-admin, where they can be marked as
having the beta link, downloaded as a CSV, or sent to the trash. Email testers
writes to all of them, to those still waiting for the link, or to the ones ticked
in the list: each gets an email of their own, in the language of the page they
signed up on, after a review and a test sent to you first. A tester who replies to
ask for no more emails is marked with Stop emails and left out from then on. The
Dashboard's Nota beta box shows how many signed up and how many still wait.

The site's email goes out through WordPress, which on many hosts means it may land
in spam or be limited to a few hundred an hour. An SMTP plugin, or SPF and DKIM
records for the site's domain, fixes that.

The Amharic page lives at /?lang=am. The theme writes the title, description,
canonical link, language links, Open Graph tags and JSON-LD itself. If Yoast, Rank
Math, All in One SEO, SEOPress or The SEO Framework is active, the plugin keeps the
title and meta tags, and the theme adds the language links and the description of
the app.

Visits and each new sign-up can be counted with Umami, which sets no cookies: paste
its website ID under Appearance, Customize, Nota landing page, Visits and sign-ups.
Nothing is counted for people logged in to the site.

Elementor keeps working: pages built with it show at full width on this theme, and
none of its files load on the landing page. To go back to a page built earlier, set
Appearance, Customize, Nota landing page, Home page to the page from Settings,
Reading.

== Credits ==

* Plus Jakarta Sans, Copyright 2020 The Plus Jakarta Sans Project Authors. SIL Open
  Font License 1.1 (assets/fonts/OFL-PlusJakartaSans.txt).
* Noto Sans Ethiopic, Copyright 2022 The Noto Project Authors. SIL Open Font License
  1.1 (assets/fonts/OFL-NotoSansEthiopic.txt).
* Phosphor Icons, Copyright 2023 Phosphor Icons. MIT License
  (assets/icons/LICENSE-phosphor.txt).
* The screenshots and clips show the Nota app itself, with sample notes.
