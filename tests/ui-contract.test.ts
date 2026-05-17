import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("UI contract", () => {
  it("keeps popup affordances required by the PRD and mockups", () => {
    const html = readFileSync("src/popup.html", "utf8");
    for (const id of ["manualVaultButton", "siteEnabled", "recentList", "dashboardButton", "settingsButton", "disableSiteButton"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("keeps onboarding setup controls", () => {
    const html = readFileSync("src/onboarding.html", "utf8");
    for (const id of ["cooldownChoices", "frictionChoices", "notificationsToggle", "startButton"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("keeps dashboard and data-control surfaces", () => {
    const dashboard = readFileSync("src/dashboard.html", "utf8");
    const settings = readFileSync("src/settings.html", "utf8");
    for (const id of ["vaultGrid", "estimatedSavings", "pendingValue", "unlockedItems", "pausedCount", "statusFilter", "merchantFilter", "minPriceFilter", "maxPriceFilter"]) {
      expect(dashboard).toContain(`id="${id}"`);
    }
    for (const id of ["exportButton", "importButton", "deleteAllButton", "resetSettingsButton", "domainList", "notifications"]) {
      expect(settings).toContain(`id="${id}"`);
    }
  });
});
