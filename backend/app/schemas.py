from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class CategoryOut(ORMModel):
    key: str
    label: str
    kind: str
    color: str
    sort_order: int


class AccountOut(ORMModel):
    id: int
    institution: str
    display_name: str
    account_number_masked: str | None
    ifsc: str | None
    branch: str | None
    currency: str


class BatchOut(ORMModel):
    id: int
    status: str
    filename: str
    file_sha256: str
    parser_id: str
    parser_version: str
    total_rows: int
    valid_rows: int
    duplicate_rows: int
    error_rows: int
    imported_rows: int
    opening_balance_paise: int | None
    closing_balance_paise: int | None
    total_debit_paise: int
    total_credit_paise: int
    reconciled: bool
    used_saved_password: bool
    warnings: list[str] = Field(default_factory=list)
    created_at: datetime
    committed_at: datetime | None
    account: AccountOut | None = None


class StagedRowOut(ORMModel):
    id: int
    row_index: int
    txn_date: date | None
    description_raw: str
    description_normalized: str
    ref_no: str | None
    upi_ref: str | None
    counterparty: str | None
    direction: str
    amount_paise: int
    debit_paise: int
    credit_paise: int
    balance_paise: int | None
    merchant_key: str
    merchant_name: str
    category_key: str
    is_transfer: bool
    status: str
    message: str | None


class TransactionOut(ORMModel):
    id: int
    batch_id: int
    txn_date: date
    description_raw: str
    description_normalized: str
    ref_no: str | None
    upi_ref: str | None
    counterparty: str | None
    direction: str
    amount_paise: int
    debit_paise: int
    credit_paise: int
    balance_paise: int | None
    merchant_key: str
    merchant_name: str
    category_key: str
    is_transfer: bool


class ImportPreview(BaseModel):
    batch: BatchOut
    rows: list[StagedRowOut]
    rows_total: int
    preview_limit: int


class ImportHistory(BaseModel):
    items: list[BatchOut]
    total: int


class CommitResponse(BaseModel):
    batch: BatchOut
    imported: int
    skipped_duplicates: int


class TransactionPage(BaseModel):
    items: list[TransactionOut]
    total: int
    limit: int
    offset: int


class TransactionUpdate(BaseModel):
    category_key: str | None = None
    is_transfer: bool | None = None
    apply_to_merchant: bool = True


class TransactionUpdateResponse(BaseModel):
    transaction: TransactionOut
    updated_count: int


class MerchantOut(BaseModel):
    key: str
    display_name: str
    category_key: str
    is_transfer: bool
    count: int
    spend_paise: int
    received_paise: int
    last_date: date | None


class MerchantPage(BaseModel):
    items: list[MerchantOut]
    total: int


class MerchantUpdate(BaseModel):
    key: str
    category_key: str | None = None
    is_transfer: bool | None = None
    apply_to_transactions: bool = True


class MerchantUpdateResponse(BaseModel):
    merchant: MerchantOut
    updated_count: int


class CategorySpendOut(BaseModel):
    key: str
    label: str
    color: str
    kind: str
    spend_paise: int
    count: int
    share: float


class CategoryPage(BaseModel):
    items: list[CategorySpendOut]
    total_spend_paise: int


class PeriodOut(BaseModel):
    date_from: date | None
    date_to: date | None
    label: str
    days: int


class SummaryOut(BaseModel):
    spend_paise: int
    income_paise: int
    net_paise: int
    savings_rate: float
    transfer_paise: int
    transaction_count: int
    uncategorized_count: int
    uncategorized_paise: int


class MonthlyPoint(BaseModel):
    month: str
    label: str
    spend_paise: int
    income_paise: int
    net_paise: int


class CategoryPoint(BaseModel):
    key: str
    label: str
    color: str
    spend_paise: int
    count: int
    share: float


class MerchantPoint(BaseModel):
    key: str
    name: str
    spend_paise: int
    count: int
    last_date: date | None


class DailyPoint(BaseModel):
    date: date
    spend_paise: int


class RecurringPoint(BaseModel):
    merchant_key: str
    name: str
    cadence: str
    average_paise: int
    count: int
    next_expected: date | None


class MoverPoint(BaseModel):
    category_key: str
    label: str
    current_paise: int
    previous_paise: int
    change_pct: float


class Insight(BaseModel):
    id: str
    title: str
    body: str
    tone: str
    value: str | None = None


class AnalyticsOverview(BaseModel):
    period: PeriodOut
    summary: SummaryOut
    previous: SummaryOut | None
    monthly: list[MonthlyPoint]
    categories: list[CategoryPoint]
    merchants: list[MerchantPoint]
    daily: list[DailyPoint]
    recent: list[TransactionOut]
    recurring: list[RecurringPoint]
    movers: list[MoverPoint]
    insights: list[Insight]


class AppInfo(BaseModel):
    name: str
    version: str
    parser_version: str
    environment: str = "local"


class SampleInfo(BaseModel):
    available: bool
    password_configured: bool
    filename: str


class MetaStats(BaseModel):
    transactions: int
    imports: int
    last_import_at: datetime | None


class MetaOut(BaseModel):
    app: AppInfo
    categories: list[CategoryOut]
    accounts: list[AccountOut]
    sample: SampleInfo
    stats: MetaStats


class ResetRequest(BaseModel):
    confirm: str


class ResetResponse(BaseModel):
    deleted_transactions: int
    deleted_batches: int
    deleted_merchants: int
    deleted_accounts: int


class HealthOut(BaseModel):
    status: str
    database: str
