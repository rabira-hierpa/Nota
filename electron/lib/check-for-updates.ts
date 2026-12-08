import { z } from "zod";
import { compareVersions } from "@main/lib/compare-versions";
import { UPDATE_ERRORS } from "@shared/messages";
import type { UpdateCheck } from "@shared/types/about";
import type { Result } from "@shared/types/result";

const LATEST_RELEASE_URL = "https://api.github.com/repos/rabira-hierpa/Nota/releases/latest";
const CHECK_TIMEOUT_MS = 10_000;
const MAX_VERSION_LENGTH = 64;

const releaseSchema = z.object({ tag_name: z.string().max(MAX_VERSION_LENGTH) });

/** Asks GitHub for the latest release and compares it with the running version. */
export async function checkForUpdates(
  currentVersion: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Result<UpdateCheck>> {
  try {
    const response = await fetchImpl(LATEST_RELEASE_URL, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Nota" },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!response.ok) return { success: false, error: UPDATE_ERRORS.failed };

    const parsed = releaseSchema.safeParse(await response.json());
    if (!parsed.success) return { success: false, error: UPDATE_ERRORS.failed };

    const tag = parsed.data.tag_name;
    const order = compareVersions(tag, currentVersion);
    if (order === null) return { success: false, error: UPDATE_ERRORS.failed };
    if (order > 0) {
      return { success: true, data: { kind: "available", version: tag.replace(/^v/, "") } };
    }
    return { success: true, data: { kind: "latest" } };
  } catch {
    return { success: false, error: UPDATE_ERRORS.failed };
  }
}
