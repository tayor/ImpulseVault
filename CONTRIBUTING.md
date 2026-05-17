# Contributing

ImpulseVault welcomes adapter, accessibility, privacy, and documentation improvements.

## Local Setup

```bash
npm install
npm run verify
```

## Adapter Contributions

Add or update supported-site behavior in `src/shared/adapters.ts`. Keep detection conservative:

- Prefer high-intent actions such as Checkout, Buy Now, Pay Now, Place Order, and Complete Purchase.
- Do not block Add to Cart, Wishlist, Save for Later, Apply Coupon, or Update Quantity by default.
- Extract only minimal Vault context: merchant, URL, title, estimated price, image URL, quantity when obvious, and adapter confidence.
- Do not collect payment, shipping, billing, credential, or checkout form details.

Add fixture-based tests for every adapter change.

## Pull Request Checklist

- Run `npm run verify`.
- Explain privacy impact.
- Document any new permission or host access.
- Include screenshots for UI changes.
