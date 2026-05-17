import { DEFAULT_SETTINGS } from "./shared/defaults";
import type { ExtensionRequest, ExtensionResponse, ExtensionState, PageContext, VaultEntry } from "./shared/types";
import {
  applyEntryAction,
  createEntryFromContext,
  deleteAllEntries,
  exportVault,
  getSettings,
  getState,
  importVault,
  resetSettings,
  saveSettings,
  updateEntry
} from "./shared/storage";
import { merchantNameFromDomain, normalizeDomain, parseMoney, sameBaseDomain } from "./shared/utils";

chrome.runtime.onInstalled.addListener(async (details) => {
  const settings = await getSettings();
  if (!settings.onboardingComplete && details.reason === "install") {
    await chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "add-current-page-to-vault") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) await vaultCurrentTab(tab).catch(() => undefined);
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith("unlock:")) return;
  const settings = await getSettings();
  if (!settings.notificationsEnabled) return;
  const hasPermission = await chrome.permissions.contains({ permissions: ["notifications"] });
  if (!hasPermission) return;
  const id = alarm.name.replace("unlock:", "");
  const state = await getState();
  const entry = state.entries.find((item) => item.id === id);
  if (!entry) return;
  await chrome.notifications.create(`unlock:${id}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "ImpulseVault item unlocked",
    message: settings.detailedNotifications ? `${entry.title} is ready to review.` : "A vaulted purchase is ready to review."
  });
});

chrome.runtime.onMessage.addListener((request: ExtensionRequest, _sender, sendResponse) => {
  handleMessage(request)
    .then((data) => sendResponse({ ok: true, data } satisfies ExtensionResponse))
    .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Unexpected ImpulseVault error." }));
  return true;
});

async function handleMessage(request: ExtensionRequest): Promise<unknown> {
  if (request.type === "GET_STATE") return getState();
  if (request.type === "SAVE_SETTINGS") return saveSettings(request.settings);
  if (request.type === "UPDATE_ENTRY") return updateEntry(request.id, request.updates);
  if (request.type === "ENTRY_ACTION") {
    const settings = await getSettings();
    const entry = await applyEntryAction(request.id, request.action, settings);
    if (request.action === "continue") await chrome.tabs.create({ url: entry.sourceUrl });
    return entry;
  }
  if (request.type === "INTERCEPT_PURCHASE" || request.type === "MANUAL_VAULT_CURRENT_PAGE") {
    const settings = await getSettings();
    const context = validatePageContext(request.context);
    if (settings.disabledDomains.some((domain) => sameBaseDomain(context.merchantDomain, domain))) throw new Error("ImpulseVault is disabled on this site.");
    const entry = await createEntryFromContext(context, settings);
    await scheduleUnlock(entry);
    return { entry, state: await getState() };
  }
  if (request.type === "DATA_CONTROL") {
    if (request.action === "deleteAll") {
      await deleteAllEntries();
      await resetSettings();
      return getState();
    }
    if (request.action === "resetSettings") {
      await resetSettings();
      return getState();
    }
    if (request.action === "export") return exportVault();
    if (request.action === "import") return importVault(request.payload);
  }
  if (request.type === "OPEN_PAGE") {
    await chrome.tabs.create({ url: chrome.runtime.getURL(request.page === "dashboard" ? "dashboard.html" : `${request.page}.html`) });
    return true;
  }
  return { settings: DEFAULT_SETTINGS, entries: [], stats: emptyStats() } satisfies ExtensionState;
}

async function scheduleUnlock(entry: VaultEntry): Promise<void> {
  await chrome.alarms.create(`unlock:${entry.id}`, { when: new Date(entry.lock.unlockAt).getTime() });
}

async function vaultCurrentTab(tab: chrome.tabs.Tab): Promise<VaultEntry> {
  const settings = await getSettings();
  const context = manualContextFromTab(tab, settings.currency);
  if (settings.disabledDomains.some((domain) => sameBaseDomain(context.merchantDomain, domain))) throw new Error("ImpulseVault is disabled on this site.");
  const entry = await createEntryFromContext(context, settings);
  await scheduleUnlock(entry);
  return entry;
}

function validatePageContext(context: PageContext): PageContext {
  if (!/^https?:\/\//i.test(context.sourceUrl)) throw new Error("ImpulseVault can only vault regular webpages.");
  const urlDomain = normalizeDomain(context.sourceUrl);
  const merchantDomain = normalizeDomain(context.merchantDomain || urlDomain);
  if (!looksLikeDomain(merchantDomain) || (!sameBaseDomain(urlDomain, merchantDomain) && !sameBaseDomain(merchantDomain, urlDomain))) {
    throw new Error("Vault entry domain does not match the current page.");
  }
  return {
    ...context,
    merchantDomain,
    sourceUrl: context.sourceUrl
  };
}

function looksLikeDomain(value: string): boolean {
  return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) && !value.startsWith(".") && !value.endsWith(".");
}

function manualContextFromTab(tab: chrome.tabs.Tab, currency: string): PageContext {
  const sourceUrl = tab.url ?? "";
  if (!/^https?:\/\//i.test(sourceUrl)) throw new Error("ImpulseVault can only vault regular webpages.");
  const merchantDomain = normalizeDomain(sourceUrl);
  const title = tab.title?.trim() || merchantNameFromDomain(merchantDomain);
  return {
    merchantDomain,
    merchantName: merchantNameFromDomain(merchantDomain),
    sourceUrl,
    title,
    entryType: "unknown",
    estimatedPrice: parseMoney(title, currency),
    detectionConfidence: 0.5
  };
}

function emptyStats() {
  return {
    estimatedSavings: 0,
    monthlySavings: 0,
    pendingLockedValue: 0,
    lockedCount: 0,
    unlockedCount: 0,
    abandonedCount: 0,
    continuedCount: 0,
    purchasedCount: 0,
    pausedCount: 0
  };
}
