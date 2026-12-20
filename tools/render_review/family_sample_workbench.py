"""Inspect one patch-depth sample: structure first, then an optional browser render.

Writes the sample's topology and a summary of its counts, connectivity, holes,
and validation results. With ``--browser-review`` the same topology is injected
into the render-review page, so the picture and the numbers describe one patch.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.simulation.reference_verification.observation import observe_topology
from backend.simulation.topology import build_topology
from backend.simulation.topology_catalog import geometry_uses_patch_depth
from backend.simulation.topology_types import LatticeTopology
from backend.simulation.topology_validation import (
    recommended_validation_options,
    validate_topology,
)
from tools._common import write_text_lf
from tools.render_review.browser_support.artifacts import create_artifact_dir
from tools.render_review.profiles import find_render_review_profile
from tools.render_review.review import (
    DEFAULT_REFERENCE_CACHE_DIR,
    condense_overlap_hotspots,
    condense_profile_expectations,
    condense_settle_diagnostics,
    condense_transform_report,
    condense_visual_metrics,
    render_canvas_review,
    resolve_render_review_request,
    with_review_topology_payload,
)

DEFAULT_WORKBENCH_OUTPUT_DIR = ROOT_DIR / "output" / "family-sample-workbench"
OVERLAP_PREVIEW_LIMIT = 12


@dataclass(frozen=True)
class SampleRequest:
    family: str
    patch_depth: int
    browser_review: bool
    host: str
    theme: str
    artifact_dir: Path


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Summarize, and optionally render, one patch-depth topology sample.",
    )
    parser.add_argument("--family", required=True, help="Patch-depth topology family to inspect.")
    parser.add_argument("--patch-depth", required=True, type=int, help="Patch depth to inspect.")
    parser.add_argument(
        "--browser-review",
        action="store_true",
        help="Also render the sample in a browser and add the review to the summary.",
    )
    parser.add_argument("--host", choices=("standalone", "server"), default="standalone")
    parser.add_argument("--theme", choices=("light", "dark"), default="light")
    parser.add_argument("--artifact-dir", type=Path, help="Optional artifact directory.")
    return parser


def resolve_sample_request(argv: list[str] | None = None) -> SampleRequest:
    parser = build_parser()
    args = parser.parse_args(argv)
    family = str(args.family)
    try:
        uses_patch_depth = geometry_uses_patch_depth(family)
    except KeyError:
        parser.error(f"Unsupported topology family {family!r}.")
    if not uses_patch_depth:
        parser.error(f"Topology family {family!r} does not use patch depth.")
    if args.patch_depth < 0:
        parser.error("--patch-depth must be non-negative.")

    artifact_dir = args.artifact_dir
    if artifact_dir is None:
        timestamp = dt.datetime.now(tz=dt.UTC).strftime("%Y%m%d-%H%M%S-%f")
        artifact_dir = create_artifact_dir(
            name=f"{timestamp}-{family}-depth-{args.patch_depth}",
            default_parent=DEFAULT_WORKBENCH_OUTPUT_DIR,
        )
    return SampleRequest(
        family=family,
        patch_depth=args.patch_depth,
        browser_review=args.browser_review,
        host=args.host,
        theme=args.theme,
        artifact_dir=artifact_dir,
    )


def build_structural_summary(topology: LatticeTopology) -> dict[str, Any]:
    patch_depth = topology.patch_depth or 0
    observation = observe_topology(
        geometry=topology.geometry,
        sample_mode="sample_workbench",
        depth=patch_depth,
        topology=topology,
    )
    validation = validate_topology(topology, **recommended_validation_options(topology.geometry))
    return {
        "family": topology.geometry,
        "patchDepth": patch_depth,
        **asdict(observation),
        "validation": {
            "overlapPairCount": len(validation.overlapping_pairs),
            "overlapPairPreview": [
                list(pair) for pair in validation.overlapping_pairs[:OVERLAP_PREVIEW_LIMIT]
            ],
            "polygonIssueCount": len(validation.polygon_issues),
            "graphComponentCount": max(1, len(validation.disconnected_components)),
            "edgeMultiplicityIssueCount": len(validation.edge_multiplicity_issues),
            "surfaceComponentCount": validation.surface_component_count,
            "holeCount": validation.hole_count,
            "isValid": validation.is_valid,
        },
    }


def _review_in_browser(request: SampleRequest, topology: LatticeTopology) -> dict[str, Any]:
    stem = f"{request.family}-depth-{request.patch_depth}"
    profile = find_render_review_profile(
        family=request.family,
        patch_depth=request.patch_depth,
        cell_size=None,
    )
    review_request = resolve_render_review_request(
        argparse.Namespace(
            family=request.family,
            profile=profile.name if profile is not None else None,
            list_profiles=False,
            patch_depth=request.patch_depth,
            cell_size=None,
            viewport_width=1200,
            viewport_height=900,
            theme=request.theme,
            out=request.artifact_dir / f"{stem}.png",
            summary_out=request.artifact_dir / f"{stem}.json",
            reference=None,
            montage_out=None,
            literature_review=False,
            reference_cache_dir=DEFAULT_REFERENCE_CACHE_DIR,
        )
    )
    result = render_canvas_review(
        with_review_topology_payload(review_request, topology.to_dict()),
        host_kind=request.host,
        artifact_dir=request.artifact_dir,
    )
    review = json.loads(result.summary_path.read_text(encoding="utf-8"))
    return {
        "summaryPath": str(result.summary_path),
        "pngPath": str(result.png_path),
        "host": request.host,
        "theme": request.theme,
        "consistency": review.get("consistency"),
        "transformSummary": condense_transform_report(review.get("transformReport")),
        "overlapHotspots": condense_overlap_hotspots(review.get("overlapHotspots")),
        "settleDiagnostics": condense_settle_diagnostics(review.get("settleDiagnostics")),
        "visualMetrics": condense_visual_metrics(review.get("visualMetrics")),
        "profileExpectations": condense_profile_expectations(review.get("profileExpectations")),
    }


def _write_json(path: Path, payload: object) -> None:
    write_text_lf(path, f"{json.dumps(payload, indent=2, sort_keys=True)}\n")


def main(argv: list[str] | None = None) -> int:
    request = resolve_sample_request(argv)
    topology = build_topology(request.family, 0, 0, request.patch_depth)
    summary = build_structural_summary(topology)
    request.artifact_dir.mkdir(parents=True, exist_ok=True)
    _write_json(request.artifact_dir / "sample-topology.json", topology.to_dict())
    summary_path = request.artifact_dir / "sample-summary.json"
    # Written before the browser step, so a failed render still leaves the numbers.
    _write_json(summary_path, summary)
    if request.browser_review:
        summary["renderReview"] = _review_in_browser(request, topology)
        _write_json(summary_path, summary)

    print(f"sample_summary={summary_path}")
    print(
        f"cells={summary['total_cells']}"
        f" components={summary['connected_component_count']}"
        f" holes={summary['hole_count']}"
        f" overlaps={summary['validation']['overlapPairCount']}"
        f" aspect={summary['bounds_aspect_ratio']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
