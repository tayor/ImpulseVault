# Privacy Architecture

ImpulseVault is local-first by design.

## Stored Locally

- Vault title, merchant domain, source URL, estimated price, optional image URL, status, lock timing, and savings metadata.
- User settings such as cooldown period, friction level, currency, notification preference, and disabled domains.

Vault entries are stored in IndexedDB. Settings are stored in `chrome.storage.local`.

## Not Collected

ImpulseVault intentionally avoids storing payment details, passwords, shipping addresses, billing addresses, account login data, and browsing history outside purchase-intent events.

## Not Transmitted

The MVP has no backend, no account system, no analytics, no telemetry, no tracking pixels, no remote scripts, and no affiliate links.

## Export and Delete

Export is user-initiated and produces a local JSON file. Delete all data clears local Vault entries and resets settings.
