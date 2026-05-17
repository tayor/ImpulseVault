const globalScope = window as Window & { __impulseVaultReady?: boolean };
const SETTINGS_KEY = "impulseVault.settings";
const DEFAULT_CONTENT_SETTINGS: ContentSettings = { disabledDomains: [], frictionLevel: "standard" };
let contentSettings = DEFAULT_CONTENT_SETTINGS;
let bypassUntil = 0;

type EntryType = "product" | "cart" | "unknown";

interface MoneyEstimate {
  amount: number;
  currency: string;
  confidence: "high" | "medium" | "low";
}

interface PageContext {
  merchantDomain: string;
  merchantName?: string;
  sourceUrl: string;
  title: string;
  entryType: EntryType;
  estimatedPrice?: MoneyEstimate;
  imageUrl?: string;
  adapterId?: string;
  detectionConfidence: number;
  flowKey?: string;
}

interface VaultEntry {
  id: string;
  merchantDomain: string;
  merchantName?: string;
  title: string;
  imageUrl?: string;
  estimatedPrice?: MoneyEstimate;
  lock: { unlockAt: string };
}

interface ExtensionResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

interface ContentSettings {
  disabledDomains: string[];
  frictionLevel: "gentle" | "standard" | "strict";
}

interface SiteAdapter {
  id: string;
  domains: string[];
  purchaseButtonSelectors: string[];
  purchaseTextPatterns: RegExp[];
  cartTextPatterns: RegExp[];
  titleSelectors: string[];
  priceSelectors: string[];
  imageSelectors: string[];
  entryType: EntryType;
}

const adapters: SiteAdapter[] = [
  adapter("amazon", ["amazon.com"], ["#buy-now-button", "input[name='proceedToRetailCheckout']", "input[name='placeYourOrder1']", "[data-action='checkout']"], "product"),
  adapter("bestbuy", ["bestbuy.com"], [".buy-now-button", ".checkout-buttons__checkout", "button[data-track='Checkout - Top']", "button[data-track='Buy Now']"], "product"),
  adapter("target", ["target.com"], ["button[data-test='checkout-button']", "button[data-test='buy-now-button']", "a[href*='/checkout']"], "cart"),
  adapter("walmart", ["walmart.com"], [
    "button[data-automation-id='checkoutBtn']",
    "button[data-testid='checkout-button']",
    "button[data-testid='buy-now-button']",
    "button[data-testid='add-to-cart-button']",
    "button[data-automation-id='add-to-cart']",
    "button[aria-label*='Add to cart']",
    "button[aria-label*='Proceed to checkout']",
    "a[href*='/checkout']"
  ], "cart", [/add to cart/i]),
  adapter("ebay", ["ebay.com"], ["#binBtn_btn_1", "a[aria-label*='Buy It Now']", "button[aria-label*='Checkout']", "a[href*='checkout']"], "product"),
  adapter("etsy", ["etsy.com"], ["button[data-buy-box-region='add-to-cart-form'] + button", "button[name='submit_attempt']", "a[href*='/checkout']"], "product")
];

if (!globalScope.__impulseVaultReady) {
  globalScope.__impulseVaultReady = true;
  void refreshContentSettings();
  chrome.storage?.onChanged?.addListener((changes, areaName) => {
    if (areaName === "local" && changes[SETTINGS_KEY]) {
      contentSettings = normalizeContentSettings(changes[SETTINGS_KEY].newValue);
    }
  });
  document.addEventListener("click", onClick, true);
  document.addEventListener("submit", onSubmit, true);
  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request?.type !== "PING_IMPULSEVAULT_CONTENT") return false;
    sendResponse({ ok: true });
    return true;
  });
}

async function onClick(event: MouseEvent): Promise<void> {
  if (Date.now() < bypassUntil) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const decision = shouldInterceptElement(target);
  if (!decision) return;
  if (decision.confidence < 0.7) return;
  if (isDomainDisabled(normalizeDomain(location.hostname))) return;
  if (decision.confidence < 0.85 && contentSettings.frictionLevel !== "strict" && !confirm("ImpulseVault detected a possible checkout action. Pause it in your Vault?")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const context = extractPageContext(decision.confidence, decision.adapterId);
  try {
    const response = (await chrome.runtime.sendMessage({ type: "INTERCEPT_PURCHASE", context })) as ExtensionResponse<{ entry: VaultEntry; state?: { settings?: ContentSettings } }>;
    if (!response.ok || !response.data) {
      showToast(response.error ?? "ImpulseVault could not pause this purchase.");
      return;
    }
    const settings = response.data.state?.settings ?? contentSettings;
    showVaultModal(response.data.entry, target, settings.frictionLevel);
  } catch {
    showToast("ImpulseVault could not pause this purchase. Please try again.");
  }
}

function onSubmit(event: SubmitEvent): void {
  if (Date.now() < bypassUntil) return;
  const form = event.target instanceof HTMLFormElement ? event.target : null;
  if (!form) return;
  const label = `${form.action} ${form.textContent ?? ""}`;
  if (!/checkout|place order|complete purchase|pay now/i.test(label)) return;
  if (isDomainDisabled(normalizeDomain(location.hostname))) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  void chrome.runtime.sendMessage({ type: "INTERCEPT_PURCHASE", context: extractPageContext(0.76) }).then((response: ExtensionResponse<{ entry: VaultEntry; state?: { settings?: ContentSettings } }>) => {
    if (response.ok && response.data) showVaultModal(response.data.entry, form, response.data.state?.settings?.frictionLevel ?? contentSettings.frictionLevel);
    else showToast(response.error ?? "ImpulseVault could not pause this purchase.");
  }).catch(() => {
    showToast("ImpulseVault could not pause this purchase. Please try again.");
  });
}

function showVaultModal(entry: VaultEntry, originalTarget: Element, frictionLevel: ContentSettings["frictionLevel"]): void {
  document.getElementById("impulsevault-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "impulsevault-overlay";
  const root = overlay.attachShadow({ mode: "open" });
  const canOverride = frictionLevel !== "strict";
  root.innerHTML = `
    <style>
      :host{all:initial}
      .backdrop{position:fixed;inset:0;z-index:2147483647;background:rgba(9,18,38,.62);display:grid;place-items:center;font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:#061740}
      .modal{width:min(500px,calc(100vw - 32px));background:#fbfcff;border:1px solid #dbe3f2;border-radius:18px;box-shadow:0 24px 70px rgba(4,13,31,.28);overflow:hidden}
      .body{padding:28px 34px;text-align:center}
      .top{display:flex;align-items:center;justify-content:space-between;padding:20px 28px 0}.brand{display:flex;gap:12px;align-items:center;font-weight:800;font-size:20px}.logo{width:36px;height:36px;border-radius:12px;background:#1558ff;color:white;display:grid;place-items:center}.close{border:0;background:transparent;font-size:28px;color:#64708b;cursor:pointer}
      .lock{margin:10px auto 18px;width:70px;height:70px;border-radius:50%;background:#f0ecff;color:#4b28d5;display:grid;place-items:center;font-size:34px}
      h1{font-size:25px;line-height:1.15;margin:0 0 12px;color:#061740}p{font-size:15px;line-height:1.55;color:#627092;margin:0}
      .count{margin:24px 0 16px;border:1px solid #dfe6f4;border-radius:12px;padding:16px;display:flex;align-items:center;justify-content:center;gap:16px}.count strong{font-size:40px;color:#4b28d5;font-weight:700}
      .amount{text-align:left;margin:0 0 16px;color:#627092}.amount strong{color:#061740}
      .item{display:flex;align-items:center;gap:14px;border:1px solid #dfe6f4;border-radius:12px;padding:12px;text-align:left}.item img{width:62px;height:62px;object-fit:cover;border-radius:10px;background:#f3f5fa}.item b{display:block;font-size:13px}.item span{font-size:13px;color:#627092}.pill{margin-left:auto;background:#f0ecff;color:#4b28d5;border-radius:9px;padding:7px 10px;font-size:12px;font-weight:700}
      .actions{display:grid;gap:10px;margin-top:20px}.primary,.secondary,.link{border-radius:9px;font-weight:750;font-size:15px;padding:13px 16px;cursor:pointer}.primary{border:0;background:#1558ff;color:white}.secondary{border:1px solid #1558ff;background:white;color:#1558ff}.link{border:0;background:transparent;color:#4b28d5}
      .foot{border-top:1px solid #e3e9f5;padding:15px 28px;color:#657392;font-size:13px;text-align:left}
    </style>
    <div class="backdrop" role="dialog" aria-modal="true" aria-labelledby="iv-title">
      <section class="modal">
        <div class="top"><div class="brand"><span class="logo">🔒</span>ImpulseVault</div><button class="close" aria-label="Close">×</button></div>
        <div class="body">
          <div class="lock">🔒</div>
          <h1 id="iv-title">This purchase is now in your Vault</h1>
          <p>We've paused checkout to give you a cooling-off period. You can review it in your Vault or continue browsing.</p>
          <div class="count"><span>Unlocks in</span><strong>${timeLeft(entry.lock.unlockAt).replace(" left", "")}</strong></div>
          <div class="amount">Estimated amount paused: <strong>${formatMoney(entry.estimatedPrice?.amount ?? 0, entry.estimatedPrice?.currency ?? "USD")}</strong></div>
          <div class="item">${entry.imageUrl ? `<img src="${escapeAttr(entry.imageUrl)}" alt="">` : ""}<div><b>${escapeHtml(entry.merchantName ?? entry.merchantDomain)}</b><span>${escapeHtml(entry.title)}</span></div><span class="pill">Locked</span></div>
          <div class="actions"><button class="primary" data-action="vault">View Vault</button><button class="secondary" data-action="close">Keep browsing</button>${canOverride ? `<button class="link" data-action="override">${frictionLevel === "standard" ? "Emergency override" : "Continue now"}</button>` : ""}</div>
        </div>
        <div class="foot">● Stored locally on this device</div>
      </section>
    </div>`;
  root.querySelector("[data-action='vault']")?.addEventListener("click", () => {
    void chrome.runtime.sendMessage({ type: "OPEN_PAGE", page: "dashboard" }).catch(() => showToast("ImpulseVault could not open the Vault."));
  });
  root.querySelectorAll("[data-action='close'], .close").forEach((button) => button.addEventListener("click", () => overlay.remove()));
  root.querySelector("[data-action='override']")?.addEventListener("click", () => {
    if (frictionLevel === "standard" && !confirm("Continue this purchase before the cooling-off period ends?")) return;
    overlay.remove();
    continueOriginalAction(originalTarget);
  });
  document.documentElement.append(overlay);
}

function showToast(message: string): void {
  const toast = document.createElement("div");
  toast.textContent = message;
  toast.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483647;background:#061740;color:white;padding:12px 14px;border-radius:10px;font:14px system-ui";
  document.documentElement.append(toast);
  setTimeout(() => toast.remove(), 3500);
}

function escapeHtml(value = ""): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char] ?? char);
}

function escapeAttr(value = ""): string {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

async function refreshContentSettings(): Promise<void> {
  try {
    const result = await chrome.storage.local.get(SETTINGS_KEY);
    contentSettings = normalizeContentSettings(result[SETTINGS_KEY]);
  } catch {
    contentSettings = DEFAULT_CONTENT_SETTINGS;
  }
}

function normalizeContentSettings(value: unknown): ContentSettings {
  const source = typeof value === "object" && value !== null ? value as Partial<ContentSettings> : {};
  const frictionLevel = source.frictionLevel === "gentle" || source.frictionLevel === "strict" ? source.frictionLevel : "standard";
  return {
    disabledDomains: Array.isArray(source.disabledDomains)
      ? source.disabledDomains.filter((domain): domain is string => typeof domain === "string").map((domain) => normalizeDomain(domain)).filter(Boolean)
      : [],
    frictionLevel
  };
}

function isDomainDisabled(host: string): boolean {
  return contentSettings.disabledDomains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function continueOriginalAction(target: Element): void {
  bypassUntil = Date.now() + 4000;
  const control = target.closest<HTMLElement>("button, a, input[type='submit'], input[type='button'], [role='button']");
  if (control) {
    control.click();
    return;
  }
  const link = target.closest<HTMLAnchorElement>("a[href]");
  if (link?.href) {
    location.href = link.href;
    return;
  }
  const form = target instanceof HTMLFormElement ? target : target.closest<HTMLFormElement>("form");
  if (form) {
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.submit();
    return;
  }
  if (target instanceof HTMLElement) target.click();
}

function adapter(id: string, domains: string[], selectors: string[], entryType: EntryType, cartTextPatterns: RegExp[] = []): SiteAdapter {
  return {
    id,
    domains,
    purchaseButtonSelectors: selectors,
    purchaseTextPatterns: [/^checkout$/i, /check out/i, /buy now/i, /place order/i, /pay now/i, /complete purchase/i, /proceed to (?:checkout|payment)/i, /continue to checkout/i, /confirm order/i],
    cartTextPatterns,
    titleSelectors: ["#productTitle", "h1", "[data-test='product-title']", "[itemprop='name']", ".x-item-title__mainTitle", ".wt-text-body-01"],
    priceSelectors: [
      "[itemprop='price'][content]",
      ".a-price .a-offscreen",
      ".a-price",
      ".a-price-whole",
      "[data-testid='price']",
      "[data-testid='price-wrap']",
      "[data-test='product-price']",
      ".priceView-customer-price span",
      ".x-price-primary",
      "[data-buy-box-region='price']",
      "[aria-pressed='true']",
      "[aria-checked='true']",
      "[data-testid*='variant']",
      "[data-testid*='option']",
      "[data-selector='listing-page-cart']",
      "[data-selector='cart-summary']",
      ".wt-text-title-03"
    ],
    imageSelectors: ["#landingImage", "img[data-old-hires]", "[data-testid='hero-image'] img", "[itemprop='image']", ".ux-image-carousel-item img", "img"],
    entryType
  };
}

function shouldInterceptElement(element: Element): { confidence: number; adapterId?: string } | null {
  const target = element.closest("button, a, input[type='submit'], input[type='button'], [role='button']");
  if (!target) return null;
  const activeAdapter = adapterForLocation();
  if (!activeAdapter) return null;
  if (activeAdapter.purchaseButtonSelectors.some((selector) => safeMatches(target, selector))) return { confidence: 0.95, adapterId: activeAdapter.id };
  const label = buttonLabel(target);
  if (/\bwishlist\b/i.test(label) || /\bsave for later\b/i.test(label)) return null;
  if (/\badd to cart\b/i.test(label)) {
    return activeAdapter.cartTextPatterns.some((pattern) => pattern.test(label)) ? { confidence: 0.95, adapterId: activeAdapter.id } : null;
  }
  const matchesText = activeAdapter.purchaseTextPatterns.some((pattern) => pattern.test(label));
  const pathLooksCheckout = /checkout|cart|payment|order/i.test(location.pathname);
  if (matchesText && pathLooksCheckout) return { confidence: 0.78, adapterId: activeAdapter.id };
  if (matchesText) return { confidence: 0.62, adapterId: activeAdapter.id };
  return null;
}

function extractPageContext(confidence = 0.5, adapterId?: string): PageContext {
  const activeAdapter = adapterForLocation();
  const effectiveAdapterId = adapterId ?? activeAdapter?.id;
  const domain = normalizeDomain(location.hostname);
  const title = siteSpecificTitle(effectiveAdapterId) || firstText(activeAdapter?.titleSelectors ?? []) || document.title || "Paused purchase";
  const contextTitle = sanitizeText(title, "Paused purchase");
  const price = firstMoney(activeAdapter?.priceSelectors ?? []) ?? titleFallbackMoney(contextTitle, effectiveAdapterId);
  return {
    merchantDomain: domain,
    merchantName: merchantNameFromDomain(domain),
    sourceUrl: location.href,
    title: contextTitle,
    entryType: activeAdapter?.entryType ?? "unknown",
    estimatedPrice: price,
    imageUrl: firstImage(activeAdapter?.imageSelectors ?? []),
    adapterId: effectiveAdapterId,
    detectionConfidence: confidence,
    flowKey: makeFlowKey(location.href, contextTitle, domain)
  };
}

function adapterForLocation(): SiteAdapter | undefined {
  const host = normalizeDomain(location.hostname);
  return adapters.find((item) => item.domains.some((domain) => host === domain || host.endsWith(`.${domain}`)));
}

function buttonLabel(element: Element): string {
  if (element instanceof HTMLInputElement) return element.value || element.ariaLabel || "";
  return `${element.getAttribute("aria-label") ?? ""} ${element.textContent ?? ""}`.replace(/\s+/g, " ").trim();
}

function firstText(selectors: string[]): string {
  for (const selector of selectors) {
    const element = document.querySelector(selector);
    const value = element?.getAttribute("content") || element?.getAttribute("value") || element?.textContent || "";
    if (value.trim()) return value.trim();
  }
  return "";
}

function siteSpecificTitle(adapterId?: string): string {
  if (adapterId === "etsy" && location.pathname.startsWith("/cart")) {
    for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>("main a[href*='/listing/']"))) {
      const value = link.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (value.length > 12 && !/add to cart|favorite|shop|seller/i.test(value)) return value;
    }
  }
  if (adapterId === "target" && location.pathname.startsWith("/cart")) {
    const lines = (document.body?.textContent ?? "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const markerIndex = lines.findIndex((line) => /^\d+\s+items?\s+at\b/i.test(line));
    if (markerIndex >= 0) {
      for (const line of lines.slice(markerIndex + 1, markerIndex + 8)) {
        if (line.length > 12 && !/^\d+$/.test(line) && !/save for later|shipping|delivery|pickup/i.test(line)) return line;
      }
    }
  }
  if (adapterId === "bestbuy" && location.pathname.startsWith("/cart")) {
    for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href*='/product/'], a[href*='/site/']"))) {
      const value = link.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (value.length > 12 && !/cart|checkout|order status|saved items/i.test(value)) return value;
    }
  }
  return "";
}

function firstMoney(selectors: string[]): MoneyEstimate | undefined {
  const candidates: string[] = [];
  for (const selector of selectors) {
    for (const element of Array.from(document.querySelectorAll(selector))) {
      const value = priceText(element);
      if (value) candidates.push(value);
    }
  }
  const labeled = labeledMoneyText();
  if (labeled) candidates.push(labeled);
  const parsed = candidates.map((candidate) => parseMoney(candidate.replace(/[^\d$€£.,]/g, " "))).filter((price): price is MoneyEstimate => Boolean(price));
  return parsed.find((price) => price.amount > 0);
}

function priceText(element: Element): string {
  const explicit = element.getAttribute("content") || element.getAttribute("value") || element.textContent || "";
  const whole = element.querySelector(".a-price-whole")?.textContent?.replace(/[^\d,]/g, "") ?? "";
  const fraction = element.querySelector(".a-price-fraction")?.textContent?.replace(/\D/g, "") ?? "";
  if (whole) {
    const symbol = element.querySelector(".a-price-symbol")?.textContent?.trim() || explicit.match(/[$€£]/)?.[0] || "$";
    return `${symbol}${whole}${fraction ? `.${fraction.padEnd(2, "0").slice(0, 2)}` : ""}`;
  }
  return explicit;
}

function labeledMoneyText(): string {
  const text = document.body?.textContent?.replace(/\s+/g, " ") ?? "";
  const match = text.match(/(?:order\s+total|estimated\s+total|grand\s+total|total|subtotal|items?\s+total)[^$€£]{0,100}([$€£]\s?[0-9][0-9,]*(?:\.[0-9]{2})?)/i);
  return match?.[1] ?? "";
}

function titleFallbackMoney(title: string, adapterId?: string): MoneyEstimate | undefined {
  if (adapterId !== "walmart") return undefined;
  return parseMoney(title);
}

function firstImage(selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const element = document.querySelector<HTMLImageElement>(selector);
    const raw = element?.src || element?.getAttribute("data-old-hires") || element?.getAttribute("content") || "";
    if (!raw) continue;
    try {
      return new URL(raw, location.href).href;
    } catch {
      return raw;
    }
  }
  return undefined;
}

function safeMatches(element: Element, selector: string): boolean {
  try {
    return element.matches(selector) || Boolean(element.closest(selector));
  } catch {
    return false;
  }
}

function parseMoney(text: string): MoneyEstimate | undefined {
  const match = text.replace(/\s+/g, " ").match(/([$€£])\s?([0-9][0-9,]*(?:\.[0-9]{2})?)/);
  if (!match) return undefined;
  const amount = Number(match[2].replace(/,/g, ""));
  if (!Number.isFinite(amount)) return undefined;
  return { amount, currency: match[1] === "$" ? "USD" : match[1] === "€" ? "EUR" : "GBP", confidence: "medium" };
}

function formatMoney(amount = 0, currency = "USD", locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);
}

function timeLeft(unlockAt: string): string {
  const minutes = Math.ceil(Math.max(0, new Date(unlockAt).getTime() - Date.now()) / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days) return `${days}d ${hours}h left`;
  if (hours) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

function sanitizeText(value = "", fallback = "Untitled item"): string {
  const cleaned = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 180) || fallback;
}

function normalizeDomain(value: string): string {
  try {
    const hostname = value.includes("://") ? new URL(value).hostname : value;
    return hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return value.replace(/^www\./, "").toLowerCase();
  }
}

function merchantNameFromDomain(domain: string): string {
  const first = normalizeDomain(domain).split(".")[0] || domain;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function makeFlowKey(sourceUrl: string, title: string, domain: string): string {
  let urlKey = sourceUrl;
  try {
    const url = new URL(sourceUrl);
    for (const param of ["utm_source", "utm_medium", "utm_campaign", "fbclid"]) url.searchParams.delete(param);
    url.hash = "";
    urlKey = `${normalizeDomain(url.hostname)}${url.pathname}`;
  } catch {
    urlKey = sourceUrl.split("#")[0].split("?")[0];
  }
  return `${normalizeDomain(domain)}::${urlKey}::${title.trim().toLowerCase().slice(0, 90)}`;
}
