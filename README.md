# ForgeDesk — Fast, Private Browser Utilities

Zero-login, client-side web tools and downloadable productivity kits built for speed and privacy. Everything runs locally in your browser—no file uploads, no tracking walls, no account required.

- **Live Site:** https://forgedesk-7pd.pages.dev
- **Contact:** forgedeskops.hq@gmail.com
- **Repo Layout:**
  - `site/` — Static web app deployed directly to Cloudflare Pages
  - `products/` — Deterministic builders for downloadable `.xlsx` / `.pdf` / `.zip` packs
  - `extensions/` — Free & freemium developer extensions (VS Code Marketplace)
  - `tests/` — Automated Node.js unit tests

## Run Tests Locally
```bash
npm test
```

## Deploy Gate
All changes must pass `qa_check.py` (in parent `Money Plant\z_08_SCRIPTS\`) before deploying via `deploy.ps1`.
