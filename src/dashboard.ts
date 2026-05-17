import { sendMessage } from "./shared/browser";
import type { EntryActionRequest, ExtensionState, VaultEntry } from "./shared/types";
import { formatMoney, timeLeft } from "./shared/utils";

let state: ExtensionState;
let showArchived = false;

void init().catch(showDashboardError);

async function init(): Promise<void> {
  state = await sendMessage<ExtensionState>({ type: "GET_STATE" });
  render();
  document.querySelector("#sortSelect")?.addEventListener("change", render);
  document.querySelector("#statusFilter")?.addEventListener("change", render);
  document.querySelector("#merchantFilter")?.addEventListener("input", render);
  document.querySelector("#minPriceFilter")?.addEventListener("input", render);
  document.querySelector("#maxPriceFilter")?.addEventListener("input", render);
  document.querySelector("#archiveButton")?.addEventListener("click", () => {
    showArchived = !showArchived;
    render();
  });
}

function render(): void {
  text("estimatedSavings", formatMoney(state.stats.estimatedSavings, state.settings.currency, state.settings.locale));
  text("pendingValue", formatMoney(state.stats.pendingLockedValue, state.settings.currency, state.settings.locale));
  text("unlockedItems", String(state.stats.unlockedCount));
  text("pausedCount", String(state.stats.pausedCount));
  text("abandonedCount", `From ${state.stats.abandonedCount} abandoned items`);
  text("lockedItems", `Across ${state.stats.lockedCount} locked items`);
  const grid = document.querySelector("#vaultGrid");
  if (!grid) return;
  const sort = document.querySelector<HTMLSelectElement>("#sortSelect")?.value ?? "locked";
  const statusFilter = document.querySelector<HTMLSelectElement>("#statusFilter")?.value ?? "active";
  const merchantFilter = document.querySelector<HTMLInputElement>("#merchantFilter")?.value.trim().toLowerCase() ?? "";
  const minPrice = parseFilterAmount(document.querySelector<HTMLInputElement>("#minPriceFilter")?.value, 0);
  const maxPriceValue = document.querySelector<HTMLInputElement>("#maxPriceFilter")?.value;
  const maxPrice = parseFilterAmount(maxPriceValue, Number.POSITIVE_INFINITY);
  const entries = state.entries
    .filter((entry) => showArchived ? entry.status === "deleted" : entry.status !== "deleted")
    .filter((entry) => statusFilter === "all" || statusFilter === "active" || entry.status === statusFilter)
    .filter((entry) => statusFilter !== "active" || ["locked", "unlocked"].includes(entry.status))
    .filter((entry) => !merchantFilter || `${entry.merchantName ?? ""} ${entry.merchantDomain}`.toLowerCase().includes(merchantFilter))
    .filter((entry) => (entry.estimatedPrice?.amount ?? 0) >= minPrice && (entry.estimatedPrice?.amount ?? 0) <= maxPrice)
    .sort((a, b) => sort === "price"
      ? (b.estimatedPrice?.amount ?? 0) - (a.estimatedPrice?.amount ?? 0)
      : sort === "unlock"
        ? a.lock.unlockAt.localeCompare(b.lock.unlockAt)
        : b.createdAt.localeCompare(a.createdAt));
  grid.innerHTML = entries.length ? entries.map(card).join("") : `<div class="empty card">Your Vault is empty. Use the popup to add a page or pause a supported checkout.</div>`;
  grid.querySelectorAll<HTMLButtonElement>("[data-action]").forEach((button) => button.addEventListener("click", () => act(button.dataset.id ?? "", button.dataset.action ?? "")));
}

function card(entry: VaultEntry): string {
  const price = formatMoney(entry.estimatedPrice?.amount ?? 0, entry.estimatedPrice?.currency ?? state.settings.currency, state.settings.locale);
  const isLocked = entry.status === "locked";
  const canContinue = entry.status === "unlocked" || entry.status === "continued" || (isLocked && state.settings.frictionLevel === "gentle");
  const continueLabel = isLocked && !canContinue ? "Available after cooldown" : "Continue";
  const imageUrl = escapeAttr(entry.imageUrl ?? "./icons/icon128.png");
  const timeLabel = isLocked ? timeLeft(entry.lock.unlockAt) : "";
  const purchaseAction = entry.status === "continued" ? `<button class="button" data-id="${entry.id}" data-action="purchase">Mark purchased</button>` : "";
  return `<article class="vault-card card">
    <div class="vault-card-main">
      <img class="thumb" src="${imageUrl}" alt="">
      <div class="vault-copy">
        <small class="merchant-name">${escapeHtml(entry.merchantName ?? entry.merchantDomain)}</small>
        <h3>${escapeHtml(entry.title)}</h3>
        <span class="muted">${entry.entryType}</span>
        <div class="price">${price}</div>
        <div class="vault-status"><span class="pill ${entry.status}">${isLocked ? "🔒 Locked" : entry.status === "unlocked" ? "🔓 Unlocked" : entry.status}</span><span>${timeLabel}</span></div>
        ${entry.status === "abandoned" ? `<p class="muted">Saved ${price}</p>` : ""}
      </div>
    </div>
    <div class="card-actions">
      <button class="button" data-id="${entry.id}" data-action="extend">Extend lock</button>
      <button class="button" data-id="${entry.id}" data-action="edit">Edit</button>
      <button class="button" data-id="${entry.id}" data-action="open">View page</button>
      <button class="button" data-id="${entry.id}" data-action="abandon">Abandon</button>
      <button class="button primary" ${canContinue ? "" : "disabled"} data-id="${entry.id}" data-action="continue">${continueLabel}</button>
      ${purchaseAction}
      <button class="button danger" data-id="${entry.id}" data-action="delete">Delete</button>
    </div>
  </article>`;
}

async function act(id: string, action: string): Promise<void> {
  if (!id || !action) return;
  try {
    if (action === "delete" && !confirm("Delete this Vault entry?")) return;
    if (action === "edit") {
      const entry = state.entries.find((item) => item.id === id);
      if (!entry) return;
      const title = prompt("Edit Vault title", entry.title)?.trim();
      if (!title) return;
      const amountText = prompt("Edit estimated price", String(entry.estimatedPrice?.amount ?? ""))?.trim();
      const amount = amountText ? Number(amountText) : undefined;
      if (amountText && (amount === undefined || !Number.isFinite(amount) || amount < 0)) {
        alert("Enter a valid non-negative price.");
        return;
      }
      await sendMessage({
        type: "UPDATE_ENTRY",
        id,
        updates: {
          title,
          estimatedPrice: amount !== undefined ? { amount, currency: entry.estimatedPrice?.currency ?? state.settings.currency, confidence: "medium" } : entry.estimatedPrice
        }
      });
    } else if (action === "open") {
      const entry = state.entries.find((item) => item.id === id);
      if (!entry) return;
      openSourcePage(entry.sourceUrl);
    } else if (isEntryAction(action)) {
      await sendMessage({ type: "ENTRY_ACTION", id, action });
    } else {
      throw new Error("Unknown Vault action.");
    }
    if (action !== "open") {
      state = await sendMessage<ExtensionState>({ type: "GET_STATE" });
      render();
    }
  } catch (error) {
    showDashboardError(error);
  }
}

function text(id: string, value: string): void {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function escapeHtml(value = ""): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char] ?? char);
}

function escapeAttr(value = ""): string {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

function parseFilterAmount(value: string | undefined, fallback: number): number {
  if (!value?.trim()) return fallback;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : fallback;
}

function isEntryAction(action: string): action is EntryActionRequest["action"] {
  return ["abandon", "extend", "continue", "purchase", "delete", "restoreSavings", "excludeSavings"].includes(action);
}

function openSourcePage(sourceUrl: string): void {
  if (!/^https?:\/\//i.test(sourceUrl)) {
    showDashboardError("This Vault entry does not have a valid product page URL.");
    return;
  }
  if (globalThis.chrome?.tabs) {
    void chrome.tabs.create({ url: sourceUrl });
  } else {
    window.open(sourceUrl, "_blank", "noopener,noreferrer");
  }
}

function showDashboardError(error: unknown): void {
  alert(error instanceof Error ? error.message : "ImpulseVault request failed.");
}
