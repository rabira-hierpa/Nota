import { describe, expect, it } from "vitest";
import { feedbackUrl, systemLabel } from "@main/lib/feedback";

describe("systemLabel", () => {
  it("names the system as people do", () => {
    expect(systemLabel("darwin", "15.3.1", "arm64")).toBe("macOS 15.3.1 (arm64)");
    expect(systemLabel("win32", "10.0.26100", "x64")).toBe("Windows 10.0.26100 (x64)");
    expect(systemLabel("freebsd", "14.1", "x64")).toBe("freebsd 14.1 (x64)");
  });
});

describe("feedbackUrl", () => {
  it("opens a new issue on Nota's repository with the version, system and model at the end", () => {
    const url = new URL(feedbackUrl({ kind: "problem", version: "1.0.0", system: "macOS 15.3.1 (arm64)", model: "hohe" }));
    expect(`${url.origin}${url.pathname}`).toBe("https://github.com/rabira-hierpa/Nota/issues/new");
    expect(url.searchParams.get("title")).toBe("Problem: ");
    const body = url.searchParams.get("body") ?? "";
    expect(body).toContain("### What happened? / ምን ሆነ?");
    expect(body.trimEnd().endsWith("Nota 1.0.0 · macOS 15.3.1 (arm64) · speech model: hohe")).toBe(true);
  });

  it("asks different questions for an idea, and leaves out a model it wasn't given", () => {
    const url = new URL(feedbackUrl({ kind: "idea", version: "1.0.0", system: "Linux 6.8.0 (x64)" }));
    expect(url.searchParams.get("title")).toBe("Idea: ");
    const body = url.searchParams.get("body") ?? "";
    expect(body).toContain("Nota ምን እንዲያደርግ ይፈልጋሉ?");
    expect(body).not.toContain("speech model");
  });
});
