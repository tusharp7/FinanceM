from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..analytics import overview
from ..deps import get_db
from ..schemas import AnalyticsOverview

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/overview", response_model=AnalyticsOverview)
def analytics_overview(
    date_from: date | None = None,
    date_to: date | None = None,
    session: Session = Depends(get_db),
) -> AnalyticsOverview:
    return AnalyticsOverview(**overview(session, date_from, date_to))
