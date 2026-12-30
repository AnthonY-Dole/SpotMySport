import pytest

from app.ingestion.cli import build_parser


def test_parse_run_osm_with_departments_and_force() -> None:
    args = build_parser().parse_args(["run", "osm", "--departements", "69,75", "--force"])
    assert (args.source, args.departements, args.force) == ("osm", "69,75", True)


def test_parse_defaults() -> None:
    args = build_parser().parse_args(["run", "all"])
    assert (args.source, args.departements, args.force) == ("all", None, False)


def test_parse_rejects_unknown_source() -> None:
    with pytest.raises(SystemExit):
        build_parser().parse_args(["run", "other"])
