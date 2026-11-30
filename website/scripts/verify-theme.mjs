#!/usr/bin/env node
/**
 * Installs the theme's zip on a real WordPress and checks the result.
 *
 *   node website/scripts/verify-theme.mjs <output folder> [--php=8.3] [--no-plugins]
 *
 * WordPress runs in WordPress Playground's browser build, embedded in a small local
 * page: PHP as WebAssembly inside this script's own Chrome, with a throwaway profile
 * and a throwaway site. Nothing is installed and nothing reaches a server but the
 * requests for WordPress and the plugins. (The Playground CLI would do too, but it
 * unpacks more than 5 GB.)
 *
 * The site is set up to be hard on the theme: Elementor and LiteSpeed Cache active,
 * and a home page built with Elementor on its Canvas template, with a kit that
 * paints every h1 magenta. The theme goes in through the real Upload Theme form.
 *
 * Umami's real script runs on the page, and what it would send is caught here, so
 * nothing reaches Umami. Mail is caught too, so what testers would get can be read.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const require = createRequire(join(process.cwd(), "package.json"));
const { chromium } = require("playwright");

const out = resolve(process.argv[2] ?? "verify-out");
const php = (process.argv.find((arg) => arg.startsWith("--php=")) ?? "--php=8.3").split("=")[1];
const withPlugins = !process.argv.includes("--no-plugins");
const zip = resolve("website/dist/nota-app-theme.zip");
const axeSource = readFileSync(resolve("node_modules/axe-core/axe.min.js"), "utf8");

mkdirSync(out, { recursive: true });

const results = [];
function check(name, passed, detail = "") {
  results.push({ name, passed, detail });
  console.log(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`);
}
const note = (text) => console.log(`      ${text}`);
const notices = (html) => (html.match(/<b>(Warning|Notice|Deprecated|Fatal error)<\/b>.{0,200}/) || [""])[0];
/* Since 1.5.0 the site points nowhere near the source; since 1.6.0 its downloads come
   only from the release folder on models.nota.et. */
const RELEASES = "https://models.nota.et/releases/";
const FILE = /\.(dmg|exe|msi|apk|ipa|zip|gz|appimage|deb|rpm)(\?|#|$)/i;
const gone = (hrefs) => hrefs.filter((href) => /github\.com|release-notes/i.test(href) || ((/\/releases?\//i.test(href) || FILE.test(href)) && !href.startsWith(RELEASES)));
/* Every button on the landing page that leads to the downloads. */
const SIGNUP = ".site-header__cta, .menu-sheet__panel a.button--primary, .hero a.button--primary, .closing a.button--primary, .devices a.text-link";

/* --- The site ------------------------------------------------------------------ */

const LOG_PHP = `function nota_step($label) { file_put_contents('/wordpress/nota-setup.txt', $label . "\\n", FILE_APPEND); }
register_shutdown_function(function () {
	$error = error_get_last();
	if ($error && in_array($error['type'], array(E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_RECOVERABLE_ERROR), true)) {
		nota_step('FATAL ' . $error['message'] . ' in ' . $error['file'] . ':' . $error['line']);
		exit(0);
	}
});`;

/* One at a time and logged: a plugin that dies on activation should say so. */
const ACTIVATE_PHP = `<?php
${LOG_PHP}
require_once '/wordpress/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/plugin.php';
foreach (array('elementor/elementor.php', 'litespeed-cache/litespeed-cache.php') as $plugin) {
	nota_step('activating ' . $plugin);
	$result = activate_plugin($plugin);
	nota_step(is_wp_error($result) ? 'error ' . $result->get_error_message() : 'active ' . $plugin);
}
`;

/* The page as a visitor sees it, with no password to type: only on this throwaway site. */
const AS_VISITOR_PHP = `<?php
add_filter('determine_current_user', function ($user) { return isset($_GET['as_visitor']) ? 0 : $user; }, 99);
/* A visitor stays one through a redirect, such as the beta form's thank-you. */
add_filter('wp_redirect', function ($location) { return isset($_GET['as_visitor']) && false === strpos($location, 'as_visitor') ? add_query_arg('as_visitor', '1', $location) : $location; });
`;

const SETUP_PHP = `<?php
${LOG_PHP}
nota_step('load');
require_once '/wordpress/wp-load.php';
wp_set_current_user(1);
nota_step('loaded');
update_option('permalink_structure', '/%postname%/');
update_option('blogname', 'Test site');

$old = wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'Coming Soon','post_name'=>'coming-soon','post_content'=>'The old home page.'));
update_post_meta($old, '_elementor_edit_mode', 'builder');
update_post_meta($old, '_elementor_template_type', 'wp-page');
update_post_meta($old, '_wp_page_template', 'elementor_canvas');
update_post_meta($old, '_elementor_data', wp_slash(wp_json_encode(array(array('id'=>'a1b2c3d','elType'=>'container','settings'=>array(),'elements'=>array(array('id'=>'e4f5a6b','elType'=>'widget','widgetType'=>'heading','settings'=>array('title'=>'The old home page, built with Elementor','header_size'=>'h1'),'elements'=>array())))))));
update_option('show_on_front', 'page');
update_option('page_on_front', $old);

nota_step('home page made');
$built = wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'Built with Elementor','post_name'=>'built','post_content'=>''));
update_post_meta($built, '_elementor_edit_mode', 'builder');
update_post_meta($built, '_elementor_template_type', 'wp-page');
update_post_meta($built, '_elementor_data', wp_slash(wp_json_encode(array(array('id'=>'b1b2c3d','elType'=>'container','settings'=>array(),'elements'=>array(array('id'=>'b4f5a6b','elType'=>'widget','widgetType'=>'heading','settings'=>array('title'=>'A page in the builder','header_size'=>'h2'),'elements'=>array())))))));

nota_step('builder page made');
$blog = wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'Blog','post_name'=>'blog'));
update_option('page_for_posts', $blog);
wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'About Nota','post_name'=>'about','post_content'=>'<!-- wp:paragraph --><p>An ordinary page, with <a href="#">a link</a>.</p><!-- /wp:paragraph --><!-- wp:heading --><h2 class="wp-block-heading">A heading</h2><!-- /wp:heading --><!-- wp:list --><ul class="wp-block-list"><li>One</li><li>Two</li></ul><!-- /wp:list -->'));
wp_insert_post(array('post_type'=>'post','post_status'=>'publish','post_title'=>'የመጀመሪያው ጽሑፍ','post_name'=>'first','post_content'=>'<!-- wp:paragraph --><p>ይህ የሙከራ ጽሑፍ ነው። And some English beside it.</p><!-- /wp:paragraph -->'));

nota_step('content made');
if (class_exists('\\\\Elementor\\\\Plugin')) {
	$kit = (int) get_option('elementor_active_kit');
	if (!$kit) {
		$kit = wp_insert_post(array('post_type'=>'elementor_library','post_status'=>'publish','post_title'=>'Kit'));
		update_post_meta($kit, '_elementor_template_type', 'kit');
		update_post_meta($kit, '_elementor_edit_mode', 'builder');
		update_option('elementor_active_kit', $kit);
	}
	update_post_meta($kit, '_elementor_page_settings', array('h1_color'=>'#ff00ff','body_color'=>'#ff00ff'));
	update_option('elementor_experiment-e_font_icon_svg', 'inactive');
}
delete_transient('elementor_activation_redirect');
update_option('elementor_onboarded', true);
nota_step('kit done');
flush_rewrite_rules();
nota_step('finished');
echo 'ok';
`;

/* Plugins and setup run after boot, not as blueprint steps: a failed step would stop
   the whole site, with no message saying why. */
const blueprint = {
  preferredVersions: { php, wp: "latest" },
  features: { networking: true },
  login: true,
  constants: { WP_DEBUG: true, WP_DEBUG_DISPLAY: true, WP_DEBUG_LOG: false },
};

/* --- Driving a page inside Playground's iframes ---------------------------------- */

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(120_000);

let consoleErrors = [];
let requested = [];
let booting = true;
page.on("console", (message) => {
  if (message.type() === "error") {
    consoleErrors.push(message.text());
    if (booting) console.log(`      while starting: ${message.text().slice(0, 1800)}`);
  }
});
page.on("pageerror", (error) => consoleErrors.push(String(error)));
page.on("request", (request) => requested.push(request.url()));

const wpFrame = () => page.frames().find((frame) => frame.url().includes("/scope:"));

async function waitForWp() {
  const deadline = Date.now() + 480_000;
  while (Date.now() < deadline) {
    const frame = wpFrame();
    if (frame) {
      const ready = await frame.evaluate(() => document.readyState === "complete" && !!document.body).catch(() => false);
      if (ready) return frame;
    }
    await page.waitForTimeout(1500);
  }
  throw new Error("WordPress never came up");
}

let scope = "";

async function goto(path) {
  for (let attempt = 1; ; attempt += 1) {
    const frame = await waitForWp();
    try {
      await frame.goto(`${scope}${path}`, { waitUntil: "load", timeout: 180_000 });
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      note(`retrying ${path}: ${error.message.split("\n")[0]}`);
      await page.waitForTimeout(3000);
    }
  }
  await page.waitForTimeout(300);
  return waitForWp();
}

/* Grows the viewport to the page, since a full-page shot stops at the iframe's edge. */
async function shoot(name, width, full = true) {
  await page.setViewportSize({ width, height: 900 });
  const frame = await waitForWp();
  await frame.evaluate(() => window.scrollTo(0, 0));
  if (full) {
    const height = await frame.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height: Math.min(height, 14000) });
  }
  await frame.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? null : new Promise((done) => { image.loading = "eager"; image.onload = image.onerror = done; setTimeout(done, 8000); }))));
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `${name}.png`) });
  await page.setViewportSize({ width, height: 900 });
}

/* One part of a page, cut from a full-page shot (element shots come out blank through
   Playground's nested frames). */
async function shootPart(name, selector, width) {
  await shoot(name, width);
  const frame = await waitForWp();
  const height = await frame.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: Math.min(height, 14000) });
  const box = await frame.evaluate((sel) => {
    const rect = document.querySelector(sel).getBoundingClientRect();
    return { y: rect.top + window.scrollY, height: rect.height };
  }, selector);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `${name}.png`), clip: { x: 0, y: Math.max(0, box.y - 24), width, height: box.height + 48 } });
  await page.setViewportSize({ width, height: 900 });
}

const noOverflow = (frame) => frame.evaluate(() => {
  const limit = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll("body *")]
    .filter((el) => el.getBoundingClientRect().right > limit + 1 && getComputedStyle(el).position !== "fixed" && !el.closest(".frame--bleed,.tile__sidebar,.menu-sheet__panel,.shot-crop--main,.shot-crop--zen,.ticker__track"))
    .slice(0, 4)
    .map((el) => el.tagName + "." + el.className);
  return { scroll: document.documentElement.scrollWidth, limit, wide };
});

async function axe(frame, label) {
  await frame.evaluate(axeSource);
  const violations = await frame.evaluate(async () => {
    /* A browser's own details are left closed: open them so their text is checked too. */
    document.querySelectorAll("details").forEach((el) => { if (!el.closest(".menu-sheet")) el.open = true; });
    const report = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] });
    document.querySelectorAll("details").forEach((el) => { el.open = false; });
    return report.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length}): ${v.nodes[0].target} | ${(v.nodes[0].any[0] || {}).message || v.help}`);
  });
  check(`axe: ${label}`, violations.length === 0, violations.join(" ;; "));
}

/* --- Run --------------------------------------------------------------------------- */

const started = Date.now();
const EMBED = `<!doctype html><meta charset="utf-8"><title>verify</title>
<style>html,body,iframe{display:block;width:100%;height:100%;margin:0;border:0}</style>
<iframe id="wp"></iframe>
<script type="module">
  import { startPlaygroundWeb } from "https://playground.wordpress.net/client/index.js";
  const blueprint = ${JSON.stringify(blueprint).replace(/</g, "\\u003c")};
  try {
    const client = await startPlaygroundWeb({ iframe: document.getElementById("wp"), remoteUrl: "https://playground.wordpress.net/remote.html", blueprint });
    await client.isReady();
    window.notaClient = client;
    window.notaReady = true;
  } catch (error) {
    window.notaBootError = error.message;
  }
</script>`;
/* A big download sometimes breaks off halfway, which says nothing about the theme. */
async function pluginZip(slug) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const upstream = await fetch(`https://downloads.wordpress.org/plugin/${slug}.latest-stable.zip`);
      if (!upstream.ok) throw new Error(`${slug}: ${upstream.status}`);
      return Buffer.from(await upstream.arrayBuffer());
    } catch (error) {
      if (attempt === 3) throw error;
      note(`retrying the ${slug} download: ${error.message}`);
    }
  }
}

const server = createServer(async (request, response) => {
  const plugin = request.url.match(/^\/plugin\/([a-z-]+)\.zip$/);
  if (plugin) {
    try {
      response.writeHead(200, { "Content-Type": "application/zip" }).end(await pluginZip(plugin[1]));
    } catch (error) {
      response.writeHead(502).end(error.message);
    }
    return;
  }
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(EMBED);
}).listen(9412, "127.0.0.1");
await page.goto("http://localhost:9412/");
await page.waitForFunction(() => window.notaReady === true || window.notaBootError, null, { timeout: 180_000 });
const bootError = await page.evaluate(() => window.notaBootError);
if (bootError) throw new Error(`WordPress did not start: ${bootError}`);
booting = false;

async function runPhp(label, code) {
  const result = await page.evaluate(async (source) => {
    try {
      const response = await window.notaClient.run({ code: source });
      return { ok: true, text: response.text };
    } catch (error) {
      return { ok: false, text: `${error.message} ${error.response?.text ?? ""} ${error.response?.errors ?? ""}` };
    }
  }, code);
  check(`setup: ${label}`, result.ok, result.ok ? "" : result.text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").slice(0, 900));
  return result;
}

if (withPlugins) {
  for (const slug of ["elementor", "litespeed-cache"]) {
    const size = await page.evaluate(async (name) => {
      const bytes = new Uint8Array(await (await fetch(`/plugin/${name}.zip`)).arrayBuffer());
      await window.notaClient.writeFile(`/tmp/${name}.zip`, bytes);
      return bytes.length;
    }, slug);
    note(`${slug}: ${Math.round(size / 1048576)} MB`);
    await runPhp(`unpack ${slug}`, `<?php $zip = new ZipArchive(); $zip->open('/tmp/${slug}.zip'); $zip->extractTo('/wordpress/wp-content/plugins/'); $zip->close(); unlink('/tmp/${slug}.zip');`);
  }
  await runPhp("activate the plugins", ACTIVATE_PHP);
}
await page.evaluate(async (source) => {
  await window.notaClient.mkdir("/wordpress/wp-content/mu-plugins");
  await window.notaClient.writeFile("/wordpress/wp-content/mu-plugins/verify-as-visitor.php", source);
}, AS_VISITOR_PHP);
await runPhp("make the test content", SETUP_PHP);

let frame = await waitForWp();
scope = new URL(frame.url()).origin + new URL(frame.url()).pathname.match(/^\/scope:[^/]+/)[0];
note(`WordPress up after ${Math.round((Date.now() - started) / 1000)} s at ${scope}`);

frame = await goto("/nota-setup.txt");
const setupLog = await frame.evaluate(() => document.body.innerText);
note(`setup: ${setupLog.replace(/\n/g, " > ")}`);
check("the test site was set up", /finished/.test(setupLog) && !/FATAL/.test(setupLog), setupLog.slice(-300));

frame = await goto("/wp-admin/about.php");
const versions = await frame.evaluate(() => document.querySelector(".about__header-title, h1")?.textContent?.trim());
note(`WordPress says: ${versions}; PHP ${php}`);

/* The real form: Appearance, Themes, Add Theme, Upload Theme. */
frame = await goto("/wp-admin/theme-install.php");
await frame.locator(".upload-view-toggle").first().click();
await frame.locator("#themezip").setInputFiles(zip);
await frame.locator("#install-theme-submit").click();
await page.waitForTimeout(1500);
frame = await waitForWp();
await frame.locator("text=Theme installed successfully").waitFor({ timeout: 240_000 });
check("the zip installs through Upload Theme", true);
await frame.locator("a.activate, a:has-text('Activate')").first().click();
await page.waitForTimeout(1500);
frame = await waitForWp();
await frame.locator(".notice").first().waitFor();
const notice = await frame.locator(".notice").first().innerText();
check("activates, with the notice about where it went", /landing page is now your home page/.test(notice), notice.slice(0, 80));
await shoot("admin-activated", 1280, false);

/* --- The landing page -------------------------------------------------------------- */

for (const [lang, query] of [["en", "/?as_visitor=1"], ["am", "/?lang=am&as_visitor=1"]]) {
  consoleErrors = [];
  requested = [];
  frame = await goto(query);
  const facts = await frame.evaluate((sel) => ({
    lang: document.documentElement.lang,
    title: document.title,
    h1: document.querySelector("h1")?.textContent,
    h1Color: getComputedStyle(document.querySelector("h1")).color,
    bodyColor: getComputedStyle(document.body).color,
    bodyClass: document.body.className,
    stylesheets: [...document.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.href),
    scripts: [...document.scripts].map((script) => script.src).filter(Boolean),
    description: document.querySelector('meta[name="description"]')?.content,
    canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((link) => link.href),
    alternates: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => `${link.hreflang}=${link.href}`),
    og: Object.fromEntries([...document.querySelectorAll('meta[property^="og:"]')].map((meta) => [meta.getAttribute("property"), meta.content])),
    twitter: document.querySelector('meta[name="twitter:card"]')?.content,
    jsonld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((script) => script.textContent),
    signup: [...document.querySelectorAll(sel)].map((a) => a.getAttribute("href")),
    text: document.body.innerText,
    html: document.documentElement.outerHTML,
    hasFooter: !!document.querySelector(".site-footer"),
    email: document.querySelector(".site-footer__email")?.getAttribute("href"),
    links: [...document.querySelectorAll("a[href]")].map((a) => a.href),
    join: !!document.querySelector("#join, .beta-form"),
    files: [...document.querySelectorAll("#download a.dl-file")].map((a) => a.href),
    sums: document.querySelector("#download .download__foot a")?.href,
    ethiopian: document.querySelector("[data-ethiopian-today]")?.textContent,
    gregorian: document.querySelector("[data-gregorian-today]")?.textContent,
    fonts: [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family),
    ethiopicFontWorks: document.fonts.check('16px "Noto Sans Ethiopic"', "ሀ"),
  }), SIGNUP);

  writeFileSync(join(out, `head-${lang}.html`), facts.html.slice(0, facts.html.indexOf("</head>")));
  check(`${lang}: the landing page replaces the Elementor home page`, facts.h1 && !/old home page/.test(facts.text), facts.h1);
  check(`${lang}: html lang`, facts.lang === lang, facts.lang);
  if (withPlugins) {
    check(`${lang}: the kit's magenta doesn't reach the page`, facts.h1Color !== "rgb(255, 0, 255)" && facts.bodyColor !== "rgb(255, 0, 255)", `h1 ${facts.h1Color}, body ${facts.bodyColor}`);
    check(`${lang}: no Elementor classes on body`, !/elementor/.test(facts.bodyClass), facts.bodyClass);
    check(`${lang}: no Elementor files`, ![...facts.stylesheets, ...facts.scripts].some((url) => /elementor|swiper|font-awesome|eicons|fonts\.googleapis/.test(url)), facts.stylesheets.join(" "));
  }
  check(`${lang}: no PHP notices in the page`, !/(<b>(Warning|Notice|Deprecated|Fatal error)<\/b>)/.test(facts.html), (facts.html.match(/<b>(Warning|Notice|Deprecated|Fatal error)<\/b>.{0,200}/) || [""])[0]);
  check(`${lang}: title`, /Nota/.test(facts.title), facts.title);
  check(`${lang}: description`, !!facts.description && facts.description.length <= (lang === "en" ? 160 : 170), `${facts.description?.length} chars`);
  check(`${lang}: one canonical, for this language`, facts.canonical.length === 1 && (lang === "am") === /lang=am/.test(facts.canonical[0]), facts.canonical.join(" "));
  check(`${lang}: hreflang en, am and x-default`, facts.alternates.length === 3, facts.alternates.join(" "));
  check(`${lang}: Open Graph`, !!facts.og["og:title"] && !!facts.og["og:image"] && facts.og["og:locale"] === (lang === "am" ? "am_ET" : "en_US"), JSON.stringify(facts.og).slice(0, 240));
  check(`${lang}: Twitter card`, facts.twitter === "summary_large_image");

  let graph = [];
  try {
    graph = JSON.parse(facts.jsonld[0])["@graph"];
  } catch (error) {
    note(String(error));
  }
  const app = graph.find((item) => item["@type"] === "SoftwareApplication");
  check(`${lang}: JSON-LD parses, with the application`, !!app && app.offers?.price === "0" && !app.aggregateRating, graph.map((item) => item["@type"]).join(", "));
  check(`${lang}: nothing invented in JSON-LD`, !/aggregateRating|review/i.test(facts.jsonld[0]));
  check(`${lang}: JSON-LD FAQ matches the page`, (graph.find((item) => item["@type"] === "FAQPage")?.mainEntity ?? []).every((q) => facts.text.includes(q.name)));

  check(`${lang}: no em or en dashes in the page`, !/[–—]/.test(facts.text), (facts.text.match(/.{0,30}[–—].{0,30}/) || [""])[0]);
  check(`${lang}: no link to GitHub or release notes, and files only from the release folder`, gone(facts.links).length === 0, gone(facts.links).join(" "));
  check(`${lang}: JSON-LD has the version and points to the downloads, with no GitHub or licence`, app?.softwareVersion === "1.0.0" && /#download$/.test(app?.downloadUrl ?? "") && !/github|license/i.test(facts.jsonld[0] ?? ""), `${app?.softwareVersion} ${app?.downloadUrl}`);
  check(`${lang}: five download buttons, all to the downloads, and no beta band or form`, facts.signup.length === 5 && facts.signup.every((href) => href === "#download") && !facts.join, `${facts.signup.join(" ")} band ${facts.join}`);
  check(`${lang}: eight files, each 1.0.0 in the release folder, and the checksums beside them`, facts.files.length === 8 && facts.files.every((href) => href.startsWith(`${RELEASES}1.0.0/Nota-1.0.0-`)) && facts.sums === `${RELEASES}1.0.0/SHA256SUMS.txt`, facts.files.join(" "));
  const sharing = await frame.evaluate(async () => {
    const url = document.querySelector('meta[property="og:image"]').content;
    const image = new Image();
    image.src = url;
    await image.decode();
    return `${image.naturalWidth}x${image.naturalHeight}`;
  });
  check(`${lang}: the sharing picture loads at its stated size`, sharing === "1200x630", sharing);
  check(`${lang}: no requests to font services`, !requested.some((url) => /fonts\.(googleapis|gstatic)\.com/.test(url)));
  check(`${lang}: Ge'ez font loads`, facts.fonts.includes("Noto Sans Ethiopic") && facts.ethiopicFontWorks, facts.fonts.join(", "));
  check(`${lang}: today in both calendars`, !!facts.ethiopian && !!facts.gregorian, `${facts.ethiopian} / ${facts.gregorian}`);
  note(`mail link ${facts.email}`);

  for (const [width, label] of [[1440, "desktop"], [820, "tablet"], [390, "phone"], [360, "small"]]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(250);
    const overflow = await noOverflow(frame);
    check(`${lang}: no sideways scroll at ${width}`, overflow.scroll <= overflow.limit && overflow.wide.length === 0, `${overflow.scroll}/${overflow.limit} ${overflow.wide.join(", ")}`);
    if (label === "tablet" && lang === "en") await shoot("landing-en-tablet-light", width);
    if (label === "desktop" || label === "phone") {
      for (const scheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(200);
        await shoot(`landing-${lang}-${label}-${scheme}`, width);
        await page.setViewportSize({ width, height: 844 });
        await axe(frame, `${lang} ${label} ${scheme}`);
      }
      await page.emulateMedia({ colorScheme: "light" });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  const realErrors = consoleErrors.filter((text) => !/favicon|service worker|Failed to load resource.*(cors-proxy)/i.test(text));
  check(`${lang}: no console errors`, realErrors.length === 0, realErrors.slice(0, 3).join(" | "));
}

/* --- What the script does ----------------------------------------------------------- */

frame = await goto("/?as_visitor=1");
await page.setViewportSize({ width: 1440, height: 900 });
await frame.locator("[data-theme-toggle]").click();
const toggled = await frame.evaluate(() => ({
  theme: document.documentElement.getAttribute("data-theme"),
  bg: getComputedStyle(document.body).backgroundColor,
  media: document.querySelector("picture.shot-img source").media,
  stored: localStorage.getItem("nota-site-theme"),
}));
check("the theme toggle switches colours and pictures", toggled.theme === "dark" && toggled.bg === "rgb(21, 27, 23)" && toggled.media === "all", JSON.stringify(toggled));
await frame.goto(`${scope}/?lang=am&as_visitor=1`, { waitUntil: "load" });
frame = await waitForWp();
const kept = await frame.evaluate(() => document.documentElement.getAttribute("data-theme"));
check("the chosen theme survives moving to the other language", kept === "dark", String(kept));
await frame.locator("[data-theme-toggle]").click();
await frame.evaluate(() => localStorage.removeItem("nota-site-theme"));

frame = await goto("/");
await frame.locator("[data-clip]").scrollIntoViewIfNeeded();
await page.waitForTimeout(3500);
const clip = await frame.evaluate(() => {
  const figure = document.querySelector("[data-clip]");
  const video = figure.querySelector("video");
  return { playing: figure.classList.contains("is-playing"), paused: video.paused, time: video.currentTime, src: video.currentSrc.split("/").pop(), error: video.error?.message };
});
check("the dictation clip plays when it scrolls into view", clip.playing && !clip.paused && clip.time > 0, JSON.stringify(clip));
await frame.locator("[data-clip-toggle]").click();
const stopped = await frame.evaluate(() => ({ paused: document.querySelector("[data-clip] video").paused, label: document.querySelector("[data-clip-toggle]").getAttribute("aria-label") }));
check("the clip's pause button pauses it", stopped.paused, stopped.label);

const band = await frame.evaluate(() => {
  const ticker = document.querySelector("[data-ticker]");
  const track = ticker?.querySelector(".ticker__track");
  return {
    live: !!ticker?.classList.contains("is-live"),
    moving: !!track && getComputedStyle(track).animationName === "nota-drift" && getComputedStyle(track).animationPlayState === "running",
    hiddenCopy: ticker?.querySelectorAll(".ticker__list[aria-hidden='true']").length,
    anywhere: !!document.querySelector("#anywhere .steps li") && document.querySelectorAll("#anywhere .way").length === 2,
    badge: document.querySelector("#anywhere .badge")?.textContent.trim(),
    navLink: !!document.querySelector(".site-nav a[href$='#anywhere']"),
  };
});
check("the band of phrases moves, with its copy hidden from screen readers", band.live && band.moving && band.hiddenCopy === 1, JSON.stringify(band));
check("the any-app section shows its steps, both ways and its badge, and the menu links to it", band.anywhere && !!band.badge && band.navLink, JSON.stringify(band));
await frame.locator("[data-ticker-toggle]").click();
const bandPaused = await frame.evaluate(() => ({ state: getComputedStyle(document.querySelector(".ticker__track")).animationPlayState, pressed: document.querySelector("[data-ticker-toggle]").getAttribute("aria-pressed") }));
check("the band's button pauses it", bandPaused.state === "paused" && bandPaused.pressed === "true", JSON.stringify(bandPaused));

await page.emulateMedia({ reducedMotion: "reduce" });
frame = await goto("/");
await frame.locator("[data-clip]").scrollIntoViewIfNeeded();
await page.waitForTimeout(1500);
const still = await frame.evaluate(() => ({ playing: document.querySelector("[data-clip]").classList.contains("is-playing"), src: document.querySelector("[data-clip] video").getAttribute("src") }));
check("with reduced motion the clip stays a picture", !still.playing && !still.src, JSON.stringify(still));
const stillBand = await frame.evaluate(() => ({ live: document.querySelector("[data-ticker]").classList.contains("is-live"), button: getComputedStyle(document.querySelector("[data-ticker-toggle]")).display !== "none", animation: getComputedStyle(document.querySelector(".ticker__track")).animationName }));
check("with reduced motion the band of phrases stands still", !stillBand.live && !stillBand.button && stillBand.animation === "none", JSON.stringify(stillBand));
await page.emulateMedia({ reducedMotion: "no-preference" });

await page.setViewportSize({ width: 390, height: 844 });
frame = await goto("/?as_visitor=1");
await frame.locator(".menu-sheet > summary").click();
await page.waitForTimeout(250);
await page.screenshot({ path: join(out, "menu-open-phone.png") });
await frame.locator(".menu-sheet__panel a[href='#privacy']").click();
await page.waitForTimeout(2000);
const menu = await frame.evaluate(() => ({ open: document.querySelector(".menu-sheet").hasAttribute("open"), top: Math.round(document.querySelector("#privacy").getBoundingClientRect().top) }));
check("the phone menu opens, jumps to a section and closes", !menu.open && menu.top < 200, JSON.stringify(menu));
await page.setViewportSize({ width: 1440, height: 900 });

/* --- The Customizer: an edit with no PHP ---------------------------------------------- */

async function customize(values) {
  frame = await goto("/wp-admin/customize.php");
  await frame.waitForFunction(() => window.wp?.customize?.state && window.wp.customize.state("saved"));
  await page.waitForTimeout(2500);
  await frame.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) window.wp.customize(key).set(value);
  }, values);
  await page.waitForTimeout(800);
  await frame.locator("#save").click();
  await frame.waitForFunction(() => window.wp.customize.state("saved").get() === true, null, { timeout: 120_000 });
}

frame = await goto("/wp-admin/customize.php?autofocus[panel]=nota_landing");
await frame.waitForFunction(() => window.wp?.customize?.panel && window.wp.customize.panel("nota_landing"));
await page.waitForTimeout(3000);
const panel = await frame.evaluate(() => ({
  sections: window.wp.customize.panel("nota_landing").sections().map((section) => section.params.title),
  controls: Object.keys(window.wp.customize.settings.controls).filter((key) => key.startsWith("nota_")).length,
}));
check("the Customizer has the panel", panel.sections.length >= 10, `${panel.controls} controls in: ${panel.sections.join(", ")}`);
await page.screenshot({ path: join(out, "customizer.png") });

await customize({ nota_hero_title_en: "An edited headline, with no PHP.", nota_hero_title_am: "የተቀየረ ርዕስ።", nota_hero_secondary_en: "", nota_download_title_en: "" });
frame = await goto("/");
const edited = await frame.evaluate((sel) => ({
  h1: document.querySelector("h1").textContent,
  secondary: !!document.querySelector(".hero .button--quiet"),
  download: !!document.querySelector("#download"),
  signup: document.querySelectorAll(sel).length,
}), SIGNUP);
check("a published English edit shows on the page", edited.h1 === "An edited headline, with no PHP.", edited.h1);
check("emptying a field hides that text", edited.secondary === false);
check("emptying the download headline hides the section, and every download button with it", !edited.download && edited.signup === 0, JSON.stringify(edited));
frame = await goto("/?lang=am");
const editedAm = await frame.evaluate(() => ({ h1: document.querySelector("h1").textContent, cta: document.querySelector(".site-header__cta")?.getAttribute("href") }));
check("a published Amharic edit shows on the Amharic page", editedAm.h1 === "የተቀየረ ርዕስ።", editedAm.h1);
check("the Amharic downloads keep their headline, and their buttons", editedAm.cta === "#download", String(editedAm.cta));

if (withPlugins) {
  /* The leak test above means something only if the kit does colour a page it may reach. */
  frame = await goto("/built/?as_visitor=1");
  const control = await frame.evaluate(() => ({
    body: getComputedStyle(document.body).color,
    classes: document.body.className,
    stylesheets: [...document.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.href),
    chrome: [".site-header .brand__name", ".theme-toggle", ".site-footer .brand__name", ".site-footer__email"].map((selector) => getComputedStyle(document.querySelector(selector)).color),
  }));
  check("control: the kit's magenta does reach an Elementor page", control.body === "rgb(255, 0, 255)", `body ${control.body}; ${control.classes}; ${control.stylesheets.filter((url) => /elementor/.test(url)).map((url) => url.split("/").pop()).join(" ")}`);

  check("an Elementor page keeps the theme's own header and footer colours", !control.chrome.includes("rgb(255, 0, 255)"), control.chrome.join(", "));

  frame = await goto("/coming-soon/?as_visitor=1");
  note(`while the landing page is on, the old page's own address shows: ${await frame.evaluate(() => (document.querySelector(".landing") ? "the landing page" : "the old page"))}`);

  await customize({ nota_front_mode: "page" });
  frame = await goto("/?as_visitor=1");
  const rollback = await frame.evaluate(() => ({ text: document.body.innerText, landing: !!document.querySelector(".landing"), classes: document.body.className, html: document.documentElement.outerHTML }));
  check("rollback: the Customizer brings the old home page back", !rollback.landing && /old home page/.test(rollback.text), rollback.text.slice(0, 80));
  check("rollback: it is Elementor's page again", /elementor-page|elementor-template-canvas/.test(rollback.classes), rollback.classes);
  check("rollback: no PHP notices", !/<b>(Warning|Notice|Deprecated|Fatal error)<\/b>/.test(rollback.html), (rollback.html.match(/<b>(Warning|Notice|Deprecated|Fatal error)<\/b>.{0,200}/) || [""])[0]);
  await shoot("other-old-home-page-desktop", 1280, false);
  await page.setViewportSize({ width: 1440, height: 900 });
  await customize({ nota_front_mode: "landing" });
  frame = await goto("/?as_visitor=1");
  check("rollback: and the landing page comes back after it", await frame.evaluate(() => !!document.querySelector(".landing")));
}

await customize({ nota_hero_title_en: "Amharic notes you can write or speak.", nota_hero_title_am: "የአማርኛ ማስታወሻ፣ በመጻፍም በመናገርም።", nota_hero_secondary_en: "See how it works", nota_download_title_en: "Free, for your computer and your Android phone." });

/* --- Gone with the downloads ------------------------------------------------------------- */

/* The release notes page and 1.4.0's copy of GitHub's releases, as an older site has them. */
await runPhp("make the old release notes pages", `<?php require_once '/wordpress/wp-load.php';
wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'Release notes','post_name'=>'releases','post_content'=>''));
wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'Release notes again','post_name'=>'release-notes','post_content'=>'<!-- wp:shortcode -->[nota_releases]<!-- /wp:shortcode -->'));
$old = wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'What is new','post_name'=>'whats-new','post_content'=>''));
update_post_meta($old, '_wp_page_template', 'page-templates/release-notes.php');
update_option('nota_github_releases', array('releases' => array(), 'error' => ''), false);
wp_schedule_event(time() + 3600, 'hourly', 'nota_github_refresh');
echo 'ok';`);
const landedAt = () => frame.evaluate(() => ({ path: location.pathname, search: location.search, hash: location.hash, files: document.querySelectorAll("#download a.dl-file").length }));
frame = await goto("/releases/?as_visitor=1");
let landed = await landedAt();
check("gone: the old release notes address leads to the downloads", !/releases/.test(landed.path) && /\/$/.test(landed.path) && landed.hash === "#download" && landed.files === 8, JSON.stringify(landed));
const stub = (await runPhp("the old shortcode", `<?php require_once '/wordpress/wp-load.php'; echo do_shortcode('[nota_releases]');`)).text.trim();
check("gone: a page still holding [nota_releases] shows a download button instead", /<a class="button button--primary" href="[^"]*#download">/.test(stub) && !/nota_releases/.test(stub), stub.slice(0, 200));
frame = await goto("/releases/?lang=am&as_visitor=1");
landed = await landedAt();
check("gone: and in Amharic, to the Amharic downloads", /\/$/.test(landed.path) && new URLSearchParams(landed.search).get("lang") === "am" && landed.hash === "#download", JSON.stringify(landed));

frame = await goto("/wp-admin/index.php");
const forgot = JSON.parse((await runPhp("look for 1.4.0's GitHub copy", `<?php require_once '/wordpress/wp-load.php'; echo wp_json_encode(array('option' => get_option('nota_github_releases'), 'job' => wp_next_scheduled('nota_github_refresh')));`)).text);
check("gone: the first admin page forgets the copy of GitHub's releases and its hourly job", forgot.option === false && forgot.job === false, JSON.stringify(forgot));
const firstBox = await frame.evaluate(() => ({ old: !!document.querySelector("#nota_downloads"), box: document.querySelector("#nota_beta")?.innerText ?? "", html: document.documentElement.outerHTML }));
check("dashboard: the Nota beta box, which says nowhere takes sign-ups while there's no beta page", !firstBox.old && /Signed up\s*0/.test(firstBox.box) && /Nowhere to sign up/.test(firstBox.box) && !notices(firstBox.html), firstBox.box.replace(/\s+/g, " ").slice(0, 300));

/* --- Visits ---------------------------------------------------------------------------- */

/* Counting visits and clicks. Umami's real script runs; what it sends is caught here. */
frame = await goto("/wp-admin/customize.php?autofocus[section]=nota_stats");
await frame.waitForFunction(() => window.wp?.customize?.section && window.wp.customize.section("nota_stats"));
await page.waitForTimeout(3000);
const statsControls = await frame.evaluate(() => window.wp.customize.section("nota_stats").controls().map((control) => control.id));
check("customizer: Visits, sign-ups and downloads has its six fields", ["nota_umami_id", "nota_umami_src", "nota_cf_token", "nota_umami_api_key", "nota_count_repo", "nota_show_downloads"].every((id) => statsControls.includes(id)), statsControls.join(", "));
await page.screenshot({ path: join(out, "customizer-visits.png") });

const FAKE_UMAMI = "00000000-0000-4000-8000-000000000000";
const umamiSent = [];
/* The script posts to gateway.umami.is today; any Umami host is caught. */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };
await context.route(/^https:\/\/[a-z-]+\.umami\.is\/api\/send/, async (route) => {
  if (route.request().method() === "OPTIONS") {
    await route.fulfill({ status: 204, headers: CORS });
    return;
  }
  try {
    umamiSent.push(route.request().postDataJSON());
  } catch {
    umamiSent.push({ raw: route.request().postData() });
  }
  await route.fulfill({ status: 200, contentType: "application/json", body: "{}", headers: CORS });
});
await context.route("https://static.cloudflareinsights.com/**", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "/* stand-in */" }));

await customize({ nota_umami_id: `  ${FAKE_UMAMI.toUpperCase()} `, nota_cf_token: "<script defer src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{\"token\": \"0123456789abcdef0123456789abcdef\"}'></script>" });
frame = await goto("/");
const asEditor = await frame.evaluate(() => ({ scripts: document.querySelectorAll("script[data-website-id], script[data-cf-beacon]").length }));
check("analytics: nothing counts the site's own editors", asEditor.scripts === 0, JSON.stringify(asEditor));

frame = await goto("/?as_visitor=1");
const tracking = await frame.evaluate(() => {
  const umami = document.querySelector("script[data-website-id]");
  const cf = document.querySelector("script[data-cf-beacon]");
  return {
    umami: umami && { src: umami.src, id: umami.dataset.websiteId, domains: umami.dataset.domains, dnt: umami.dataset.doNotTrack, defer: umami.defer },
    host: location.hostname,
    cf: cf && cf.getAttribute("data-cf-beacon"),
    events: document.querySelectorAll("[data-umami-event]").length,
    downloads: [...document.querySelectorAll('#download a[data-umami-event="Download"]')].map((a) => a.dataset.umamiEventPlatform),
  };
});
check("analytics: Umami's script, with the ID cleaned up, this site's domains and Do Not Track", !!tracking.umami && tracking.umami.src === "https://cloud.umami.is/script.js" && tracking.umami.id === FAKE_UMAMI && tracking.umami.domains.split(",").includes(tracking.host) && tracking.umami.dnt === "true" && tracking.umami.defer, JSON.stringify(tracking.umami));
check("analytics: Cloudflare's beacon, with the token picked out of a pasted snippet", tracking.cf === '{"token":"0123456789abcdef0123456789abcdef"}', String(tracking.cf));
check("analytics: only the eight download links count as clicks, each with its build", tracking.events === 8 && tracking.downloads.length === 8 && new Set(tracking.downloads).size === 8, tracking.downloads.join(" "));

await frame.waitForFunction(() => !!window.umami, null, { timeout: 30_000 }).catch(() => note("Umami's script did not load"));
for (let i = 0; i < 20 && !umamiSent.some((sent) => sent?.type === "event" && !sent.payload?.name); i += 1) await page.waitForTimeout(500);
check("analytics: Umami sends the page view", umamiSent.some((sent) => sent?.type === "event" && sent.payload?.website === FAKE_UMAMI && !sent.payload?.name), JSON.stringify(umamiSent).slice(0, 300));
note(`Umami was sent: ${umamiSent.map((sent) => sent?.payload?.name ?? "pageview").join(", ")}`);

/* --- The download count ------------------------------------------------------------------ */

/* Umami's and GitHub's APIs are stood in for inside WordPress: each Umami month answers 3
   Downloads (and some sign-ups, which don't count), GitHub one installer downloaded 100
   times, a checksum file and a draft that don't count. */
await page.evaluate(async (source) => {
  await window.notaClient.writeFile("/wordpress/wp-content/mu-plugins/verify-http.php", source);
}, `<?php
add_filter('pre_http_request', function ($pre, $args, $url) {
	$host = wp_parse_url($url, PHP_URL_HOST);
	if ('api.umami.is' !== $host && 'api.github.com' !== $host) {
		return $pre;
	}
	$seen = get_option('verify_http_seen', array());
	$seen[] = array('url' => $url, 'key' => isset($args['headers']['x-umami-api-key']) ? $args['headers']['x-umami-api-key'] : '');
	update_option('verify_http_seen', $seen, false);
	if ('api.umami.is' === $host) {
		if ('umami_401' === get_option('verify_http_mode')) {
			return array('headers' => array(), 'body' => '{"error":"Unauthorized"}', 'response' => array('code' => 401, 'message' => 'Unauthorized'), 'cookies' => array(), 'filename' => null);
		}
		$body = wp_json_encode(array(array('x' => 'Sign up', 'y' => 40), array('x' => 'Download', 'y' => 3)));
	} else {
		$body = wp_json_encode(array(
			array('draft' => false, 'assets' => array(array('name' => 'Nota-1.0.0-mac-arm64.dmg', 'download_count' => 100), array('name' => 'SHA256SUMS.txt', 'download_count' => 50))),
			array('draft' => true, 'assets' => array(array('name' => 'Nota-2.0.0-mac-arm64.dmg', 'download_count' => 1000))),
		));
	}
	return array('headers' => array(), 'body' => $body, 'response' => array('code' => 200, 'message' => 'OK'), 'cookies' => array(), 'filename' => null);
}, 10, 3);
`);

const countLine = async (path) => (await goto(path)).evaluate(() => ({ line: document.querySelector("#download .download__count")?.textContent?.trim() ?? null, html: document.documentElement.outerHTML }));
let counted = await countLine("/?as_visitor=1");
check("count: no download count until it's switched on", counted.line === null, String(counted.line));

const API_KEY = "api_TestKey0123456789";
await customize({ nota_umami_api_key: ` ${API_KEY} `, nota_show_downloads: true });
const refresh = async () => JSON.parse((await runPhp("count the downloads", `<?php require_once '/wordpress/wp-load.php'; delete_option('verify_http_seen'); nota_count_refresh(); $s = nota_count_stored(); echo wp_json_encode(array('total' => $s['total'], 'github' => $s['github'], 'months' => $s['months'], 'error' => $s['error'], 'status' => nota_count_status(), 'seen' => get_option('verify_http_seen', array())));`)).text);
let count = await refresh();
const months = Object.keys(count.months).length;
const umamiCalls = count.seen.filter((call) => call.url.startsWith("https://api.umami.is/v1/websites/00000000-0000-4000-8000-000000000000/metrics?"));
check("count: Umami's Download clicks, month by month from 28 November, plus GitHub's installers", months >= 1 && Object.keys(count.months)[0] === "2026-11" && count.github === 100 && count.total === 100 + 3 * months && count.error === "", JSON.stringify({ total: count.total, github: count.github, months: count.months, error: count.error }));
check("count: Umami is asked for events with the API key, cleaned up", umamiCalls.length === months && umamiCalls.every((call) => call.key === API_KEY && /type=event/.test(call.url) && /startAt=\d+/.test(call.url)), JSON.stringify(count.seen).slice(0, 400));
check("count: the Customizer says where the number came from", count.status.includes(`Now ${(100 + 3 * months).toLocaleString("en-US")} (${3 * months} from nota.et, 100 from GitHub)`), count.status);

counted = await countLine("/?as_visitor=1");
check("count: the download section shows the total", counted.line === `${(100 + 3 * months).toLocaleString("en-US")} downloads so far` && !counted.html.includes(API_KEY), String(counted.line));
counted = await countLine("/?as_visitor=1&lang=am");
check("count: and in Amharic", counted.line === `እስካሁን ${(100 + 3 * months).toLocaleString("en-US")} ጊዜ ወርዷል`, String(counted.line));
await shootPart("landing-download-count", "#download", 1440);

await runPhp("make Umami refuse the key", `<?php require_once '/wordpress/wp-load.php'; update_option('verify_http_mode', 'umami_401');`);
const afterRefusal = await refresh();
check("count: when Umami refuses, the last number stays and the Customizer says why", afterRefusal.total === count.total && afterRefusal.error.includes("Umami: HTTP 401") && afterRefusal.status.includes("check the API key"), afterRefusal.status);
await runPhp("let Umami answer again", `<?php require_once '/wordpress/wp-load.php'; delete_option('verify_http_mode');`);

await customize({ nota_show_downloads: false });
counted = await countLine("/?as_visitor=1");
check("count: switched off, the line goes", counted.line === null, String(counted.line));

/* --- The beta sign-up page ---------------------------------------------------------------- */

/* The page scrolls smoothly, and a click right after a smooth scroll can land where the
   label was a moment before; with motion reduced it scrolls at once. */
await page.emulateMedia({ reducedMotion: "reduce" });

/* Mail is caught here and kept in an option, so the notice to the admin can be read. */
await page.evaluate(async (source) => {
  await window.notaClient.writeFile("/wordpress/wp-content/mu-plugins/verify-mail.php", source);
}, `<?php
add_filter('pre_wp_mail', function ($null, $atts) {
	if (in_array($atts['to'], (array) get_option('verify_mail_fail', array()), true)) {
		return false;
	}
	$mails = get_option('verify_mails', array());
	$mails[] = $atts;
	update_option('verify_mails', $mails, false);
	return true;
}, 10, 2);
`);

const betaRows = async () => JSON.parse((await runPhp("read the sign-ups", `<?php require_once '/wordpress/wp-load.php';
$rows = array();
foreach (get_posts(array('post_type'=>'nota_beta_tester','post_status'=>array('publish','trash'),'posts_per_page'=>-1,'orderby'=>'ID','order'=>'ASC')) as $p) {
	$rows[] = array('id'=>$p->ID,'name'=>$p->post_title,'note'=>$p->post_content,'status'=>$p->post_status,'author'=>(int) $p->post_author,'email'=>get_post_meta($p->ID,'_nota_beta_email',true),'telegram'=>get_post_meta($p->ID,'_nota_beta_telegram',true),'devices'=>get_post_meta($p->ID,'_nota_beta_devices',true),'lang'=>get_post_meta($p->ID,'_nota_beta_lang',true),'sent'=>(int) get_post_meta($p->ID,'_nota_beta_sent',true),'quiet'=>(int) get_post_meta($p->ID,'_nota_beta_no_mail',true));
}
echo wp_json_encode(array('rows'=>$rows,'mails'=>get_option('verify_mails', array())));`)).text);
const forgetLimits = () => runPhp("forget the hourly limit", `<?php require_once '/wordpress/wp-load.php'; global $wpdb;
foreach ($wpdb->get_col("SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE '_transient%nota_beta%'") as $name) { delete_option($name); }
echo 'ok';`);

const betaFacts = (frame) => frame.evaluate(() => ({
  lang: document.documentElement.lang,
  h1: document.querySelector("h1")?.textContent.trim(),
  title: document.title,
  intro: document.querySelector(".beta__intro")?.textContent.trim(),
  steps: document.querySelectorAll(".beta__steps li").length,
  fields: [...document.querySelectorAll(".beta-form [name]")].map((el) => el.name),
  devices: [...document.querySelectorAll(".beta-chip span")].map((el) => el.textContent.trim()),
  trapHidden: (() => {
    const trap = document.querySelector(".beta-form__trap");
    return !!trap && trap.getAttribute("aria-hidden") === "true" && trap.getBoundingClientRect().right <= 0 && trap.querySelector("input").tabIndex === -1;
  })(),
  done: document.querySelector("[data-beta-done] h2")?.textContent.trim(),
  again: document.querySelector(".beta-done__links a")?.getAttribute("href"),
  hash: location.hash,
  closed: document.querySelector(".beta-closed")?.textContent.trim(),
  formError: document.querySelector(".beta-form__errors > p")?.textContent.trim(),
  errors: [...document.querySelectorAll(".beta-form__errors li a")].map((a) => `${a.getAttribute("href")}|${a.textContent.trim()}`),
  errorFocused: !!document.activeElement?.hasAttribute("data-beta-errors"),
  chipsWidth: (() => {
    const hint = document.querySelector("#beta-devices-hint");
    const set = document.querySelector("#beta-devices");
    return hint && set ? Math.round((hint.getBoundingClientRect().width / set.getBoundingClientRect().width) * 100) : 0;
  })(),
  invalidBorder: (() => {
    const email = document.querySelector('#beta-email[aria-invalid="true"]');
    return email ? getComputedStyle(email).borderTopColor : "";
  })(),
  dangerColor: (() => {
    const error = document.querySelector(".field__error");
    return error ? getComputedStyle(error).color : "";
  })(),
  invalid: [...document.querySelectorAll('[aria-invalid="true"]')].map((el) => el.id),
  described: document.querySelector("#beta-email")?.getAttribute("aria-describedby"),
  values: Object.fromEntries([...document.querySelectorAll('.beta-form input[type="text"], .beta-form input[type="email"], .beta-form textarea')].map((el) => [el.name, el.value])),
  checked: [...document.querySelectorAll(".beta-form input:checked")].map((el) => el.value),
  canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((link) => link.href),
  alternates: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => `${link.hreflang}=${link.href}`),
  descriptions: [...document.querySelectorAll('meta[name="description"]')].map((meta) => meta.content),
  ogTitle: document.querySelector('meta[property="og:title"]')?.content,
  ogImage: document.querySelector('meta[property="og:image"]')?.content,
  switchEn: document.querySelector('.lang-switch a[hreflang="en"]')?.href,
  switchAm: document.querySelector('.lang-switch a[hreflang="am"]')?.href,
  colors: [getComputedStyle(document.querySelector("h1") ?? document.body).color, getComputedStyle(document.body).color],
  assets: [...document.querySelectorAll('link[rel="stylesheet"], script[src]')].map((el) => el.href || el.src),
  url: location.href,
  text: document.body.innerText,
  html: document.documentElement.outerHTML,
}));

/* The form posts to its page's own address; the test keeps it a visitor's. */
const asVisitorForm = (frame) => frame.evaluate(() => {
  const form = document.querySelector(".beta-form");
  const url = new URL(form.action);
  url.searchParams.set("as_visitor", "1");
  form.action = url.href;
});
/* Ticks a box by clicking its label, as a person would. The label goes to the middle
   of the screen first, clear of the sticky header: a click that Playground's nested
   frames send elsewhere would leave the box unticked, and the form unsent. */
async function tick(frame, id) {
  const box = frame.locator(`#${id}`);
  for (let i = 0; i < 3 && !(await box.isChecked()); i += 1) {
    await frame.evaluate((one) => document.querySelector(`label[for="${one}"]`).scrollIntoView({ block: "center" }), id);
    await frame.locator(`label[for="${id}"]`).click();
  }
  if (!(await box.isChecked())) throw new Error(`clicking the label didn't tick #${id}`);
}
/* Clicks a form's button as a person would, then makes sure the form went: a click
   that Playground's nested frames send elsewhere submits nothing, so the form is then
   sent the way that button sends it, once. The button goes mid-screen first, clear of
   sticky bars. */
async function clickSubmit(target, locator) {
  await locator.evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    window.__notaSubmitted = false;
    el.form?.addEventListener("submit", () => { window.__notaSubmitted = true; }, { once: true });
  });
  const landed = target.waitForNavigation({ waitUntil: "load", timeout: 120_000 });
  landed.catch(() => {});
  await locator.click({ timeout: 60_000 });
  /* Gone already, or the form went: nothing more to do. */
  /* Only this page's own false means no: a new page has no flag at all. */
  const went = await target.evaluate(() => window.__notaSubmitted !== false).catch(() => true);
  if (!went) {
    note("a click went astray; sending the form as its button would");
    await locator.evaluate((el) => el.form.requestSubmit(el)).catch(() => {});
  }
  await landed;
}
async function submitBeta(frame) {
  try {
    await clickSubmit(frame, frame.locator(".beta-form__submit"));
  } catch (error) {
    const seen = await frame.evaluate(() => {
      const button = document.querySelector(".beta-form__submit");
      const rect = button?.getBoundingClientRect();
      const top = rect && document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { url: location.href, top: top && `${top.tagName}.${top.className}`, invalid: [...document.querySelectorAll(".beta-form :invalid")].map((el) => el.name) };
    }).catch((inner) => ({ gone: String(inner).slice(0, 200) }));
    note(`the sign-up didn't go through: ${JSON.stringify(seen)}`);
    throw error;
  }
  await page.waitForTimeout(300);
  return waitForWp();
}
/* A sign-up sent straight from the page's script, as a robot would. */
const postBeta = (frame, fields, headers = {}) => frame.evaluate(async ([entries, extra]) => {
  const url = new URL(document.querySelector(".beta-form")?.action ?? location.href);
  url.searchParams.set("as_visitor", "1");
  const data = new FormData();
  data.set("nota_beta", "1");
  for (const [key, value] of Object.entries(entries)) {
    for (const one of [].concat(value)) data.append(key, one);
  }
  const response = await fetch(url.href, { method: "POST", body: data, headers: extra });
  const text = await response.text();
  return { url: response.url, cache: response.headers.get("cache-control") ?? "", done: /[?&]thanks=1/.test(response.url), busy: /Too many sign-ups/.test(text), full: /a lot of sign-ups today/.test(text), closed: /taking sign-ups/.test(text), errors: (text.match(/class="field__error"/g) || []).length };
}, [fields, headers]);
const tester = (n, extra = {}) => ({ nota_beta_name: `Tester ${n}`, nota_beta_email: `tester${n}@example.com`, nota_beta_telegram: `tester_${n}`, "nota_beta_devices[]": ["linux"], nota_beta_consent: "1", ...extra });

/* Since 1.6.0 the home page holds no sign-up form: the downloads took the band's place. */
frame = await goto("/?as_visitor=1");
const homeForm = await frame.evaluate(() => !!document.querySelector("#join, .beta-form"));
check("band: with no beta page, the home page has no sign-up form", !homeForm);
umamiSent.length = 0;
await runPhp("forget the band's sign-up", `<?php require_once '/wordpress/wp-load.php';
foreach (get_posts(array('post_type'=>'nota_beta_tester','post_status'=>'any','posts_per_page'=>-1,'fields'=>'ids')) as $id) { wp_delete_post($id, true); }
delete_option('verify_mails');
echo 'ok';`);
await forgetLimits();

await runPhp("make the beta pages", `<?php require_once '/wordpress/wp-load.php';
wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'Beta','post_name'=>'beta','post_content'=>''));
wp_insert_post(array('post_type'=>'page','post_status'=>'publish','post_title'=>'Testers','post_name'=>'testers','post_content'=>'<!-- wp:shortcode -->[nota_beta_signup]<!-- /wp:shortcode -->'));
echo 'ok';`);

/* With a beta page, the landing page still sends its buttons to the downloads; only the
   beta page itself signs people up. */
for (const lang of ["en", "am"]) {
  frame = await goto(lang === "en" ? "/?as_visitor=1" : "/?lang=am&as_visitor=1");
  const facts = await frame.evaluate((sel) => ({ signup: [...document.querySelectorAll(sel)].map((a) => a.getAttribute("href")), band: !!document.querySelector("#join, .beta-form"), links: [...document.querySelectorAll("a[href]")].map((a) => a.href), html: document.documentElement.outerHTML }), SIGNUP);
  check(`band ${lang}: with a beta page, the five buttons still go to the downloads, and there is no band`, facts.signup.length === 5 && facts.signup.every((href) => href === "#download") && !facts.band && !notices(facts.html), facts.signup.join(" "));
  check(`band ${lang}: no link to GitHub or release notes, and files only from the release folder`, gone(facts.links).length === 0, gone(facts.links).join(" "));
  if (lang === "en") {
    await axe(frame, "landing with the downloads");
    await shootPart("landing-download-en", "#download", 1440);
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}
frame = await goto("/whats-new/?as_visitor=1");
landed = await landedAt();
check("gone: an old release notes page leads to the downloads, beta page or not", /\/$/.test(landed.path) && landed.hash === "#download", JSON.stringify(landed));
frame = await goto("/releases/?lang=am&as_visitor=1");
landed = await landedAt();
check("gone: /releases/ in Amharic leads to the Amharic downloads", /\/$/.test(landed.path) && landed.hash === "#download" && new URLSearchParams(landed.search).get("lang") === "am", JSON.stringify(landed));
frame = await goto("/release-notes/?as_visitor=1");
landed = await landedAt();
check("gone: so does /release-notes/", /\/$/.test(landed.path) && landed.hash === "#download", JSON.stringify(landed));
frame = await goto("/beta/?as_visitor=1");
const ownCta = await frame.evaluate(() => document.querySelector(".site-header__cta")?.getAttribute("href"));
check("beta: on the beta page, the header's button goes to its own form", ownCta === "#signup", String(ownCta));
const betaPageLinks = await frame.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href));
check("beta: the beta page has no link to GitHub or a download", gone(betaPageLinks).length === 0, gone(betaPageLinks).join(" "));

for (const [lang, query] of [["en", "/beta/?as_visitor=1"], ["am", "/beta/?lang=am&as_visitor=1"]]) {
  consoleErrors = [];
  frame = await goto(query);
  const facts = await betaFacts(frame);
  check(`beta ${lang}: no PHP notices`, !notices(facts.html), notices(facts.html));
  check(`beta ${lang}: html lang`, facts.lang === lang, facts.lang);
  check(`beta ${lang}: heading, title and sharing title`, facts.h1 === (lang === "am" ? "የNota ሙከራ ቡድንን ይቀላቀሉ" : "Join the Nota beta") && facts.title.startsWith(facts.h1) && facts.ogTitle === `${facts.h1} · Nota` && /og-(en|am)\.png$/.test(facts.ogImage ?? ""), `${facts.h1} / ${facts.title} / ${facts.ogTitle} / ${facts.ogImage}`);
  check(`beta ${lang}: three steps`, facts.steps === 3, String(facts.steps));
  check(`beta ${lang}: the form's fields`, JSON.stringify(facts.fields) === JSON.stringify(["nota_beta", "nota_beta_name", "nota_beta_email", "nota_beta_telegram", "nota_beta_devices[]", "nota_beta_devices[]", "nota_beta_devices[]", "nota_beta_devices[]", "nota_beta_devices[]", "nota_beta_note", "nota_beta_consent", "nota_beta_website"]), facts.fields.join(", "));
  check(`beta ${lang}: the devices in the page's language`, facts.devices.join("|") === (lang === "am" ? "Mac|Windows|Linux|Android ስልክ|iPhone" : "Mac|Windows|Linux|Android phone|iPhone"), facts.devices.join("|"));
  check(`beta ${lang}: the robot trap is out of sight and out of reach`, facts.trapHidden);
  check(`beta ${lang}: the devices' hint spans the group, not a column of it`, facts.chipsWidth >= 90, `${facts.chipsWidth}%`);
  check(`beta ${lang}: one canonical, for this language`, facts.canonical.length === 1 && /\/beta\/(\?lang=am)?$/.test(facts.canonical[0]) && (lang === "am") === /lang=am/.test(facts.canonical[0]), facts.canonical.join(" "));
  check(`beta ${lang}: hreflang en, am and x-default on this page`, facts.alternates.length === 3 && facts.alternates.every((alt) => /\/beta\//.test(alt)), facts.alternates.join(" "));
  check(`beta ${lang}: one description, from the intro`, facts.descriptions.length === 1 && facts.descriptions[0] === facts.intro && facts.intro.length <= 170, `${facts.intro?.length} chars: ${facts.descriptions.join(" | ")}`);
  check(`beta ${lang}: the language switch stays on this page`, /\/beta\/$/.test(facts.switchEn ?? "") && /\/beta\/\?lang=am$/.test(facts.switchAm ?? ""), `${facts.switchEn} ${facts.switchAm}`);
  check(`beta ${lang}: no em or en dashes`, !/[–—]/.test(facts.text), (facts.text.match(/.{0,30}[–—].{0,30}/) || [""])[0]);
  if (withPlugins) {
    check(`beta ${lang}: the kit's magenta and Elementor's files stay off`, !facts.colors.includes("rgb(255, 0, 255)") && !facts.assets.some((url) => /elementor|swiper|font-awesome|eicons|fonts\.googleapis/.test(url)), `${facts.colors.join(", ")} ${facts.assets.filter((url) => /elementor/.test(url)).join(" ")}`);
  }
  for (const [width, label] of [[1440, "desktop"], [820, "tablet"], [390, "phone"], [360, "small"]]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(250);
    const overflow = await noOverflow(frame);
    check(`beta ${lang}: no sideways scroll at ${width}`, overflow.scroll <= overflow.limit && overflow.wide.length === 0, `${overflow.scroll}/${overflow.limit} ${overflow.wide.join(", ")}`);
    if (label === "desktop" || label === "phone") {
      for (const scheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.waitForTimeout(200);
        await shoot(`beta-${lang}-${label}-${scheme}`, width);
        await page.setViewportSize({ width, height: 844 });
        await axe(frame, `beta ${lang} ${label} ${scheme}`);
      }
      await page.emulateMedia({ colorScheme: "light" });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const realErrors = consoleErrors.filter((text) => !/favicon|service worker|Failed to load resource.*(cors-proxy)/i.test(text));
  check(`beta ${lang}: no console errors`, realErrors.length === 0, realErrors.slice(0, 3).join(" | "));
}

/* Mistakes come back on the page, with what was typed kept and the list focused. */
frame = await goto("/beta/?as_visitor=1");
await asVisitorForm(frame);
await frame.evaluate(() => {
  document.querySelector(".beta-form").noValidate = true;
  document.querySelector("#beta-name").value = "Abebe & Co <b>bold</b>";
  document.querySelector("#beta-email").value = "not an address";
  document.querySelector("#beta-telegram").value = "t.me/ab";
  document.querySelector("#beta-note").value = "ለማስታወሻ";
});
frame = await submitBeta(frame);
let beta = await betaFacts(frame);
check("beta: mistakes are listed, each linked to its field", JSON.stringify(beta.errors.map((error) => error.split("|")[0])) === JSON.stringify(["#beta-email", "#beta-telegram", "#beta-devices", "#beta-consent"]), beta.errors.join(" ; "));
check("beta: the answer's address names the list, and the list takes the focus", beta.hash === "#beta-errors" && beta.errorFocused, `${beta.hash} ${beta.errorFocused}`);
check("beta: a wrong field is outlined in red", !!beta.invalidBorder && beta.invalidBorder === beta.dangerColor, `${beta.invalidBorder} / ${beta.dangerColor}`);
check("beta: the wrong fields say so", JSON.stringify(beta.invalid) === JSON.stringify(["beta-email", "beta-telegram", "beta-consent"]) && beta.described === "beta-email-error", `${beta.invalid.join(", ")} / ${beta.described}`);
check("beta: what was typed is kept, without the markup", beta.values.nota_beta_name === "Abebe & Co bold" && beta.values.nota_beta_email === "not an address" && beta.values.nota_beta_telegram === "t.me/ab" && beta.values.nota_beta_note === "ለማስታወሻ", JSON.stringify(beta.values));
check("beta: no PHP notices after a mistake", !notices(beta.html), notices(beta.html));
await axe(frame, "beta with mistakes");
await shootPart("beta-mistakes-phone", "#signup", 390);
await page.setViewportSize({ width: 1440, height: 900 });
check("beta: nothing kept from a form with mistakes", (await betaRows()).rows.length === 0);

/* A sign-up, typed and clicked as a person would. */
frame = await goto("/beta/?as_visitor=1");
await asVisitorForm(frame);
await frame.locator("#beta-name").fill("Abebe Kebede");
await frame.locator("#beta-email").fill("Abebe@Example.com");
await frame.locator("#beta-telegram").fill("https://t.me/abebe_k");
await tick(frame, "beta-device-mac");
await tick(frame, "beta-device-android");
await frame.locator("#beta-note").fill("Lecture notes & meetings, ለማስታወሻ");
await tick(frame, "beta-consent");
const sentBefore = umamiSent.length;
frame = await submitBeta(frame);
beta = await betaFacts(frame);
check("beta: a sign-up lands on the thank-you's #signed-up", beta.done === "You're on the list." && /\/beta\/\?thanks=1.*#signed-up$/.test(beta.url), `${beta.done} ${beta.url}`);
check("beta: the thank-you links back to the form for the next person", /\/beta\/#signup$/.test(beta.again ?? ""), String(beta.again));
await frame.waitForFunction(() => !!window.umami, null, { timeout: 30_000 }).catch(() => note("Umami's script did not load"));
for (let i = 0; i < 20 && !umamiSent.slice(sentBefore).some((sent) => sent?.payload?.name === "Beta sign-up"); i += 1) await page.waitForTimeout(500);
const signupEvent = umamiSent.slice(sentBefore).find((sent) => sent?.payload?.name === "Beta sign-up");
check("beta: Umami counts the sign-up, with its language", signupEvent?.payload?.data?.lang === "en" && signupEvent?.payload?.website === FAKE_UMAMI, JSON.stringify(signupEvent ?? umamiSent.slice(-1)).slice(0, 300));
await frame.evaluate(() => location.reload()).catch(() => {});
await page.waitForTimeout(3000);
frame = await waitForWp();
await page.waitForTimeout(3000);
check("beta: a reloaded thank-you doesn't count again", umamiSent.filter((sent) => sent?.payload?.name === "Beta sign-up").length === 1, umamiSent.map((sent) => sent?.payload?.name ?? "pageview").join(", "));
await shoot("beta-thanks-desktop", 1440, false);
let stored = await betaRows();
let first = stored.rows[0] ?? {};
check("beta: the sign-up is kept, cleaned up", stored.rows.length === 1 && first.name === "Abebe Kebede" && first.email === "abebe@example.com" && first.telegram === "abebe_k" && first.devices === "mac,android" && first.lang === "en" && first.status === "publish" && first.author === 0 && /Lecture notes &(amp;)? meetings, ለማስታወሻ/.test(first.note), JSON.stringify(first));
const mail = stored.mails[0] ?? {};
check("beta: the admin is emailed, with Reply-To the tester", stored.mails.length === 1 && mail.subject === "New Nota beta tester: Abebe Kebede" && /Telegram: @abebe_k \(https:\/\/t\.me\/abebe_k\)/.test(mail.message) && /Devices: Mac, Android phone/.test(mail.message) && /Note: Lecture notes & meetings/.test(mail.message) && JSON.stringify(mail.headers) === JSON.stringify(["Reply-To: abebe@example.com"]), JSON.stringify(mail).slice(0, 400));

/* The same address again changes nothing, and is thanked all the same. */
frame = await goto("/beta/?as_visitor=1");
let sent = await postBeta(frame, { nota_beta_name: "Someone else", nota_beta_email: "ABEBE@example.com", nota_beta_telegram: "@someone_else", "nota_beta_devices[]": ["iphone"], nota_beta_consent: "1" });
stored = await betaRows();
check("beta: an address already on the list keeps its first sign-up", sent.done && stored.rows.length === 1 && stored.rows[0].telegram === "abebe_k" && stored.mails.length === 1, JSON.stringify({ sent, rows: stored.rows.length, telegram: stored.rows[0]?.telegram }));

/* In Amharic, the thank-you stays Amharic. */
frame = await goto("/beta/?lang=am&as_visitor=1");
await asVisitorForm(frame);
await frame.locator("#beta-name").fill("ሰላም ታደሰ");
await frame.locator("#beta-email").fill("selam@example.com");
await frame.locator("#beta-telegram").fill("@selam_t");
await tick(frame, "beta-device-windows");
await tick(frame, "beta-consent");
frame = await submitBeta(frame);
beta = await betaFacts(frame);
stored = await betaRows();
check("beta am: the Amharic thank-you, and the language kept", beta.done === "ተመዝግበዋል።" && /\?lang=am&thanks=1/.test(beta.url) && beta.lang === "am" && stored.rows[1]?.lang === "am" && stored.rows[1]?.name === "ሰላም ታደሰ", `${beta.done} ${beta.url} ${JSON.stringify(stored.rows[1])}`);
const signups = () => umamiSent.filter((sent) => sent?.payload?.name === "Beta sign-up");
for (let i = 0; i < 20 && signups().length < 2; i += 1) await page.waitForTimeout(500);
check("beta am: a second sign-up in the same visit counts too, in Amharic", signups().length === 2 && signups()[1]?.payload?.data?.lang === "am", signups().map((sent) => sent.payload?.data?.lang).join(", "));
await shoot("beta-am-thanks-phone", 390, false);
await page.setViewportSize({ width: 1440, height: 900 });

/* Thanked but not counted: an address already on the list, a robot that fills the
   hidden field, and a thank-you link someone shared. */
for (const [label, website] of [["an address already on the list", ""], ["a robot caught by the hidden field", "https://spam.example"]]) {
  frame = await goto("/beta/?as_visitor=1");
  await asVisitorForm(frame);
  await frame.locator("#beta-name").fill("Again");
  await frame.locator("#beta-email").fill(website ? "robot@example.com" : "selam@example.com");
  await frame.locator("#beta-telegram").fill("@again_t");
  await tick(frame, "beta-device-linux");
  await tick(frame, "beta-consent");
  await frame.evaluate((value) => { document.querySelector("#beta-website").value = value; }, website);
  frame = await submitBeta(frame);
  beta = await betaFacts(frame);
  await page.waitForTimeout(2500);
  check(`beta: ${label} is thanked, not kept and not counted`, beta.done === "You're on the list." && beta.hash === "#signup" && (await betaRows()).rows.length === 2 && signups().length === 2, `${beta.hash} ${(await betaRows()).rows.length} rows, ${signups().length} counted`);
}
frame = await goto("/beta/?thanks=1&as_visitor=1");
await page.waitForTimeout(2500);
check("beta: a shared thank-you link is thanked and not counted", (await betaFacts(frame)).done === "You're on the list." && signups().length === 2, `${signups().length} counted`);

/* The rules for the Telegram field and the email field, and the address ranges. */
frame = await goto("/beta/?as_visitor=1");
sent = await postBeta(frame, tester(0, { nota_beta_telegram: "Abebe Kebede" }));
check("beta: a name typed as the Telegram username is refused, not squashed", !sent.done && sent.errors === 1, JSON.stringify(sent));
const ranges = JSON.parse((await runPhp("address ranges and keys", `<?php require_once '/wordpress/wp-load.php';
$key = function ($remote, $cf = null) { $_SERVER['REMOTE_ADDR'] = $remote; if ($cf === null) { unset($_SERVER['HTTP_CF_CONNECTING_IP']); } else { $_SERVER['HTTP_CF_CONNECTING_IP'] = $cf; } return array(nota_beta_client_ip(), nota_beta_client_key()); };
$cf = $key('162.158.1.1', '1.2.3.4'); $forged = $key('8.8.8.8', '1.2.3.4'); $plain = $key('1.2.3.4');
$v6a = $key('2001:db8:1:2:3:4:5:6'); $v6b = $key('2001:db8:1:2:ffff::1'); $v6c = $key('2001:db8:1:3::1'); $mapped = $key('::ffff:1.2.3.4');
echo wp_json_encode(array(
	'in' => array(nota_beta_in_range('104.16.1.1','104.16.0.0/13'), nota_beta_in_range('104.23.255.255','104.16.0.0/13'), nota_beta_in_range('2a06:98c7::1','2a06:98c0::/29'), nota_beta_in_range('2606:4700:10::1','2606:4700::/32')),
	'out' => array(nota_beta_in_range('104.24.0.1','104.16.0.0/13'), nota_beta_in_range('2a06:98c8::1','2a06:98c0::/29'), nota_beta_in_range('1.2.3.4','2606:4700::/32')),
	'cf' => $cf[0], 'forged' => $forged[0], 'sameKey' => $cf[1] === $plain[1],
	'v6' => array($v6a[1] === $v6b[1], $v6a[1] !== $v6c[1], $mapped[1] === $plain[1]),
));`)).text);
check("beta: Cloudflare's header is believed only from Cloudflare", ranges.in.every(Boolean) && !ranges.out.some(Boolean) && ranges.cf === "1.2.3.4" && ranges.forged === "8.8.8.8" && ranges.sameKey, JSON.stringify(ranges));
check("beta: an IPv6 /64 counts as one address, an IPv4-mapped one as its IPv4", ranges.v6.every(Boolean), JSON.stringify(ranges.v6));

/* Robots: the hidden field, and the hourly limit. */
frame = await goto("/beta/?as_visitor=1");
sent = await postBeta(frame, tester(0, { nota_beta_website: "https://spam.example" }));
check("beta: a filled-in trap is thanked and not kept", sent.done && (await betaRows()).rows.length === 2, JSON.stringify(sent));
sent = await postBeta(frame, tester(0, { nota_beta_consent: "" }));
check("beta: an answer with mistakes is never cached", !sent.done && sent.errors === 1 && /no-store|no-cache/.test(sent.cache), JSON.stringify(sent));
await forgetLimits();
const burst = [];
const names = { 1: { nota_beta_name: "=1+1" }, 2: { nota_beta_name: 'x\\",=1+1,"' } };
for (let n = 1; n <= 7; n += 1) burst.push(await postBeta(frame, tester(n, names[n] ?? {}), { "CF-Connecting-IP": `203.0.113.${n}` }));
check("beta: six sign-ups an hour from one address, then a message, whatever Cloudflare header it forges", burst.slice(0, 6).every((one) => one.done) && burst[6].busy && !burst[6].done, burst.map((one) => (one.done ? "done" : one.busy ? "busy" : "other")).join(", "));
const pastLimit = [];
for (let n = 0; n < 3; n += 1) pastLimit.push(await postBeta(frame, tester(1)));
check("beta: past the limit, an address on the list hears the same as any other", pastLimit.every((one) => one.busy && !one.done), JSON.stringify(pastLimit.map((one) => (one.done ? "done" : one.busy ? "busy" : "other"))));
await forgetLimits();
const repeats = [];
for (let n = 0; n < 8; n += 1) repeats.push(await postBeta(frame, tester(1)));
const counters = (await runPhp("count the limits' counters", `<?php require_once '/wordpress/wp-load.php'; global $wpdb;
echo (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE '_transient_nota_beta_%'");`)).text.trim();
check("beta: an address already on the list is thanked, and uses up no limit", repeats.every((one) => one.done && !one.busy) && counters === "0", `${repeats.filter((one) => one.done).length} thanked, ${counters} counters`);
await forgetLimits();
stored = await betaRows();
check("beta: those six are kept", stored.rows.length === 8, String(stored.rows.length));
check("beta: a backslash in a name is kept as typed", stored.rows.some((row) => row.name === 'x\\",=1+1,"'), stored.rows.map((row) => row.name).join(" | "));
await runPhp("fill the day", `<?php require_once '/wordpress/wp-load.php'; set_transient('nota_beta_day_' . gmdate('Ymd'), 1000, DAY_IN_SECONDS); echo 'ok';`);
sent = await postBeta(frame, tester(30));
check("beta: past a thousand a day, the message says tomorrow, not an hour", sent.full && !sent.busy && !sent.done && (await betaRows()).rows.length === 8, JSON.stringify(sent));
await forgetLimits();

/* The shortcode in another page. */
frame = await goto("/testers/?as_visitor=1");
check("beta: [nota_beta_signup] shows the form in a page", await frame.evaluate(() => !!document.querySelector(".beta-embed .beta-form")));
await asVisitorForm(frame);
await frame.locator("#beta-name").fill("Shortcode Tester");
await frame.locator("#beta-email").fill("shortcode@example.com");
await frame.locator("#beta-telegram").fill("shortcode_t");
await tick(frame, "beta-device-iphone");
await tick(frame, "beta-consent");
frame = await submitBeta(frame);
beta = await betaFacts(frame);
check("beta: and it thanks there too", beta.done === "You're on the list." && /\/testers\/\?thanks=1/.test(beta.url) && (await betaRows()).rows.length === 9, `${beta.done} ${beta.url}`);
const testersLinks = await frame.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href));
check("beta: the page with the shortcode has no link to GitHub or a download", gone(testersLinks).length === 0, gone(testersLinks).join(" "));

/* Closed, the page says so and keeps nothing. */
await customize({ nota_beta_open: false });
frame = await goto("/beta/?as_visitor=1");
beta = await betaFacts(frame);
sent = await postBeta(frame, tester(20));
check("beta: closed, the page says so and keeps nothing", !!beta.closed && beta.fields.length === 0 && sent.closed && !sent.done && (await betaRows()).rows.length === 9, `${beta.closed} / ${JSON.stringify(sent)}`);
frame = await goto("/?as_visitor=1");
const shut = await frame.evaluate((sel) => ({ signup: [...document.querySelectorAll(sel)].map((a) => a.getAttribute("href")), closed: !!document.querySelector("#join .beta-closed"), html: document.documentElement.outerHTML }), SIGNUP);
check("beta: closed, the landing page keeps its download buttons, with no band", shut.signup.length === 5 && shut.signup.every((href) => href === "#download") && !shut.closed && !notices(shut.html), `${shut.signup.join(" ")} closed ${shut.closed}`);
await customize({ nota_beta_open: true, nota_beta_notify: false });
frame = await goto("/beta/?as_visitor=1");
sent = await postBeta(frame, tester(21));
stored = await betaRows();
check("beta: open again, and with the emails off none is sent", sent.done && stored.rows.length === 10 && stored.mails.length === 9, `${stored.rows.length} rows, ${stored.mails.length} mails`);
await forgetLimits();

/* Nobody else can see them. */
const firstId = stored.rows[0].id;
for (const path of [`/?p=${firstId}`, `/?post_type=nota_beta_tester`, "/?s=Kebede"]) {
  frame = await goto(`${path}&as_visitor=1`);
  const text = await frame.evaluate(() => document.body.innerText);
  check(`beta: a visitor finds no sign-up at ${path}`, !/Abebe Kebede|abebe@example\.com/.test(text), text.slice(0, 80).replace(/\s+/g, " "));
}
const caps = JSON.parse((await runPhp("who may see the sign-ups", `<?php require_once '/wordpress/wp-load.php';
$editor = wp_insert_user(array('user_login'=>'verify-editor','user_pass'=>wp_generate_password(24),'role'=>'editor','user_email'=>'editor@example.com'));
$type = get_post_type_object('nota_beta_tester');
echo wp_json_encode(array('editorList'=>user_can($editor, $type->cap->edit_posts), 'adminList'=>user_can(1, $type->cap->edit_posts), 'adminEdit'=>user_can(1, 'edit_post', ${firstId}), 'adminTrash'=>user_can(1, 'delete_post', ${firstId}), 'adminAdd'=>user_can(1, $type->cap->create_posts), 'rest'=>$type->show_in_rest, 'public'=>is_post_type_viewable($type)));`)).text);
check("beta: only administrators see the list, and nobody edits or adds", !caps.editorList && caps.adminList && !caps.adminEdit && caps.adminTrash && !caps.adminAdd && !caps.rest && !caps.public, JSON.stringify(caps));

/* The list in wp-admin. */
frame = await goto("/wp-admin/edit.php?post_type=nota_beta_tester");
const listed = () => frame.evaluate(() => ({
  menu: !!document.querySelector('#adminmenu a[href="edit.php?post_type=nota_beta_tester"]'),
  heads: [...document.querySelectorAll("thead th")].map((th) => (th.querySelector("a > span:first-child") ?? th).textContent.trim()).filter(Boolean),
  rows: document.querySelectorAll("#the-list tr:not(.no-items)").length,
  add: !!document.querySelector(".page-title-action"),
  linkedName: !!document.querySelector("#the-list .row-title[href]"),
  boxes: document.querySelectorAll('#the-list input[name="post[]"]').length,
  abebe: (() => {
    const row = [...document.querySelectorAll("#the-list tr")].find((tr) => tr.textContent.includes("Abebe Kebede"));
    return row && { telegram: row.querySelector(".column-nota_telegram a")?.href, devices: row.querySelector(".column-nota_devices")?.textContent.trim(), lang: row.querySelector(".column-nota_lang")?.textContent.trim(), sent: row.querySelector(".column-nota_sent")?.textContent.trim(), mark: row.querySelector(".nota_sent a")?.href, note: row.querySelector(".column-nota_email .description")?.textContent.trim() };
  })(),
  bulk: [...document.querySelectorAll("#bulk-action-selector-top option")].map((option) => option.value),
  mailMenu: !!document.querySelector('#adminmenu a[href$="page=nota-beta-mail"]'),
  mailButton: document.querySelector('.tablenav.top a[href*="page=nota-beta-mail"]')?.textContent.trim(),
  waiting: document.querySelector(".subsubsub .nota_waiting")?.textContent.trim(),
  csv: document.querySelector('a[href*="action=nota_beta_csv"]')?.href,
  html: document.documentElement.outerHTML,
}));
let admin = await listed();
check("admin: Beta testers is in the menu, with every sign-up", admin.menu && admin.rows === 10, `${admin.menu} ${admin.rows}`);
check("admin: its columns", JSON.stringify(admin.heads.slice(-7)) === JSON.stringify(["Name", "Email", "Telegram", "Devices", "Language", "Link sent", "Signed up"]), admin.heads.join(", "));
check("admin: no Add New, no edit link, but boxes for bulk actions", !admin.add && !admin.linkedName && admin.boxes === 10, JSON.stringify({ add: admin.add, linked: admin.linkedName, boxes: admin.boxes }));
check("admin: a row's Telegram, devices, language and note", admin.abebe?.telegram === "https://t.me/abebe_k" && admin.abebe?.devices === "Mac, Android phone" && admin.abebe?.lang === "English" && /Lecture notes & meetings/.test(admin.abebe?.note ?? ""), JSON.stringify(admin.abebe));
check("admin: bulk actions email, mark the link or trash, and nothing edits", JSON.stringify(admin.bulk) === JSON.stringify(["-1", "nota_beta_email", "nota_beta_sent", "nota_beta_unsent", "trash"]), admin.bulk.join(", "));
check("admin: Email testers in the menu and beside Download CSV", admin.mailMenu && admin.mailButton === "Email testers", `${admin.mailMenu} ${admin.mailButton}`);
check("admin: Waiting for the link counts everyone at first", admin.waiting === "Waiting for the link (10)", String(admin.waiting));
check("admin: no PHP notices in the list", !notices(admin.html), notices(admin.html));
await shoot("admin-beta-testers", 1440, false);
await frame.goto(admin.abebe.mark, { waitUntil: "load" });
frame = await waitForWp();
admin = await listed();
check("admin: Mark link as sent records the day, and the count drops", !!admin.abebe?.sent && admin.abebe.sent !== "—Not yet" && admin.waiting === "Waiting for the link (9)" && (await betaRows()).rows[0].sent > 0, `${admin.abebe?.sent} / ${admin.waiting}`);
frame = await goto("/wp-admin/edit.php?post_type=nota_beta_tester&nota_waiting=1");
check("admin: and the waiting list leaves them out", (await listed()).rows === 9);
frame = await goto("/wp-admin/edit.php?post_type=nota_beta_tester&s=abebe_k");
check("admin: search finds a Telegram username", (await listed()).rows === 1);
frame = await goto("/wp-admin/edit.php?post_type=nota_beta_tester&s=selam%40example.com");
check("admin: and an email address", (await listed()).rows === 1);

const csv = await frame.evaluate(async (href) => {
  const response = await fetch(href);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { type: response.headers.get("content-type"), disposition: response.headers.get("content-disposition"), bom: [...bytes.slice(0, 3)].join(","), text: new TextDecoder().decode(bytes) };
}, admin.csv);
const csvLines = csv.text.trim().split("\n");
check("admin: Download CSV gives everyone, oldest first, readable in Excel", /text\/csv/.test(csv.type ?? "") && /attachment; filename="nota-beta-testers-/.test(csv.disposition ?? "") && csv.bom === "239,187,191" && csvLines.length === 11 && csvLines[0] === '"Signed up",Name,Email,Telegram,"Telegram link",Devices,Language,Note,"Link sent","No emails since"' && /"Abebe Kebede",abebe@example\.com,abebe_k,https:\/\/t\.me\/abebe_k,"Mac, Android phone",English,"Lecture notes & meetings, ለማስታወሻ",\d{4}-/.test(csvLines[1]) && /ሰላም ታደሰ/.test(csvLines[2]), csvLines.slice(0, 3).join(" ;; "));
check("admin: a cell that a spreadsheet would run is defused", csv.text.includes(",'=1+1,"), (csvLines.find((line) => line.includes("=1+1")) ?? "").slice(0, 80));
check("admin: a backslash before a quote can't end a cell early", csv.text.includes(',"x\\"",=1+1,""",'), (csvLines.find((line) => line.includes("x\\")) ?? "").slice(0, 80));
const csvNoNonce = await frame.evaluate(async (href) => (await fetch(href.replace(/_wpnonce=[^&]+/, "_wpnonce=0"))).status, admin.csv);
check("admin: the CSV needs its nonce", csvNoNonce === 403, String(csvNoNonce));

/* The customizer has the switches beside the words. */
frame = await goto("/wp-admin/customize.php?autofocus[section]=nota_copy_beta");
await frame.waitForFunction(() => window.wp?.customize?.section && window.wp.customize.section("nota_copy_beta"));
await page.waitForTimeout(3000);
const betaControls = await frame.evaluate(() => window.wp.customize.section("nota_copy_beta").controls().map((control) => control.id));
check("customizer: Beta sign-up page has its switches and words", betaControls[0] === "nota_beta_open" && betaControls[1] === "nota_beta_notify" && betaControls.includes("nota_beta_title_am") && betaControls.includes("nota_beta_closed_en"), betaControls.slice(0, 6).join(", "));
await page.screenshot({ path: join(out, "customizer-beta.png") });

/* --- Emailing the testers -------------------------------------------------------------------- */

const MAIL = "/wp-admin/edit.php?post_type=nota_beta_tester&page=nota-beta-mail";
/* The sending page carries on by itself after 1.5 s. While this tab's sessionStorage
   holds nota-hold, it waits, so a check can read a batch before the next one starts. */
await context.addInitScript(() => {
  const submit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    try {
      if (this.matches("[data-nota-mail-continue]") && sessionStorage.getItem("nota-hold")) return undefined;
    } catch {
      /* No storage: carry on as the page would. */
    }
    return submit.call(this);
  };
});
const mailsNow = async () => (await betaRows()).mails;
const mailFacts = () => frame.evaluate(() => ({
  heads: [...document.querySelectorAll(".nota-mail h2, .nota-mail h3")].map((el) => el.textContent.trim().replace(/\s+/g, " ")),
  groups: [...document.querySelectorAll('input[name="group"]')].map((el) => `${el.value}${el.checked ? "*" : ""} ${el.parentElement.textContent.trim()}`),
  notices: [...document.querySelectorAll(".nota-mail .notice")].map((el) => el.textContent.trim().replace(/\s+/g, " ")),
  previews: [...document.querySelectorAll(".nota-mail__preview")].map((el) => ({ lang: el.lang, to: el.querySelector("dd")?.textContent.trim(), subject: el.querySelector("dd strong")?.textContent, body: el.querySelector("pre")?.textContent })),
  buttons: [...document.querySelectorAll(".nota-mail button, .nota-mail a.button, .nota-mail input[type=submit]")].map((el) => (el.value || el.textContent).trim()),
  log: [...document.querySelectorAll(".nota-mail table.widefat tbody tr")].map((tr) => [...tr.cells].map((td) => td.textContent.trim().replace(/\s+/g, " ")).join(" | ")),
  values: Object.fromEntries([...document.querySelectorAll(".nota-mail input[type=text], .nota-mail input[type=email], .nota-mail textarea")].map((el) => [el.name, el.value])),
  markSent: !!document.querySelector('.nota-mail input[name="mark_sent"]:checked'),
  auto: !!document.querySelector("[data-nota-mail-continue]"),
  keep: [...document.querySelectorAll('.nota-mail form input[type=hidden][name="ids"]')].map((el) => el.value),
  text: document.querySelector(".nota-mail")?.innerText ?? "",
  html: document.documentElement.outerHTML,
}));
async function pressOn(locator) {
  await clickSubmit(frame, locator);
  await page.waitForTimeout(300);
  frame = await waitForWp();
  return mailFacts();
}
const press = (label) => pressOn(frame.locator(".nota-mail button", { hasText: label }).first());
/* The page goes on by itself, so wait for it to settle on a result. */
async function settle(pattern) {
  for (let i = 0; i < 90; i += 1) {
    frame = await waitForWp();
    const text = await frame.evaluate(() => document.querySelector(".nota-mail")?.innerText ?? "").catch(() => "");
    if (pattern.test(text)) break;
    await page.waitForTimeout(1000);
  }
  return mailFacts();
}
const me = JSON.parse((await runPhp("who am I", `<?php require_once '/wordpress/wp-load.php'; $u = get_userdata(1); echo wp_json_encode(array('email' => $u->user_email, 'name' => $u->display_name));`)).text);

/* One tester asks for no more: the list's row link. */
let people = (await betaRows()).rows.filter((row) => row.status === "publish");
const quietOne = people.find((row) => /^Tester \d+$/.test(row.name));
const rowFacts = (email) => frame.evaluate((address) => {
  const row = [...document.querySelectorAll("#the-list tr")].find((tr) => tr.textContent.includes(address));
  return row && { link: row.querySelector(".nota_quiet a")?.href, label: row.querySelector(".nota_quiet a")?.textContent.trim(), note: [...row.querySelectorAll(".column-nota_email .description")].map((el) => el.textContent.trim()).join(" ") };
}, email);
frame = await goto("/wp-admin/edit.php?post_type=nota_beta_tester");
let quietRow = await rowFacts(quietOne.email);
check("email: each row has Stop emails", quietRow?.label === "Stop emails", JSON.stringify(quietRow));
await frame.goto(quietRow.link, { waitUntil: "load" });
frame = await goto("/wp-admin/edit.php?post_type=nota_beta_tester");
quietRow = await rowFacts(quietOne.email);
people = (await betaRows()).rows.filter((row) => row.status === "publish");
check("email: Stop emails marks the tester, and the row says so", /Asked for no emails, /.test(quietRow?.note ?? "") && quietRow?.label === "Email again" && people.find((row) => row.id === quietOne.id)?.quiet > 0, JSON.stringify(quietRow));

const wanted = people.filter((row) => !row.quiet);
const en = wanted.filter((row) => row.lang !== "am");
const am = wanted.filter((row) => row.lang === "am");
frame = await goto(MAIL);
let mf = await mailFacts();
check("email: the screen, with each group's count and who is left out", !notices(mf.html) && mf.groups[0] === `waiting* Everyone still waiting for the link (${wanted.filter((row) => !row.sent).length})` && mf.groups[1] === `all Everyone on the list (${wanted.length})` && /One tester asked for no more emails, and is left out\./.test(mf.text) && mf.values.reply_to === "rzcodes.biz@gmail.com", `${mf.groups.join(" ; ")} / ${mf.values.reply_to} / ${notices(mf.html)}`);
await shoot("admin-email-compose", 1440);
await page.setViewportSize({ width: 1440, height: 900 });

await frame.locator("#nota-mail-subject-en").fill("Only a subject");
mf = await pressOn(frame.locator("#submit"));
check("email: a subject with no message comes back, with what was typed", mf.notices.some((text) => /English email needs both a subject and a message/.test(text)) && mf.values.subject_en === "Only a subject", mf.notices.join(" | "));
/* Past the browser's own check, as a browser without one would send it. */
await frame.locator("#nota-mail-reply").fill("replies@example");
await frame.evaluate(() => { document.querySelector(".nota-mail form").noValidate = true; });
mf = await pressOn(frame.locator("#submit"));
check("email: a mistyped address for replies comes back as typed, never quietly dropped", mf.notices.some((text) => /^Replies go to needs an email address you read/.test(text)) && mf.values.reply_to === "replies@example", `${mf.values.reply_to} / ${mf.notices.join(" | ")}`);
await frame.locator("#nota-mail-reply").fill("rzcodes.biz@gmail.com");

await frame.locator('input[name="group"][value="all"]').check();
await frame.locator("#nota-mail-subject-en").fill("Hello {name}");
await frame.locator("#nota-mail-body-en").fill("Hi {name},\n\nThe beta is ready: https://example.com/beta\n<b>Not bold</b>\n\nThanks");
await frame.locator("#nota-mail-subject-am").fill("ሰላም {name}");
await frame.locator("#nota-mail-body-am").fill("ሰላም {name}፣\n\nሙከራው ዝግጁ ነው።");
await frame.locator('input[name="mark_sent"]').check();
mf = await pressOn(frame.locator("#submit"));
check("email: the review counts who gets which language", mf.heads[0] === `This goes to ${wanted.length} testers: ${en.length} in English and ${am.length} in Amharic.`, mf.heads[0]);
const [previewEn, previewAm] = mf.previews;
check("email: the English preview, with {name} filled in, markup shown as typed, and the line on stopping them", previewEn?.lang === "en" && previewEn.to === en[0].email && previewEn.subject === `Hello ${en[0].name}` && previewEn.body.startsWith(`Hi ${en[0].name},`) && previewEn.body.includes("<b>Not bold</b>") && /\n\n-- \nYou're getting this because you signed up to test Nota at \S+\. If you'd rather not get these emails, reply to this one and tell us\.$/.test(previewEn.body), JSON.stringify(previewEn).slice(0, 500));
check("email: and the Amharic preview, with the Amharic line", previewAm?.lang === "am" && previewAm.subject === `ሰላም ${am[0].name}` && /ኢሜይሎች ማግኘት ካልፈለጉ/.test(previewAm.body), JSON.stringify(previewAm).slice(0, 300));
check("email: the review's buttons", mf.buttons.includes(`Send to ${wanted.length} testers`) && mf.buttons.includes(`Send a test to me (${me.email})`) && mf.buttons.includes("Back to editing") && !notices(mf.html), mf.buttons.join(" | "));
await shoot("admin-email-review", 1440);
await page.setViewportSize({ width: 1440, height: 900 });

mf = await press("Back to editing");
check("email: Back to editing keeps the whole message", mf.values.subject_en === "Hello {name}" && mf.values.body_am === "ሰላም {name}፣\n\nሙከራው ዝግጁ ነው።" && mf.groups.some((group) => group.startsWith("all*")) && mf.markSent, JSON.stringify(mf.values).slice(0, 300));
frame = await goto(MAIL);
mf = await mailFacts();
check("email: so does leaving the screen and opening it again", mf.values.subject_en === "Hello {name}" && mf.values.reply_to === "rzcodes.biz@gmail.com" && mf.groups.some((group) => group.startsWith("all*")) && mf.markSent, JSON.stringify(mf.values).slice(0, 300));
mf = await pressOn(frame.locator("#submit"));

let before = (await mailsNow()).length;
mf = await press("Send a test to me");
let caught = (await mailsNow()).slice(before);
check("email: a test goes to me alone, in each language, marked [Test]", caught.length === 2 && caught.every((one) => one.to === me.email) && caught.map((one) => one.subject).join("|") === `[Test] Hello ${me.name}|[Test] ሰላም ${me.name}` && mf.notices.some((text) => text.startsWith(`A test went to ${me.email}.`)) && /^This goes to/.test(mf.heads[0] ?? ""), JSON.stringify(caught.map((one) => [one.to, one.subject])) + " " + mf.notices.join(" | "));

before = (await mailsNow()).length;
mf = await press(`Send to ${wanted.length} testers`);
mf = await settle(/Sent to|Stopped/);
caught = (await mailsNow()).slice(before);
let rows = (await betaRows()).rows;
check("email: Send goes to each tester once", caught.length === wanted.length && new Set(caught.map((one) => one.to)).size === wanted.length && wanted.every((row) => caught.some((one) => one.to === row.email)), `${caught.length} of ${wanted.length}`);
check("email: and says how it went", mf.notices.some((text) => text === `Sent to ${wanted.length} of ${wanted.length} testers.`), mf.notices.join(" | "));
check("email: nothing to the tester who asked for none", !caught.some((one) => one.to === quietOne.email));
const toEn = caught.find((one) => one.to === en[0].email);
const toAm = caught.find((one) => one.to === am[0].email);
check("email: each gets their language and name, as plain text, with replies to the site's address", toEn?.subject === `Hello ${en[0].name}` && toEn.message.startsWith(`Hi ${en[0].name},`) && toEn.message.includes("<b>Not bold</b>") && toAm?.subject === `ሰላም ${am[0].name}` && toAm.message.startsWith(`ሰላም ${am[0].name}፣`) && JSON.stringify(toEn.headers) === JSON.stringify(["Content-Type: text/plain; charset=UTF-8", "Reply-To: rzcodes.biz@gmail.com"]), JSON.stringify(toEn).slice(0, 400));
check("email: each one it reached is marked as having the link, and the quiet one isn't", wanted.every((row) => rows.find((one) => one.id === row.id)?.sent > 0) && !rows.find((one) => one.id === quietOne.id)?.sent, "");
check("email: Sent before lists it", mf.log.length === 1 && mf.log[0].includes("Hello {name}") && mf.log[0].includes(`${wanted.length} of ${wanted.length}`), mf.log.join(" ;; "));
await shoot("admin-email-sent", 1440);
await page.setViewportSize({ width: 1440, height: 900 });

/* More than one batch: 25 testers on iPhone, still waiting. */
const extra = JSON.parse((await runPhp("add 25 testers", `<?php require_once '/wordpress/wp-load.php';
$ids = array();
for ($n = 1; $n <= 25; $n++) {
	$id = wp_insert_post(array('post_type'=>'nota_beta_tester','post_status'=>'publish','post_title'=>"Phone tester $n",'post_content'=>''));
	update_post_meta($id, '_nota_beta_email', "phone$n@example.com");
	update_post_meta($id, '_nota_beta_telegram', "phone_$n");
	update_post_meta($id, '_nota_beta_devices', 'iphone');
	update_post_meta($id, '_nota_beta_lang', $n <= 5 ? 'am' : 'en');
	$ids[] = $id;
}
/* After the 25, so the first 25 are still the iPhone ones. */
for ($n = 1; $n <= 2; $n++) {
	$id = wp_insert_post(array('post_type'=>'nota_beta_tester','post_status'=>'publish','post_title'=>"Android tester $n",'post_content'=>''));
	update_post_meta($id, '_nota_beta_email', "android$n@example.com");
	update_post_meta($id, '_nota_beta_devices', 'android');
	update_post_meta($id, '_nota_beta_lang', 'en');
	$ids[] = $id;
}
echo wp_json_encode($ids);`)).text);
mf = await press("Write another email");
await frame.locator('input[name="devices[]"][value="iphone"]').check();
await frame.locator("#nota-mail-subject-en").fill("Batch {name}");
await frame.locator("#nota-mail-body-en").fill("Hi {name}, one of many.");
mf = await pressOn(frame.locator("#submit"));
check("email: a device narrows the group, and the one language written goes to all, Amharic sign-ups too", mf.heads[0] === "This goes to 25 testers: 25 in English.", mf.heads[0]);
before = (await mailsNow()).length;
await frame.evaluate(() => sessionStorage.setItem("nota-hold", "1"));
mf = await press("Send to 25 testers");
check("email: the first batch is 20, and the page goes on by itself", /^Sending: 20 of 25 done/.test(mf.heads[0] ?? "") && mf.auto && (await mailsNow()).length - before === 20, `${mf.heads[0]} auto ${mf.auto}`);
/* Still held while the button is pressed, so the page's own timer can't fire with it. */
mf = await press("Send the next 5");
await frame.evaluate(() => sessionStorage.removeItem("nota-hold"));
mf = await settle(/Sent to|Stopped/);
caught = (await mailsNow()).slice(before);
check("email: by itself it sends the rest, each tester once", mf.notices.some((text) => text === "Sent to 25 of 25 testers.") && caught.length === 25 && new Set(caught.map((one) => one.to)).size === 25 && caught.every((one) => /^phone\d+@example\.com$/.test(one.to)), `${caught.length} sent; ${mf.notices.join(" | ")}`);

/* Paused, one batch a press; a lock held elsewhere; a dead lock; Stop. */
const startJob = (count, stop = false) => runPhp(`start a job of ${count}`, `<?php require_once '/wordpress/wp-load.php';
$job = get_option('nota_beta_mail_job');
$job['queue'] = array_slice(array_map('intval', json_decode('${JSON.stringify(extra)}')), 0, ${count});
$job['total'] = ${count}; $job['sent'] = 0; $job['skipped'] = 0; $job['failed'] = array(); $job['error'] = ''; $job['started'] = time() + ${count};
unset($job['finished'], $job['stopped'], $job['sending']);
update_option('nota_beta_mail_job', $job, false);
${stop ? "update_option('nota_beta_mail_stop', time(), false);" : ""}
echo 'ok';`);
const lockRows = async () => (await runPhp("look for the lock", `<?php require_once '/wordpress/wp-load.php'; global $wpdb; echo (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name = 'nota_beta_mail_lock'");`)).text.trim();

await startJob(25);
/* The two Android testers, ticked in the list while this goes out. */
const ticked = `${extra[25]},${extra[26]}`;
const waits = "The 2 testers you ticked in the list wait for the next email, after this one.";
frame = await goto(`${MAIL}&paused=1&testers=${ticked}`);
mf = await mailFacts();
check("email: paused, the page waits and says what the button sends", mf.heads[0] === "Sending: 0 of 25 done" && mf.buttons.includes("Send the next 20") && mf.buttons.includes("Carry on by itself") && !mf.auto, `${mf.heads[0]} ${mf.buttons.join(" | ")} auto ${mf.auto}`);
check("email: testers ticked in the list meanwhile are kept for the next email", mf.notices.includes(waits) && mf.keep.length === 2 && mf.keep.every((value) => value === ticked), `${mf.notices.join(" | ")} / ${mf.keep.join(" ; ")}`);
before = (await mailsNow()).length;
mf = await press("Send the next 20");
caught = (await mailsNow()).slice(before);
check("email: one press sends one batch of 20, and it stays paused", caught.length === 20 && mf.heads[0] === "Sending: 20 of 25 done" && mf.buttons.includes("Send the next 5") && !mf.auto, `${caught.length} sent; ${mf.heads[0]}`);
check("email: and still keeps the ticked testers", mf.notices.includes(waits) && mf.keep.every((value) => value === ticked) && mf.keep.length === 2, `${mf.notices.join(" | ")} / ${mf.keep.join(" ; ")}`);
await runPhp("hold the lock", `<?php require_once '/wordpress/wp-load.php'; global $wpdb; $wpdb->insert($wpdb->options, array('option_name'=>'nota_beta_mail_lock','option_value'=>(string) time(),'autoload'=>'off')); echo 'ok';`);
before = (await mailsNow()).length;
mf = await press("Send the next 5");
caught = (await mailsNow()).slice(before);
check("email: while another page holds the lock, nothing goes out, and the page says why", caught.length === 0 && mf.notices.some((text) => /Another page is sending this email just now/.test(text)) && mf.heads[0] === "Sending: 20 of 25 done", `${caught.length} sent; ${mf.notices.join(" | ")}`);
await runPhp("leave a dead lock", `<?php require_once '/wordpress/wp-load.php'; global $wpdb; $wpdb->update($wpdb->options, array('option_value'=>(string) (time() - 600)), array('option_name'=>'nota_beta_mail_lock')); echo 'ok';`);
await runPhp("one asks for no emails, one goes to the trash", `<?php require_once '/wordpress/wp-load.php'; update_post_meta(${extra[20]}, '_nota_beta_no_mail', time()); wp_trash_post(${extra[21]}); echo 'ok';`);
before = (await mailsNow()).length;
mf = await press("Send the next 5");
caught = (await mailsNow()).slice(before);
check("email: a lock left by a request that died is taken over, and let go after", caught.length === 3 && (await lockRows()) === "0", `${caught.length} sent; lock ${await lockRows()}`);
check("email: testers trashed or quiet since it was written are left out, and counted", mf.notices.some((text) => text === "Sent to 23 of 25 testers. 2 left out: trashed, or they asked for no emails, while it went out.") && !caught.some((one) => one.to === "phone21@example.com" || one.to === "phone22@example.com"), mf.notices.join(" | "));
check("email: the result still keeps the ticked testers for Write another email", mf.notices.includes(waits) && mf.keep.length >= 1 && mf.keep.every((value) => value === ticked), `${mf.notices.join(" | ")} / ${mf.keep.join(" ; ")}`);

await startJob(3);
frame = await goto(`${MAIL}&paused=1`);
before = (await mailsNow()).length;
mf = await press("Stop sending");
caught = (await mailsNow()).slice(before);
check("email: Stop sending stops before anything more goes out", caught.length === 0 && mf.notices.some((text) => text.startsWith("Stopped. It reached 0 of 3 testers.")) && /\(stopped\)/.test(mf.log[0] ?? ""), `${caught.length} sent; ${mf.notices.join(" | ")}; ${mf.log[0]}`);
await startJob(3, true);
frame = await goto(`${MAIL}&paused=1`);
mf = await mailFacts();
const stopping = /Stopping after the email going out now/.test(mf.text);
before = (await mailsNow()).length;
mf = await press("Send the next 3");
caught = (await mailsNow()).slice(before);
const stopLeft = (await runPhp("look for the stop", `<?php require_once '/wordpress/wp-load.php'; echo wp_json_encode(get_option('nota_beta_mail_stop'));`)).text.trim();
check("email: a Stop pressed while a batch goes out shows, and that batch sends nothing more", stopping && caught.length === 0 && mf.notices.some((text) => text.startsWith("Stopped. It reached 0 of 3 testers.")) && stopLeft === "false", `${stopping} ${caught.length} sent; ${mf.notices.join(" | ")}; stop ${stopLeft}`);

/* Ticked in the list, one fails, and is tried again. */
const pair = (await betaRows()).rows.filter((row) => row.status === "publish" && /^Tester \d+$/.test(row.name) && !row.quiet).slice(0, 2);
await runPhp("make one address fail", `<?php require_once '/wordpress/wp-load.php'; update_option('verify_mail_fail', array('${pair[0].email}'), false); echo 'ok';`);
/* Oldest first, so the pair is on the first page, ahead of the 25. */
frame = await goto("/wp-admin/edit.php?post_type=nota_beta_tester&orderby=date&order=asc");
for (const row of pair) await frame.locator(`#cb-select-${row.id}`).check();
await frame.locator("#bulk-action-selector-top").selectOption("nota_beta_email");
mf = await pressOn(frame.locator("#doaction"));
/* As testers=, which wp-admin leaves in the address bar, where it takes ids= out. */
check("email: Email them opens the screen, which first shows the last send and keeps the ticked ones", /[?&]testers=\d+(%2C|,)\d+/.test(frame.url()) && mf.buttons.includes("Write another email") && mf.notices.includes("The 2 testers you ticked in the list wait for the next email, after this one."), `${frame.url()} / ${mf.notices.join(" | ")}`);
mf = await press("Write another email");
check("email: then the testers ticked in the list are picked", mf.groups.includes("selected* The 2 testers you ticked in the list"), mf.groups.join(" ; "));
await frame.locator("#nota-mail-subject-en").fill("Two of you");
await frame.locator("#nota-mail-body-en").fill("Hi {name}.");
mf = await pressOn(frame.locator("#submit"));
check("email: the review says two", mf.heads[0] === "This goes to 2 testers: 2 in English.", mf.heads[0]);
/* Another tab changes the message before Send is pressed in this one. */
await frame.evaluate(async (ids) => {
  const nonce = document.querySelector('.nota-mail input[name="_wpnonce"]').value;
  const body = new URLSearchParams({ action: "nota_beta_mail", do: "review", _wpnonce: nonce, group: "selected", ids, subject_en: "Two of you", body_en: "Hi {name}, changed in another tab.", reply_to: "rzcodes.biz@gmail.com" });
  await fetch(new URL("admin-post.php", location.href), { method: "POST", body });
}, `${pair[0].id},${pair[1].id}`);
before = (await mailsNow()).length;
mf = await press("Send to 2 testers");
check("email: Send goes out only with the message reviewed: one changed in another tab comes back to review, unsent", (await mailsNow()).length === before && mf.notices.some((text) => /^The message was changed in another tab or window, so nothing was sent\./.test(text)) && mf.heads[0] === "This goes to 2 testers: 2 in English." && /changed in another tab\./.test(mf.previews[0]?.body ?? ""), `${mf.notices.join(" | ")} / ${mf.heads[0]}`);
before = (await mailsNow()).length;
mf = await press("Send to 2 testers");
mf = await settle(/Sent to|Stopped/);
caught = (await mailsNow()).slice(before);
check("email: a failed email is counted and named, and can be tried again", caught.length === 1 && caught[0].to === pair[1].email && mf.notices.some((text) => text.startsWith("Sent to 1 of 2 testers.") && text.includes("1 couldn't be sent.")) && mf.text.includes(`Not sent to: ${pair[0].name}.`) && mf.buttons.includes("Try the one that failed again"), `${caught.length} sent; ${mf.notices.join(" | ")}`);
const logLines = mf.log.length;
await runPhp("let it through", `<?php require_once '/wordpress/wp-load.php'; delete_option('verify_mail_fail'); echo 'ok';`);
mf = await press("Try the one that failed again");
mf = await settle(/Sent to|Stopped/);
caught = (await mailsNow()).slice(before);
check("email: trying again reaches it, and Sent before keeps one line for the message", caught.length === 2 && caught[1].to === pair[0].email && mf.notices.some((text) => text === "Sent to 2 of 2 testers.") && mf.log.length === logLines && /2 of 2/.test(mf.log[0] ?? ""), `${caught.length} sent; ${mf.notices.join(" | ")}; ${mf.log.slice(0, 2).join(" ;; ")}`);

/* The forms need their nonce, and a visitor gets nowhere. */
before = (await mailsNow()).length;
const forged = await frame.evaluate(async () => {
  const post = (url) => fetch(new URL(url, location.href), { method: "POST", body: new URLSearchParams({ action: "nota_beta_mail", do: "done" }) }).then((response) => response.status);
  return { noNonce: await post("admin-post.php"), visitor: await post("admin-post.php?as_visitor=1") };
});
const stillThere = JSON.parse((await runPhp("is the result still there", `<?php require_once '/wordpress/wp-load.php'; echo wp_json_encode((bool) get_option('nota_beta_mail_job'));`)).text);
check("email: a form without its nonce is refused, a visitor gets nowhere, and nothing changes", forged.noNonce === 403 && forged.visitor >= 400 && stillThere === true && (await mailsNow()).length === before, JSON.stringify(forged));
const editorPost = JSON.parse((await runPhp("an editor posts with a good nonce", `<?php require_once '/wordpress/wp-load.php';
require_once get_theme_file_path('inc/beta-mail.php');
wp_set_current_user(get_user_by('login', 'verify-editor')->ID);
$_POST = array('action' => 'nota_beta_mail', 'do' => 'done', '_wpnonce' => wp_create_nonce('nota_beta_mail'));
$_REQUEST = $_POST;
add_filter('wp_die_handler', function () { return function ($message, $title = '', $args = array()) { echo wp_json_encode(array('status' => is_array($args) && isset($args['response']) ? $args['response'] : 0, 'job' => (bool) get_option('nota_beta_mail_job'))); exit; }; });
nota_mail_handle();
echo wp_json_encode(array('status' => 200));`)).text);
check("email: an editor is refused even with a good nonce, and nothing changes", editorPost.status === 403 && editorPost.job === true, JSON.stringify(editorPost));
const twice = JSON.parse((await runPhp("one address signed up twice", `<?php require_once '/wordpress/wp-load.php';
require_once get_theme_file_path('inc/beta-mail.php');
$ids = array();
foreach (array('Twice Old', 'Twice New') as $n => $name) {
	$ids[] = $id = wp_insert_post(array('post_type'=>'nota_beta_tester','post_status'=>'publish','post_title'=>$name,'post_content'=>'','post_date'=>gmdate('Y-m-d H:i:s', time() - 3600 + $n)));
	update_post_meta($id, '_nota_beta_email', 'twice@example.com');
	update_post_meta($id, '_nota_beta_devices', 'linux');
}
$all = array('group' => 'all', 'devices' => array(), 'ids' => array());
$first = nota_mail_recipients($all);
/* The newer one asks, as a sign-up from before 1.5.0 might. */
update_post_meta($ids[1], '_nota_beta_no_mail', time());
$then = nota_mail_recipients($all);
foreach ($ids as $id) { wp_delete_post($id, true); }
echo wp_json_encode(array('old' => in_array($ids[0], $first, true), 'new' => in_array($ids[1], $first, true), 'after' => (bool) array_intersect($ids, $then)));`)).text);
check("email: one address on the list twice gets one email, and asking once stops both", twice.old === true && twice.new === false && twice.after === false, JSON.stringify(twice));

frame = await goto("/wp-admin/index.php");
const box = await frame.evaluate(() => ({ text: document.querySelector("#nota_beta")?.innerText ?? "", email: document.querySelector('#nota_beta a[href*="page=nota-beta-mail"]')?.textContent.trim(), html: document.documentElement.outerHTML }));
const everyone = (await betaRows()).rows.filter((row) => row.status === "publish");
const quietCount = new Set(everyone.filter((row) => row.quiet).map((row) => row.email.toLowerCase())).size;
check("dashboard: the Nota beta box counts sign-ups and the quiet ones, and links to Email testers", box.email === "Email testers" && quietCount === 2 && new RegExp(`Signed up\\s*${everyone.length}\\b`).test(box.text) && new RegExp(`Asked for no emails\\s*${quietCount}\\b`).test(box.text) && !/No page uses|Nowhere to sign up/.test(box.text) && !notices(box.html), box.text.replace(/\s+/g, " ").slice(0, 300));
await shootPart("admin-dashboard-beta", "#nota_beta", 1440);
await page.setViewportSize({ width: 1440, height: 900 });
await runPhp("remove the 25", `<?php require_once '/wordpress/wp-load.php'; foreach (json_decode('${JSON.stringify(extra)}') as $id) { wp_delete_post((int) $id, true); } echo 'ok';`);

/* Out of the trash and back on the list; the marks without a trash. */
const restored = JSON.parse((await runPhp("trash and restore a tester", `<?php require_once '/wordpress/wp-load.php';
wp_set_current_user(1);
$id = ${stored.rows[1].id};
wp_trash_post($id);
$trashed = get_post_status($id);
wp_untrash_post($id);
$plain = nota_beta_bulk_actions(array('edit' => 'Edit', 'delete' => 'Delete permanently'));
$_REQUEST['post_status'] = 'trash';
$trash = nota_beta_bulk_actions(array('untrash' => 'Restore', 'delete' => 'Delete permanently'));
echo wp_json_encode(array('trashed' => $trashed, 'status' => get_post_status($id), 'plain' => array_keys($plain), 'trash' => array_keys($trash)));`)).text);
check("admin: a sign-up restored from the trash is back on the list", restored.trashed === "trash" && restored.status === "publish", JSON.stringify(restored));
check("admin: the marks are there even where the trash is off, and not in the trash", JSON.stringify(restored.plain) === JSON.stringify(["nota_beta_sent", "nota_beta_unsent", "delete"]) && JSON.stringify(restored.trash) === JSON.stringify(["untrash", "delete"]), JSON.stringify(restored));

/* Personal data: Tools, Export and Erase Personal Data find a sign-up by email. */
const privacy = JSON.parse((await runPhp("export and erase a tester", `<?php require_once '/wordpress/wp-load.php';
$exporters = apply_filters('wp_privacy_personal_data_exporters', array());
$erasers = apply_filters('wp_privacy_personal_data_erasers', array());
$export = call_user_func($exporters['nota-beta']['callback'], 'Abebe@Example.com', 1);
$erase = call_user_func($erasers['nota-beta']['callback'], 'abebe@example.com', 1);
$after = call_user_func($exporters['nota-beta']['callback'], 'abebe@example.com', 1);
echo wp_json_encode(array('export'=>$export, 'erase'=>$erase, 'after'=>count($after['data'])));`)).text);
const exported = Object.fromEntries((privacy.export?.data?.[0]?.data ?? []).map((item) => [item.name, item.value]));
check("privacy: the exporter finds a tester by email, with when the link went and the last email", exported.Name === "Abebe Kebede" && exported.Telegram === "@abebe_k" && exported.Note === "Lecture notes & meetings, ለማስታወሻ" && /^\d{4}-/.test(exported["Beta link sent"] ?? "") && /^\d{4}-/.test(exported["Last emailed"] ?? ""), JSON.stringify(exported));
check("privacy: the eraser deletes them", privacy.erase?.items_removed === true && privacy.after === 0 && (await betaRows()).rows.length === 9, JSON.stringify(privacy.erase));

await page.emulateMedia({ reducedMotion: null });
await customize({ nota_umami_id: "", nota_cf_token: "" });
frame = await goto("/?as_visitor=1");
const off = await frame.evaluate(() => ({ scripts: document.querySelectorAll("script[data-website-id], script[data-cf-beacon]").length, tracked: document.querySelectorAll("[data-umami-event]").length }));
check("analytics: emptied fields count nothing and leave no attributes", off.scripts === 0 && off.tracked === 0, JSON.stringify(off));
await context.unrouteAll({ behavior: "ignoreErrors" });

/* --- The rest of the site -------------------------------------------------------------- */

const others = [
  ["/about/", "page", /An ordinary page/],
  ["/blog/", "blog", /የመጀመሪያው ጽሑፍ/],
  ["/first/", "post", /የሙከራ ጽሑፍ/],
  ["/?s=%E1%8C%BD%E1%88%91%E1%8D%8D", "search", /የመጀመሪያው ጽሑፍ/],
  ["/nothing-here/", "404", /not here/],
];
if (withPlugins) others.push(["/built/", "elementor-page", /A page in the builder/]);

for (const [path, name, expected] of others) {
  frame = await goto(`${path}${path.includes("?") ? "&" : "?"}as_visitor=1`);
  const seen = await frame.evaluate(() => ({ text: document.body.innerText, html: document.documentElement.outerHTML, h1: getComputedStyle(document.querySelector("h1") ?? document.body).color, cta: document.querySelector(".site-header__cta")?.getAttribute("href"), links: [...document.querySelectorAll("a[href]")].map((a) => a.href) }));
  check(`${name} renders`, expected.test(seen.text), seen.text.slice(0, 60).replace(/\s+/g, " "));
  check(`${name}: the header's button goes to the home page's downloads, and nothing to GitHub or release notes`, /\/#download$/.test(seen.cta ?? "") && gone(seen.links).length === 0, `${seen.cta} ${gone(seen.links).join(" ")}`);
  check(`${name}: no PHP notices`, !/<b>(Warning|Notice|Deprecated|Fatal error)<\/b>/.test(seen.html), (seen.html.match(/<b>(Warning|Notice|Deprecated|Fatal error)<\/b>.{0,200}/) || [""])[0]);
  await shoot(`other-${name}-desktop`, 1280, false);
  await shoot(`other-${name}-phone`, 390, false);
  await page.setViewportSize({ width: 1440, height: 900 });
}

/* --- The outcome -------------------------------------------------------------------------- */

const failed = results.filter((result) => !result.passed);
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length} of ${results.length} passed, after ${Math.round((Date.now() - started) / 1000)} s`);
for (const failure of failed) console.log(`FAILED  ${failure.name}: ${failure.detail}`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
