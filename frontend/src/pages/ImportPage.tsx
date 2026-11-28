import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Upload,
  X,
} from "lucide-react";

import { api } from "../api";
import { ConfirmDialog } from "../components/Modal";
import {
  Badge,
  CategoryPill,
  EmptyState,
  ErrorBanner,
  Field,
  Money,
  PageHeader,
  Pagination,
  Skeleton,
  SkeletonRows,
  StatusBadge,
} from "../components/ui";
import { formatDate, formatDateTime, formatFileSize, formatINR, formatNumber } from "../format";
import { describeError } from "../lib/errors";
import { useMeta } from "../lib/meta-context";
import { useToast } from "../lib/toast-context";
import { useApi } from "../lib/useApi";
import type { ImportPreview } from "../types";
import styles from "./ImportPage.module.css";

const PAGE_SIZE = 50;

function toError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(describeError(cause));
}

export function ImportPage() {
  const { meta, reload: reloadMeta } = useMeta();
  const toast = useToast();
  const [params, setParams] = useSearchParams();

  const batchParam = params.get("batch");
  const batchId =
    batchParam && /^\d+$/.test(batchParam) ? Number(batchParam) : null;
  const offset = Math.max(0, Number(params.get("offset")) || 0);

  const history = useApi("imports", api.imports);
  const previewState = useApi<ImportPreview | null>(
    `import:${batchId ?? "none"}:${offset}`,
    () =>
      batchId ? api.batch(batchId, PAGE_SIZE, offset) : Promise.resolve(null),
  );

  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busyAction, setBusyAction] = useState<"sample" | "upload" | "commit" | null>(
    null,
  );
  const [actionError, setActionError] = useState<Error | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const setQuery = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next);
  };

  const openBatch = (id: number) => {
    setActionError(null);
    setQuery((next) => {
      next.set("batch", String(id));
      next.delete("offset");
    });
  };

  const closeBatch = () => {
    setActionError(null);
    setQuery((next) => {
      next.delete("batch");
      next.delete("offset");
    });
  };

  const goToOffset = (nextOffset: number) => {
    setQuery((next) => {
      if (nextOffset > 0) next.set("offset", String(nextOffset));
      else next.delete("offset");
    });
  };

  const acceptFile = (candidate: File | null | undefined) => {
    if (!candidate) return;
    if (!/\.xlsx$/i.test(candidate.name)) {
      setActionError(new Error("Choose an .xlsx statement exported from SBI."));
      return;
    }
    setActionError(null);
    setFile(candidate);
  };

  const handleSample = async () => {
    setBusyAction("sample");
    setActionError(null);
    try {
      const result = await api.sample();
      openBatch(result.batch.id);
      history.reload();
      reloadMeta();
    } catch (cause) {
      setActionError(toError(cause));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setBusyAction("upload");
    setActionError(null);
    try {
      const result = await api.upload(file, password);
      setFile(null);
      setPassword("");
      openBatch(result.batch.id);
      history.reload();
      reloadMeta();
    } catch (cause) {
      setActionError(toError(cause));
    } finally {
      setBusyAction(null);
    }
  };

  const preview =
    previewState.data && previewState.data.batch.id === batchId
      ? previewState.data
      : null;
  const batch = preview?.batch ?? null;
  const rows = preview?.rows ?? [];

  const performCommit = async (force: boolean) => {
    if (!batch) return;
    setBusyAction("commit");
    setActionError(null);
    try {
      const result = await api.commit(batch.id, force);
      setConfirmOpen(false);
      toast.push(
        `Imported ${formatNumber(result.imported)} transaction${
          result.imported === 1 ? "" : "s"
        }${
          result.skipped_duplicates
            ? `, skipped ${formatNumber(result.skipped_duplicates)} duplicates`
            : ""
        }.`,
        "success",
      );
      previewState.reload();
      history.reload();
      reloadMeta();
    } catch (cause) {
      setActionError(toError(cause));
      setConfirmOpen(false);
    } finally {
      setBusyAction(null);
    }
  };

  if (batchId) {
    return (
      <div className="page">
        <PageHeader
          eyebrow="Import"
          title="Review import"
          description={batch?.filename ?? "Loading statement…"}
          actions={
            <button type="button" className="btn btn--ghost" onClick={closeBatch}>
              <ArrowLeft size={15} aria-hidden="true" />
              Back to import
            </button>
          }
        />

        {actionError ? <ErrorBanner error={actionError} /> : null}
        {previewState.error ? (
          <ErrorBanner error={previewState.error} onRetry={previewState.reload} />
        ) : null}
        {previewState.loading && !preview ? <Skeleton height={340} /> : null}

        {batch ? (
          <>
            <section className="card">
              <header className={styles.previewHead}>
                <div>
                  <h2 className={styles.previewTitle}>{batch.filename}</h2>
                  <p className={styles.previewMeta}>
                    {batch.account
                      ? `${batch.account.display_name}${
                          batch.account.account_number_masked
                            ? ` · ${batch.account.account_number_masked}`
                            : ""
                        }`
                      : "No account attached"}{" "}
                    · Uploaded {formatDateTime(batch.created_at)}
                  </p>
                </div>
                <div className={styles.badgeRow}>
                  <StatusBadge status={batch.status} />
                  <Badge tone={batch.reconciled ? "green" : "amber"}>
                    {batch.reconciled ? "Reconciled" : "Check balances"}
                  </Badge>
                  {batch.used_saved_password ? (
                    <Badge tone="blue">Saved password</Badge>
                  ) : null}
                </div>
              </header>

              <div className={styles.batchStats}>
                {[
                  { label: "Rows", value: batch.total_rows },
                  { label: "Valid", value: batch.valid_rows },
                  { label: "Duplicates", value: batch.duplicate_rows },
                  { label: "Errors", value: batch.error_rows },
                  { label: "Imported", value: batch.imported_rows },
                ].map((stat) => (
                  <div key={stat.label} className={styles.batchStat}>
                    <span>{stat.label}</span>
                    <strong>{formatNumber(stat.value)}</strong>
                  </div>
                ))}
              </div>

              <div className={styles.balanceRow}>
                {[
                  { label: "Opening balance", value: batch.opening_balance_paise },
                  { label: "Closing balance", value: batch.closing_balance_paise },
                  { label: "Total debits", value: batch.total_debit_paise },
                  { label: "Total credits", value: batch.total_credit_paise },
                ].map((item) => (
                  <div key={item.label} className={styles.balanceItem}>
                    <span>{item.label}</span>
                    <strong>{formatINR(item.value)}</strong>
                  </div>
                ))}
              </div>

              {batch.warnings.length > 0 ? (
                <div className="callout">
                  <span className="callout__icon">
                    <AlertTriangle size={18} aria-hidden="true" />
                  </span>
                  <div className="callout__body">
                    {batch.warnings.map((warning) => (
                      <span key={warning}>{warning}</span>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className={styles.commitBar}>
                <div className={styles.commitText}>
                  {batch.status === "committed" ? (
                    <>
                      <strong>Import complete.</strong>
                      <span>
                        {formatNumber(batch.imported_rows)} transactions added to your
                        ledger.
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>
                        {formatNumber(batch.valid_rows)} rows ready to import.
                      </strong>
                      <span>
                        {formatNumber(batch.duplicate_rows)} duplicates and{" "}
                        {formatNumber(batch.error_rows)} errors will be skipped.
                      </span>
                      {!batch.reconciled ? (
                        <span className={styles.warningText}>
                          Balance reconciliation failed — review the warnings before
                          importing.
                        </span>
                      ) : null}
                    </>
                  )}
                </div>
                {batch.status === "preview" ? (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => setConfirmOpen(true)}
                    disabled={busyAction !== null || batch.valid_rows === 0}
                  >
                    {busyAction === "commit"
                      ? "Importing…"
                      : `Import ${formatNumber(batch.valid_rows)} transactions`}
                  </button>
                ) : (
                  <Link className="btn btn--primary" to="/transactions">
                    View transactions
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </section>

            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Statement rows</h2>
                  <p className="card__hint">
                    {formatNumber(batch.total_rows)} rows · page{" "}
                    {Math.floor(offset / PAGE_SIZE) + 1}
                  </p>
                </div>
              </header>

              {rows.length > 0 ? (
                <>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Description</th>
                          <th>Merchant</th>
                          <th>Category</th>
                          <th className="table__amount">Amount</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr key={row.id}>
                            <td className="num">{formatDate(row.txn_date)}</td>
                            <td>
                              <span className="table__primary">
                                {row.description_normalized || row.description_raw}
                              </span>
                              <span className="table__secondary">{row.description_raw}</span>
                              {row.upi_ref ? (
                                <span className="table__mono">{row.upi_ref}</span>
                              ) : null}
                              {row.message ? (
                                <span className="table__warning">{row.message}</span>
                              ) : null}
                            </td>
                            <td>
                              <span className="table__primary">{row.merchant_name}</span>
                              {row.counterparty || row.ref_no ? (
                                <span className="table__secondary">
                                  {row.counterparty ?? row.ref_no}
                                </span>
                              ) : null}
                            </td>
                            <td>
                              <CategoryPill categoryKey={row.category_key} />
                            </td>
                            <td className="table__amount">
                              <Money
                                paise={
                                  row.direction === "debit"
                                    ? -row.amount_paise
                                    : row.amount_paise
                                }
                                signed
                              />
                            </td>
                            <td>
                              <StatusBadge
                                status={row.status}
                                title={row.message ?? undefined}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    total={preview?.rows_total ?? 0}
                    limit={PAGE_SIZE}
                    offset={offset}
                    onChange={goToOffset}
                    label="rows"
                  />
                </>
              ) : (
                <p className="chart-empty">No rows on this page.</p>
              )}
            </section>
          </>
        ) : null}

        {confirmOpen ? (
          <ConfirmDialog
            open
            title={
              batch && !batch.reconciled
                ? "Import despite reconciliation warnings?"
                : "Commit this import?"
            }
            description={
              batch ? (
                <>
                  {formatNumber(batch.valid_rows)} transactions will be added to your
                  ledger. {formatNumber(batch.duplicate_rows)} duplicates and{" "}
                  {formatNumber(batch.error_rows)} errors will be skipped.
                  {!batch.reconciled
                    ? " The statement balances do not reconcile, so double-check the warnings above."
                    : ""}
                </>
              ) : (
                ""
              )
            }
            confirmLabel={
              batch && !batch.reconciled ? "Import anyway" : "Import transactions"
            }
            tone={batch && !batch.reconciled ? "danger" : "primary"}
            busy={busyAction === "commit"}
            error={actionError ? describeError(actionError) : null}
            onConfirm={() => performCommit(batch ? !batch.reconciled : false)}
            onClose={() => setConfirmOpen(false)}
          />
        ) : null}
      </div>
    );
  }

  const sample = meta?.sample;
  const historyItems = history.data?.items ?? [];

  return (
    <div className="page">
      <PageHeader
        eyebrow="Import"
        title="Bring in a statement"
        description="Preview an SBI XLSX, check the totals, then commit it to your local ledger."
      />

      {actionError ? <ErrorBanner error={actionError} /> : null}

      <div className={styles.importGrid}>
        <section className="card">
          <header className="card__header">
            <div>
              <h2 className="card__title">Bundled sample</h2>
              <p className="card__hint">A ready-made SBI statement for a quick tour.</p>
            </div>
            <span className={styles.cardIcon}>
              <FileSpreadsheet size={20} aria-hidden="true" />
            </span>
          </header>

          <div className={styles.sampleFile}>
            <FileSpreadsheet size={17} aria-hidden="true" />
            <div>
              <strong>{sample?.filename ?? "sbi_sample.xlsx"}</strong>
              <span>
                {sample?.available
                  ? "Available in samples/private"
                  : "Not found in samples/private"}
              </span>
            </div>
          </div>

          <div className={styles.badgeRow}>
            <Badge tone={sample?.available ? "green" : "neutral"}>
              {sample?.available ? "Sample ready" : "Unavailable"}
            </Badge>
            <Badge tone={sample?.password_configured ? "blue" : "amber"}>
              {sample?.password_configured ? "Password saved" : "No saved password"}
            </Badge>
          </div>

          <p className="muted" style={{ fontSize: 12.5 }}>
            {sample?.password_configured
              ? "The password from .env is applied automatically."
              : "Set SAMPLE_PASSWORD in .env to load the encrypted sample."}
          </p>

          <button
            type="button"
            className="btn btn--primary"
            onClick={handleSample}
            disabled={
              !sample?.available ||
              !sample?.password_configured ||
              busyAction !== null
            }
          >
            {busyAction === "sample" ? "Reading statement…" : "Load sample"}
          </button>
        </section>

        <section className="card">
          <header className="card__header">
            <div>
              <h2 className="card__title">Upload a statement</h2>
              <p className="card__hint">Password-protected XLSX up to 25 MB.</p>
            </div>
            <span className={styles.cardIcon}>
              <Upload size={20} aria-hidden="true" />
            </span>
          </header>

          <div
            className={`${styles.dropzone}${dragging ? ` ${styles.dropzoneActive}` : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => fileInput.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                fileInput.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              acceptFile(event.dataTransfer.files?.[0]);
            }}
          >
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              hidden
              onChange={(event) => {
                acceptFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <span className={styles.dropIcon}>
              <Upload size={20} aria-hidden="true" />
            </span>
            {file ? (
              <>
                <strong>{file.name}</strong>
                <span>{formatFileSize(file.size)} · click to choose another file</span>
              </>
            ) : (
              <>
                <strong>Drop your statement here</strong>
                <span>or click to browse · XLSX only</span>
              </>
            )}
          </div>

          {file ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setFile(null)}
            >
              <X size={14} aria-hidden="true" />
              Remove file
            </button>
          ) : null}

          <Field
            label="Statement password"
            htmlFor="statement-password"
            hint="Leave empty for files without a password."
          >
            <div className="password">
              <input
                id="statement-password"
                className="input"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Bank statement password"
                autoComplete="off"
              />
              <button
                type="button"
                className="password__toggle"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <button
            type="button"
            className="btn btn--primary"
            onClick={handleUpload}
            disabled={!file || busyAction !== null}
          >
            {busyAction === "upload" ? "Inspecting…" : "Inspect statement"}
          </button>
        </section>
      </div>

      <section className="card">
        <header className="card__header">
          <div>
            <h2 className="card__title">Import history</h2>
            <p className="card__hint">Recent batches, including previews.</p>
          </div>
          <span className={styles.cardIcon}>
            <History size={19} aria-hidden="true" />
          </span>
        </header>

        {history.loading && !history.data ? <SkeletonRows rows={4} /> : null}
        {history.error ? (
          <ErrorBanner error={history.error} onRetry={history.reload} />
        ) : null}

        {!history.error && history.data ? (
          historyItems.length > 0 ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Status</th>
                    <th className="table__amount">Rows</th>
                    <th className="table__amount">Imported</th>
                    <th>Balances</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {historyItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <span className="table__primary">{item.filename}</span>
                        <span className="table__secondary">
                          {formatDateTime(item.created_at)}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="table__amount">{formatNumber(item.total_rows)}</td>
                      <td className="table__amount">
                        {formatNumber(item.imported_rows)}
                      </td>
                      <td>
                        {item.reconciled ? (
                          <Badge tone="green">Reconciled</Badge>
                        ) : (
                          <Badge tone="amber">Unbalanced</Badge>
                        )}
                      </td>
                      <td className="table__actions">
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => openBatch(item.id)}
                        >
                          Open
                          <ArrowRight size={13} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No imports yet"
              description="Load the sample or upload a statement to see it appear here."
            />
          )
        ) : null}
      </section>
    </div>
  );
}
