import { useState } from "react";

import { api } from "../api";
import { formatDate, formatINR } from "../format";
import { useToast } from "../lib/toast-context";
import type { Transaction, TransactionUpdateResponse } from "../types";
import { Modal } from "./Modal";
import { CategorySelect, ErrorBanner, Field, Toggle } from "./ui";

export function TransactionEditor({
  transaction,
  onClose,
  onSaved,
}: {
  transaction: Transaction;
  onClose: () => void;
  onSaved: (result: TransactionUpdateResponse) => void;
}) {
  const [categoryKey, setCategoryKey] = useState(transaction.category_key);
  const [isTransfer, setIsTransfer] = useState(transaction.is_transfer);
  const [applyToMerchant, setApplyToMerchant] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const amount =
    transaction.direction === "debit" ? -transaction.amount_paise : transaction.amount_paise;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.updateTransaction(transaction.id, {
        category_key: categoryKey,
        is_transfer: isTransfer,
        apply_to_merchant: applyToMerchant,
      });
      toast.push(
        applyToMerchant
          ? `Updated ${result.updated_count} transaction${result.updated_count === 1 ? "" : "s"} from this merchant.`
          : "Transaction updated.",
        "success",
      );
      onSaved(result);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this transaction.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Edit transaction"
      subtitle="Adjust how this payment is classified."
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </>
      }
    >
      <div className="modal__summary">
        <div>
          <div className="modal__summary-name">{transaction.merchant_name}</div>
          <div className="modal__summary-meta">
            {formatDate(transaction.txn_date)} · {transaction.description_normalized}
          </div>
        </div>
        <span className={`money ${amount < 0 ? "money--neg" : "money--pos"}`}>
          {formatINR(amount, { signed: true })}
        </span>
      </div>

      {error ? <ErrorBanner error={new Error(error)} /> : null}

      <Field label="Category" htmlFor="transaction-category">
        <CategorySelect
          id="transaction-category"
          value={categoryKey}
          onChange={setCategoryKey}
        />
      </Field>

      <Toggle
        checked={isTransfer}
        onChange={setIsTransfer}
        label="Mark as transfer"
        description="Transfers are excluded from spending and income totals."
      />

      <Toggle
        checked={applyToMerchant}
        onChange={setApplyToMerchant}
        label="Apply to every transaction from this merchant"
        description={`Updates all existing rows for ${transaction.merchant_name}.`}
      />

      <p className="muted" style={{ fontSize: 12.5 }}>
        Choosing a transfer category automatically treats the transaction as a transfer.
      </p>
    </Modal>
  );
}
