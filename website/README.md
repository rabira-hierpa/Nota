# Nota's website

A WordPress theme that markets the app. The upload is one file,
`website/dist/nota-app-theme.zip` (build it with
`bash website/scripts/build-theme-zip.sh`; it stays out of git).

## Install it

1. In wp-admin go to **Appearance, Themes, Add Theme, Upload Theme**, choose
   `nota-app-theme.zip`, then **Install Now** and **Activate**.
2. Open your site. The landing page is now the home page. You don't need to change
   **Settings, Reading**: WordPress prefers this theme's `front-page.php`, and the
   theme also overrules the template Elementor picks for a page it built.
3. If you still see the old page, purge the caches: **LiteSpeed Cache, Toolbox,
   Purge All**, then the CDN in Hostinger's hPanel.
4. Check `/?lang=am`, the Amharic page. The EN and አማ links in the header move
   between the two.

Plugins aren't required. Elementor and LiteSpeed Cache can stay active. The old
"Coming Soon" page isn't touched, but visitors can't reach it while the landing page
is on: it is still the page set in **Settings, Reading**, so its address leads to the
home page. You can still edit it in Elementor.

To go back: **Appearance, Customize, Nota landing page, Home page**, choose *The
page from Settings, Reading*. Or reactivate the old theme.

## Before you promote it

- **Google is blocked on the temporary address.** The `robots.txt` at
  `orchid-wren-246075.hostingersite.com` has `User-agent: Googlebot` and
  `Disallow: /`, so nothing here can be indexed until you connect a real domain, or
  remove that rule. Also check **Settings, Reading, Search engine visibility**, and
  that Hostinger's Coming Soon or maintenance switch is off.
- **Two meta descriptions?** Hostinger's plugin may print its own. After installing,
  view the page source and search for `name="description"`. There should be one.
- **Read the Amharic.** It's a draft that follows the app's own words, and no native
  speaker has reviewed it. Every line can be changed in the Customizer.
- **Downloads, no source.** Theme 1.5.0 took the downloads off for the beta; 1.6.0
  (Nota 1.0) brings them back from `https://models.nota.et/releases/<version>/`,
  set under **Nota landing page, Links** (*Latest version*, *Where the downloads
  are*). The site still links to no source code. Check your own menus
  (**Appearance, Menus**) for links you added there yourself.
- **Download count.** Since 1.7.0, **Visits, sign-ups and downloads** can show
  "1,240 downloads so far" under the download links: nota.et's Download clicks,
  read from Umami Cloud's API (an API key from **Settings, API keys**), plus
  GitHub's release downloads. WP-Cron fetches them hourly, never during a page
  view, and keeps each finished month, so Umami's data retention can't shrink the
  total. Direct links to `models.nota.et` and logged-in visits aren't counted.
  LiteSpeed's copy of the home page is purged when the number changes; Hostinger's
  CDN keeps its own until it expires.
- **Saved words win.** A field you once saved in the Customizer keeps your wording
  when the theme's default changes. If the band of phrases, the desktop text, the
  second question or the closing band still talk about downloads, type the new
  wording into that field (the defaults are in `inc/content.php`). Emptying a field
  hides that text rather than bringing the default back.

## Change the words and links

**Appearance, Customize, Nota landing page.** Each section of the page has a group of
fields, with English and Amharic side by side. In the preview, click አማ to see the
Amharic page. Empty a field to hide that text.

| To change | Go to |
|---|---|
| Any text | The section's group (Top of the page, Speech, Beta band...) |
| The sign-up button's words, everywhere | **Top menu**, Sign-up button |
| The contact email and social links | **Links** |
| A screenshot | **Screenshots**, which replaces it in both languages |
| Search title and description | **Search and sharing** |
| Logo and site icon | **Site Identity** |
| Visit and sign-up counting | **Visits and sign-ups** (below) |
| The beta sign-up page's words, closing it, the email at each sign-up | **Beta sign-up page** (below) |
| Extra menu links, such as a blog | **Menus**, the two *optional* locations |

Why the Customizer, and not blocks: each sentence gets its English and Amharic field
together with a live preview, nobody can break the layout by moving something, and it
keeps out of Elementor's way. Blocks would have meant two pages to keep in step, or a
translation plugin.

## Visits and sign-ups

The theme counts with [Umami](https://umami.is). It sets no cookies and keeps
nothing that identifies a visitor, so the site needs no cookie banner, which fits an
app that promises nothing leaves your device. Its free cloud plan (Hobby: up to
100,000 events a month, one website, six months of history, per umami.is/pricing in
November 2026) also counts custom events, and that is what counts each new beta
sign-up. It doesn't care where nota.et's DNS is.

The others were weighed and set aside:

- **Cloudflare Web Analytics** is free and cookieless too, but it has no custom
  events (its FAQ: "Not yet"), so it can't count sign-ups. The theme still takes its
  token, for visits only, if you want it as well.
- **Google Analytics 4** counts everything, but it sets cookies, so the site would
  need a consent banner, and it sends each visit to Google.

To switch it on:

1. Make a free account at umami.is, choose **Add website**, name it Nota, domain
   `nota.et`.
2. Copy its **Website ID** (Settings, Websites, Edit; it also appears in the
   tracking code as `data-website-id`).
3. In WordPress: **Appearance, Customize, Nota landing page, Visits and sign-ups**.
   Paste it into **Umami website ID**, then **Publish**.
4. Purge the caches (LiteSpeed Cache, Toolbox, Purge All, and the CDN in hPanel), so
   cached pages get the script.
5. Check it: open nota.et in a private window, where you aren't logged in. Umami's
   **Realtime** shows the visit. Nothing is counted while you are logged in to
   WordPress, nor in the Customizer's preview, so your own visits stay out.

The script carries `data-domains`, so a copy of the page served from another address
(the temporary hostingersite.com one) isn't counted, and `data-do-not-track`, so
browsers that ask not to be tracked aren't. The **Nota beta** box on the Dashboard
shows how many signed up, how many still wait for the link, and links to the list and
to **Email testers**.

## Beta sign-up

1. **Pages, Add New Page**, title `Beta`, and publish. The theme turns a page at
   `/beta/`, `/beta-signup/` or `/join-the-beta/` into the sign-up page by itself. For
   another address, pick the template **Nota beta sign-up** in the page's settings.
2. Share `https://nota.et/beta/`, or `https://nota.et/beta/?lang=am` for the Amharic
   page. Both have their own title, description and sharing picture for X and Telegram.

Every sign-up button on the site (the header, the top of the page, the phones, the
beta band and the closing band) goes to that page, in the visitor's language. With no
such page, they go to the beta band on the home page, which then holds the form
itself. When sign-ups are closed, the buttons go. The old `/releases/` and
`/release-notes/` addresses lead to the sign-up too.

The form asks for a name, an email address, a Telegram username (typed as `abebe`,
`@abebe` or a `t.me/abebe` link), the devices they'll test on, an optional note, and
a tick to say you may contact them. A mistake comes back on the same page with what
was typed kept, and the list of mistakes takes the focus; a sign-up goes to
`?thanks=1`, which links back to the form for the next person.

Everyone who signs up is under **Beta testers** in the admin menu, newest first, for
administrators only. Search finds names, emails and usernames. Each row links to the
email and to the Telegram chat; **Mark link as sent** (one row, or ticked rows with
Bulk actions) records when you sent the build, and **Waiting for the link** lists who
hasn't had it. **Stop emails** marks a tester who asked for no more emails, with every
sign-up from the same address.
**Download CSV** gives the whole list for a spreadsheet; it opens in Excel with Ge'ez
names intact. Nobody can add or edit a sign-up by hand, only move it
to the trash, and one restored from the trash goes back on the list. **Tools, Export
Personal Data** and **Erase Personal Data** find sign-ups by email, in the trash too,
and **Settings, Privacy** has a paragraph to add to your policy.

**Appearance, Customize, Nota landing page, Beta sign-up page** has the page's words in
both languages and two switches: **Take sign-ups** (untick to close the form) and
**Email me at each sign-up**, which goes to the address under **Settings, General**,
with Reply-To set to the tester, so replying writes to them. After fifty of those in a
day (UTC) the rest of the day's sign-ups are only in the list, and the fiftieth email
says so. Hostinger sends WordPress's mail; if none arrives, check the spam folder, or
set up an SMTP plugin.

The form suits page caching: it has no nonce for a cached copy to outlive, a sign-up is
posted to its own page, which no cache keeps, and the thank-you is the same for
everyone. One email address signs up once: a second sign-up with it is thanked and
changes nothing, so nobody can rewrite someone else's. A field that people can't see
catches robots, which are thanked and not kept. One address (or IPv6 /64 network) can
sign up six times an hour and the whole site a thousand times a day; an address
already on the list counts against neither. Behind Cloudflare the visitor's address
comes from Cloudflare's header, believed only from Cloudflare's own addresses. No IP
address is stored. With Umami on, each new sign-up counts once as the event **Beta
sign-up**, with the page's language; a robot caught by the hidden field, an address
already on the list, a reload and a shared thank-you link count nothing. The
shortcode `[nota_beta_signup]` puts the form in any page.

### Emailing the testers

**Beta testers, Email testers** (also a button beside Download CSV, and **Email them**
under Bulk actions for ticked rows) writes to them from wp-admin:

1. Pick who gets it: everyone still waiting for the link, everyone, or the ones you
   ticked, and if you like only those testing on certain devices. Testers who asked
   for no emails are always left out, and an address on the list twice gets one
   email.
2. Write the subject and message in English, Amharic or both, as plain text; a link
   works as it is. `{name}` becomes each tester's name. Each tester gets the language
   of the page they signed up on, or the one you wrote. Tick **Mark the link as sent**
   when the email carries the beta link.
3. **Review** shows how many get which language, and each email as a tester will read
   it. **Send a test to me** sends both to your own address first.
4. **Send**. Each tester gets an email of their own, so nobody sees anyone else's
   address, with Reply-To set to **Replies go to** (the site's email by default; it
   must be an address you read, since the last line of each email tells testers to
   reply to it to stop them). It goes out 20 at a time while the page stays open;
   **Pause** sends a batch per click, **Stop sending** stops it, and any that failed
   can be tried again. **Sent before** lists past emails.

The message you're writing is kept for a day while you look elsewhere in wp-admin.
Testers ticked with **Email them** while an email is still going out wait for the
next one. If a page dies in the middle of a batch, the one email it was sending is
listed as failed, since nobody can know whether it arrived; nothing is ever sent
twice by itself.

WordPress sends these through Hostinger's mail, from `wordpress@` your domain under
the site's name. For more than a handful of testers, set up an SMTP plugin (or the
domain's SPF and DKIM records, now that nota.et's DNS is on Cloudflare), or many will
land in spam; and check your plan's hourly sending limit before writing to everyone.

## What's here

```
wordpress-theme/nota-app/    the theme
  inc/content.php            every word on the page, both languages
  inc/customizer.php         the fields, built from that table
  inc/seo.php                title, description, hreflang, Open Graph, JSON-LD
  inc/elementor.php          keeps Elementor's files off the landing page
  inc/beta.php               the beta sign-up page, Beta testers in wp-admin, [nota_beta_signup]
  inc/beta-mail.php          Email testers in wp-admin
  inc/analytics.php          Umami (and Cloudflare) scripts
  inc/dashboard.php          the Dashboard's Nota beta box
  page-templates/            the beta sign-up template
  template-parts/landing/    the page's sections
  template-parts/beta/       the sign-up form and its thank-you
scripts/
  capture-desktop.mjs        the app's screens and clips, with sample notes
  capture-phone.py           the Android app's screens (emulator with -gpu host)
  fake-hohe.mjs              a stand-in for the speech model during capture
  build-assets.mjs           captures to assets/img
  build-social.mjs           sharing pictures and the Themes screen picture
  build-theme-zip.sh         the zip
  preview-theme.mjs          a throwaway WordPress with the zip installed, to look at
  verify-theme.mjs           installs the zip on WordPress and checks it
```

The numbers and claims on the page come from the repository's `README.md` and
`mobile/README.md`. Change them there first.

The screens use sample notes. In the dictation clip the words come from a stand-in
for the model, typed at the pace of real dictation: the app and its cursor behaviour
are real, the recognition in that clip isn't.

Look at the theme before installing it, then open http://localhost:9411. Each reload
starts a fresh site with the newest zip, and nothing you do there is kept:

```bash
node website/scripts/preview-theme.mjs
```

Check a change with:

```bash
node website/scripts/verify-theme.mjs /tmp/nota-verify
```

It needs Google Chrome and a network connection, and it installs nothing: WordPress
runs inside the browser (WordPress Playground). Avoid `@wp-playground/cli` on a small
disk, because it unpacks more than 5 GB.
