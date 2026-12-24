import json
import sys
import unittest
from pathlib import Path

try:
    from backend.simulation.periodic_neighbor_maps import installed_neighbor_key
    from backend.simulation.seeding import run_seed_filmstrip
    from backend.simulation.seeding.comparison import (
        MAX_COMPARISON_CELLS_PER_TILING,
        MAX_FILMSTRIP_FRAMES,
        MAX_WALL_CELLS,
        board_size_for,
    )
    from backend.simulation.seeding.request import (
        parse_filmstrip_request,
        run_filmstrip_request,
    )
    from backend.simulation.topology import build_topology
    from backend.simulation.topology_catalog import SUPPORTED_GEOMETRIES
    from backend.simulation.topology_preview import build_topology_preview
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from backend.simulation.periodic_neighbor_maps import installed_neighbor_key
    from backend.simulation.seeding import run_seed_filmstrip
    from backend.simulation.seeding.comparison import (
        MAX_COMPARISON_CELLS_PER_TILING,
        MAX_FILMSTRIP_FRAMES,
        MAX_WALL_CELLS,
        board_size_for,
    )
    from backend.simulation.seeding.request import (
        parse_filmstrip_request,
        run_filmstrip_request,
    )
    from backend.simulation.topology import build_topology
    from backend.simulation.topology_catalog import SUPPORTED_GEOMETRIES
    from backend.simulation.topology_preview import build_topology_preview


class SeedFilmstripEngineTests(unittest.TestCase):
    def test_all_tilings_share_the_same_frame_count(self) -> None:
        filmstrip = run_seed_filmstrip(
            seed="101",
            rule_name="conway",
            geometries=("square", "hex", "triangle"),
            frame_count=8,
            grid_size=8,
        )
        self.assertEqual(len(filmstrip.tilings), 3)
        for tiling in filmstrip.tilings:
            with self.subTest(tiling=tiling.tiling_family):
                self.assertEqual(len(tiling.frames), 8)

    def test_frame_zero_is_the_seed_and_carries_topology_spec(self) -> None:
        filmstrip = run_seed_filmstrip(
            seed="111",
            rule_name="conway",
            geometries=("square",),
            frame_count=4,
            grid_size=8,
        )
        tiling = filmstrip.tilings[0]
        # Sparse frames: a cell-id -> state map, zero states omitted.
        self.assertEqual(len(tiling.frames[0]), 3)
        self.assertTrue(all(state != 0 for state in tiling.frames[0].values()))
        self.assertEqual(tiling.topology_spec["tiling_family"], "square")
        self.assertNotIn("topology", tiling.to_dict())
        # The friendly catalog label rides along so the client can name the
        # board without re-deriving it from the geometry key.
        self.assertEqual(tiling.label, "Square")
        self.assertEqual(tiling.to_dict()["label"], "Square")

    def test_single_live_cell_goes_extinct_deterministically(self) -> None:
        filmstrip = run_seed_filmstrip(
            seed="1",
            rule_name="conway",
            geometries=("square",),
            frame_count=4,
            grid_size=8,
        )
        tiling = filmstrip.tilings[0]
        self.assertEqual(len(tiling.frames[0]), 1)
        self.assertEqual(tiling.frames[1], {})  # a lone live cell dies under Conway
        self.assertEqual(tiling.extinction_step, 1)

    def test_runs_are_deterministic(self) -> None:
        first = run_seed_filmstrip(
            seed="1101",
            rule_name="conway",
            geometries=("square", "hex"),
            frame_count=6,
            grid_size=8,
        )
        second = run_seed_filmstrip(
            seed="1101",
            rule_name="conway",
            geometries=("square", "hex"),
            frame_count=6,
            grid_size=8,
        )
        self.assertEqual(first.to_dict(), second.to_dict())

    def test_repository_baseline_payload_stays_below_the_issue_210_target(self) -> None:
        filmstrip = run_seed_filmstrip(
            seed="011001100001000",
            geometries=("square", "hex", "trihexagonal-3-6-3-6"),
            frame_count=30,
            grid_size=12,
        )
        payload_bytes = len(json.dumps(filmstrip.to_dict(), separators=(",", ":")).encode("utf-8"))
        legacy_payload_bytes = 165_687
        self.assertLessEqual(payload_bytes, int(legacy_payload_bytes * 0.7))

    def test_frame_count_is_clamped_to_the_maximum(self) -> None:
        filmstrip = run_seed_filmstrip(
            seed="1",
            rule_name="conway",
            geometries=("square",),
            frame_count=MAX_FILMSTRIP_FRAMES + 50,
            grid_size=6,
        )
        self.assertEqual(len(filmstrip.tilings[0].frames), MAX_FILMSTRIP_FRAMES)

    def test_wall_is_limited_by_its_cells_and_not_its_boards(self) -> None:
        many = ("square",) * 12
        filmstrip = run_seed_filmstrip(seed="1", geometries=many, frame_count=1, grid_size=3)
        self.assertEqual(len(filmstrip.tilings), len(many))

        boards = MAX_WALL_CELLS // 64**2 + 1
        with self.assertRaisesRegex(ValueError, "cells"):
            run_seed_filmstrip(
                seed="1", geometries=("square",) * boards, frame_count=1, grid_size=64
            )

    def test_the_densest_six_tilings_fit_at_the_largest_grid(self) -> None:
        sizes = sorted(
            build_topology(geometry, *board_size_for(geometry, 64)).cell_count
            for geometry in SUPPORTED_GEOMETRIES
        )
        self.assertLessEqual(sum(sizes[-6:]), MAX_WALL_CELLS)

    def test_dense_periodic_tiling_is_sized_to_the_comparison_cell_budget(self) -> None:
        geometry = "archimedean-3-3-3-3-6"
        width, height, patch_depth = board_size_for(geometry, 16)

        self.assertEqual((width, height, patch_depth), (5, 5, None))
        preview = build_topology_preview({"geometry": geometry, "grid_size": 16})
        self.assertLessEqual(len(preview["cells"]), MAX_COMPARISON_CELLS_PER_TILING)

        filmstrip = run_seed_filmstrip(
            seed="111",
            rule_name="wireworld",
            geometries=(geometry,),
            frame_count=4,
            grid_size=16,
        )
        tiling = filmstrip.tilings[0]
        self.assertIsNone(tiling.note)
        self.assertTrue(tiling.frames)
        self.assertLessEqual(tiling.cell_count, MAX_COMPARISON_CELLS_PER_TILING)

    def test_empty_geometries_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            run_seed_filmstrip(seed="1", geometries=())

    def test_unknown_geometry_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            run_seed_filmstrip(seed="1", geometries=("not-a-real-geometry",))


FEATURED_WALLS_PATH = Path(__file__).resolve().parents[2] / "config" / "featured-walls.json"


class FeaturedWallTests(unittest.TestCase):
    """Check what each featured wall in ``config/featured-walls.json`` claims.

    The browser plays these walls; this runs them on the Python engine, which the
    browser engine is held to by ``test_wall_engine_parity.py``. A wall's boards
    in ``alive`` must have live cells and never return to an earlier generation
    through ``alive_through``, those in ``settled`` must repeat with a period of
    at most 2 from ``settled_by``, and those in ``cycles`` must repeat with
    exactly their period from ``cycles_by``. Those in ``twins`` must be one tiling
    to a rule that counts neighbors, and have the same live count in every
    generation until all of them die out at ``twins_die_at``. ``fronts`` lists how many
    cells are in state 1, a wave's front, in each generation from the first.
    """

    def test_every_featured_wall_does_what_it_says(self) -> None:
        walls = json.loads(FEATURED_WALLS_PATH.read_text(encoding="utf-8"))["walls"]
        self.assertGreater(len(walls), 1)
        for wall in walls:
            config = wall["config"]
            claims = wall["claims"]
            cycles = claims.get("cycles", {})
            last = max(
                claims["alive_through"],
                claims.get("settled_by", 0) + 2,
                claims.get("cycles_by", 0) + 2 * max(cycles.values(), default=0),
                claims.get("twins_die_at", 0),
            )
            filmstrip = run_seed_filmstrip(
                seed=config["seed"],
                rule_name=config["rule"],
                geometries=tuple(config["geometries"]),
                traversal=config["traversal"],
                frame_count=last + 1,
                grid_size=config["grid_size"],
                pattern=config.get("pattern"),
            )
            frames = {tiling.geometry: tiling.frames for tiling in filmstrip.tilings}
            with self.subTest(wall=wall["label"]):
                self.assertEqual(list(frames), config["geometries"])
                self.assertLessEqual(
                    set(claims["alive"]) | set(claims.get("settled", [])) | set(cycles),
                    set(frames),
                )
            for geometry in claims["alive"]:
                run = frames[geometry][: claims["alive_through"] + 1]
                counts = [len(frame) for frame in run]
                with self.subTest(wall=wall["label"], geometry=geometry):
                    self.assertTrue(all(counts), f"a generation has no live cell: {counts}")
                    # Wire counts as live, so a stopped WireWorld board needs this too.
                    self.assertTrue(
                        all(frame not in run[:index] for index, frame in enumerate(run)),
                        f"{geometry} returns to an earlier generation",
                    )
            for geometry in claims.get("settled", []):
                tail = frames[geometry][claims["settled_by"] :]
                with self.subTest(wall=wall["label"], geometry=geometry, settled=True):
                    self.assertTrue(
                        all(tail[index] == tail[index + 2] for index in range(len(tail) - 2)),
                        f"{geometry} still changes after generation {claims['settled_by']}",
                    )
            for geometry, period in cycles.items():
                tail = frames[geometry][claims["cycles_by"] :]
                with self.subTest(wall=wall["label"], geometry=geometry, period=period):
                    self.assertEqual(
                        next((step for step in range(1, len(tail)) if tail[step] == tail[0]), None),
                        period,
                    )
            for geometry, front in claims.get("fronts", {}).items():
                with self.subTest(wall=wall["label"], geometry=geometry, front=front):
                    self.assertLessEqual(len(front), len(frames[geometry]))
                    self.assertEqual(
                        [list(frame.values()).count(1) for frame in frames[geometry][: len(front)]],
                        front,
                    )
            if twins := claims.get("twins"):
                counts_by_twin = [[len(frame) for frame in frames[twin]] for twin in twins]
                with self.subTest(wall=wall["label"], twins=twins):
                    self.assertGreater(len(twins), 1)
                    self.assertEqual(len({installed_neighbor_key(twin) for twin in twins}), 1)
                    self.assertTrue(all(counts == counts_by_twin[0] for counts in counts_by_twin))
                    self.assertEqual(counts_by_twin[0].index(0), claims["twins_die_at"])


class FilmstripRequestTests(unittest.TestCase):
    def test_geometries_are_required(self) -> None:
        with self.assertRaises(ValueError):
            parse_filmstrip_request({"seed": "11"})

    def test_run_filmstrip_request_returns_serialised_filmstrip(self) -> None:
        payload = run_filmstrip_request(
            {"seed": "11", "rule": "conway", "geometries": ["square", "hex"], "frames": 5}
        )
        self.assertEqual(payload["frame_count"], 5)
        self.assertEqual({t["tiling_family"] for t in payload["tilings"]}, {"square", "hex"})
        self.assertEqual(len(payload["tilings"][0]["frames"]), 5)


if __name__ == "__main__":
    unittest.main()
