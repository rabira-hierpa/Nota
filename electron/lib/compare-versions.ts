type Version = {
  major: number;
  minor: number;
  patch: number;
  /** Absent means a full release. */
  pre: string[] | null;
};

/**
 * Compares two semver strings. Positive when a is newer, 0 when equal,
 * negative when older, null when either isn't a version.
 */
export function compareVersions(a: string, b: string): number | null {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;

  const core = compareNumbers(left.major, right.major) || compareNumbers(left.minor, right.minor) || compareNumbers(left.patch, right.patch);
  if (core !== 0) return core;
  return comparePre(left.pre, right.pre);
}

function parseVersion(raw: string): Version | null {
  const text = raw.startsWith("v") || raw.startsWith("V") ? raw.slice(1) : raw;
  const plus = text.indexOf("+");
  const withoutBuild = plus === -1 ? text : text.slice(0, plus);
  const dash = withoutBuild.indexOf("-");
  const core = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
  const preText = dash === -1 ? null : withoutBuild.slice(dash + 1);

  const parts = core.split(".");
  if (parts.length !== 3) return null;
  const major = parseCorePart(parts[0] ?? "");
  const minor = parseCorePart(parts[1] ?? "");
  const patch = parseCorePart(parts[2] ?? "");
  if (major === null || minor === null || patch === null) return null;
  if (preText !== null && preText.length === 0) return null;

  return { major, minor, patch, pre: preText === null ? null : preText.split(".") };
}

function parseCorePart(part: string): number | null {
  if (!/^\d+$/.test(part)) return null;
  return Number(part);
}

function compareNumbers(a: number, b: number): number {
  return a === b ? 0 : a > b ? 1 : -1;
}

/** A release (null) beats any pre-release. */
function comparePre(a: string[] | null, b: string[] | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compareIdentifiers(a, b);
}

function compareIdentifiers(a: string[], b: string[]): number {
  const shared = Math.min(a.length, b.length);
  for (let i = 0; i < shared; i++) {
    const diff = compareIdentifier(a[i] ?? "", b[i] ?? "");
    if (diff !== 0) return diff;
  }
  return compareNumbers(a.length, b.length);
}

function compareIdentifier(a: string, b: string): number {
  const aNum = /^\d+$/.test(a);
  const bNum = /^\d+$/.test(b);
  if (aNum && bNum) return compareNumbers(Number(a), Number(b));
  if (aNum) return -1;
  if (bNum) return 1;
  return a === b ? 0 : a > b ? 1 : -1;
}
