# ImpulseVault

ImpulseVault is a local-first Chrome Manifest V3 extension that adds a private cooling-off Vault before online purchases. When a supported checkout or buy action is detected, the extension pauses the flow, stores a minimal local Vault entry, and lets the user revisit the purchase after the configured waiting period.

Public pages:

- Homepage: https://tayor.github.io/ImpulseVault/
- Privacy policy: https://tayor.github.io/ImpulseVault/privacy.html

## Features

- Onboarding with 24-hour default cooldown, Standard friction, and notifications off by default.
- Checkout interception on launch-supported retailer domains: Amazon, Best Buy, Target, Walmart, eBay, and Etsy.
- Popup with current-site enable/disable, manual page vaulting from the popup or keyboard shortcut, recent entries, and local metrics.
- Full Vault dashboard with locked, unlocked, abandoned, continued, purchased, and deleted states.
- Estimated savings tracking for abandoned items.
- Settings for cooldown period, friction level, currency, notifications, supported sites, export/import, and delete all data.
- Local-only storage with no account, no backend, no telemetry, no affiliate links, and no remote scripts.
- Chrome Store submission package under `chrome-store/`.

## Repository Layout

```text
src/
  background.ts        MV3 service worker, alarms, settings, and message handlers
  content.ts           Purchase-action detection and checkout pause modal
  popup.ts/html        Extension popup
  dashboard.ts/html    Full Vault dashboard
  onboarding.ts/html   First-run setup
  settings.ts/html     Settings, privacy, data, and supported-site controls
  shared/              Types, defaults, adapters, storage, and utilities
scripts/
  generate-assets.mjs  Deterministic PNG icons, promo images, and store screenshots
  copy-static.mjs      Copies manifest, HTML, and icons into dist
  package-extension.mjs
  verify-build.mjs
tests/
site/                  GitHub Pages landing page and privacy policy
chrome-store/          Listing copy, reviewer notes, permission docs, and assets
```

## Requirements

- Node.js 20 or newer.
- Chrome or another Chromium browser with Manifest V3 support.
- `zip` for packaging.

## Development

```bash
npm install
npm run build
```

Load the unpacked extension from `dist/` at `chrome://extensions` with Developer Mode enabled.

## Scripts

```bash
npm run dev           # Vite dev server for extension pages
npm run typecheck     # TypeScript check
npm run lint          # Alias for typecheck
npm run test          # Vitest suite
npm run build         # Generate assets and build dist/
npm run package       # Build and create release/impulsevault-extension.zip
npm run verify:build  # Verify manifest, package, site, and store assets
npm run verify        # Full production readiness gate
```

## Permissions

ImpulseVault requests the narrowest permissions needed for the MVP:

- `storage`: local settings and Vault metadata.
- `alarms`: unlock timing.
- `activeTab`: manual vaulting for the current page from the popup or keyboard shortcut.
- Optional `notifications`: only requested when the user enables unlock reminders.
- Host permissions are limited to the six supported launch retailer domains.

The extension does not request `<all_urls>`.

## Privacy

ImpulseVault stores Vault entries, settings, and estimated savings locally in the user's browser profile. It does not require an account, call external APIs, include analytics, serve advertising, use affiliate links, or transmit shopping behavior to a remote server.

## Known Limits

- Retailer layouts change and may require adapter updates.
- Login-gated checkout flows and payment pages may not be testable without merchant accounts.
- Iframes and heavily scripted checkout flows may not be interceptable in every case.
- Images are stored as source URLs only in the MVP.
