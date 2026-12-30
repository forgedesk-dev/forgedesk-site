# ForgeDesk — Fast, Private Browser Utilities

Zero-login, client-side web tools and downloadable productivity kits built for speed and privacy. Everything runs locally in your browser—no file uploads, no tracking walls, no account required.

- **Live Site:** https://forgedesk-7pd.pages.dev
- **Contact:** forgedeskops.hq@gmail.com
- **Repo Layout:**
  - `site/` — Static web app deployed directly to Cloudflare Pages (22 browser workbenches + 6 field guides + commercial/legal routes)
  - `products/` — 5 deterministic builders for downloadable `.xlsx` / `.pdf` / `.md` / `.zip` packs
  - `extensions/` — Free & freemium developer extensions (VS Code Marketplace)
  - `oss_mini_repos/` — Publish-ready MIT CLI utilities
  - `tests/` — Automated Node.js unit tests (group suites + per-tool Wave 2 suites)

## Run Tests Locally
```bash
npm test
```

## Deploy Gate
All changes must pass `qa_check.py` (in parent `Money Plant\z_08_SCRIPTS\`) before deploying via `deploy.ps1`.
