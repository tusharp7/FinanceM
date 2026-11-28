# Artha

Artha is a local-first personal finance ledger for SBI bank statements. It
parses password-protected XLSX statements, previews and reconciles every
transaction, and turns the result into a searchable ledger with spending
analytics.

Everything runs on your machine: FastAPI + SQLite on the backend, React + Vite
in the browser. There is no cloud service, telemetry, or external AI call.

## Features

- **SBI XLSX import** — supports encrypted workbooks, detects the transaction
  table, and previews rows before anything is committed.
- **Reconciliation** — checks the running balance chain, opening/closing
  balances, and summary totals; unreconciled imports need an explicit force.
- **Safe re-imports** — SHA-256 file hashes and per-transaction fingerprints
  prevent duplicate statements and duplicate rows.
- **Deterministic categorization** — known merchants map to categories without
  fuzzy matching or an LLM; unknown merchants stay explicit and editable.
- **Self-transfer detection** — transfers between your own accounts are
  recognized using generic patterns plus optional local name fragments.
- **Monthly dashboard** — spending trend chart, category breakdown, top
  merchants, and month-over-month comparisons.
- **Transaction and merchant tools** — filter by date, category, account,
  direction, or search text; recategorize transactions and rename merchants.
- **CSV export** — export the current filtered transaction view.
- **Local reset** — clear ledger data from the UI when you want to start over.

## Stack

| Layer    | Technology                                      |
| -------- | ----------------------------------------------- |
| Backend  | FastAPI, SQLAlchemy, SQLite, openpyxl, msoffcrypto |
| Frontend | React 19, TypeScript, Vite, React Router        |
| Charts   | Hand-rolled SVG/CSS (no charting library)       |
| Styling  | CSS Modules plus shared design tokens           |

## Quick start

### Prerequisites

- Python 3.11+
- Node.js 20+ and npm

### 1. Backend

From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
uvicorn backend.app.main:app --reload
```

The API is now at <http://127.0.0.1:8000>, with interactive docs at
<http://127.0.0.1:8000/docs>. The SQLite ledger is created automatically at
`data/finance.db` on first run.

### 2. Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api`, `/docs`, and
`/openapi.json` to the backend.

### Production-style run

```bash
cd frontend
npm run build
```

FastAPI serves `frontend/dist` as a SPA at <http://127.0.0.1:8000> whenever that
directory exists. Rebuild after frontend changes.

## Importing a statement

1. Open **Import** and choose an SBI XLSX statement.
2. Enter the statement password if the workbook is encrypted.
3. Review the preview: parsed rows, warnings, reconciliation status, and
   duplicate counts.
4. Commit the batch. If balances do not reconcile, the UI requires an explicit
   force confirmation.

Source statement files are never copied or modified. The ledger stores the
filename, file hash, parsed transactions, and import metadata only.

### Bundled sample

The app can load a private sample statement from
`samples/private/sbi_sample.xlsx`. That directory is gitignored and is not part
of the public repository. To use it locally:

```bash
mkdir -p samples/private
# place sbi_sample.xlsx there, then set its password in .env:
# SAMPLE_PASSWORD=your-local-password
```

The sample button appears on the Import page when the file exists. The password
is read only from your local `.env`.

## Configuration

Settings are read from environment variables or the gitignored `.env` file.
See `.env.example` for the template.

| Variable                 | Purpose                                                        | Default                          |
| ------------------------ | -------------------------------------------------------------- | -------------------------------- |
| `DATABASE_URL`           | SQLAlchemy database URL                                        | `sqlite:///data/finance.db`      |
| `SAMPLE_PASSWORD`        | Local password for `samples/private/sbi_sample.xlsx`           | empty                            |
| `SELF_TRANSFER_PATTERNS` | Comma-separated name fragments for your own-account transfers  | empty (generic defaults apply)   |
| `CORS_ORIGINS`           | Comma-separated allowed frontend origins                       | local Vite origins               |
| `MAX_UPLOAD_BYTES`       | Maximum upload size                                            | `26214400` (25 MB)               |

### Self-transfer patterns

Generic patterns such as `SELF TRANSFER`, `SELF ACCOUNT`, and `OWN ACCOUNT` are
always applied. To recognize narrations that use your name, add fragments
locally:

```dotenv
SELF_TRANSFER_PATTERNS=YOURSURNAME,MR YOURNAME
```

Matching is case-insensitive and substring-based against the counterparty name.
Keep personal values in `.env`; never commit them.

## Privacy and data safety

This repository is public, but your financial data is not part of it.

- `.env`, `data/`, `samples/private/`, databases, spreadsheets, keys, and
  certificates are gitignored.
- The app binds to localhost by default and has no authentication; do not expose
  it to a network you do not trust.
- Imported statements are parsed in memory. Only derived transactions and
  metadata are stored in SQLite.
- `POST /api/admin/reset` requires `{"confirm": "DELETE"}` and clears
  transactions, batches, merchants, and accounts. Categories and settings are
  kept.
- Before contributing, check that no statement, ledger, password, account
  number, personal name fragment, or API key is staged.

If you fork this project, use a throwaway database for experiments:

```bash
DATABASE_URL=sqlite:////tmp/artha-test.db uvicorn backend.app.main:app --port 8010
```

## Development

```bash
# Backend (repository root)
source .venv/bin/activate
uvicorn backend.app.main:app --reload

# Frontend checks (frontend/)
npm run lint
npm run build
```

The backend has no test suite yet; `pytest` and `httpx` are available in
`requirements-dev.txt` for future tests. CI runs frontend lint/build, a
tracked-sensitive-file guard, and a gitleaks secret scan.

## Project layout

```text
backend/app/
  main.py          FastAPI app and SPA hosting
  config.py        Environment-backed settings
  parser.py        SBI XLSX parsing and reconciliation
  importer.py      Preview, dedupe, and commit workflow
  merchants.py     Deterministic merchant and category rules
  analytics.py     Dashboard aggregates
  routers/         /api endpoints
frontend/src/
  pages/           Dashboard, import, transactions, merchants, settings
  components/      Shared UI and hand-rolled charts
  styles/          Design tokens and shared CSS
data/              Local SQLite ledger (gitignored)
samples/private/   Local sample statement (gitignored)
```

## API

All application routes are under `/api`. Key endpoints:

- `POST /api/imports/inspect` — preview an uploaded statement
- `POST /api/imports/sample` — preview the local sample statement
- `POST /api/imports/{batch_id}/commit` — commit a preview
- `GET /api/transactions` — filtered, paginated transactions
- `GET /api/analytics/overview` — dashboard aggregates
- `GET /api/reports/transactions.csv` — CSV export
- `GET /api/health` — health check

Interactive documentation is served at `/docs`.

## Limitations

- The parser targets SBI XLSX statements; other formats are rejected.
- The app is single-user and unauthenticated by design.
- Categorization is rule-based. Unknown merchants remain uncategorized until you
  edit them.

## License

No license has been added yet. Until one is, the source is publicly viewable but
not licensed for reuse.
