from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..analytics import merchant_overview
from ..deps import get_db
from ..importer import EntityNotFoundError, update_merchant
from ..schemas import (
    MerchantOut,
    MerchantPage,
    MerchantUpdate,
    MerchantUpdateResponse,
)

router = APIRouter(prefix="/merchants", tags=["merchants"])


def _merchant_stats(session: Session, key: str) -> MerchantOut:
    page = merchant_overview(session, search=None, limit=100_000, offset=0)
    for item in page["items"]:
        if item["key"] == key:
            return MerchantOut(**item)
    raise EntityNotFoundError("Merchant not found after update.")


@router.get("", response_model=MerchantPage)
def list_merchants(
    search: str | None = None,
    category: str | None = None,
    is_transfer: bool | None = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_db),
) -> MerchantPage:
    page = merchant_overview(
        session,
        search=search,
        category=category,
        is_transfer=is_transfer,
        limit=limit,
        offset=offset,
    )
    return MerchantPage(items=[MerchantOut(**item) for item in page["items"]], total=page["total"])


@router.patch("", response_model=MerchantUpdateResponse)
def patch_merchant(
    payload: MerchantUpdate,
    session: Session = Depends(get_db),
) -> MerchantUpdateResponse:
    merchant, updated_count = update_merchant(
        session,
        key=payload.key,
        category_key=payload.category_key,
        is_transfer=payload.is_transfer,
        apply_to_transactions=payload.apply_to_transactions,
    )
    return MerchantUpdateResponse(
        merchant=_merchant_stats(session, merchant.key),
        updated_count=updated_count,
    )
