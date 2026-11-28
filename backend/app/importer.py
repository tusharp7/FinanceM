from __future__ import annotations

import hashlib
from datetime import datetime, timezone

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, joinedload

from .config import Settings
from .models import Account, Category, ImportBatch, Merchant, StagedRow, Transaction
from .parser import (
    HeaderNotFoundError,
    InvalidPasswordError,
    ParseError,
    PasswordRequiredError,
    UnsupportedFileError,
    parse_sbi_xlsx,
)


class ImportServiceError(Exception):
    code = "import_error"
    status_code = 400

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        status_code: int | None = None,
        extra: dict | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code
        self.extra = extra or {}


class AlreadyImportedError(ImportServiceError):
    code = "already_imported"
    status_code = 409


class BatchNotFoundError(ImportServiceError):
    code = "batch_not_found"
    status_code = 404


class BatchStateError(ImportServiceError):
    code = "invalid_batch_state"
    status_code = 409


class EntityNotFoundError(ImportServiceError):
    code = "not_found"
    status_code = 404


def _chunks(values: list[str], size: int = 800):
    for index in range(0, len(values), size):
        yield values[index : index + size]


def _sample_hash(settings: Settings) -> str | None:
    if not settings.sample_available:
        return None
    return hashlib.sha256(settings.sample_path.read_bytes()).hexdigest()


def inspect_upload(
    session: Session,
    settings: Settings,
    filename: str,
    data: bytes,
    password: str | None,
) -> ImportBatch:
    if not data:
        raise ImportServiceError("The uploaded file is empty.", code="empty_file")
    if len(data) > settings.max_upload_bytes:
        raise ImportServiceError(
            f"File is larger than the {settings.max_upload_bytes // (1024 * 1024)} MB limit.",
            code="file_too_large",
            status_code=413,
        )

    digest = hashlib.sha256(data).hexdigest()
    existing = session.scalar(
        select(ImportBatch).where(
            ImportBatch.file_sha256 == digest,
            ImportBatch.status == "committed",
        )
    )
    if existing is not None:
        raise AlreadyImportedError(
            f"This file was already imported on {existing.committed_at:%d %b %Y}."
            if existing.committed_at
            else "This file has already been imported.",
            extra={"batch_id": existing.id},
        )

    used_saved_password = False
    effective_password = (password or "").strip() or None
    if effective_password is None and settings.sample_password:
        sample_digest = _sample_hash(settings)
        if sample_digest and digest == sample_digest:
            effective_password = settings.sample_password
            used_saved_password = True

    try:
        parsed = parse_sbi_xlsx(
            data,
            effective_password,
            file_sha256=digest,
            self_patterns=settings.self_transfer_pattern_list,
        )
    except PasswordRequiredError as exc:
        raise ImportServiceError(str(exc), code="password_required") from exc
    except InvalidPasswordError as exc:
        raise ImportServiceError(str(exc), code="invalid_password") from exc
    except UnsupportedFileError as exc:
        raise ImportServiceError(str(exc), code="unsupported_file", status_code=415) from exc
    except (HeaderNotFoundError, ParseError) as exc:
        raise ImportServiceError(str(exc), code="parse_error", status_code=422) from exc

    # A preview is ephemeral. Replace earlier uncommitted previews of the same
    # file so import history stays readable.
    for previous in session.scalars(
        select(ImportBatch).where(
            ImportBatch.file_sha256 == digest,
            ImportBatch.status == "preview",
        )
    ).all():
        session.delete(previous)
    session.flush()

    account = session.scalar(
        select(Account).where(Account.account_fingerprint == parsed.meta.account_fingerprint)
    )
    if account is None:
        account = Account(
            institution="sbi",
            display_name="SBI Savings",
            account_number_masked=parsed.meta.account_number_masked,
            account_fingerprint=parsed.meta.account_fingerprint,
            ifsc=parsed.meta.ifsc,
            branch=parsed.meta.branch,
            currency=parsed.meta.currency,
        )
        session.add(account)
        session.flush()
    else:
        account.account_number_masked = account.account_number_masked or parsed.meta.account_number_masked
        account.ifsc = account.ifsc or parsed.meta.ifsc
        account.branch = account.branch or parsed.meta.branch

    existing_fingerprints: set[str] = set()
    fingerprints = [row.fingerprint for row in parsed.rows]
    for chunk in _chunks(fingerprints):
        existing_fingerprints.update(
            session.scalars(
                select(Transaction.fingerprint).where(
                    Transaction.account_id == account.id,
                    Transaction.fingerprint.in_(chunk),
                )
            )
        )

    batch = ImportBatch(
        account_id=account.id,
        filename=filename,
        file_sha256=digest,
        status="preview",
        parser_id=parsed.parser_id,
        parser_version=parsed.parser_version,
        total_rows=len(parsed.rows),
        opening_balance_paise=parsed.meta.opening_balance_paise,
        closing_balance_paise=parsed.meta.closing_balance_paise,
        total_debit_paise=sum(row.debit_paise for row in parsed.rows),
        total_credit_paise=sum(row.credit_paise for row in parsed.rows),
        reconciled=parsed.reconciled,
        used_saved_password=used_saved_password,
        warnings=list(parsed.warnings),
    )
    session.add(batch)
    session.flush()

    seen: set[str] = set()
    duplicate_count = 0
    error_count = 0
    for row in parsed.rows:
        status = row.status
        message = row.message
        if row.fingerprint in existing_fingerprints:
            status = "duplicate"
            message = "Already imported in a previous statement."
        elif row.fingerprint in seen:
            status = "duplicate"
            message = "Duplicate row within this statement."
        seen.add(row.fingerprint)

        if status == "duplicate":
            duplicate_count += 1
        elif status == "error":
            error_count += 1

        session.add(
            StagedRow(
                batch_id=batch.id,
                row_index=row.row_index,
                txn_date=row.txn_date,
                description_raw=row.description_raw,
                description_normalized=row.description_normalized,
                ref_no=row.ref_no,
                upi_ref=row.upi_ref,
                counterparty=row.counterparty,
                direction=row.direction,
                amount_paise=row.amount_paise,
                debit_paise=row.debit_paise,
                credit_paise=row.credit_paise,
                balance_paise=row.balance_paise,
                merchant_key=row.merchant_key,
                merchant_name=row.merchant_name,
                category_key=row.category_key,
                is_transfer=row.is_transfer,
                status=status,
                message=message,
                fingerprint=row.fingerprint,
            )
        )

    batch.valid_rows = len(parsed.rows) - duplicate_count - error_count
    batch.duplicate_rows = duplicate_count
    batch.error_rows = error_count
    if duplicate_count:
        batch.warnings.append(
            f"{duplicate_count} row(s) already existed in the ledger and will be skipped on commit."
        )
    if error_count:
        batch.warnings.append(f"{error_count} row(s) could not be parsed and will be skipped.")
    if used_saved_password:
        batch.warnings.append(
            "The local sample password was applied automatically. It was not written to the database."
        )

    session.commit()
    session.refresh(batch)
    return batch


def get_batch(session: Session, batch_id: int) -> ImportBatch:
    batch = session.scalar(
        select(ImportBatch)
        .options(joinedload(ImportBatch.account))
        .where(ImportBatch.id == batch_id)
    )
    if batch is None:
        raise BatchNotFoundError("Import batch not found.")
    return batch


def get_batch_rows(
    session: Session, batch_id: int, *, limit: int = 50, offset: int = 0
) -> tuple[list[StagedRow], int]:
    get_batch(session, batch_id)
    from sqlalchemy import func

    total = session.scalar(
        select(func.count()).select_from(StagedRow).where(StagedRow.batch_id == batch_id)
    ) or 0
    rows = list(
        session.scalars(
            select(StagedRow)
            .where(StagedRow.batch_id == batch_id)
            .order_by(StagedRow.row_index)
            .limit(limit)
            .offset(offset)
        )
    )
    return rows, int(total)


def list_batches(session: Session, *, limit: int = 30) -> list[ImportBatch]:
    return list(
        session.scalars(
            select(ImportBatch)
            .options(joinedload(ImportBatch.account))
            .order_by(ImportBatch.created_at.desc(), ImportBatch.id.desc())
            .limit(limit)
        )
    )


def commit_batch(
    session: Session, batch_id: int, *, force: bool = False
) -> tuple[ImportBatch, int, int]:
    batch = get_batch(session, batch_id)
    if batch.status != "preview":
        raise BatchStateError("This import has already been committed.")
    if not batch.reconciled and not force:
        raise BatchStateError(
            "Balance reconciliation failed. Review the warnings, then import anyway if you accept the risk."
        )
    if batch.account_id is None:
        raise BatchStateError("This batch has no account attached.")

    rows = list(
        session.scalars(
            select(StagedRow)
            .where(StagedRow.batch_id == batch.id)
            .order_by(StagedRow.row_index)
        )
    )

    imported = 0
    skipped = 0
    for row in rows:
        if row.status in {"duplicate", "error"} or row.txn_date is None or row.amount_paise <= 0:
            skipped += 1
            continue

        existing = session.scalar(
            select(Transaction.id).where(
                Transaction.account_id == batch.account_id,
                Transaction.fingerprint == row.fingerprint,
            )
        )
        if existing is not None:
            skipped += 1
            continue

        merchant = session.scalar(select(Merchant).where(Merchant.key == row.merchant_key))
        if merchant is None:
            merchant = Merchant(
                key=row.merchant_key,
                display_name=row.merchant_name,
                category_key=row.category_key,
                is_transfer=row.is_transfer,
            )
            session.add(merchant)
            session.flush()

        category_key = merchant.category_key
        is_transfer = merchant.is_transfer
        if is_transfer:
            category_key = "transfers"

        session.add(
            Transaction(
                account_id=batch.account_id,
                batch_id=batch.id,
                staged_row_id=row.id,
                txn_date=row.txn_date,
                description_raw=row.description_raw,
                description_normalized=row.description_normalized,
                ref_no=row.ref_no,
                upi_ref=row.upi_ref,
                counterparty=row.counterparty,
                direction=row.direction,
                amount_paise=row.amount_paise,
                debit_paise=row.debit_paise,
                credit_paise=row.credit_paise,
                balance_paise=row.balance_paise,
                merchant_key=row.merchant_key,
                merchant_name=row.merchant_name,
                category_key=category_key,
                is_transfer=is_transfer,
                fingerprint=row.fingerprint,
            )
        )
        imported += 1

    batch.status = "committed"
    batch.imported_rows = imported
    batch.committed_at = datetime.now(timezone.utc)
    session.commit()
    session.refresh(batch)
    return batch, imported, skipped


def _validate_category(session: Session, category_key: str) -> None:
    exists = session.scalar(select(Category.key).where(Category.key == category_key))
    if exists is None:
        raise EntityNotFoundError(f"Unknown category: {category_key}")


def _resolve_flags(
    category_key: str | None,
    is_transfer: bool | None,
    current_category: str,
    current_transfer: bool,
) -> tuple[str, bool]:
    new_category = category_key or current_category
    new_transfer = current_transfer if is_transfer is None else is_transfer
    if is_transfer is False and category_key is None and current_category == "transfers":
        return "uncategorized", False
    if new_transfer or new_category == "transfers":
        return "transfers", True
    return new_category, False


def update_merchant(
    session: Session,
    *,
    key: str,
    category_key: str | None,
    is_transfer: bool | None,
    apply_to_transactions: bool = True,
) -> tuple[Merchant, int]:
    merchant = session.scalar(select(Merchant).where(Merchant.key == key))
    if merchant is None:
        latest = session.scalar(
            select(Transaction)
            .where(Transaction.merchant_key == key)
            .order_by(Transaction.txn_date.desc(), Transaction.id.desc())
        )
        if latest is None:
            raise EntityNotFoundError("Merchant not found.")
        merchant = Merchant(
            key=key,
            display_name=latest.merchant_name,
            category_key=latest.category_key,
            is_transfer=latest.is_transfer,
        )
        session.add(merchant)
        session.flush()

    new_category, new_transfer = _resolve_flags(
        category_key, is_transfer, merchant.category_key, merchant.is_transfer
    )
    _validate_category(session, new_category)
    merchant.category_key = new_category
    merchant.is_transfer = new_transfer

    updated = 0
    if apply_to_transactions:
        transactions = list(
            session.scalars(select(Transaction).where(Transaction.merchant_key == key))
        )
        for transaction in transactions:
            transaction.category_key = new_category
            transaction.is_transfer = new_transfer
            updated += 1
    session.commit()
    session.refresh(merchant)
    return merchant, updated


def update_transaction(
    session: Session,
    *,
    transaction_id: int,
    category_key: str | None,
    is_transfer: bool | None,
    apply_to_merchant: bool,
) -> tuple[Transaction, int]:
    transaction = session.get(Transaction, transaction_id)
    if transaction is None:
        raise EntityNotFoundError("Transaction not found.")

    new_category, new_transfer = _resolve_flags(
        category_key, is_transfer, transaction.category_key, transaction.is_transfer
    )
    _validate_category(session, new_category)

    updated = 0
    if apply_to_merchant:
        update_merchant(
            session,
            key=transaction.merchant_key,
            category_key=new_category,
            is_transfer=new_transfer,
            apply_to_transactions=True,
        )
        # update_merchant commits; make sure the returned row reflects it.
        transaction = session.get(Transaction, transaction_id)
        assert transaction is not None
        updated = session.scalar(
            select(func.count())
            .select_from(Transaction)
            .where(Transaction.merchant_key == transaction.merchant_key)
        ) or 0
    else:
        transaction.category_key = new_category
        transaction.is_transfer = new_transfer
        session.commit()
        updated = 1
        session.refresh(transaction)

    return transaction, updated


def reset_data(session: Session) -> dict[str, int]:
    counts = {
        "deleted_transactions": session.scalar(
            select(func.count()).select_from(Transaction)
        ) or 0,
        "deleted_batches": session.scalar(
            select(func.count()).select_from(ImportBatch)
        ) or 0,
        "deleted_merchants": session.scalar(
            select(func.count()).select_from(Merchant)
        ) or 0,
        "deleted_accounts": session.scalar(
            select(func.count()).select_from(Account)
        ) or 0,
    }
    session.execute(delete(Transaction))
    session.execute(delete(StagedRow))
    session.execute(delete(ImportBatch))
    session.execute(delete(Merchant))
    session.execute(delete(Account))
    session.commit()
    return counts
