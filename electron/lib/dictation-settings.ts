import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_SYSTEM_DICTATION, systemDictationSettingsSchema } from "@shared/schemas/system-dictation";
import type { SystemDictationSettings } from "@shared/types/system-dictation";

/** Holds the dictation shortcut with the system; false when another app has it. */
export type UseShortcut = (accelerator: string | null) => boolean;

function shortcutOf(settings: SystemDictationSettings): string | null {
  return settings.enabled ? settings.accelerator : null;
}

/**
 * The settings of dictation into other apps, in a file of their own: main
 * needs them at launch to register the shortcut, before any window exists.
 * A missing or damaged file means the defaults.
 */
export class DictationSettings {
  private current: SystemDictationSettings = DEFAULT_SYSTEM_DICTATION;

  constructor(
    private readonly file: string,
    private readonly useShortcut: UseShortcut,
    private readonly onChange: (settings: SystemDictationSettings) => void,
  ) {}

  get(): SystemDictationSettings {
    return this.current;
  }

  /** Reads the saved settings and registers their shortcut. */
  async load(): Promise<void> {
    this.current = await this.read();
    if (!this.useShortcut(shortcutOf(this.current))) {
      console.warn("[dictation] another app holds the dictation shortcut; pick another in Settings");
    }
    this.onChange(this.current);
  }

  /** Saves new settings; false, changing nothing, when another app holds the new shortcut. */
  async update(next: SystemDictationSettings): Promise<boolean> {
    if (!this.useShortcut(shortcutOf(next))) return false;
    await this.write(next);
    this.current = next;
    this.onChange(next);
    return true;
  }

  private async read(): Promise<SystemDictationSettings> {
    try {
      const parsed = systemDictationSettingsSchema.safeParse(JSON.parse(await readFile(this.file, "utf8")));
      return parsed.success ? parsed.data : DEFAULT_SYSTEM_DICTATION;
    } catch {
      return DEFAULT_SYSTEM_DICTATION;
    }
  }

  /** Write-then-rename, so a crash mid-write never leaves a torn file. */
  private async write(settings: SystemDictationSettings): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    await writeFile(temp, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
    await rename(temp, this.file);
  }
}
