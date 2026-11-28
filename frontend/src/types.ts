export interface Category {
  key: string;
  label: string;
  kind: string;
  color: string;
  sort_order: number;
}

export interface Account {
  id: number;
  institution: string;
  display_name: string;
  account_number_masked: string | null;
  ifsc: string | null;
  branch: string | null;
  currency: string;
}

export interface Batch {
  id: number;
  status: string;
  filename: string;
  file_sha256: string;
  parser_id: string;
  parser_version: string;
  total_rows: number;
  valid_rows: number;
  duplicate_rows: number;
  error_rows: number;
  imported_rows: number;
  opening_balance_paise: number | null;
  closing_balance_paise: number | null;
  total_debit_paise: number;
  total_credit_paise: number;
  reconciled: boolean;
  used_saved_password: boolean;
  warnings: string[];
  created_at: string;
  committed_at: string | null;
  account: Account | null;
}

export interface StagedRow {
  id: number;
  row_index: number;
  txn_date: string | null;
  description_raw: string;
  description_normalized: string;
  ref_no: string | null;
  upi_ref: string | null;
  counterparty: string | null;
  direction: "debit" | "credit";
  amount_paise: number;
  debit_paise: number;
  credit_paise: number;
  balance_paise: number | null;
  merchant_key: string;
  merchant_name: string;
  category_key: string;
  is_transfer: boolean;
  status: string;
  message: string | null;
}

export interface Transaction {
  id: number;
  batch_id: number;
  txn_date: string;
  description_raw: string;
  description_normalized: string;
  ref_no: string | null;
  upi_ref: string | null;
  counterparty: string | null;
  direction: "debit" | "credit";
  amount_paise: number;
  debit_paise: number;
  credit_paise: number;
  balance_paise: number | null;
  merchant_key: string;
  merchant_name: string;
  category_key: string;
  is_transfer: boolean;
}

export interface ImportPreview {
  batch: Batch;
  rows: StagedRow[];
  rows_total: number;
  preview_limit: number;
}

export interface ImportHistory {
  items: Batch[];
  total: number;
}

export interface CommitResponse {
  batch: Batch;
  imported: number;
  skipped_duplicates: number;
}

export interface TransactionPage {
  items: Transaction[];
  total: number;
  limit: number;
  offset: number;
}

export interface Merchant {
  key: string;
  display_name: string;
  category_key: string;
  is_transfer: boolean;
  count: number;
  spend_paise: number;
  received_paise: number;
  last_date: string | null;
}

export interface MerchantPage {
  items: Merchant[];
  total: number;
}

export interface CategorySpend {
  key: string;
  label: string;
  color: string;
  kind: string;
  spend_paise: number;
  count: number;
  share: number;
}

export interface CategoryPage {
  items: CategorySpend[];
  total_spend_paise: number;
}

export interface Summary {
  spend_paise: number;
  income_paise: number;
  net_paise: number;
  savings_rate: number;
  transfer_paise: number;
  transaction_count: number;
  uncategorized_count: number;
  uncategorized_paise: number;
}

export interface Period {
  date_from: string | null;
  date_to: string | null;
  label: string;
  days: number;
}

export interface MonthlyPoint {
  month: string;
  label: string;
  spend_paise: number;
  income_paise: number;
  net_paise: number;
}

export interface CategoryPoint {
  key: string;
  label: string;
  color: string;
  spend_paise: number;
  count: number;
  share: number;
}

export interface MerchantPoint {
  key: string;
  name: string;
  spend_paise: number;
  count: number;
  last_date: string | null;
}

export interface DailyPoint {
  date: string;
  spend_paise: number;
}

export interface RecurringPoint {
  merchant_key: string;
  name: string;
  cadence: string;
  average_paise: number;
  count: number;
  next_expected: string | null;
}

export interface MoverPoint {
  category_key: string;
  label: string;
  current_paise: number;
  previous_paise: number;
  change_pct: number;
}

export interface Insight {
  id: string;
  title: string;
  body: string;
  tone: string;
  value: string | null;
}

export interface AnalyticsOverview {
  period: Period;
  summary: Summary;
  previous: Summary | null;
  monthly: MonthlyPoint[];
  categories: CategoryPoint[];
  merchants: MerchantPoint[];
  daily: DailyPoint[];
  recent: Transaction[];
  recurring: RecurringPoint[];
  movers: MoverPoint[];
  insights: Insight[];
}

export interface Meta {
  app: {
    name: string;
    version: string;
    parser_version: string;
    environment: string;
  };
  categories: Category[];
  accounts: Account[];
  sample: {
    available: boolean;
    password_configured: boolean;
    filename: string;
  };
  stats: {
    transactions: number;
    imports: number;
    last_import_at: string | null;
  };
}

export interface TransactionUpdateResponse {
  transaction: Transaction;
  updated_count: number;
}

export interface MerchantUpdateResponse {
  merchant: Merchant;
  updated_count: number;
}

export interface ResetResponse {
  deleted_transactions: number;
  deleted_batches: number;
  deleted_merchants: number;
  deleted_accounts: number;
}
