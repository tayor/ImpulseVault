import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../src/shared/defaults";
import type { PageContext } from "../src/shared/types";
import { applyEntryAction, createEntryFromContext, exportVault, getSettings, getState, importVault, saveSettings } from "../src/shared/storage";

const memory: Record<string, unknown> = {};

beforeEach(async () => {
  for (const key of Object.keys(memory)) delete memory[key];
  await indexedDB.deleteDatabase("impulsevault");
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: memory[key] })),
        set: vi.fn(async (value: Record<string, unknown>) => Object.assign(memory, value))
      }
    }
  });
});

describe("vault storage workflow", () => {
  it("creates entries, dedupes repeated clicks, and computes state", async () => {
    const context = contextFor("https://www.bestbuy.com/site/headphones");
    const first = await createEntryFromContext(context, DEFAULT_SETTINGS);
    const second = await createEntryFromContext(context, DEFAULT_SETTINGS);
    const state = await getState();
    expect(first.id).toBe(second.id);
    expect(state.entries).toHaveLength(1);
    expect(state.stats.lockedCount).toBe(1);
    expect(state.stats.pendingLockedValue).toBe(84.99);
  });

  it("abandons, extends, and excludes savings without remote state", async () => {
    const entry = await createEntryFromContext(contextFor("https://www.etsy.com/listing/1"), DEFAULT_SETTINGS);
    const abandoned = await applyEntryAction(entry.id, "abandon", DEFAULT_SETTINGS);
    expect(abandoned.status).toBe("abandoned");
    expect((await getState()).stats.estimatedSavings).toBe(84.99);
    await applyEntryAction(entry.id, "excludeSavings", DEFAULT_SETTINGS);
    expect((await getState()).stats.estimatedSavings).toBe(0);
    const extended = await applyEntryAction(entry.id, "extend", DEFAULT_SETTINGS);
    expect(extended.status).toBe("locked");
    expect(extended.lock.extendedCount).toBe(1);
  });

  it("blocks Standard and Strict pre-cooldown continuation but allows Gentle override", async () => {
    const entry = await createEntryFromContext(contextFor("https://www.walmart.com/ip/test"), DEFAULT_SETTINGS);
    await expect(applyEntryAction(entry.id, "continue", { ...DEFAULT_SETTINGS, frictionLevel: "standard" })).rejects.toThrow("cooling off");
    await expect(applyEntryAction(entry.id, "continue", { ...DEFAULT_SETTINGS, frictionLevel: "strict" })).rejects.toThrow("cooling off");
    const continued = await applyEntryAction(entry.id, "continue", { ...DEFAULT_SETTINGS, frictionLevel: "gentle" });
    expect(continued.status).toBe("continued");
  });

  it("saves disabled domains and round-trips export/import", async () => {
    await saveSettings({ disabledDomains: ["amazon.com"], onboardingComplete: true });
    const entry = await createEntryFromContext(contextFor("https://www.amazon.com/dp/test"), DEFAULT_SETTINGS);
    const exported = await exportVault();
    expect(exported.settings.disabledDomains).toEqual(["amazon.com"]);
    expect(exported.entries[0].id).toBe(entry.id);
    const imported = await importVault(exported);
    expect(imported.settings.onboardingComplete).toBe(true);
    expect(imported.entries.length).toBeGreaterThanOrEqual(1);
  });

  it("normalizes malformed persisted settings before they affect rendering or locks", async () => {
    memory["impulseVault.settings"] = {
      defaultCoolingOffMinutes: Number.NaN,
      frictionLevel: "maximum",
      currency: "INVALID",
      locale: "not a locale",
      notificationsEnabled: "yes",
      disabledDomains: ["www.Amazon.COM", "", 42],
      supportedDomains: "amazon.com"
    };
    const settings = await getSettings();
    expect(settings.defaultCoolingOffMinutes).toBe(DEFAULT_SETTINGS.defaultCoolingOffMinutes);
    expect(settings.frictionLevel).toBe(DEFAULT_SETTINGS.frictionLevel);
    expect(settings.currency).toBe(DEFAULT_SETTINGS.currency);
    expect(settings.notificationsEnabled).toBe(false);
    expect(settings.disabledDomains).toEqual(["amazon.com"]);
    expect(settings.supportedDomains).toEqual(DEFAULT_SETTINGS.supportedDomains);
  });

  it("rejects invalid imports and unknown entry actions instead of poisoning local state", async () => {
    await expect(importVault({ version: 1, settings: {}, entries: [{ title: "Missing id" }] })).rejects.toThrow("missing an id");
    await expect(importVault({
      version: 1,
      settings: {},
      entries: [{ id: "bad-url", sourceUrl: "javascript:alert(1)", merchantDomain: "example.com" }]
    })).rejects.toThrow("HTTP");
    const entry = await createEntryFromContext(contextFor("https://www.target.com/p/test"), DEFAULT_SETTINGS);
    await expect(applyEntryAction(entry.id, "archive", DEFAULT_SETTINGS)).rejects.toThrow("Unknown Vault action");
    expect((await getState()).entries[0].status).toBe("locked");
  });
});

function contextFor(url: string): PageContext {
  return {
    merchantDomain: new URL(url).hostname.replace(/^www\./, ""),
    merchantName: "Merchant",
    sourceUrl: url,
    title: "Sony WH-1000XM5 Wireless",
    entryType: "product",
    estimatedPrice: { amount: 84.99, currency: "USD", confidence: "medium" },
    imageUrl: "https://example.com/image.png",
    adapterId: "test",
    detectionConfidence: 0.95
  };
}
