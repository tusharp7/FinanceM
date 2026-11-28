# AGENTS.md

Artha is a local-first personal finance ledger for SBI statements. FastAPI +
SQLite backend, React/Vite frontend. Everything runs on the local machine.

## Layout

- `backend/app/` — FastAPI app (`main.py`), SQLAlchemy models, SBI XLSX parser,
  importer, analytics, and routers under `backend/app/routers/`.
- `frontend/` — React 19 + TypeScript SPA (see `frontend/README.md` for the
  frontend-specific structure and conventions).
- `data/finance.db` — local SQLite ledger (gitignored; created on first run).
- `samples/private/` — bundled sample statement (gitignored).
- `.env` — local secrets such as `SAMPLE_PASSWORD` and
  `SELF_TRANSFER_PATTERNS` (gitignored); template in `.env.example`.

## Commands

Run backend commands from the repository root:

```bash
source .venv/bin/activate
uvicorn backend.app.main:app --reload          # http://127.0.0.1:8000
```

Run frontend commands from `frontend/`:

```bash
npm run dev      # Vite on :5173, proxies /api to :8000
npm run build    # tsc -b && vite build -> frontend/dist
npm run lint     # oxlint
```

FastAPI serves `frontend/dist` as a SPA at `:8000` whenever that directory
exists, so rebuild after frontend changes when testing against the backend
directly.

There are no automated tests yet. The `pytest`/`httpx` dev dependencies are in
`requirements-dev.txt` for future backend tests.

## Conventions

- API routes are mounted under `/api`; errors return `{detail, code}` and the
  frontend surfaces `code` where useful.
- Money is stored and transported as integer paise. Dates use ISO `YYYY-MM-DD`.
- The backend never mutates source statement files and treats duplicate file
  hashes as already imported; imports with unreconciled balances require
  `force=true`.
- Frontend: keep filters in URL query params, derive categories/colors from
  `/api/meta`, use `format.ts` for INR/date formatting, and keep shared styling
  in `src/styles/` (CSS Modules only for page-specific layout).
- Charts are hand-rolled SVG/CSS; do not add a charting library without a reason.

## Data safety

This repository is public. Keep personal data out of tracked files, commit
messages, issues, and screenshots.

- Never commit `.env`, `data/`, `samples/private/`, statement files, ledger
  databases, keys, or certificates. CI guards tracked sensitive files and runs
  gitleaks.
- Do not hardcode personal names, account numbers, UPI IDs, or statement
  passwords in source. Self-transfer name fragments belong in the local
  `SELF_TRANSFER_PATTERNS` setting; generic defaults stay in `merchants.py`.
- Do not run destructive checks against `data/finance.db`. Point experiments at
  a throwaway database instead, e.g.
  `DATABASE_URL=sqlite:////tmp/artha-test.db uvicorn backend.app.main:app --port 8010`.
- `POST /api/admin/reset` requires the JSON body `{"confirm": "DELETE"}` and
  deletes transactions, batches, merchants, and accounts (categories and
  settings are kept).
- `.env` and `samples/private/` are gitignored; never commit the sample
  password or statement.
