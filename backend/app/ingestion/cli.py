import argparse
import json
import logging
from collections.abc import Sequence

from app.config import get_settings
from app.db import make_direct_session_factory
from app.ingestion.pipeline import run_all, run_data_es, run_osm

logger = logging.getLogger(__name__)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="spotmysport-ingest")
    subparsers = parser.add_subparsers(dest="command", required=True)
    run_parser = subparsers.add_parser("run", help="Run an ingestion pipeline")
    run_parser.add_argument("source", choices=("data_es", "osm", "all"))
    run_parser.add_argument("--departements", default=None)
    run_parser.add_argument("--force", action="store_true")
    return parser


def _parse_departments(value: str | None) -> list[str] | None:
    if value is None:
        return None
    return [code.strip() for code in value.split(",") if code.strip()]


def main(argv: Sequence[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    args = build_parser().parse_args(argv)
    departements = _parse_departments(args.departements)
    settings = get_settings()
    cache_dir = settings.ingest_cache_dir
    session_factory = make_direct_session_factory(
        settings.direct_database_url or settings.database_url
    )
    try:
        if args.source == "data_es":
            result = run_data_es(session_factory, cache_dir, force=args.force)
            summary = {
                "source": "data_es",
                "run_id": result.run_id,
                "status": result.status,
                "stats": result.stats.to_dict(),
            }
            code = 0 if result.status in {"success", "partial"} else 1
        elif args.source == "osm":
            osm_result = run_osm(
                session_factory,
                cache_dir,
                departements=departements,
                force=args.force,
            )
            summary = {
                "source": "osm",
                "run_id": osm_result.run_id,
                "status": osm_result.status,
                "stats": osm_result.stats.to_dict(),
                "failed_departments": osm_result.failed_departments,
            }
            code = 0 if osm_result.status in {"success", "partial"} else 1
        else:
            data_es_result, osm_result = run_all(
                session_factory,
                cache_dir,
                departements=departements,
                force=args.force,
            )
            statuses = {data_es_result.status, osm_result.status}
            status = "success" if statuses == {"success"} else "partial"
            if statuses == {"failed"}:
                status = "failed"
            summary = {
                "source": "all",
                "status": status,
                "data_es": {
                    "run_id": data_es_result.run_id,
                    "status": data_es_result.status,
                    "stats": data_es_result.stats.to_dict(),
                },
                "osm": {
                    "run_id": osm_result.run_id,
                    "status": osm_result.status,
                    "stats": osm_result.stats.to_dict(),
                    "failed_departments": osm_result.failed_departments,
                },
            }
            code = 0 if status in {"success", "partial"} else 1
    except Exception as exc:
        logger.exception("ingestion failed")
        print(json.dumps({"source": args.source, "status": "failed", "error": str(exc)}))
        return 1
    print(json.dumps(summary))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
