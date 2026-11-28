from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..analytics import meta_stats
from ..config import Settings
from ..deps import get_db, get_settings
from ..importer import ImportServiceError, reset_data
from ..models import Account, Category
from ..schemas import (
    AccountOut,
    AppInfo,
    CategoryOut,
    HealthOut,
    MetaOut,
    MetaStats,
    ResetRequest,
    ResetResponse,
    SampleInfo,
)

router = APIRouter(tags=["meta"])


@router.get("/meta", response_model=MetaOut)
def meta(
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MetaOut:
    categories = list(
        session.scalars(select(Category).order_by(Category.sort_order, Category.label))
    )
    accounts = list(session.scalars(select(Account).order_by(Account.id)))
    stats = meta_stats(session)
    return MetaOut(
        app=AppInfo(
            name=settings.app_name,
            version=settings.version,
            parser_version=settings.parser_version,
        ),
        categories=[CategoryOut.model_validate(category) for category in categories],
        accounts=[AccountOut.model_validate(account) for account in accounts],
        sample=SampleInfo(
            available=settings.sample_available,
            password_configured=settings.sample_password_configured,
            filename=settings.sample_path.name,
        ),
        stats=MetaStats(**stats),
    )


@router.get("/health", response_model=HealthOut)
def health(session: Session = Depends(get_db)) -> HealthOut:
    session.execute(select(1))
    return HealthOut(status="ok", database="ok")


@router.post("/admin/reset", response_model=ResetResponse)
def reset(
    payload: ResetRequest,
    session: Session = Depends(get_db),
) -> ResetResponse:
    if payload.confirm != "DELETE":
        raise ImportServiceError(
            'Type "DELETE" to confirm clearing the local ledger.',
            code="confirmation_required",
            status_code=400,
        )
    counts = reset_data(session)
    return ResetResponse(**counts)
