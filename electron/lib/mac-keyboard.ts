import { execFile } from "node:child_process";
import { shell } from "electron";
import { fnKeyTakenFrom, keyboardSettingsUrl } from "@main/lib/fn-key";

const READ_TIMEOUT_MS = 3000;

function readFnUsage(): Promise<string | null> {
  return new Promise((resolve) => {
    // Exits 1 when the setting was never changed.
    execFile("defaults", ["read", "com.apple.HIToolbox", "AppleFnUsageType"], { timeout: READ_TIMEOUT_MS }, (error, stdout) =>
      resolve(error ? null : stdout),
    );
  });
}

/** macOS: whether letting go of 🌐 fn also does something of the system's. Elsewhere fn never reaches Nota. */
export async function fnKeyTaken(): Promise<boolean> {
  return process.platform === "darwin" && fnKeyTakenFrom(await readFnUsage());
}

/** macOS: opens Keyboard settings, where "Press 🌐 key to" can be set to "Do Nothing". */
export async function openKeyboardSettings(): Promise<void> {
  if (process.platform !== "darwin") return;
  await shell.openExternal(keyboardSettingsUrl(process.getSystemVersion()));
}
