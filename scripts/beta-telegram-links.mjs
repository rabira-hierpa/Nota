// Turns the beta testers' CSV (wp-admin, Beta testers, Download CSV) into one local
// page of Telegram links. Each link opens a chat with that tester with the message
// already typed, in the language of the page they signed up on; you press send.
//
//   node scripts/beta-telegram-links.mjs ~/Downloads/nota-beta-testers-2026-11-22.csv \
//     --link https://models.nota.et/beta/<folder>/index.html
//
// It sends nothing and calls no service. The page holds names and usernames, so it is
// written under release/ (git-ignored); never commit it or the CSV, or the link.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;
const REQUIRED_COLUMNS = ["Name", "Telegram", "Devices", "Language", "Link sent", "No emails since"];

/** RFC 4180: quotes are doubled, and a quoted cell may hold commas and line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^﻿/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value !== ""));
}

/** The export puts a ' before a cell that starts like a formula; take it off again. */
const plain = (value) => value.replace(/^'(?=[=+\-@\t\r])/, "").trim();

export function readTesters(csv) {
  const [header, ...rows] = parseCsv(csv);
  const missing = REQUIRED_COLUMNS.filter((name) => !header?.includes(name));
  if (missing.length > 0) throw new Error(`The CSV has no ${missing.join(", ")} column: is it the beta testers export?`);
  const at = (name) => header.indexOf(name);
  return rows.map((cells) => ({
    name: plain(cells[at("Name")] ?? ""),
    username: plain(cells[at("Telegram")] ?? "").replace(/^@/, ""),
    devices: plain(cells[at("Devices")] ?? ""),
    language: plain(cells[at("Language")] ?? "") === "Amharic" ? "am" : "en",
    linkSent: plain(cells[at("Link sent")] ?? ""),
    stopped: plain(cells[at("No emails since")] ?? ""),
  }));
}

/** Why a tester gets no message, or nothing when they do. */
export function skipReason(tester) {
  if (!USERNAME.test(tester.username)) return "no valid Telegram username";
  if (tester.stopped) return `asked for no more messages on ${tester.stopped}`;
  const devices = tester.devices.split(",").map((device) => device.trim()).filter(Boolean);
  if (devices.length > 0 && devices.every((device) => device === "iPhone")) return "iPhone only: no iPhone build yet";
  return "";
}

// The Amharic follows the app's own words (see docs/beta-delivery.md); no native speaker has read it.
const MESSAGES = {
  en: (name, link) =>
    `Hi${name ? ` ${name}` : ""}! The Nota beta you signed up for is ready: ${link}\nPick the file for your device; the page shows how to install it. If anything breaks or confuses you, tell me here. Thank you!`,
  am: (name, link) =>
    `ሰላም${name ? ` ${name}` : ""}! የተመዘገቡበት የNota ቤታ ዝግጁ ነው፦ ${link}\nለመሣሪያዎ የሚሆነውን ፋይል ይምረጡ፤ ገጹ እንዴት እንደሚጫን ያሳያል። የሚበላሽ ወይም የሚያደናግርዎ ነገር ካለ እዚህ ይንገሩኝ። አመሰግናለሁ!`,
};

export const messageFor = (tester, link) => MESSAGES[tester.language](tester.name, link);

/** The documented link that opens a chat with a username and types the text, unsent. */
export const chatLink = (tester, link) =>
  `https://t.me/${encodeURIComponent(tester.username)}?text=${encodeURIComponent(messageFor(tester, link))}`;

const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export function renderPage(testers, link, when) {
  const ready = testers.filter((tester) => !skipReason(tester));
  const skipped = testers.filter((tester) => skipReason(tester));
  const rows = ready
    .map(
      (tester) => `<tr>
  <td><input type="checkbox" data-user="${escapeHtml(tester.username)}" aria-label="Sent to ${escapeHtml(tester.name || tester.username)}"></td>
  <td>${escapeHtml(tester.name) || "<em>no name</em>"}<small>${escapeHtml(tester.devices)}${tester.linkSent ? ` · email link marked sent ${escapeHtml(tester.linkSent)}` : ""}</small></td>
  <td><a href="${escapeHtml(chatLink(tester, link))}" target="_blank" rel="noopener">@${escapeHtml(tester.username)}</a><small>${tester.language === "am" ? "Amharic" : "English"}</small></td>
  <td><button type="button" data-copy="${escapeHtml(messageFor(tester, link))}">Copy text</button></td>
</tr>`,
    )
    .join("\n");
  const skippedRows = skipped
    .map((tester) => `<li>${escapeHtml(tester.name || "(no name)")} ${tester.username ? `@${escapeHtml(tester.username)}` : ""}: ${skipReason(tester)}</li>`)
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Nota beta: Telegram</title>
<style>
  :root { --paper:#fbf9f4; --ink:#1f1d18; --muted:#6a665c; --line:#e2ddd0; --green:#1d6b43; }
  @media (prefers-color-scheme: dark) { :root { --paper:#181713; --ink:#ede9de; --muted:#a39e90; --line:#35322a; --green:#6cc596; } }
  body { margin:0; padding:2rem 1rem; background:var(--paper); color:var(--ink); font:1rem/1.5 system-ui,sans-serif; }
  main { max-width:48rem; margin:0 auto; } h1 { font-size:1.5rem; margin:0 0 .25rem; }
  p, li { color:var(--muted); } table { width:100%; border-collapse:collapse; margin:1rem 0; }
  td { padding:.6rem .4rem; border-bottom:1px solid var(--line); vertical-align:top; }
  small { display:block; color:var(--muted); } a { color:var(--green); font-weight:600; }
  button { font:inherit; padding:.25rem .6rem; } input[type=checkbox] { width:1.25rem; height:1.25rem; }
  tr.done td { opacity:.5; } a:focus-visible, button:focus-visible, input:focus-visible { outline:3px solid var(--green); outline-offset:2px; }
</style></head><body><main>
<h1>Nota beta on Telegram</h1>
<p>${ready.length} to message, made ${escapeHtml(when)}. Each name opens that chat in Telegram with the text typed; press send, then tick the box (kept in this browser). This page holds personal data: don't share or commit it.</p>
<table><tbody>
${rows}
</tbody></table>
${skipped.length > 0 ? `<h2>Left out</h2><ul>\n${skippedRows}\n</ul>` : ""}
<script>
  const key = (user) => "nota-beta-telegram:" + user;
  for (const box of document.querySelectorAll("input[data-user]")) {
    try { box.checked = localStorage.getItem(key(box.dataset.user)) === "1"; } catch { /* no storage: boxes just start empty */ }
    const mark = () => box.closest("tr").classList.toggle("done", box.checked);
    mark();
    box.addEventListener("change", () => {
      mark();
      try { localStorage.setItem(key(box.dataset.user), box.checked ? "1" : "0"); } catch { /* as above */ }
    });
  }
  for (const button of document.querySelectorAll("button[data-copy]")) {
    button.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = "Copied"; }
      catch { button.textContent = "Select and copy by hand"; }
    });
  }
</script></main></body></html>
`;
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { link: { type: "string" }, out: { type: "string", default: "release/beta-telegram.html" } },
  });
  const [csvPath] = positionals;
  if (!csvPath || !values.link?.startsWith("https://")) {
    console.error("Usage: node scripts/beta-telegram-links.mjs <testers.csv> --link https://... [--out release/beta-telegram.html]");
    process.exit(2);
  }
  const testers = readTesters(readFileSync(csvPath, "utf8"));
  const out = path.resolve(values.out);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, renderPage(testers, values.link, new Date().toISOString().slice(0, 16).replace("T", " ")));
  const left = testers.filter((tester) => skipReason(tester));
  console.log(`${testers.length - left.length} of ${testers.length} testers ready; wrote ${out}`);
  for (const tester of left) console.log(`  left out: ${tester.name || "(no name)"}: ${skipReason(tester)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
