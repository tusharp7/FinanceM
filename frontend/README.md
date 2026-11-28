# Artha frontend

Single-page UI for the Artha local-first finance ledger. It talks to the
FastAPI backend over `/api`, and FastAPI serves the production build as a SPA.

## Stack

- React 19 + TypeScript, built with Vite
- React Router for the five pages (dashboard, import, transactions, merchants,
  settings) plus a 404
- Hand-rolled charts (SVG sparkline/donut, CSS monthly bars) — no chart library
- `lucide-react` icons
- Oxlint for linting; CSS Modules for page layouts, with shared tokens and
  primitives in `src/styles/`

## Run it

The backend must be running on port 8000. From the repository root:

```bash
source .venv/bin/activate
pip install -r requirements-dev.txt   # first time only
uvicorn backend.app.main:app --reload
```

Then, in this directory:

```bash
npm install         # first time only
npm run dev         # http://localhost:5173
```

Vite proxies `/api`, `/docs`, and `/openapi.json` to `http://127.0.0.1:8000`
(see `vite.config.ts`), so there is no CORS setup needed in development.

### Production mode

```bash
npm run build
```

FastAPI automatically serves `frontend/dist` at `http://127.0.0.1:8000` as
soon as the directory exists. Re-run the build after frontend changes.

### Checks

```bash
npm run lint        # oxlint
npm run build       # tsc -b && vite build
```

There are no frontend unit or E2E tests yet.

## Structure

```text
src/
  api.ts                 typed fetch client for every endpoint used by the UI
  types.ts               response types mirroring the backend schemas
  format.ts              INR, date, percentage, file-size formatters
  App.tsx                routes
  main.tsx               router + toast + meta providers
  components/
    AppShell.tsx         sidebar, mobile drawer, shell layout
    ui.tsx               shared primitives (buttons, fields, tables, badges…)
    charts.tsx           Sparkline, DonutChart, MonthlyBars, MonthlySpendChart
    Modal.tsx            dialog + typed-confirmation dialog
    TransactionEditor.tsx / MerchantEditor.tsx
  lib/
    useApi.ts            small loading/error/reload hook
    useFilters.ts        URL-search-param filters + pagination helpers
    MetaProvider.tsx     app metadata, categories, accounts, sample status
    ToastProvider.tsx
  pages/                 one component (+ CSS Module) per route
  styles/
    tokens.css           clay/sage palette, light + dark via prefers-color-scheme
    base.css             resets and base typography
    ui.css               global primitives (buttons, cards, tables, charts…)
```

## Conventions

- List filters live in URL query params so views are shareable; `useFilters`
  resets pagination when a filter changes.
- Currency crosses the API as integer paise; always format through
  `format.ts` (`formatINR`) rather than dividing by 100 ad hoc.
- Categories and accounts come from `/api/meta`; do not hard-code category
  labels or colors in pages.
- Page-specific layout belongs in a CSS Module; anything reused across pages
  belongs in `styles/ui.css` with design tokens from `styles/tokens.css`.
- Modals are conditionally mounted by their callers so local state (for example
  the "type DELETE to confirm" field) starts fresh on each open.
