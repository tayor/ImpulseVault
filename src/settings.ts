import { sendMessage } from "./shared/browser";
import type { ExtensionState, UserSettings, VaultExportV1 } from "./shared/types";

let state: ExtensionState;

void init().catch(showSettingsError);

async function init(): Promise<void> {
  state = await sendMessage<ExtensionState>({ type: "GET_STATE" });
  populate();
  bind();
}

function populate(): void {
  setValue("cooldown", String(state.settings.defaultCoolingOffMinutes));
  setValue("friction", state.settings.frictionLevel);
  setValue("currency", state.settings.currency);
  setValue("locale", state.settings.locale);
  setChecked("notifications", state.settings.notificationsEnabled);
  setChecked("detailedNotifications", state.settings.detailedNotifications);
  const root = document.querySelector("#domainList");
  if (root) {
    root.replaceChildren(...state.settings.supportedDomains.map((domain) => {
      const row = document.createElement("label");
      row.className = "domain-row";
      const label = document.createElement("span");
      label.textContent = domain;
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.domain = domain;
      checkbox.checked = !state.settings.disabledDomains.includes(domain);
      row.append(label, checkbox);
      return row;
    }));
  }
}

function bind(): void {
  document.querySelector("#saveButton")?.addEventListener("click", save);
  document.querySelector("#exportButton")?.addEventListener("click", exportData);
  document.querySelector("#importButton")?.addEventListener("click", () => document.querySelector<HTMLInputElement>("#importFile")?.click());
  document.querySelector("#importFile")?.addEventListener("change", importData);
  document.querySelector("#deleteAllButton")?.addEventListener("click", deleteAll);
  document.querySelector("#resetSettingsButton")?.addEventListener("click", resetOnlySettings);
}

async function save(): Promise<void> {
  try {
    const disabledDomains = Array.from(document.querySelectorAll<HTMLInputElement>("[data-domain]")).filter((input) => !input.checked).map((input) => input.dataset.domain ?? "");
    const settings: Partial<UserSettings> = {
      defaultCoolingOffMinutes: Number(value("cooldown")),
      frictionLevel: value("friction") as UserSettings["frictionLevel"],
      currency: value("currency"),
      locale: value("locale"),
      notificationsEnabled: checked("notifications"),
      detailedNotifications: checked("detailedNotifications"),
      disabledDomains
    };
    const chromeApi = (globalThis as typeof globalThis & { chrome?: typeof chrome }).chrome;
    if (settings.notificationsEnabled && chromeApi?.permissions) {
      settings.notificationsEnabled = await chromeApi.permissions.request({ permissions: ["notifications"] });
    }
    state.settings = await sendMessage<UserSettings>({ type: "SAVE_SETTINGS", settings });
    status("Settings saved.");
    populate();
  } catch (error) {
    showSettingsError(error);
  }
}

async function resetOnlySettings(): Promise<void> {
  if (!confirm("Reset settings to defaults? Vault entries will stay in place.")) return;
  try {
    state = await sendMessage<ExtensionState>({ type: "DATA_CONTROL", action: "resetSettings" });
    status("Settings reset to defaults.");
    populate();
  } catch (error) {
    showSettingsError(error);
  }
}

async function exportData(): Promise<void> {
  try {
    const data = await sendMessage<VaultExportV1>({ type: "DATA_CONTROL", action: "export" });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `impulsevault-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    status("Export prepared locally.");
  } catch (error) {
    showSettingsError(error);
  }
}

async function importData(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text()) as unknown;
    state = await sendMessage<ExtensionState>({ type: "DATA_CONTROL", action: "import", payload });
    status("Import complete.");
    populate();
  } catch (error) {
    showSettingsError(error);
  } finally {
    input.value = "";
  }
}

async function deleteAll(): Promise<void> {
  if (!confirm("Delete all Vault entries, savings history, and settings? This cannot be undone.")) return;
  try {
    state = await sendMessage<ExtensionState>({ type: "DATA_CONTROL", action: "deleteAll" });
    status("All local Vault data was deleted.");
    populate();
  } catch (error) {
    showSettingsError(error);
  }
}

function value(id: string): string {
  return document.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)?.value ?? "";
}

function setValue(id: string, next: string): void {
  const element = document.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
  if (element) element.value = next;
}

function checked(id: string): boolean {
  return Boolean(document.querySelector<HTMLInputElement>(`#${id}`)?.checked);
}

function setChecked(id: string, next: boolean): void {
  const element = document.querySelector<HTMLInputElement>(`#${id}`);
  if (element) element.checked = next;
}

function status(message: string): void {
  const element = document.querySelector("#dataStatus");
  if (element) element.textContent = message;
}

function showSettingsError(error: unknown): void {
  status(error instanceof Error ? error.message : "ImpulseVault request failed.");
}
