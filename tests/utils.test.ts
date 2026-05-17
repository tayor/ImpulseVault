import { describe, expect, it } from "vitest";
import type { VaultEntry } from "../src/shared/types";
import { addMinutes, computeStats, effectiveStatus, makeFlowKey, parseMoney, sanitizeText, timeLeft } from "../src/shared/utils";

const baseEntry: VaultEntry = {
  id: "1",
  createdAt: "2026-05-15T00:00:00.000Z",
  updatedAt: "2026-05-15T00:00:00.000Z",
  merchantDomain: "bestbuy.com",
  merchantName: "Best Buy",
  sourceUrl: "https://bestbuy.com/product",
  flowKey: "flow",
  entryType: "product",
  title: "Headphones",
  estimatedPrice: { amount: 84.99, currency: "USD", confidence: "medium" },
  status: "locked",
  lock: { coolingOffMinutes: 1440, unlockAt: "2026-05-16T00:00:00.000Z", extendedCount: 0 },
  savings: { countsTowardSavings: true },
  metadata: { detectionConfidence: 0.9, userEdited: false }
};

describe("utility behavior", () => {
  it("adds cooldown minutes and reports unlock state", () => {
    expect(addMinutes("2026-05-15T00:00:00.000Z", 60)).toBe("2026-05-15T01:00:00.000Z");
    expect(effectiveStatus(baseEntry, new Date("2026-05-15T12:00:00.000Z"))).toBe("locked");
    expect(effectiveStatus(baseEntry, new Date("2026-05-16T00:01:00.000Z"))).toBe("unlocked");
  });

  it("parses money and strips unsafe text", () => {
    expect(parseMoney("Total: $1,249.50")?.amount).toBe(1249.5);
    expect(parseMoney("Now €89.00")?.currency).toBe("EUR");
    expect(sanitizeText("<img src=x onerror=alert(1)> Sony")).toBe("Sony");
  });

  it("dedupes flow keys with tracking parameters removed", () => {
    const a = makeFlowKey("https://www.bestbuy.com/site/item?utm_source=x#reviews", "Sony", "www.bestbuy.com");
    const b = makeFlowKey("https://bestbuy.com/site/item", "Sony", "bestbuy.com");
    expect(a).toBe(b);
  });

  it("computes savings and pending value locally", () => {
    const abandoned: VaultEntry = {
      ...baseEntry,
      id: "2",
      status: "abandoned",
      savings: { countsTowardSavings: true, savedAmount: 84.99, savedAt: new Date().toISOString() }
    };
    const stats = computeStats([baseEntry, abandoned], "USD");
    expect(stats.estimatedSavings).toBe(84.99);
    expect(stats.abandonedCount).toBe(1);
    expect(stats.pausedCount).toBe(2);
  });

  it("formats short countdowns", () => {
    expect(timeLeft("2026-05-15T01:00:00.000Z", new Date("2026-05-15T00:30:00.000Z"))).toBe("30m left");
  });
});
