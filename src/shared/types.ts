export type VaultEntryStatus = "locked" | "unlocked" | "abandoned" | "continued" | "purchased" | "deleted";
export type EntryType = "product" | "cart" | "unknown";
export type FrictionLevel = "gentle" | "standard" | "strict";
export type Confidence = "high" | "medium" | "low";

export interface MoneyEstimate {
  amount: number;
  currency: string;
  confidence: Confidence;
}

export interface VaultEntry {
  id: string;
  createdAt: string;
  updatedAt: string;
  merchantDomain: string;
  merchantName?: string;
  sourceUrl: string;
  flowKey: string;
  entryType: EntryType;
  title: string;
  estimatedPrice?: MoneyEstimate;
  quantity?: number;
  imageUrl?: string;
  status: VaultEntryStatus;
  lock: {
    coolingOffMinutes: number;
    unlockAt: string;
    extendedCount: number;
  };
  savings: {
    countsTowardSavings: boolean;
    savedAmount?: number;
    savedAt?: string;
  };
  metadata: {
    adapterId?: string;
    detectionConfidence: number;
    userEdited: boolean;
    notes?: string;
  };
}

export interface UserSettings {
  onboardingComplete: boolean;
  defaultCoolingOffMinutes: number;
  frictionLevel: FrictionLevel;
  currency: string;
  locale: string;
  notificationsEnabled: boolean;
  detailedNotifications: boolean;
  disabledDomains: string[];
  supportedDomains: string[];
  debugMode: boolean;
}

export interface PageContext {
  merchantDomain: string;
  merchantName?: string;
  sourceUrl: string;
  title: string;
  entryType: EntryType;
  estimatedPrice?: MoneyEstimate;
  quantity?: number;
  imageUrl?: string;
  adapterId?: string;
  detectionConfidence: number;
  flowKey?: string;
}

export interface VaultStats {
  estimatedSavings: number;
  monthlySavings: number;
  pendingLockedValue: number;
  lockedCount: number;
  unlockedCount: number;
  abandonedCount: number;
  continuedCount: number;
  purchasedCount: number;
  pausedCount: number;
}

export interface VaultExportV1 {
  version: 1;
  exportedAt: string;
  settings: UserSettings;
  entries: VaultEntry[];
}

export interface InterceptPurchaseRequest {
  type: "INTERCEPT_PURCHASE";
  context: PageContext;
}

export interface ManualVaultRequest {
  type: "MANUAL_VAULT_CURRENT_PAGE";
  context: PageContext;
}

export interface GetStateRequest {
  type: "GET_STATE";
}

export interface UpdateEntryRequest {
  type: "UPDATE_ENTRY";
  id: string;
  updates: Partial<VaultEntry>;
}

export interface EntryActionRequest {
  type: "ENTRY_ACTION";
  id: string;
  action: "abandon" | "extend" | "continue" | "purchase" | "delete" | "restoreSavings" | "excludeSavings";
}

export interface SaveSettingsRequest {
  type: "SAVE_SETTINGS";
  settings: Partial<UserSettings>;
}

export interface DataControlRequest {
  type: "DATA_CONTROL";
  action: "export" | "import" | "deleteAll" | "resetSettings";
  payload?: unknown;
}

export interface OpenPageRequest {
  type: "OPEN_PAGE";
  page: "dashboard" | "settings" | "onboarding";
}

export type ExtensionRequest =
  | InterceptPurchaseRequest
  | ManualVaultRequest
  | GetStateRequest
  | UpdateEntryRequest
  | EntryActionRequest
  | SaveSettingsRequest
  | DataControlRequest
  | OpenPageRequest;

export interface ExtensionState {
  settings: UserSettings;
  entries: VaultEntry[];
  stats: VaultStats;
}

export interface ExtensionResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}
