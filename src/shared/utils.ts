import type { MoneyEstimate, VaultEntry, VaultStats } from "./types";

export function nowIso(): string {
  return new Date().toISOString();
}

export function addMinutes(dateIso: string, minutes: number): string {
  return new Date(new Date(dateIso).getTime() + minutes * 60_000).toISOString();
}

export function isUnlocked(entry: VaultEntry, at = new Date()): boolean {
  return entry.status === "locked" && new Date(entry.lock.unlockAt).getTime() <= at.getTime();
}

export function effectiveStatus(entry: VaultEntry, at = new Date()): VaultEntry["status"] {
  return isUnlocked(entry, at) ? "unlocked" : entry.status;
}

export function normalizeDomain(value: string): string {
  try {
    const hostname = value.includes("://") ? new URL(value).hostname : value;
    return hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return value.replace(/^www\./, "").toLowerCase();
  }
}

export function merchantNameFromDomain(domain: string): string {
  const normalized = normalizeDomain(domain);
  const first = normalized.split(".")[0] || normalized;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

export function sameBaseDomain(domain: string, base: string): boolean {
  const normalized = normalizeDomain(domain);
  return normalized === base || normalized.endsWith(`.${base}`);
}

export function makeFlowKey(sourceUrl: string, title: string, domain: string): string {
  let urlKey = sourceUrl;
  try {
    const url = new URL(sourceUrl);
    url.searchParams.delete("utm_source");
    url.searchParams.delete("utm_medium");
    url.searchParams.delete("utm_campaign");
    url.searchParams.delete("fbclid");
    url.hash = "";
    urlKey = `${normalizeDomain(url.hostname)}${url.pathname}`;
  } catch {
    urlKey = sourceUrl.split("#")[0].split("?")[0];
  }
  return `${normalizeDomain(domain)}::${urlKey}::${title.trim().toLowerCase().slice(0, 90)}`;
}

export function parseMoney(text: string, fallbackCurrency = "USD"): MoneyEstimate | undefined {
  const compact = text.replace(/\s+/g, " ");
  const match = compact.match(/([$€£])\s?([0-9][0-9,]*(?:\.[0-9]{2})?)/);
  if (!match) return undefined;
  const symbol = match[1];
  const amount = Number(match[2].replace(/,/g, ""));
  if (!Number.isFinite(amount)) return undefined;
  const currency = symbol === "$" ? "USD" : symbol === "€" ? "EUR" : symbol === "£" ? "GBP" : fallbackCurrency;
  return { amount, currency, confidence: "medium" };
}

export function formatMoney(amount = 0, currency = "USD", locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);
}

export function timeLeft(unlockAt: string, at = new Date()): string {
  const diff = Math.max(0, new Date(unlockAt).getTime() - at.getTime());
  const minutes = Math.ceil(diff / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days) return `${days}d ${hours}h left`;
  if (hours) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

export function sanitizeText(value = "", fallback = "Untitled item"): string {
  const cleaned = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 180) || fallback;
}

export function computeStats(entries: VaultEntry[], currency = "USD"): VaultStats {
  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7);
  const active = entries.filter((entry) => entry.status !== "deleted");
  const status = (entry: VaultEntry) => effectiveStatus(entry, now);
  const savedEntries = active.filter((entry) => entry.status === "abandoned" && entry.savings.countsTowardSavings);
  const estimatedSavings = savedEntries.reduce((sum, entry) => sum + (entry.savings.savedAmount ?? entry.estimatedPrice?.amount ?? 0), 0);
  const monthlySavings = savedEntries
    .filter((entry) => (entry.savings.savedAt ?? entry.updatedAt).slice(0, 7) === currentMonth)
    .reduce((sum, entry) => sum + (entry.savings.savedAmount ?? entry.estimatedPrice?.amount ?? 0), 0);
  const locked = active.filter((entry) => status(entry) === "locked");
  const unlocked = active.filter((entry) => status(entry) === "unlocked");
  return {
    estimatedSavings,
    monthlySavings,
    pendingLockedValue: locked.reduce((sum, entry) => sum + (entry.estimatedPrice?.currency === currency ? entry.estimatedPrice.amount : 0), 0),
    lockedCount: locked.length,
    unlockedCount: unlocked.length,
    abandonedCount: active.filter((entry) => entry.status === "abandoned").length,
    continuedCount: active.filter((entry) => entry.status === "continued").length,
    purchasedCount: active.filter((entry) => entry.status === "purchased").length,
    pausedCount: active.length
  };
}
