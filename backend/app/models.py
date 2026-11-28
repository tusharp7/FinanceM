from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    institution: Mapped[str] = mapped_column(String(32), default="sbi")
    display_name: Mapped[str] = mapped_column(String(120), default="SBI Savings")
    account_number_masked: Mapped[str | None] = mapped_column(String(32), nullable=True)
    account_fingerprint: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    ifsc: Mapped[str | None] = mapped_column(String(16), nullable=True)
    branch: Mapped[str | None] = mapped_column(String(160), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    batches: Mapped[list["ImportBatch"]] = relationship(back_populates="account")
    transactions: Mapped[list["Transaction"]] = relationship(back_populates="account")


class Category(Base):
    __tablename__ = "categories"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    label: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(16), default="expense")
    color: Mapped[str] = mapped_column(String(16), default="#94a3b8")
    sort_order: Mapped[int] = mapped_column(Integer, default=100)
    is_system: Mapped[bool] = mapped_column(Boolean, default=True)


class Merchant(Base):
    __tablename__ = "merchants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    key: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(255))
    category_key: Mapped[str] = mapped_column(String(64), default="uncategorized")
    is_transfer: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class ImportBatch(Base):
    __tablename__ = "import_batches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    account_id: Mapped[int | None] = mapped_column(ForeignKey("accounts.id"), nullable=True, index=True)
    filename: Mapped[str] = mapped_column(String(255))
    file_sha256: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(24), default="preview", index=True)
    parser_id: Mapped[str] = mapped_column(String(64), default="sbi-xlsx")
    parser_version: Mapped[str] = mapped_column(String(32), default="1")

    total_rows: Mapped[int] = mapped_column(Integer, default=0)
    valid_rows: Mapped[int] = mapped_column(Integer, default=0)
    duplicate_rows: Mapped[int] = mapped_column(Integer, default=0)
    error_rows: Mapped[int] = mapped_column(Integer, default=0)
    imported_rows: Mapped[int] = mapped_column(Integer, default=0)

    opening_balance_paise: Mapped[int | None] = mapped_column(Integer, nullable=True)
    closing_balance_paise: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_debit_paise: Mapped[int] = mapped_column(Integer, default=0)
    total_credit_paise: Mapped[int] = mapped_column(Integer, default=0)

    reconciled: Mapped[bool] = mapped_column(Boolean, default=False)
    used_saved_password: Mapped[bool] = mapped_column(Boolean, default=False)
    warnings: Mapped[list] = mapped_column(JSON, default=list)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    committed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    account: Mapped[Account | None] = relationship(back_populates="batches")
    rows: Mapped[list["StagedRow"]] = relationship(
        back_populates="batch", cascade="all, delete-orphan", order_by="StagedRow.row_index"
    )


class StagedRow(Base):
    __tablename__ = "staged_rows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("import_batches.id", ondelete="CASCADE"), index=True)
    row_index: Mapped[int] = mapped_column(Integer)

    txn_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    description_raw: Mapped[str] = mapped_column(Text, default="")
    description_normalized: Mapped[str] = mapped_column(Text, default="")
    ref_no: Mapped[str | None] = mapped_column(String(128), nullable=True)
    upi_ref: Mapped[str | None] = mapped_column(String(64), nullable=True)
    counterparty: Mapped[str | None] = mapped_column(String(255), nullable=True)

    direction: Mapped[str] = mapped_column(String(8), default="debit")
    amount_paise: Mapped[int] = mapped_column(Integer, default=0)
    debit_paise: Mapped[int] = mapped_column(Integer, default=0)
    credit_paise: Mapped[int] = mapped_column(Integer, default=0)
    balance_paise: Mapped[int | None] = mapped_column(Integer, nullable=True)

    merchant_key: Mapped[str] = mapped_column(String(255), default="UNKNOWN")
    merchant_name: Mapped[str] = mapped_column(String(255), default="Unknown")
    category_key: Mapped[str] = mapped_column(String(64), default="uncategorized")
    is_transfer: Mapped[bool] = mapped_column(Boolean, default=False)

    status: Mapped[str] = mapped_column(String(16), default="valid", index=True)
    message: Mapped[str | None] = mapped_column(String(255), nullable=True)
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)

    batch: Mapped[ImportBatch] = relationship(back_populates="rows")


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("direction in ('debit', 'credit')", name="ck_transaction_direction"),
        Index("ix_transactions_date_account", "txn_date", "account_id"),
        Index("ix_transactions_merchant", "merchant_key"),
        Index("ix_transactions_category", "category_key"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), index=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("import_batches.id"), index=True)
    staged_row_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    txn_date: Mapped[date] = mapped_column(Date, index=True)
    description_raw: Mapped[str] = mapped_column(Text, default="")
    description_normalized: Mapped[str] = mapped_column(Text, default="")
    ref_no: Mapped[str | None] = mapped_column(String(128), nullable=True)
    upi_ref: Mapped[str | None] = mapped_column(String(64), nullable=True)
    counterparty: Mapped[str | None] = mapped_column(String(255), nullable=True)

    direction: Mapped[str] = mapped_column(String(8))
    amount_paise: Mapped[int] = mapped_column(Integer)
    debit_paise: Mapped[int] = mapped_column(Integer, default=0)
    credit_paise: Mapped[int] = mapped_column(Integer, default=0)
    balance_paise: Mapped[int | None] = mapped_column(Integer, nullable=True)

    merchant_key: Mapped[str] = mapped_column(String(255), index=True)
    merchant_name: Mapped[str] = mapped_column(String(255))
    category_key: Mapped[str] = mapped_column(String(64), index=True, default="uncategorized")
    is_transfer: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    fingerprint: Mapped[str] = mapped_column(String(64), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    account: Mapped[Account] = relationship(back_populates="transactions")
    batch: Mapped[ImportBatch] = relationship()
