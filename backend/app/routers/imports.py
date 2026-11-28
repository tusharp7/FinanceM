from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from sqlalchemy.orm import Session

from ..config import Settings
from ..deps import get_db, get_settings
from ..importer import (
    ImportServiceError,
    commit_batch,
    get_batch,
    get_batch_rows,
    inspect_upload,
    list_batches,
)
from ..schemas import (
    BatchOut,
    CommitResponse,
    ImportHistory,
    ImportPreview,
    StagedRowOut,
)

router = APIRouter(prefix="/imports", tags=["imports"])


def _preview(session: Session, batch_id: int, *, limit: int = 50, offset: int = 0) -> ImportPreview:
    batch = get_batch(session, batch_id)
    rows, total = get_batch_rows(session, batch_id, limit=limit, offset=offset)
    return ImportPreview(
        batch=BatchOut.model_validate(batch),
        rows=[StagedRowOut.model_validate(row) for row in rows],
        rows_total=total,
        preview_limit=limit,
    )


@router.post("/inspect", response_model=ImportPreview)
async def inspect(
    file: UploadFile = File(...),
    password: str = Form(""),
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportPreview:
    data = await file.read(settings.max_upload_bytes + 1)
    await file.close()
    batch = inspect_upload(
        session,
        settings,
        filename=file.filename or "statement.xlsx",
        data=data,
        password=password,
    )
    return _preview(session, batch.id)


@router.post("/sample", response_model=ImportPreview)
def import_sample(
    session: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImportPreview:
    if not settings.sample_available:
        raise ImportServiceError(
            "The local sample statement is not available.",
            code="sample_not_found",
            status_code=404,
        )
    data = settings.sample_path.read_bytes()
    batch = inspect_upload(
        session,
        settings,
        filename=settings.sample_path.name,
        data=data,
        password=settings.sample_password,
    )
    return _preview(session, batch.id)


@router.get("", response_model=ImportHistory)
def history(
    limit: int = Query(30, ge=1, le=100),
    session: Session = Depends(get_db),
) -> ImportHistory:
    batches = list_batches(session, limit=limit)
    return ImportHistory(
        items=[BatchOut.model_validate(batch) for batch in batches],
        total=len(batches),
    )


@router.get("/{batch_id}", response_model=ImportPreview)
def get_import(
    batch_id: int,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_db),
) -> ImportPreview:
    return _preview(session, batch_id, limit=limit, offset=offset)


@router.post("/{batch_id}/commit", response_model=CommitResponse)
def commit(
    batch_id: int,
    force: bool = Query(False),
    session: Session = Depends(get_db),
) -> CommitResponse:
    batch, imported, skipped = commit_batch(session, batch_id, force=force)
    return CommitResponse(
        batch=BatchOut.model_validate(batch),
        imported=imported,
        skipped_duplicates=skipped,
    )
