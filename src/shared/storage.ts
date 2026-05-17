import { DEFAULT_SETTINGS } from "./defaults";
import type { EntryType, ExtensionState, FrictionLevel, PageContext, UserSettings, VaultEntry, VaultEntryStatus, VaultExportV1 } from "./types";
import { addMinutes, computeStats, makeFlowKey, normalizeDomain, nowIso, sameBaseDomain, sanitizeText } from "./utils";

const DB_NAME = "impulsevault";
const DB_VERSION = 1;
const ENTRY_STORE = "entries";
const SETTINGS_KEY = "impulseVault.settings";
const FRICTION_LEVELS = new Set<FrictionLevel>(["gentle", "standard", "strict"]);
const ENTRY_TYPES = new Set<EntryType>(["product", "cart", "unknown"]);
const ENTRY_STATUSES = new Set<VaultEntryStatus>(["locked", "unlocked", "abandoned", "continued", "purchased", "deleted"]);

function getChromeStorage(): chrome.storage.StorageArea | null {
  return globalThis.chrome?.storage?.local ?? null;
}

export async function getSettings(): Promise<UserSettings> {
  const area = getChromeStorage();
  if (!area) return { ...DEFAULT_SETTINGS };
  const result = await area.get(SETTINGS_KEY);
  return normalizeSettings(result[SETTINGS_KEY]);
}

export async function saveSettings(update: Partial<UserSettings>): Promise<UserSettings> {
  const next = normalizeSettings({ ...(await getSettings()), ...update });
  const area = getChromeStorage();
  if (area) await area.set({ [SETTINGS_KEY]: next });
  return next;
}

export async function resetSettings(): Promise<UserSettings> {
  const area = getChromeStorage();
  if (area) await area.set({ [SETTINGS_KEY]: DEFAULT_SETTINGS });
  return { ...DEFAULT_SETTINGS };
}

export async function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ENTRY_STORE)) {
        const store = db.createObjectStore(ENTRY_STORE, { keyPath: "id" });
        store.createIndex("status", "status", { unique: false });
        store.createIndex("flowKey", "flowKey", { unique: false });
        store.createIndex("unlockAt", "lock.unlockAt", { unique: false });
        store.createIndex("merchantDomain", "merchantDomain", { unique: false });
      }
    };
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(ENTRY_STORE, mode);
    const store = transaction.objectStore(ENTRY_STORE);
    const request = run(store);
    let value: T | undefined;
    if (request) {
      request.onsuccess = () => {
        value = request.result;
      };
      request.onerror = () => reject(request.error);
    }
    transaction.oncomplete = () => {
      db.close();
      resolve(value);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

export async function listEntries(): Promise<VaultEntry[]> {
  const entries = (await tx<VaultEntry[]>("readonly", (store) => store.getAll())) ?? [];
  return entries.map(updateUnlockIfNeeded).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getEntry(id: string): Promise<VaultEntry | undefined> {
  return tx<VaultEntry>("readonly", (store) => store.get(id));
}

export async function putEntry(entry: VaultEntry): Promise<VaultEntry> {
  await tx("readwrite", (store) => store.put(entry));
  return entry;
}

export async function deleteAllEntries(): Promise<void> {
  await tx("readwrite", (store) => store.clear());
}

export async function createEntryFromContext(context: PageContext, settings: UserSettings): Promise<VaultEntry> {
  const createdAt = nowIso();
  const domain = sanitizeText(context.merchantDomain, "unknown");
  const title = sanitizeText(context.title, "Paused purchase");
  const flowKey = context.flowKey ?? makeFlowKey(context.sourceUrl, title, domain);
  const duplicate = await findRecentActiveByFlowKey(flowKey);
  if (duplicate) return duplicate;
  const entry: VaultEntry = {
    id: crypto.randomUUID(),
    createdAt,
    updatedAt: createdAt,
    merchantDomain: domain,
    merchantName: sanitizeText(context.merchantName ?? domain, domain),
    sourceUrl: context.sourceUrl,
    flowKey,
    entryType: context.entryType,
    title,
    estimatedPrice: context.estimatedPrice,
    quantity: context.quantity,
    imageUrl: context.imageUrl,
    status: "locked",
    lock: {
      coolingOffMinutes: settings.defaultCoolingOffMinutes,
      unlockAt: addMinutes(createdAt, settings.defaultCoolingOffMinutes),
      extendedCount: 0
    },
    savings: {
      countsTowardSavings: true
    },
    metadata: {
      adapterId: context.adapterId,
      detectionConfidence: context.detectionConfidence,
      userEdited: false
    }
  };
  return putEntry(entry);
}

export async function findRecentActiveByFlowKey(flowKey: string): Promise<VaultEntry | undefined> {
  const entries = await listEntries();
  const cutoff = Date.now() - 10 * 60_000;
  return entries.find((entry) => entry.flowKey === flowKey && entry.status !== "deleted" && new Date(entry.createdAt).getTime() > cutoff);
}

export async function applyEntryAction(id: string, action: string, settings: UserSettings): Promise<VaultEntry> {
  const entry = await getEntry(id);
  if (!entry) throw new Error("Vault entry not found.");
  const updatedAt = nowIso();
  const next: VaultEntry = updateUnlockIfNeeded({ ...entry, updatedAt });
  if (action === "abandon") {
    next.status = "abandoned";
    next.savings = { ...next.savings, savedAmount: next.estimatedPrice?.amount, savedAt: updatedAt };
  } else if (action === "extend") {
    next.status = "locked";
    next.lock = {
      ...next.lock,
      unlockAt: addMinutes(updatedAt, settings.defaultCoolingOffMinutes),
      extendedCount: next.lock.extendedCount + 1
    };
  } else if (action === "continue") {
    if (new Date(next.lock.unlockAt).getTime() > Date.now() && settings.frictionLevel !== "gentle") {
      throw new Error("This purchase is still cooling off.");
    }
    next.status = "continued";
  } else if (action === "purchase") {
    next.status = "purchased";
  } else if (action === "delete") {
    next.status = "deleted";
  } else if (action === "excludeSavings") {
    next.savings = { ...next.savings, countsTowardSavings: false };
  } else if (action === "restoreSavings") {
    next.savings = { ...next.savings, countsTowardSavings: true };
  } else {
    throw new Error("Unknown Vault action.");
  }
  return putEntry(next);
}

export async function updateEntry(id: string, updates: Partial<VaultEntry>): Promise<VaultEntry> {
  const entry = await getEntry(id);
  if (!entry) throw new Error("Vault entry not found.");
  const next: VaultEntry = {
    ...entry,
    ...updates,
    updatedAt: nowIso(),
    metadata: { ...entry.metadata, ...(updates.metadata ?? {}), userEdited: true },
    lock: { ...entry.lock, ...(updates.lock ?? {}) },
    savings: { ...entry.savings, ...(updates.savings ?? {}) }
  };
  return putEntry(next);
}

export async function getState(): Promise<ExtensionState> {
  const settings = await getSettings();
  const entries = await listEntries();
  return { settings, entries, stats: computeStats(entries, settings.currency) };
}

export async function exportVault(): Promise<VaultExportV1> {
  return {
    version: 1,
    exportedAt: nowIso(),
    settings: await getSettings(),
    entries: await listEntries()
  };
}

export async function importVault(payload: unknown): Promise<ExtensionState> {
  const imported = parseVaultExport(payload);
  await saveSettings(imported.settings);
  for (const entry of imported.entries) await putEntry({ ...entry, updatedAt: nowIso() });
  return getState();
}

export function updateUnlockIfNeeded(entry: VaultEntry): VaultEntry {
  if (entry.status === "locked" && new Date(entry.lock.unlockAt).getTime() <= Date.now()) {
    return { ...entry, status: "unlocked", updatedAt: nowIso() };
  }
  return entry;
}

export function normalizeSettings(payload: unknown): UserSettings {
  const source = isRecord(payload) ? payload : {};
  const cooldown = readNumber(source.defaultCoolingOffMinutes, DEFAULT_SETTINGS.defaultCoolingOffMinutes);
  const friction = typeof source.frictionLevel === "string" && FRICTION_LEVELS.has(source.frictionLevel as FrictionLevel)
    ? source.frictionLevel as FrictionLevel
    : DEFAULT_SETTINGS.frictionLevel;
  return {
    onboardingComplete: readBoolean(source.onboardingComplete, DEFAULT_SETTINGS.onboardingComplete),
    defaultCoolingOffMinutes: Number.isFinite(cooldown) && cooldown >= 5 && cooldown <= 525_600 ? Math.round(cooldown) : DEFAULT_SETTINGS.defaultCoolingOffMinutes,
    frictionLevel: friction,
    currency: safeCurrency(source.currency, DEFAULT_SETTINGS.currency),
    locale: safeLocale(source.locale, DEFAULT_SETTINGS.locale),
    notificationsEnabled: readBoolean(source.notificationsEnabled, DEFAULT_SETTINGS.notificationsEnabled),
    detailedNotifications: readBoolean(source.detailedNotifications, DEFAULT_SETTINGS.detailedNotifications),
    disabledDomains: readStringArray(source.disabledDomains),
    supportedDomains: readStringArray(source.supportedDomains, DEFAULT_SETTINGS.supportedDomains),
    debugMode: readBoolean(source.debugMode, DEFAULT_SETTINGS.debugMode)
  };
}

function parseVaultExport(payload: unknown): VaultExportV1 {
  if (!isRecord(payload) || payload.version !== 1 || !Array.isArray(payload.entries)) {
    throw new Error("Import file is not a valid ImpulseVault export.");
  }
  return {
    version: 1,
    exportedAt: typeof payload.exportedAt === "string" && isValidDate(payload.exportedAt) ? payload.exportedAt : nowIso(),
    settings: normalizeSettings(payload.settings),
    entries: payload.entries.map((entry, index) => normalizeImportedEntry(entry, index))
  };
}

function normalizeImportedEntry(payload: unknown, index: number): VaultEntry {
  if (!isRecord(payload)) throw new Error(`Import entry ${index + 1} is not a valid Vault entry.`);
  const id = readRequiredString(payload.id, `Import entry ${index + 1} is missing an id.`);
  const sourceUrl = readRequiredHttpUrl(payload.sourceUrl, `Import entry ${index + 1} source URL must be an HTTP(S) page.`);
  const merchantDomain = normalizeDomain(sanitizeText(readRequiredString(payload.merchantDomain, `Import entry ${index + 1} is missing a merchant domain.`), "unknown"));
  const sourceDomain = normalizeDomain(sourceUrl);
  if (!sameBaseDomain(sourceDomain, merchantDomain) && !sameBaseDomain(merchantDomain, sourceDomain)) {
    throw new Error(`Import entry ${index + 1} source URL does not match its merchant domain.`);
  }
  const title = sanitizeText(readString(payload.title, "Paused purchase"), "Paused purchase");
  const lock = isRecord(payload.lock) ? payload.lock : {};
  const savings = isRecord(payload.savings) ? payload.savings : {};
  const metadata = isRecord(payload.metadata) ? payload.metadata : {};
  const estimatedPrice = normalizeMoney(payload.estimatedPrice);
  const status = typeof payload.status === "string" && ENTRY_STATUSES.has(payload.status as VaultEntryStatus) ? payload.status as VaultEntryStatus : "locked";
  const entryType = typeof payload.entryType === "string" && ENTRY_TYPES.has(payload.entryType as EntryType) ? payload.entryType as EntryType : "unknown";
  const createdAt = readDate(payload.createdAt, nowIso());
  const unlockAt = readDate(lock.unlockAt, addMinutes(createdAt, DEFAULT_SETTINGS.defaultCoolingOffMinutes));
  return {
    id,
    createdAt,
    updatedAt: readDate(payload.updatedAt, createdAt),
    merchantDomain,
    merchantName: sanitizeOptional(payload.merchantName),
    sourceUrl,
    flowKey: readString(payload.flowKey, makeFlowKey(sourceUrl, title, merchantDomain)),
    entryType,
    title,
    estimatedPrice,
    quantity: normalizePositiveInteger(payload.quantity),
    imageUrl: sanitizeOptional(payload.imageUrl),
    status,
    lock: {
      coolingOffMinutes: Math.max(5, Math.round(readNumber(lock.coolingOffMinutes, DEFAULT_SETTINGS.defaultCoolingOffMinutes))),
      unlockAt,
      extendedCount: Math.max(0, Math.round(readNumber(lock.extendedCount, 0)))
    },
    savings: {
      countsTowardSavings: readBoolean(savings.countsTowardSavings, true),
      savedAmount: normalizeNonNegativeNumber(savings.savedAmount),
      savedAt: typeof savings.savedAt === "string" && isValidDate(savings.savedAt) ? savings.savedAt : undefined
    },
    metadata: {
      adapterId: sanitizeOptional(metadata.adapterId),
      detectionConfidence: Math.min(1, Math.max(0, readNumber(metadata.detectionConfidence, 0.5))),
      userEdited: readBoolean(metadata.userEdited, false),
      notes: sanitizeOptional(metadata.notes)
    }
  };
}

function normalizeMoney(payload: unknown): VaultEntry["estimatedPrice"] {
  if (!isRecord(payload)) return undefined;
  const amount = normalizeNonNegativeNumber(payload.amount);
  if (amount === undefined) return undefined;
  const confidence = payload.confidence === "high" || payload.confidence === "low" ? payload.confidence : "medium";
  return { amount, currency: safeCurrency(payload.currency, DEFAULT_SETTINGS.currency), confidence };
}

function safeCurrency(value: unknown, fallback: string): string {
  const candidate = typeof value === "string" ? value.trim().toUpperCase() : fallback;
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: candidate }).format(0);
    return candidate;
  } catch {
    return fallback;
  }
}

function safeLocale(value: unknown, fallback: string): string {
  const candidate = typeof value === "string" && value.trim() ? value.trim() : fallback;
  try {
    new Intl.NumberFormat(candidate).format(0);
    return candidate;
  } catch {
    return fallback;
  }
}

function readStringArray(value: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return Array.from(new Set(value.filter((item): item is string => typeof item === "string").map((item) => normalizeDomain(item.trim().toLowerCase())).filter(Boolean)));
}

function sanitizeOptional(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? sanitizeText(value) : undefined;
}

function normalizePositiveInteger(value: unknown): number | undefined {
  const number = readNumber(value, Number.NaN);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : undefined;
}

function normalizeNonNegativeNumber(value: unknown): number | undefined {
  const number = readNumber(value, Number.NaN);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function readDate(value: unknown, fallback: string): string {
  return typeof value === "string" && isValidDate(value) ? value : fallback;
}

function readRequiredString(value: unknown, message: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(message);
  return value.trim();
}

function readRequiredHttpUrl(value: unknown, message: string): string {
  const sourceUrl = readRequiredString(value, message);
  try {
    const url = new URL(sourceUrl);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {
    throw new Error(message);
  }
  throw new Error(message);
}

function readString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function readNumber(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(number) ? number : fallback;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function isValidDate(value: string): boolean {
  return Number.isFinite(new Date(value).getTime());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
