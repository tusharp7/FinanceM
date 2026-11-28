from __future__ import annotations

import hashlib
import io
import re
import warnings
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import msoffcrypto
import openpyxl
from openpyxl.worksheet.worksheet import Worksheet

from .dates import parse_date
from .merchants import categorize, resolve_merchant
from .money import format_inr, parse_money_to_paise

OLE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
ZIP_MAGIC = b"PK\x03\x04"
PDF_MAGIC = b"%PDF"
FOOTER_PREFIXES = (
    "statement summary",
    "please do not share",
    "this is a computer generated",
    "if your account is operated",
)


class ParseError(Exception):
    """Base class for ingestion errors that are safe to show to the user."""


class PasswordRequiredError(ParseError):
    pass


class InvalidPasswordError(ParseError):
    pass


class UnsupportedFileError(ParseError):
    pass


class HeaderNotFoundError(ParseError):
    pass


@dataclass
class HeaderMap:
    row: int
    date_col: int
    details_col: int
    ref_col: int | None
    debit_col: int | None
    credit_col: int | None
    balance_col: int | None
    score: int

    @property
    def columns(self) -> list[int]:
        values = [
            self.date_col,
            self.details_col,
            self.ref_col,
            self.debit_col,
            self.credit_col,
            self.balance_col,
        ]
        return [value for value in values if value is not None]


@dataclass
class StatementMeta:
    account_number: str | None
    account_number_masked: str | None
    account_fingerprint: str
    ifsc: str | None
    branch: str | None
    currency: str
    statement_from: date | None
    statement_to: date | None
    opening_balance_paise: int | None
    closing_balance_paise: int | None
    summary_debit_paise: int | None
    summary_credit_paise: int | None
    summary_debit_count: int | None
    summary_credit_count: int | None


@dataclass
class RawBlock:
    row_index: int
    txn_date: date | None
    details_parts: list[str] = field(default_factory=list)
    debit_raw: Any = None
    credit_raw: Any = None
    balance_raw: Any = None
    ref_raw: Any = None


@dataclass
class ParsedRow:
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
    fingerprint: str


@dataclass
class ParseResult:
    rows: list[ParsedRow]
    meta: StatementMeta
    warnings: list[str]
    reconciled: bool
    sheet_name: str
    header_row: int
    parser_id: str = "sbi-xlsx"
    parser_version: str = "1"


def _header_text(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).lower().replace("₹", " ")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def find_header(ws: Worksheet) -> HeaderMap | None:
    best: HeaderMap | None = None
    max_scan = min(ws.max_row, 120)
    for row_index in range(1, max_scan + 1):
        values = [ws.cell(row_index, col).value for col in range(1, ws.max_column + 1)]
        date_col = details_col = ref_col = debit_col = credit_col = balance_col = None
        for idx, value in enumerate(values):
            text = _header_text(value)
            if not text:
                continue
            if date_col is None and "date" in text:
                date_col = idx
            if details_col is None and any(
                token in text for token in ("detail", "description", "narration", "particular")
            ):
                details_col = idx
            if ref_col is None and any(token in text for token in ("ref", "cheque", "chq")):
                ref_col = idx
            if debit_col is None and (
                "debit" in text or "withdraw" in text or text == "dr"
            ):
                debit_col = idx
            if credit_col is None and (
                "credit" in text or "deposit" in text or text == "cr"
            ):
                credit_col = idx
            if balance_col is None and "balance" in text:
                balance_col = idx

        if date_col is None or details_col is None:
            continue
        if debit_col is None and credit_col is None:
            continue
        used = [
            col
            for col in (date_col, details_col, ref_col, debit_col, credit_col, balance_col)
            if col is not None
        ]
        if len(set(used)) != len(used):
            continue

        mapped = len(used)
        score = mapped * 10 + (5 if mapped >= 6 else 0)
        candidate = HeaderMap(
            row=row_index,
            date_col=date_col,
            details_col=details_col,
            ref_col=ref_col,
            debit_col=debit_col,
            credit_col=credit_col,
            balance_col=balance_col,
            score=score,
        )
        if best is None or candidate.score > best.score:
            best = candidate

    return best


def _cell(ws: Worksheet, row: int, col: int | None) -> Any:
    if col is None:
        return None
    return ws.cell(row, col + 1).value


def _clean_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _extract_metadata(ws: Worksheet, header_row: int, file_sha256: str) -> StatementMeta:
    texts: list[str] = []
    for row in ws.iter_rows(min_row=1, max_row=max(1, header_row - 1)):
        for cell in row:
            if cell.value not in (None, ""):
                texts.append(str(cell.value))
    blob = "\n".join(texts)

    account_number = None
    match = re.search(r"Account Number\s*:\s*([0-9]{6,20})", blob)
    if match:
        account_number = match.group(1)

    ifsc = None
    match = re.search(r"IFSC Code\s*:\s*([A-Z]{4}[A-Z0-9]{7})", blob)
    if match:
        ifsc = match.group(1)

    branch = None
    match = re.search(r"Branch Name\s*:\s*([^\n]+)", blob)
    if match:
        branch = match.group(1).strip()

    currency = "INR"
    match = re.search(r"Currency\s*:\s*([A-Z]{3})", blob)
    if match:
        currency = match.group(1)

    statement_from = statement_to = None
    match = re.search(
        r"Statement From\s*:\s*(\d{2}[-/]\d{2}[-/]\d{4})\s+to\s+(\d{2}[-/]\d{2}[-/]\d{4})",
        blob,
        re.IGNORECASE,
    )
    if match:
        statement_from = parse_date(match.group(1))
        statement_to = parse_date(match.group(2))

    if account_number:
        fingerprint = hashlib.sha256(f"sbi|{account_number}".encode()).hexdigest()
        masked = f"XXXX{account_number[-4:]}"
    else:
        fingerprint = hashlib.sha256(f"sbi|unknown|{file_sha256}".encode()).hexdigest()
        masked = None

    summary = _extract_summary(ws, header_row)

    return StatementMeta(
        account_number=account_number,
        account_number_masked=masked,
        account_fingerprint=fingerprint,
        ifsc=ifsc,
        branch=branch,
        currency=currency,
        statement_from=statement_from,
        statement_to=statement_to,
        opening_balance_paise=summary.get("opening_balance_paise"),
        closing_balance_paise=summary.get("closing_balance_paise"),
        summary_debit_paise=summary.get("total_debit_paise"),
        summary_credit_paise=summary.get("total_credit_paise"),
        summary_debit_count=summary.get("debit_count"),
        summary_credit_count=summary.get("credit_count"),
    )


def _extract_summary(ws: Worksheet, header_row: int) -> dict[str, int | None]:
    for row_index in range(header_row + 1, ws.max_row + 1):
        values = [ws.cell(row_index, col).value for col in range(1, ws.max_column + 1)]
        normalised = [_header_text(value) for value in values]
        if not any("dr count" in value for value in normalised):
            continue
        if not any("total debit" in value for value in normalised):
            continue

        next_values = [ws.cell(row_index + 1, col).value for col in range(1, ws.max_column + 1)]
        mapping: dict[str, Any] = {}
        for label, value in zip(normalised, next_values, strict=False):
            if label:
                mapping[label] = value

        def value_for(label: str) -> Any:
            for key, value in mapping.items():
                if label in key:
                    return value
            return None

        def count_for(label: str) -> int | None:
            raw = value_for(label)
            if raw is None:
                return None
            digits = re.sub(r"[^0-9]", "", str(raw))
            return int(digits) if digits else None

        return {
            "opening_balance_paise": parse_money_to_paise(value_for("brought forward")),
            "closing_balance_paise": parse_money_to_paise(value_for("closing balance")),
            "total_debit_paise": parse_money_to_paise(value_for("total debit")),
            "total_credit_paise": parse_money_to_paise(value_for("total credit")),
            "debit_count": count_for("dr count"),
            "credit_count": count_for("cr count"),
        }
    return {}


def normalize_description(raw: str) -> str:
    text = str(raw).replace("\r\n", "\n").replace("\r", "\n")
    # SBI's XLSX wraps long narrations with a newline followed by a leading
    # space. Removing that pair reconstructs the original token.
    text = re.sub(r"\n[ \t]+", "", text)
    text = re.sub(r"\n", " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def _load_workbook(data: bytes, password: str | None) -> openpyxl.Workbook:
    if data[:8] == OLE_MAGIC:
        if not password:
            raise PasswordRequiredError("This statement is password-protected.")
        office = msoffcrypto.OfficeFile(io.BytesIO(data))
        try:
            is_encrypted = office.is_encrypted()
        except Exception as exc:  # noqa: BLE001 - msoffcrypto raises several low-level types
            raise UnsupportedFileError("The Office file could not be read.") from exc
        if not is_encrypted:
            raise UnsupportedFileError(
                "This looks like an old .xls file. Export it as .xlsx and try again."
            )
        try:
            office.load_key(password=password)
        except Exception as exc:  # noqa: BLE001
            raise InvalidPasswordError(
                "The password did not unlock this statement. Check it and try again."
            ) from exc
        decrypted = io.BytesIO()
        try:
            office.decrypt(decrypted)
        except Exception as exc:  # noqa: BLE001
            raise InvalidPasswordError(
                "The statement could not be decrypted with that password."
            ) from exc
        decrypted.seek(0)
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", message="Workbook contains no default style.*")
            return openpyxl.load_workbook(decrypted, data_only=True)

    if data[:4] == PDF_MAGIC:
        raise UnsupportedFileError(
            "PDF statements are supported in the next milestone. Use an XLSX export for now."
        )
    if data[:2] == ZIP_MAGIC:
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", message="Workbook contains no default style.*")
            return openpyxl.load_workbook(io.BytesIO(data), data_only=True)

    raise UnsupportedFileError(
        "Unsupported file type. Upload an SBI .xlsx statement for this prototype."
    )


def _collect_blocks(ws: Worksheet, header: HeaderMap) -> list[RawBlock]:
    blocks: list[RawBlock] = []
    current: RawBlock | None = None
    empty_streak = 0

    for row_index in range(header.row + 1, ws.max_row + 1):
        values = [ws.cell(row_index, col).value for col in range(1, ws.max_column + 1)]
        joined = " ".join(str(value) for value in values if value not in (None, "")).strip()
        lowered = joined.lower()
        if lowered.startswith(FOOTER_PREFIXES):
            break

        date_value = _cell(ws, row_index, header.date_col)
        details = _clean_text(_cell(ws, row_index, header.details_col))
        debit_raw = _cell(ws, row_index, header.debit_col)
        credit_raw = _cell(ws, row_index, header.credit_col)
        balance_raw = _cell(ws, row_index, header.balance_col)
        ref_raw = _cell(ws, row_index, header.ref_col)
        txn_date = parse_date(date_value)

        has_amounts = any(
            value not in (None, "", "-") for value in (debit_raw, credit_raw)
        )
        has_balance = balance_raw not in (None, "", "-")

        if txn_date is not None:
            if current is not None:
                blocks.append(current)
            current = RawBlock(
                row_index=row_index,
                txn_date=txn_date,
                details_parts=[details] if details else [],
                debit_raw=debit_raw,
                credit_raw=credit_raw,
                balance_raw=balance_raw,
                ref_raw=ref_raw,
            )
            empty_streak = 0
            continue

        if details and not has_amounts and not has_balance and current is not None:
            current.details_parts.append(details)
            empty_streak = 0
            continue

        if not details and not has_amounts and not has_balance:
            empty_streak += 1
            if empty_streak >= 2 and blocks:
                break
            continue

        # A malformed/date-less row with amounts is kept as an error row so it
        # is visible in preview instead of silently disappearing.
        if details:
            if current is not None:
                blocks.append(current)
                current = None
            blocks.append(
                RawBlock(
                    row_index=row_index,
                    txn_date=None,
                    details_parts=[details],
                    debit_raw=debit_raw,
                    credit_raw=credit_raw,
                    balance_raw=balance_raw,
                    ref_raw=ref_raw,
                )
            )
        empty_streak = 0

    if current is not None:
        blocks.append(current)
    return blocks


def _extract_upi(description: str) -> tuple[str | None, str | None, str | None]:
    match = re.search(r"UPI/([A-Z]+)/(\d+)", description)
    upi_ref = match.group(2) if match else None

    name = re.search(r"UPI/(?:DR|CR)/(?:\d+)/([^/]+)/", description)
    counterparty = name.group(1).strip() if name else None

    fragment = re.search(
        r"UPI/(?:DR|CR)/(?:\d+)/[^/]+/[A-Z]{4}/(.+?)\s{2,}", description
    )
    vpa_fragment = fragment.group(1).strip() if fragment else None
    return upi_ref, counterparty, vpa_fragment


def _fingerprint(
    account_fingerprint: str,
    txn_date: date | None,
    direction: str,
    amount_paise: int,
    balance_paise: int | None,
    upi_ref: str | None,
    description: str,
) -> str:
    balance_part = str(balance_paise) if balance_paise is not None else (upi_ref or description)
    payload = "|".join(
        [
            account_fingerprint,
            txn_date.isoformat() if txn_date else "no-date",
            direction,
            str(amount_paise),
            balance_part,
        ]
    )
    return hashlib.sha256(payload.encode()).hexdigest()


def _parse_block(
    block: RawBlock,
    meta: StatementMeta,
    self_patterns: Sequence[str] | None = None,
) -> ParsedRow:
    raw_description = "\n".join(part for part in block.details_parts if part).strip()
    description = normalize_description(raw_description)
    issues: list[str] = []

    debit = parse_money_to_paise(block.debit_raw)
    credit = parse_money_to_paise(block.credit_raw)
    balance = parse_money_to_paise(block.balance_raw)

    if debit is not None and debit < 0:
        issues.append("Debit amount was negative; value normalized.")
        debit = abs(debit)
    if credit is not None and credit < 0:
        issues.append("Credit amount was negative; value normalized.")
        credit = abs(credit)
    if debit == 0:
        debit = None
    if credit == 0:
        credit = None

    if block.txn_date is None:
        issues.append("Transaction date could not be parsed.")
    if debit is None and credit is None:
        issues.append("No debit or credit amount found.")
    elif debit is not None and credit is not None:
        issues.append("Both debit and credit are present.")

    if debit is not None and credit is None:
        direction = "debit"
        amount = debit
        debit_value, credit_value = debit, 0
    elif credit is not None and debit is None:
        direction = "credit"
        amount = credit
        debit_value, credit_value = 0, credit
    else:
        direction = "debit"
        amount = 0
        debit_value, credit_value = 0, 0

    upi_ref, counterparty, vpa_fragment = _extract_upi(description)
    merchant = resolve_merchant(
        counterparty,
        description,
        direction,
        vpa_fragment,
        self_patterns=self_patterns,
    )
    category_key, is_transfer = categorize(merchant, direction, description)

    ref_no = _clean_text(block.ref_raw) or None
    fingerprint = _fingerprint(
        meta.account_fingerprint,
        block.txn_date,
        direction,
        amount,
        balance,
        upi_ref,
        description,
    )

    status = "error" if (block.txn_date is None or amount <= 0) else "warning" if issues else "valid"
    if balance is None and status == "valid":
        status = "warning"
        issues.append("Running balance is missing.")

    return ParsedRow(
        row_index=block.row_index,
        txn_date=block.txn_date,
        description_raw=raw_description,
        description_normalized=description,
        ref_no=ref_no,
        upi_ref=upi_ref,
        counterparty=counterparty,
        direction=direction,
        amount_paise=amount,
        debit_paise=debit_value,
        credit_paise=credit_value,
        balance_paise=balance,
        merchant_key=merchant.key,
        merchant_name=merchant.name,
        category_key=category_key,
        is_transfer=is_transfer,
        status=status,
        message="; ".join(issues) if issues else None,
        fingerprint=fingerprint,
    )


def _reconcile(rows: list[ParsedRow], meta: StatementMeta) -> tuple[bool, list[str]]:
    warnings_out: list[str] = []
    rows_with_balance = [
        row for row in rows if row.txn_date is not None and row.balance_paise is not None
    ]
    if not rows_with_balance:
        return False, ["No running balance column was found, so balance reconciliation was skipped."]

    opening = meta.opening_balance_paise
    if opening is None:
        first = rows_with_balance[0]
        opening = (first.balance_paise or 0) - first.credit_paise + first.debit_paise
        warnings_out.append(
            "Opening balance was derived from the first transaction because the statement summary was not found."
        )

    previous = opening
    mismatches: list[str] = []
    for row in rows:
        if row.status == "error" or row.balance_paise is None:
            continue
        expected = previous + row.credit_paise - row.debit_paise
        if expected != row.balance_paise:
            mismatches.append(
                f"row {row.row_index}: expected {format_inr(expected)}, found {format_inr(row.balance_paise)}"
            )
            if row.status == "valid":
                row.status = "warning"
            extra = (
                f"Balance mismatch: expected {format_inr(expected)}, "
                f"found {format_inr(row.balance_paise)}."
            )
            row.message = f"{row.message}; {extra}" if row.message else extra
        previous = row.balance_paise

    if mismatches:
        warnings_out.append(
            f"Balance chain failed at {len(mismatches)} row(s). First mismatch: {mismatches[0]}."
        )

    closing_ok = True
    if meta.closing_balance_paise is not None:
        closing_ok = previous == meta.closing_balance_paise
        if not closing_ok:
            warnings_out.append(
                f"Closing balance mismatch: expected {format_inr(meta.closing_balance_paise)}, "
                f"calculated {format_inr(previous)}."
            )

    total_debits = sum(row.debit_paise for row in rows)
    total_credits = sum(row.credit_paise for row in rows)
    totals_ok = True
    if meta.summary_debit_paise is not None and total_debits != meta.summary_debit_paise:
        totals_ok = False
        warnings_out.append(
            f"Total debits mismatch: summary {format_inr(meta.summary_debit_paise)}, "
            f"parsed {format_inr(total_debits)}."
        )
    if meta.summary_credit_paise is not None and total_credits != meta.summary_credit_paise:
        totals_ok = False
        warnings_out.append(
            f"Total credits mismatch: summary {format_inr(meta.summary_credit_paise)}, "
            f"parsed {format_inr(total_credits)}."
        )

    reconciled = not mismatches and closing_ok and totals_ok
    return reconciled, warnings_out


def parse_sbi_xlsx(
    data: bytes,
    password: str | None,
    *,
    file_sha256: str | None = None,
    self_patterns: Sequence[str] | None = None,
) -> ParseResult:
    digest = file_sha256 or hashlib.sha256(data).hexdigest()
    workbook = _load_workbook(data, password)

    selected_ws: Worksheet | None = None
    selected_header: HeaderMap | None = None
    for ws in workbook.worksheets:
        if ws.sheet_state != "visible":
            continue
        header = find_header(ws)
        if header is None:
            continue
        if (
            selected_header is None
            or header.score > selected_header.score
            or (header.score == selected_header.score and ws.max_row > (selected_ws.max_row if selected_ws else 0))
        ):
            selected_ws = ws
            selected_header = header

    if selected_ws is None or selected_header is None:
        raise HeaderNotFoundError(
            "Could not find a transaction table. Expected columns like Date, Details, Debit, Credit, Balance."
        )

    meta = _extract_metadata(selected_ws, selected_header.row, digest)
    blocks = _collect_blocks(selected_ws, selected_header)
    rows = [_parse_block(block, meta, self_patterns) for block in blocks]

    if not rows:
        raise ParseError("The transaction table was found, but no transaction rows were readable.")

    if (
        len(rows) > 1
        and rows[0].txn_date is not None
        and rows[-1].txn_date is not None
        and rows[0].txn_date > rows[-1].txn_date
    ):
        rows.reverse()

    reconciled, warnings_out = _reconcile(rows, meta)

    if meta.statement_from is None:
        dates = [row.txn_date for row in rows if row.txn_date is not None]
        if dates:
            meta.statement_from = min(dates)
    if meta.statement_to is None:
        dates = [row.txn_date for row in rows if row.txn_date is not None]
        if dates:
            meta.statement_to = max(dates)

    return ParseResult(
        rows=rows,
        meta=meta,
        warnings=warnings_out,
        reconciled=reconciled,
        sheet_name=selected_ws.title,
        header_row=selected_header.row,
    )
