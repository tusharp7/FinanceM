from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..deps import get_db
from ..importer import update_transaction
from ..models import Transaction
from ..schemas import (
    TransactionOut,
    TransactionPage,
    TransactionUpdate,
    TransactionUpdateResponse,
)

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.get("", response_model=TransactionPage)
def list_transactions(
    search: str | None = None,
    category: str | None = None,
    direction: str | None = Query(None, pattern="^(debit|credit)$"),
    is_transfer: bool | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(25, ge=1, le=200),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_db),
) -> TransactionPage:
    filters = []
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Transaction.description_normalized.ilike(pattern),
                Transaction.description_raw.ilike(pattern),
                Transaction.merchant_name.ilike(pattern),
                Transaction.upi_ref.ilike(pattern),
                Transaction.ref_no.ilike(pattern),
            )
        )
    if category:
        filters.append(Transaction.category_key == category)
    if direction:
        filters.append(Transaction.direction == direction)
    if is_transfer is not None:
        filters.append(Transaction.is_transfer == is_transfer)
    if date_from:
        filters.append(Transaction.txn_date >= date_from)
    if date_to:
        filters.append(Transaction.txn_date <= date_to)

    total = session.scalar(
        select(func.count()).select_from(Transaction).where(*filters)
    ) or 0
    items = list(
        session.scalars(
            select(Transaction)
            .where(*filters)
            .order_by(Transaction.txn_date.desc(), Transaction.id.desc())
            .limit(limit)
            .offset(offset)
        )
    )
    return TransactionPage(
        items=[TransactionOut.model_validate(item) for item in items],
        total=int(total),
        limit=limit,
        offset=offset,
    )


@router.patch("/{transaction_id}", response_model=TransactionUpdateResponse)
def patch_transaction(
    transaction_id: int,
    payload: TransactionUpdate,
    session: Session = Depends(get_db),
) -> TransactionUpdateResponse:
    transaction, updated_count = update_transaction(
        session,
        transaction_id=transaction_id,
        category_key=payload.category_key,
        is_transfer=payload.is_transfer,
        apply_to_merchant=payload.apply_to_merchant,
    )
    return TransactionUpdateResponse(
        transaction=TransactionOut.model_validate(transaction),
        updated_count=updated_count,
    )
