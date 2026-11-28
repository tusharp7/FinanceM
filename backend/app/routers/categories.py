from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..analytics import category_overview
from ..deps import get_db
from ..schemas import CategoryPage, CategorySpendOut

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=CategoryPage)
def list_categories(session: Session = Depends(get_db)) -> CategoryPage:
    data = category_overview(session)
    return CategoryPage(
        items=[CategorySpendOut(**item) for item in data["items"]],
        total_spend_paise=data["total_spend_paise"],
    )
