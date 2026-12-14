import { describe, expect, it } from "vitest";
import { detectOs, modLabel } from "./platform";

describe("platform", () => {
  it("detects the OS from a user agent", () => {
    expect(detectOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)")).toBe("mac");
    expect(detectOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectOs("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
  });

  it("labels the modifier key per OS", () => {
    expect(modLabel("mac")).toBe("⌘");
    expect(modLabel("windows")).toBe("Ctrl+");
    expect(modLabel("linux")).toBe("Ctrl+");
  });
});
