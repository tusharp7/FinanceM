from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import PROJECT_ROOT, Settings
from .db import Base, build_engine, build_session_factory
from .importer import ImportServiceError
from .routers import analytics, categories, imports, merchants, meta, reports, transactions
from .seed import seed_categories


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    app = FastAPI(
        title=f"{settings.app_name} API",
        version=settings.version,
        description="Local-first personal finance intelligence.",
    )

    engine = build_engine(settings.db_url)
    session_factory = build_session_factory(engine)
    Base.metadata.create_all(engine)
    with session_factory() as session:
        seed_categories(session)

    app.state.settings = settings
    app.state.engine = engine
    app.state.SessionLocal = session_factory

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(ImportServiceError)
    async def import_error_handler(_request: Request, exc: ImportServiceError) -> JSONResponse:
        payload = {"detail": exc.message, "code": exc.code, **exc.extra}
        return JSONResponse(status_code=exc.status_code, content=payload)

    for router in (
        meta.router,
        imports.router,
        transactions.router,
        merchants.router,
        categories.router,
        analytics.router,
        reports.router,
    ):
        app.include_router(router, prefix="/api")

    @app.get("/api")
    def api_root() -> dict[str, str]:
        return {
            "name": settings.app_name,
            "status": "ok",
            "docs": "/docs",
        }

    dist = PROJECT_ROOT / "frontend" / "dist"
    if dist.is_dir():
        assets = dist / "assets"
        if assets.is_dir():
            app.mount("/assets", StaticFiles(directory=assets), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str) -> FileResponse:
            if full_path.startswith("api"):
                raise HTTPException(status_code=404, detail="Not found")
            candidate = dist / full_path
            if candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(dist / "index.html")

    return app


app = create_app()
