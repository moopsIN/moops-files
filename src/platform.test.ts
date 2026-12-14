import { describe, expect, it } from "vitest";
import { currentOs, detectOs, modLabel } from "./platform";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)";

describe("platform", () => {
  it("detects the OS from a user agent", () => {
    expect(detectOs(MAC)).toBe("mac");
    expect(detectOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectOs("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
  });

  it("lets ?os= override detection, ignoring junk values", () => {
    expect(currentOs("?os=windows", MAC)).toBe("windows");
    expect(currentOs("?os=linux", MAC)).toBe("linux");
    expect(currentOs("?os=amiga", MAC)).toBe("mac");
    expect(currentOs("", MAC)).toBe("mac");
  });

  it("labels the modifier key per OS", () => {
    expect(modLabel("mac")).toBe("⌘");
    expect(modLabel("windows")).toBe("Ctrl+");
    expect(modLabel("linux")).toBe("Ctrl+");
  });
});
