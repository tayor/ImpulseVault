# Adapter Guide

ImpulseVault adapters describe how to detect high-intent purchase actions and extract minimal product or cart context on supported retailer domains.

Each adapter should provide:

- Domain matching rules.
- Purchase button selectors.
- Purchase text patterns.
- Title extraction selectors.
- Price extraction selectors.
- Image extraction selectors.
- Entry type: `product`, `cart`, or `unknown`.
- Known limitations.

## Launch Adapters

- Amazon
- Best Buy
- Target
- Walmart
- eBay
- Etsy

## Privacy Rules

Adapters must not read or store credit card numbers, passwords, shipping addresses, billing addresses, full checkout forms, or account identifiers. If extraction is uncertain, create a minimal entry with domain, URL, title, timestamp, and unlock time.
