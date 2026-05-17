import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, SUPPORTED_DOMAINS } from "../src/shared/defaults";

describe("defaults", () => {
  it("uses the agreed launch defaults", () => {
    expect(DEFAULT_SETTINGS.defaultCoolingOffMinutes).toBe(1440);
    expect(DEFAULT_SETTINGS.frictionLevel).toBe("standard");
    expect(DEFAULT_SETTINGS.notificationsEnabled).toBe(false);
    expect(DEFAULT_SETTINGS.supportedDomains).toEqual(SUPPORTED_DOMAINS);
  });
});
