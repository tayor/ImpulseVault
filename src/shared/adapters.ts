import type { EntryType, MoneyEstimate, PageContext } from "./types";
import { makeFlowKey, merchantNameFromDomain, normalizeDomain, parseMoney, sanitizeText, sameBaseDomain } from "./utils";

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

export function supportedBaseDomains(): string[] {
  return adapters.flatMap((item) => item.domains);
}

export function adapterForLocation(locationLike: Location | URL = location): SiteAdapter | undefined {
  const host = normalizeDomain(locationLike.hostname);
  return adapters.find((item) => item.domains.some((domain) => sameBaseDomain(host, domain)));
}

export function shouldInterceptElement(element: Element, locationLike: Location | URL = location): { confidence: number; adapterId?: string } | null {
  const target = element.closest("button, a, input[type='submit'], input[type='button'], [role='button']");
  if (!target) return null;
  const activeAdapter = adapterForLocation(locationLike);
  if (!activeAdapter) return null;
  if (activeAdapter.purchaseButtonSelectors.some((selector) => safeMatches(target, selector))) {
    return { confidence: 0.95, adapterId: activeAdapter.id };
  }
  const label = buttonLabel(target);
  if (/\bwishlist\b/i.test(label) || /\bsave for later\b/i.test(label)) return null;
  if (/\badd to cart\b/i.test(label)) {
    return activeAdapter.cartTextPatterns.some((pattern) => pattern.test(label)) ? { confidence: 0.95, adapterId: activeAdapter.id } : null;
  }
  const matchesText = activeAdapter.purchaseTextPatterns.some((pattern) => pattern.test(label));
  const pathLooksCheckout = /checkout|cart|payment|order/i.test(locationLike.pathname);
  if (matchesText && pathLooksCheckout) return { confidence: 0.78, adapterId: activeAdapter.id };
  if (matchesText) return { confidence: 0.62, adapterId: activeAdapter.id };
  return null;
}

export function extractPageContext(confidence = 0.5, adapterId?: string): PageContext {
  const activeAdapter = adapterForLocation();
  const effectiveAdapterId = adapterId ?? activeAdapter?.id;
  const domain = normalizeDomain(location.hostname);
  const title = siteSpecificTitle(effectiveAdapterId) || firstText(activeAdapter?.titleSelectors ?? []) || document.title || "Paused purchase";
  const imageUrl = firstImage(activeAdapter?.imageSelectors ?? []);
  const contextTitle = sanitizeText(title, "Paused purchase");
  const price = firstMoney(activeAdapter?.priceSelectors ?? []) ?? titleFallbackMoney(contextTitle, effectiveAdapterId);
  return {
    merchantDomain: domain,
    merchantName: merchantNameFromDomain(domain),
    sourceUrl: location.href,
    title: contextTitle,
    entryType: activeAdapter?.entryType ?? "unknown",
    estimatedPrice: price,
    imageUrl,
    adapterId: effectiveAdapterId,
    detectionConfidence: confidence,
    flowKey: makeFlowKey(location.href, contextTitle, domain)
  };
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
