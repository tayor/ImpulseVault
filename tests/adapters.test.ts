import { beforeEach, describe, expect, it } from "vitest";
import { extractPageContext, shouldInterceptElement, supportedBaseDomains } from "../src/shared/adapters";

describe("site adapters", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <h1 id="productTitle">Sony WH-1000XM5 Wireless</h1>
      <span class="a-price"><span class="a-offscreen">$84.99</span></span>
      <img id="landingImage" src="/headphones.png">
      <button id="buy-now-button">Buy Now</button>
      <button id="add-to-cart-button">Add to Cart</button>
    `;
    history.replaceState({}, "", "/dp/example");
  });

  it("declares the six launch domains", () => {
    expect(supportedBaseDomains()).toEqual(["amazon.com", "bestbuy.com", "target.com", "walmart.com", "ebay.com", "etsy.com"]);
  });

  it("intercepts high-confidence purchase buttons", () => {
    const button = document.querySelector("#buy-now-button");
    expect(button).toBeTruthy();
    expect(shouldInterceptElement(button as Element)?.confidence).toBeGreaterThan(0.9);
  });

  it("does not block add to cart by default", () => {
    const button = document.querySelector("#add-to-cart-button");
    expect(shouldInterceptElement(button as Element)).toBeNull();
  });

  it("intercepts Walmart add to cart as cart-intent", () => {
    document.body.innerHTML = `<button data-testid="add-to-cart-button">Add to cart</button>`;

    const button = document.querySelector("button");
    expect(shouldInterceptElement(button as Element, new URL("https://www.walmart.com/ip/test"))).toEqual({ confidence: 0.95, adapterId: "walmart" });
  });

  it("intercepts Walmart proceed to checkout text", () => {
    document.body.innerHTML = `<button>Proceed to checkout</button>`;

    const button = document.querySelector("button");
    const decision = shouldInterceptElement(button as Element, new URL("https://www.walmart.com/cart"));
    expect(decision?.adapterId).toBe("walmart");
    expect(decision?.confidence).toBeGreaterThan(0.7);
  });

  it("uses selected Walmart denomination as price", () => {
    history.replaceState({}, "", "/ip/test");
    document.body.innerHTML = `
      <h1>Roblox VGC $10 - $500 [Digital]</h1>
      <button aria-pressed="true">$25</button>
      <button data-testid="add-to-cart-button">Add to cart</button>
    `;

    const context = extractPageContext(0.95, "walmart");
    expect(context.estimatedPrice?.amount).toBe(25);
  });

  it("falls back to Walmart title price ranges", () => {
    history.replaceState({}, "", "/ip/test");
    document.body.innerHTML = `
      <h1>Roblox VGC $10 - $500 [Digital]</h1>
      <button data-testid="add-to-cart-button">Add to cart</button>
    `;

    const context = extractPageContext(0.95, "walmart");
    expect(context.estimatedPrice?.amount).toBe(10);
  });

  it("ignores zero-value Walmart price noise before title fallback", () => {
    history.replaceState({}, "", "/ip/test");
    document.body.innerHTML = `
      <h1>Roblox VGC $10 - $500 [Digital]</h1>
      <span data-testid="price">$0</span>
      <button data-testid="add-to-cart-button">Add to cart</button>
    `;

    const context = extractPageContext(0.95, "walmart");
    expect(context.estimatedPrice?.amount).toBe(10);
  });

  it("extracts minimal context without checkout form data", () => {
    const context = extractPageContext(0.95, "amazon");
    expect(context.merchantDomain).toBe("amazon.com");
    expect(context.title).toContain("Sony");
    expect(context.estimatedPrice?.amount).toBe(84.99);
    expect(context.imageUrl).toBe("https://www.amazon.com/headphones.png");
  });

  it("extracts Amazon split whole and fractional prices", () => {
    document.body.innerHTML = `
      <h1 id="productTitle">Braided Rug</h1>
      <span class="a-price">
        <span class="a-price-symbol">$</span>
        <span class="a-price-whole">32</span>
        <span class="a-price-fraction">99</span>
      </span>
      <button id="buy-now-button">Buy Now</button>
    `;

    const context = extractPageContext(0.95, "amazon");
    expect(context.estimatedPrice?.amount).toBe(32.99);
  });

  it("falls back to labeled checkout totals", () => {
    document.body.innerHTML = `
      <h1>Hold tight, we're submitting your order.</h1>
      <section data-selector="cart-summary">
        <span>Order total</span>
        <strong>$47.25</strong>
      </section>
      <button name="submit_attempt">Submit order</button>
    `;

    const context = extractPageContext(0.76, "etsy");
    expect(context.estimatedPrice?.amount).toBe(47.25);
  });

  it("uses the Etsy cart listing title instead of checkout loading copy", () => {
    history.replaceState({}, "", "/cart/?show_cart=123");
    document.body.innerHTML = `
      <main>
        <h1>Hold tight, we're submitting your order.</h1>
        <a href="/listing/1509267891/its-fine-im-fine-everything-is-fine">
          Its Fine Im Fine Everything Is Fine Mug | Funny Stress Humor Coffee Mug
        </a>
        <section data-selector="cart-summary">
          <span>Total</span>
          <strong>$26.88</strong>
        </section>
        <button>Proceed to checkout</button>
      </main>
    `;

    const context = extractPageContext(0.78, "etsy");
    expect(context.title).toContain("Its Fine Im Fine");
    expect(context.title).not.toContain("Hold tight");
    expect(context.estimatedPrice?.amount).toBe(26.88);
  });

  it("uses the Target cart product title instead of the cart heading", () => {
    history.replaceState({}, "", "/cart");
    document.body.innerHTML = `
      <h1>Cart</h1>
      <section>
        <h2>Order Pickup</h2>
        <p>1 item at Cedar Rapids South</p>
        <p>Energizer MAX AAA Batteries 16pk - Alkaline Battery: Household Power, Non-Rechargeable</p>
        <p>0</p><p>1</p><p>2</p>
      </section>
      <aside>
        <span>Order summary</span>
        <strong>Total $11.76</strong>
      </aside>
      <button>Sign in to check out</button>
    `;

    const context = extractPageContext(0.78, "target");
    expect(context.title).toContain("Energizer MAX AAA");
    expect(context.title).not.toBe("Cart");
    expect(context.estimatedPrice?.amount).toBe(11.76);
  });

  it("uses the Best Buy cart product title instead of the cart heading", () => {
    history.replaceState({}, "", "/cart");
    document.body.innerHTML = `
      <h1>Your Cart</h1>
      <a href="/product/belkin-usb-c-to-usb-3-0-adapter/JX53298GZ2/sku/9512019">
        Belkin - USB-C to USB 3.0 Adapter with Charging and 10Gbps Data Transfer
      </a>
      <section>
        <span>Subtotal</span>
        <strong>$14.99</strong>
      </section>
      <button>Checkout</button>
    `;

    const context = extractPageContext(0.95, "bestbuy");
    expect(context.title).toContain("Belkin - USB-C");
    expect(context.title).not.toBe("Your Cart");
    expect(context.estimatedPrice?.amount).toBe(14.99);
  });
});
