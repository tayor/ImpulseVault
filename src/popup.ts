import { sendMessage } from "./shared/browser";
import type { ExtensionState, PageContext, UserSettings } from "./shared/types";
import { formatMoney, merchantNameFromDomain, normalizeDomain, parseMoney, sameBaseDomain, timeLeft } from "./shared/utils";

let state: ExtensionState;
let currentDomain = "";

void init().catch((error) => {
  showPopupError(error);
});

async function init(): Promise<void> {
  state = await sendMessage<ExtensionState>({ type: "GET_STATE" });
  currentDomain = await getActiveDomain();
  render();
  bind();
}

function render(): void {
  text("lockedCount", String(state.stats.lockedCount));
  text("unlockedCount", String(state.stats.unlockedCount));
  text("savingsTotal", formatMoney(state.stats.estimatedSavings, state.settings.currency, state.settings.locale));
  text("currentDomain", currentDomain || "Current tab");
  const enabled = !state.settings.disabledDomains.some((domain) => sameBaseDomain(currentDomain, domain));
  const toggle = document.querySelector<HTMLInputElement>("#siteEnabled");
  if (toggle) toggle.checked = enabled;
  const recent = document.querySelector("#recentList");
  if (!recent) return;
  const entries = state.entries.filter((entry) => entry.status !== "deleted").slice(0, 3);
  recent.innerHTML = entries.length
    ? entries.map((entry) => `
      <article class="recent-item">
        <img class="thumb" src="${escapeAttr(entry.imageUrl ?? "./icons/icon48.png")}" alt="">
        <div><strong>${escapeHtml(entry.title)}</strong><br><span class="muted">${escapeHtml(entry.merchantName ?? entry.merchantDomain)}</span></div>
        <strong>${formatMoney(entry.estimatedPrice?.amount ?? 0, entry.estimatedPrice?.currency ?? state.settings.currency, state.settings.locale)}</strong>
        <span class="pill ${entry.status === "unlocked" ? "unlocked" : ""}">${entry.status === "locked" ? timeLeft(entry.lock.unlockAt) : entry.status}</span>
      </article>`).join("")
    : `<div class="empty">No vaulted items yet.</div>`;
}

function bind(): void {
  document.querySelector("#settingsButton")?.addEventListener("click", () => openPage("settings"));
  document.querySelector("#settingsLinkButton")?.addEventListener("click", () => openPage("settings"));
  document.querySelector("#dashboardButton")?.addEventListener("click", () => openPage("dashboard"));
  document.querySelector("#viewAllButton")?.addEventListener("click", () => openPage("dashboard"));
  document.querySelector("#manualVaultButton")?.addEventListener("click", manualVault);
  document.querySelector("#disableSiteButton")?.addEventListener("click", toggleCurrentSite);
  document.querySelector("#siteEnabled")?.addEventListener("change", toggleCurrentSite);
}

async function manualVault(): Promise<void> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab.url ?? "";
    if (!/^https?:\/\//i.test(url)) throw new Error("ImpulseVault can only vault regular webpages.");
    const title = tab.title ?? "Paused purchase";
    const domain = normalizeDomain(url);
    const context: PageContext = {
      merchantDomain: domain,
      merchantName: merchantNameFromDomain(domain),
      sourceUrl: url,
      title,
      entryType: "unknown",
      estimatedPrice: parseMoney(title, state.settings.currency),
      detectionConfidence: 0.5
    };
    await sendMessage({ type: "MANUAL_VAULT_CURRENT_PAGE", context });
    state = await sendMessage<ExtensionState>({ type: "GET_STATE" });
    render();
  } catch (error) {
    showPopupError(error);
  }
}

async function toggleCurrentSite(): Promise<void> {
  if (!currentDomain) return;
  try {
    const disabled = new Set(state.settings.disabledDomains);
    const disabledDomain = Array.from(disabled).find((domain) => sameBaseDomain(currentDomain, domain));
    if (disabledDomain) disabled.delete(disabledDomain);
    else disabled.add(currentDomain);
    state.settings = await sendMessage<UserSettings>({ type: "SAVE_SETTINGS", settings: { disabledDomains: Array.from(disabled) } });
    render();
  } catch (error) {
    showPopupError(error);
  }
}

function openPage(page: "dashboard" | "settings"): void {
  void sendMessage({ type: "OPEN_PAGE", page }).catch(showPopupError);
}

async function getActiveDomain(): Promise<string> {
  if (!globalThis.chrome?.tabs?.query) return "example.com";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab.url ? normalizeDomain(tab.url) : "";
}

function text(id: string, value: string): void {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function escapeHtml(value = ""): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char] ?? char);
}

function escapeAttr(value = ""): string {
  return escapeHtml(value);
}

function showPopupError(error: unknown): void {
  alert(error instanceof Error ? error.message : "ImpulseVault request failed.");
}
