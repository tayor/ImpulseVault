import { sendMessage } from "./shared/browser";
import type { FrictionLevel } from "./shared/types";

let cooldown = 1440;
let friction: FrictionLevel = "standard";

const cooldowns = [
  [60, "1 hour", "Quick pause", false],
  [720, "12 hours", "Half a day", false],
  [1440, "24 hours", "Recommended", false],
  [4320, "3 days", "Take your time", false],
  [10080, "7 days", "Maximum pause", false],
  [0, "Custom", "Set your own", true]
] as const;

const frictions: Array<[FrictionLevel, string, string]> = [
  ["gentle", "Gentle", "A small nudge and easy access to your items."],
  ["standard", "Standard", "Balanced protection with clear reminders."],
  ["strict", "Strict", "Stronger barriers to help you resist impulse buys."]
];

renderChoices();

document.querySelector("#startButton")?.addEventListener("click", () => {
  void completeOnboarding().catch(showOnboardingError);
});

document.querySelector("#privacyButton")?.addEventListener("click", () => window.open("https://tayor.github.io/ImpulseVault/privacy.html", "_blank", "noreferrer"));

function renderChoices(): void {
  const cooldownRoot = document.querySelector("#cooldownChoices");
  if (cooldownRoot) {
    cooldownRoot.innerHTML = cooldowns.map(([minutes, label, sub, custom]) => {
      const selected = custom ? !cooldowns.some(([preset, , , isCustom]) => !isCustom && preset === cooldown) : minutes === cooldown;
      return `<button class="choice ${selected ? "selected" : ""}" data-cooldown="${minutes}" data-custom="${custom ? "true" : "false"}"><span class="check">${selected ? "✓" : ""}</span><b>${label}</b><span class="muted">${sub}</span></button>`;
    }).join("");
    cooldownRoot.querySelectorAll<HTMLButtonElement>("[data-cooldown]").forEach((button) => button.addEventListener("click", () => {
      if (button.dataset.custom === "true") {
        const hours = Number(prompt("Custom cooling-off period in hours", "24"));
        if (!Number.isFinite(hours) || hours <= 0) return;
        cooldown = Math.round(hours * 60);
      } else {
        cooldown = Number(button.dataset.cooldown);
      }
      renderChoices();
    }));
  }
  const frictionRoot = document.querySelector("#frictionChoices");
  if (frictionRoot) {
    frictionRoot.innerHTML = frictions.map(([value, label, sub]) => `<button class="choice ${value === friction ? "selected" : ""}" data-friction="${value}"><span class="check">${value === friction ? "✓" : ""}</span><b>${label}</b><span class="muted">${sub}</span></button>`).join("");
    frictionRoot.querySelectorAll<HTMLButtonElement>("[data-friction]").forEach((button) => button.addEventListener("click", () => {
      friction = button.dataset.friction as FrictionLevel;
      renderChoices();
    }));
  }
}

async function completeOnboarding(): Promise<void> {
  const notificationsEnabled = Boolean(document.querySelector<HTMLInputElement>("#notificationsToggle")?.checked);
  const chromeApi = (globalThis as typeof globalThis & { chrome?: typeof chrome }).chrome;
  const notificationsGranted = notificationsEnabled && chromeApi?.permissions
    ? await chromeApi.permissions.request({ permissions: ["notifications"] })
    : notificationsEnabled;
  await sendMessage({
    type: "SAVE_SETTINGS",
    settings: { onboardingComplete: true, defaultCoolingOffMinutes: cooldown, frictionLevel: friction, notificationsEnabled: notificationsGranted }
  });
  await sendMessage({ type: "OPEN_PAGE", page: "dashboard" });
  window.close();
}

function showOnboardingError(error: unknown): void {
  alert(error instanceof Error ? error.message : "ImpulseVault request failed.");
}
