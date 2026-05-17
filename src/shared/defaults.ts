import type { UserSettings } from "./types";

export const SUPPORTED_DOMAINS = [
  "amazon.com",
  "bestbuy.com",
  "target.com",
  "walmart.com",
  "ebay.com",
  "etsy.com"
];

export const DEFAULT_SETTINGS: UserSettings = {
  onboardingComplete: false,
  defaultCoolingOffMinutes: 24 * 60,
  frictionLevel: "standard",
  currency: "USD",
  locale: "en-US",
  notificationsEnabled: false,
  detailedNotifications: false,
  disabledDomains: [],
  supportedDomains: SUPPORTED_DOMAINS,
  debugMode: false
};

export const EXTENSION_NAME = "ImpulseVault";
