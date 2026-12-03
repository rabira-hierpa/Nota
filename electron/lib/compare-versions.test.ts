import { describe, expect, it } from "vitest";
import { compareVersions } from "@main/lib/compare-versions";

describe("compareVersions", () => {
  it("returns positive when the first version is newer", () => {
    expect(compareVersions("1.2.0", "1.1.0")).toBeGreaterThan(0);
  });

  it("returns zero when the versions are the same", () => {
    expect(compareVersions("1.2.0", "1.2.0")).toBe(0);
  });

  it("returns negative when the first version is older", () => {
    expect(compareVersions("1.1.0", "1.2.0")).toBeLessThan(0);
  });

  it("ignores a leading v on either side", () => {
    expect(compareVersions("v1.2.0", "1.2.0")).toBe(0);
    expect(compareVersions("1.2.0", "v1.1.0")).toBeGreaterThan(0);
  });

  it("compares numeric parts, not as strings", () => {
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
  });

  it("treats a release as newer than a pre-release of the same version", () => {
    expect(compareVersions("0.4.0", "0.4.0-beta.1")).toBeGreaterThan(0);
  });

  it("orders pre-release identifiers", () => {
    expect(compareVersions("0.4.0-beta.2", "0.4.0-beta.1")).toBeGreaterThan(0);
    expect(compareVersions("0.4.0-beta.10", "0.4.0-beta.2")).toBeGreaterThan(0);
  });

  it("orders a pre-release against an older release", () => {
    expect(compareVersions("0.4.0-beta.1", "0.3.9")).toBeGreaterThan(0);
  });

  it("treats a longer pre-release list as newer when shared identifiers match", () => {
    expect(compareVersions("0.4.0-beta.1", "0.4.0-beta")).toBeGreaterThan(0);
  });

  it("ranks a numeric pre-release identifier below a text one", () => {
    expect(compareVersions("1.0.0-1", "1.0.0-alpha")).toBeLessThan(0);
  });

  it("ignores build metadata", () => {
    expect(compareVersions("1.2.0+build.1", "1.2.0")).toBe(0);
    expect(compareVersions("1.2.0-beta.1+exp", "1.2.0-beta.1")).toBe(0);
  });

  it("returns null for malformed versions", () => {
    expect(compareVersions("not-a-version", "1.0.0")).toBeNull();
    expect(compareVersions("1.0.0", "")).toBeNull();
    expect(compareVersions("1.0", "1.0.0")).toBeNull();
  });
});
