import type { ExtensionRequest, ExtensionResponse } from "./types";
import { DEFAULT_SETTINGS } from "./defaults";
import type { ExtensionState } from "./types";
import { computeStats } from "./utils";

export async function sendMessage<T>(request: ExtensionRequest): Promise<T> {
  if (!globalThis.chrome?.runtime?.sendMessage) return sampleResponse(request) as T;
  const response = (await chrome.runtime.sendMessage(request)) as ExtensionResponse<T>;
  if (!response?.ok) throw new Error(response?.error ?? "ImpulseVault request failed.");
  return response.data as T;
}

export function openExtensionPage(page: "dashboard" | "settings" | "onboarding"): void {
  const path = page === "dashboard" ? "dashboard.html" : `${page}.html`;
  chrome.tabs.create({ url: chrome.runtime.getURL(path) });
}

function sampleResponse(request: ExtensionRequest): unknown {
  if (request.type === "GET_STATE") return sampleState();
  if (request.type === "SAVE_SETTINGS") return { ...DEFAULT_SETTINGS, ...request.settings };
  if (request.type === "OPEN_PAGE") return true;
  return {};
}

function sampleState(): ExtensionState {
  const entries = [
    sampleEntry("1", "Best Buy", "bestbuy.com", "Sony WH-1000XM5", 349.99, "locked", "2d 14h"),
    sampleEntry("2", "Away", "awaytravel.com", "The Everywhere Backpack", 195, "locked", "1d 6h"),
    sampleEntry("3", "Allbirds", "allbirds.com", "Tree Runners", 98, "unlocked", "ready"),
    sampleEntry("4", "Fellow", "fellowproducts.com", "Ode Brew Grinder", 299, "abandoned", "saved")
  ] satisfies ExtensionState["entries"];
  return { settings: DEFAULT_SETTINGS, entries, stats: computeStats(entries, DEFAULT_SETTINGS.currency) };
}

function sampleEntry(id: string, merchantName: string, merchantDomain: string, title: string, amount: number, status: ExtensionState["entries"][number]["status"], note: string): ExtensionState["entries"][number] {
  const createdAt = "2026-05-15T00:00:00.000Z";
  const unlockAt = note === "1d 6h" ? "2026-05-16T06:00:00.000Z" : "2026-05-17T14:00:00.000Z";
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    merchantDomain,
    merchantName,
    sourceUrl: `https://${merchantDomain}/`,
    flowKey: id,
    entryType: "product",
    title,
    estimatedPrice: { amount, currency: "USD", confidence: "medium" },
    imageUrl: "./icons/icon128.png",
    status,
    lock: { coolingOffMinutes: 1440, unlockAt, extendedCount: 0 },
    savings: { countsTowardSavings: true, savedAmount: status === "abandoned" ? amount : undefined, savedAt: status === "abandoned" ? createdAt : undefined },
    metadata: { detectionConfidence: 0.9, userEdited: false }
  };
}
