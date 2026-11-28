// Builds Nota's key listener (electron/native/key-listener.swift), which lets
// dictation run while a key such as fn is held: one universal binary, for
// Apple silicon and Intel Macs, in dist-native/. Part of `npm run build`.
// Off macOS there is nothing to build; without Xcode's command line tools it
// warns and skips (holding a key then falls back to the toggle shortcut), and
// a macOS package refuses to build without it (scripts/after-pack.mjs).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "electron", "native", "key-listener.swift");
const output = path.join(root, "dist-native", "nota-key-listener");
/** Electron 45's oldest macOS. */
const MIN_MACOS = "12.0";
const ARCHS = ["arm64", "x86_64"];

if (process.platform !== "darwin") process.exit(0);

if (existsSync(output) && statSync(output).mtimeMs >= statSync(source).mtimeMs) process.exit(0);

try {
  execFileSync("xcrun", ["--find", "swiftc"], { stdio: "ignore" });
} catch {
  console.warn(
    "No Swift compiler (xcode-select --install): the key listener isn't built, so holding a key won't start dictation.",
  );
  process.exit(0);
}

mkdirSync(path.dirname(output), { recursive: true });
const parts = ARCHS.map((arch) => `${output}-${arch}`);
try {
  for (const [index, arch] of ARCHS.entries()) {
    execFileSync("xcrun", ["swiftc", "-O", "-target", `${arch}-apple-macos${MIN_MACOS}`, "-o", parts[index], source], {
      stdio: "inherit",
    });
  }
  execFileSync("lipo", ["-create", "-output", output, ...parts], { stdio: "inherit" });
} finally {
  for (const part of parts) rmSync(part, { force: true });
}
console.log("Built dist-native/nota-key-listener");
