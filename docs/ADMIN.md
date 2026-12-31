# Studio admin (`/admin/`)

The Nile Pharma Food store admin, same layout, styles and components, pointed at studio data instead of a shop.

| Part | Source | Deployed to |
|---|---|---|
| Screens (vanilla ES modules, no build) | `server/admin/` | `/admin/` |
| API (PHP 8.1+, SQLite, no Composer) | `server/php/admin/` | `/admin-api/` |
| Database, uploads, backups, keys | created on the server | `cc-data/admin/`, next to the public folder |

`build.sh` ships both parts on Hostinger builds only. Vercel has no PHP, so they are left out there.

## First account

1. Open `/admin/`. With no accounts yet it shows the setup form.
2. Ask for the code. It is mailed to `info@codeandcanvas.net` and `contact@codeandcanvas.net`, and also written to `cc-data/admin/setup-code.txt`, valid for one hour, once.
3. Create the account, then turn on two-step sign-in from the account menu.

## Data

- Leads, newsletter sign-ups and freelancer applications are copied in from `cc-data/leads-*.jsonl`, the files `api/index.php` writes. Nothing changes in the public form.
- Deleting a lead also erases its line from those files. The daily database copies in `cc-data/admin/backups/` keep it for up to 7 days.
- Leads, subscribers and applications with no activity for 24 months are deleted, as the privacy policy promises.
- Services are seeded once from `schema/services.json` (generated from `scripts/lib/catalog.py`). Editing them here does not change the website.
- Amounts are plain numbers. The currency setting changes the symbol only.

## Roles

Admins see everything. Editors see the content plan, media and services, never leads, clients, money or users.

## Optional `cc-data/admin/config.php`

Returns an array: `inbox` (who gets the setup code, comma-separated), `google` (`client_id`, `client_secret`), `require_2fa`, `max_upload_bytes`, `trust_forwarded_for`.

## Working on it

- `npm run demo:admin` runs it with made-up data at `http://127.0.0.1:8124/admin/`.
- `npm run verify:admin` runs the API checks (also part of the PR gate).
- Page rules come from `scripts/make-htaccess.mjs`: no inline event handlers and no third-party hosts.
