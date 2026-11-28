import { useState } from "react";

import { api } from "../api";
import { formatINR } from "../format";
import { useToast } from "../lib/toast-context";
import type { Merchant, MerchantUpdateResponse } from "../types";
import { Modal } from "./Modal";
import { CategorySelect, ErrorBanner, Field, Toggle } from "./ui";

export function MerchantEditor({
  merchant,
  onClose,
  onSaved,
}: {
  merchant: Merchant;
  onClose: () => void;
  onSaved: (result: MerchantUpdateResponse) => void;
}) {
  const [categoryKey, setCategoryKey] = useState(merchant.category_key);
  const [isTransfer, setIsTransfer] = useState(merchant.is_transfer);
  const [applyToTransactions, setApplyToTransactions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.updateMerchant({
        key: merchant.key,
        category_key: categoryKey,
        is_transfer: isTransfer,
        apply_to_transactions: applyToTransactions,
      });
      toast.push(
        applyToTransactions
          ? `Updated ${result.updated_count} transaction${result.updated_count === 1 ? "" : "s"}.`
          : "Merchant mapping saved.",
        "success",
      );
      onSaved(result);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this merchant.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Edit merchant"
      subtitle="Set the default category for this merchant."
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
          <div className="modal__summary-name">{merchant.display_name}</div>
          <div className="modal__summary-meta">
            {merchant.count} transactions · spent {formatINR(merchant.spend_paise)}
          </div>
        </div>
        <span className="table__mono">{merchant.key}</span>
      </div>

      {error ? <ErrorBanner error={new Error(error)} /> : null}

      <Field label="Category" htmlFor="merchant-category">
        <CategorySelect id="merchant-category" value={categoryKey} onChange={setCategoryKey} />
      </Field>

      <Toggle
        checked={isTransfer}
        onChange={setIsTransfer}
        label="Mark as transfer"
        description="Transfers are excluded from spending and income totals."
      />

      <Toggle
        checked={applyToTransactions}
        onChange={setApplyToTransactions}
        label="Apply to existing transactions"
        description={`Reclassify all ${merchant.count} transactions from this merchant.`}
      />

      <p className="muted" style={{ fontSize: 12.5 }}>
        Future imports for this merchant use the saved mapping automatically.
      </p>
    </Modal>
  );
}
