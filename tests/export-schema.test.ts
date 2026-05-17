import { describe, expect, it } from "vitest";
import type { VaultExportV1 } from "../src/shared/types";
import { DEFAULT_SETTINGS } from "../src/shared/defaults";

describe("export schema", () => {
  it("keeps exports explicit and versioned", () => {
    const exportData: VaultExportV1 = { version: 1, exportedAt: new Date().toISOString(), settings: DEFAULT_SETTINGS, entries: [] };
    expect(exportData.version).toBe(1);
    expect(exportData.settings.onboardingComplete).toBe(false);
    expect(exportData.entries).toEqual([]);
  });
});
