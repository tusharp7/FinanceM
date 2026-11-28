from __future__ import annotations

import csv
import io
from datetime import date

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..deps import get_db
from ..models import Category, Transaction
from ..money import paise_to_decimal

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/transactions.csv")
def transactions_csv(
    search: str | None = None,
    category: str | None = None,
    direction: str | None = Query(None, pattern="^(debit|credit)$"),
    date_from: date | None = None,
    date_to: date | None = None,
    session: Session = Depends(get_db),
) -> Response:
    filters = []
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(Transaction.description_normalized.ilike(pattern))
    if category:
        filters.append(Transaction.category_key == category)
    if direction:
        filters.append(Transaction.direction == direction)
    if date_from:
        filters.append(Transaction.txn_date >= date_from)
    if date_to:
        filters.append(Transaction.txn_date <= date_to)

    categories = {row.key: row.label for row in session.scalars(select(Category))}
    transactions = list(
        session.scalars(
            select(Transaction)
            .where(*filters)
            .order_by(Transaction.txn_date, Transaction.id)
        )
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Date",
            "Merchant",
            "Category",
            "Direction",
            "Amount (INR)",
            "Debit (INR)",
            "Credit (INR)",
            "Balance (INR)",
            "UPI Reference",
            "Description",
            "Batch ID",
        ]
    )
    for txn in transactions:
        amount = paise_to_decimal(txn.amount_paise)
        debit = paise_to_decimal(txn.debit_paise)
        credit = paise_to_decimal(txn.credit_paise)
        balance = paise_to_decimal(txn.balance_paise)
        writer.writerow(
            [
                txn.txn_date.isoformat(),
                txn.merchant_name,
                categories.get(txn.category_key, txn.category_key),
                txn.direction,
                f"{amount:.2f}" if amount is not None else "",
                f"{debit:.2f}" if debit else "",
                f"{credit:.2f}" if credit else "",
                f"{balance:.2f}" if balance is not None else "",
                txn.upi_ref or "",
                txn.description_raw.replace("\n", " "),
                txn.batch_id,
            ]
        )

    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="artha-transactions.csv"'
        },
    )
