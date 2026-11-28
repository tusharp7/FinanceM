import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  ShieldAlert,
  Trash2,
} from "lucide-react";

import { api } from "../api";
import { ConfirmDialog } from "../components/Modal";
import {
  Badge,
  ErrorBanner,
  PageHeader,
  Skeleton,
  StatCard,
} from "../components/ui";
import { formatDateTime, formatNumber } from "../format";
import { describeError } from "../lib/errors";
import { useMeta } from "../lib/meta-context";
import { useToast } from "../lib/toast-context";
import styles from "./SettingsPage.module.css";

export function SettingsPage() {
  const { meta, error, loading, reload } = useMeta();
  const toast = useToast();

  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleReset = async () => {
    setResetting(true);
    setResetError(null);
    try {
      const result = await api.reset("DELETE");
      toast.push(
        `Cleared ${formatNumber(result.deleted_transactions)} transactions and ${formatNumber(
          result.deleted_batches,
        )} import batches.`,
        "success",
      );
      setResetOpen(false);
      reload();
    } catch (cause) {
      setResetError(describeError(cause));
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Settings"
        title="Settings"
        description="Everything about this local ledger, including the reset switch."
      />

      {error ? <ErrorBanner error={error} onRetry={reload} /> : null}

      {!meta && loading ? <Skeleton height={260} /> : null}

      {meta ? (
        <>
          <section className={styles.statsGrid} aria-label="Ledger statistics">
            <StatCard
              label="Transactions"
              value={formatNumber(meta.stats.transactions)}
              hint="Stored in the local SQLite database"
            />
            <StatCard
              label="Imports"
              value={formatNumber(meta.stats.imports)}
              hint="Committed and pending batches"
            />
            <StatCard
              label="Last import"
              value={
                meta.stats.last_import_at
                  ? formatDateTime(meta.stats.last_import_at)
                  : "Never"
              }
              hint={
                meta.stats.last_import_at ? "Local time" : "No statements imported yet"
              }
              compact
            />
          </section>

          <div className={styles.grid}>
            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Application</h2>
                  <p className="card__hint">Build and parser details.</p>
                </div>
                <span className={styles.cardIcon}>
                  <Database size={19} aria-hidden="true" />
                </span>
              </header>

              <dl className={styles.kv}>
                <div>
                  <dt>Name</dt>
                  <dd>{meta.app.name}</dd>
                </div>
                <div>
                  <dt>Version</dt>
                  <dd>{meta.app.version}</dd>
                </div>
                <div>
                  <dt>Parser</dt>
                  <dd className={styles.mono}>{meta.app.parser_version}</dd>
                </div>
                <div>
                  <dt>Environment</dt>
                  <dd>{meta.app.environment}</dd>
                </div>
              </dl>

              <a
                className="btn btn--ghost btn--sm"
                href="/docs"
                target="_blank"
                rel="noreferrer"
              >
                API documentation
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </section>

            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Sample statement</h2>
                  <p className="card__hint">Bundled statement for a quick tour.</p>
                </div>
                <span className={styles.cardIcon}>
                  <FileSpreadsheet size={19} aria-hidden="true" />
                </span>
              </header>

              <dl className={styles.kv}>
                <div>
                  <dt>File</dt>
                  <dd className={styles.mono}>{meta.sample.filename}</dd>
                </div>
                <div>
                  <dt>Available</dt>
                  <dd>
                    <Badge tone={meta.sample.available ? "green" : "neutral"}>
                      {meta.sample.available ? "Yes" : "No"}
                    </Badge>
                  </dd>
                </div>
                <div>
                  <dt>Password</dt>
                  <dd>
                    <Badge
                      tone={meta.sample.password_configured ? "blue" : "amber"}
                    >
                      {meta.sample.password_configured
                        ? "Saved in .env"
                        : "Not configured"}
                    </Badge>
                  </dd>
                </div>
              </dl>

              <Link className="btn btn--ghost btn--sm" to="/import">
                Open importer
              </Link>
            </section>
          </div>

          <section className="card">
            <header className="card__header">
              <div>
                <h2 className="card__title">Accounts</h2>
                <p className="card__hint">Bank accounts discovered by the importer.</p>
              </div>
            </header>

            {meta.accounts.length > 0 ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Number</th>
                      <th>IFSC</th>
                      <th>Branch</th>
                      <th>Currency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {meta.accounts.map((account) => (
                      <tr key={account.id}>
                        <td>
                          <span className="table__primary">
                            {account.display_name}
                          </span>
                          <span className="table__secondary">
                            {account.institution.toUpperCase()}
                          </span>
                        </td>
                        <td className="num">
                          {account.account_number_masked ?? "—"}
                        </td>
                        <td className="num">{account.ifsc ?? "—"}</td>
                        <td>{account.branch ?? "—"}</td>
                        <td>
                          <Badge tone="neutral">{account.currency}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="chart-empty">
                No accounts yet — import a statement to create one.
              </p>
            )}
          </section>

          <div className={styles.grid}>
            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Export</h2>
                  <p className="card__hint">Download every transaction as CSV.</p>
                </div>
                <span className={styles.cardIcon}>
                  <Download size={19} aria-hidden="true" />
                </span>
              </header>
              <p className="muted" style={{ fontSize: 13 }}>
                The export includes dates, merchants, categories, amounts, UPI
                references, and batch IDs.
              </p>
              <a className="btn btn--ghost" href={api.csvUrl()}>
                <Download size={15} aria-hidden="true" />
                Download transactions.csv
              </a>
            </section>

            <section className={`card ${styles.danger}`}>
              <header className="card__header">
                <div>
                  <h2 className="card__title">Danger zone</h2>
                  <p className="card__hint">Irreversible local data removal.</p>
                </div>
                <span className={`${styles.cardIcon} ${styles.dangerIcon}`}>
                  <ShieldAlert size={19} aria-hidden="true" />
                </span>
              </header>
              <p className="muted" style={{ fontSize: 13 }}>
                Clearing the ledger deletes transactions, import batches, merchants,
                and accounts. Categories and settings are kept.
              </p>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => {
                  setResetError(null);
                  setResetOpen(true);
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                Clear ledger
              </button>
            </section>
          </div>

          {resetOpen ? (
            <ConfirmDialog
              open
              title="Clear the local ledger?"
              description={
                <>
                  <p>
                    This permanently deletes{" "}
                    <strong>
                      {formatNumber(meta.stats.transactions)} transactions
                    </strong>
                    , {formatNumber(meta.stats.imports)} import batches, every
                    merchant, and every account from the local SQLite database.
                  </p>
                  <p style={{ marginTop: 8 }}>
                    Categories, settings, and your source statement files are kept.
                    This cannot be undone.
                  </p>
                </>
              }
              confirmLabel="Clear ledger"
              tone="danger"
              requireText="DELETE"
              busy={resetting}
              error={resetError}
              onConfirm={handleReset}
              onClose={() => {
                if (!resetting) setResetOpen(false);
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
