import sys
import unittest
from dataclasses import replace
from pathlib import Path

try:
    from backend.simulation.aperiodic_family_manifest import (
        CHAIR_GEOMETRY,
        DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY,
        HAT_MONOTILE_GEOMETRY,
        PENROSE_GEOMETRY,
        PENROSE_P1_PBS_GEOMETRY,
        PENROSE_VERTEX_GEOMETRY,
        PINWHEEL_GEOMETRY,
        ROBINSON_TRIANGLES_GEOMETRY,
        SHIELD_GEOMETRY,
        SPECTRE_GEOMETRY,
        SPHINX_GEOMETRY,
        TAYLOR_SOCOLAR_GEOMETRY,
        TUEBINGEN_TRIANGLE_GEOMETRY,
    )
    from backend.simulation.periodic_face_tilings import PERIODIC_FACE_TILING_GEOMETRIES
    from backend.simulation.topology import (
        LatticeCell,
        LatticeTopology,
        build_topology,
    )
    from backend.simulation.topology_catalog_data import (
        TOPOLOGY_SIZING_POLICIES,
        TOPOLOGY_VARIANTS,
    )
    from backend.simulation.topology_family_manifest import (
        GEOMETRY_MINIMUM_GRID_DIMENSIONS,
        PATCH_DEPTH_CONTROL,
    )
    from backend.simulation.topology_validation import (
        analyze_topology_overlap_areas,
        recommended_validation_options,
        validate_topology,
    )
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from backend.simulation.aperiodic_family_manifest import (
        CHAIR_GEOMETRY,
        DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY,
        HAT_MONOTILE_GEOMETRY,
        PENROSE_GEOMETRY,
        PENROSE_P1_PBS_GEOMETRY,
        PENROSE_VERTEX_GEOMETRY,
        PINWHEEL_GEOMETRY,
        ROBINSON_TRIANGLES_GEOMETRY,
        SHIELD_GEOMETRY,
        SPECTRE_GEOMETRY,
        SPHINX_GEOMETRY,
        TAYLOR_SOCOLAR_GEOMETRY,
        TUEBINGEN_TRIANGLE_GEOMETRY,
    )
    from backend.simulation.periodic_face_tilings import PERIODIC_FACE_TILING_GEOMETRIES
    from backend.simulation.topology import (
        LatticeCell,
        LatticeTopology,
        build_topology,
    )
    from backend.simulation.topology_catalog_data import (
        TOPOLOGY_SIZING_POLICIES,
        TOPOLOGY_VARIANTS,
    )
    from backend.simulation.topology_family_manifest import (
        GEOMETRY_MINIMUM_GRID_DIMENSIONS,
        PATCH_DEPTH_CONTROL,
    )
    from backend.simulation.topology_validation import (
        analyze_topology_overlap_areas,
        recommended_validation_options,
        validate_topology,
    )


def _polygon_cell(
    cell_id: str,
    vertices: tuple[tuple[float, float], ...],
    *,
    neighbors: tuple[str, ...] = (),
    kind: str = "square",
) -> LatticeCell:
    return LatticeCell(
        id=cell_id,
        kind=kind,
        neighbors=neighbors,
        vertices=vertices,
    )


def _square_cell(
    cell_id: str,
    x: int,
    y: int,
    *,
    neighbors: tuple[str, ...] = (),
) -> LatticeCell:
    return _polygon_cell(
        cell_id,
        (
            (float(x), float(y)),
            (float(x + 1), float(y)),
            (float(x + 1), float(y + 1)),
            (float(x), float(y + 1)),
        ),
        neighbors=neighbors,
    )


def _topology(*cells: LatticeCell, revision: str = "fixture-v1") -> LatticeTopology:
    return LatticeTopology(
        geometry="fixture",
        width=1,
        height=1,
        topology_revision=revision,
        cells=cells,
    )


def _topology_without_cell(
    topology: LatticeTopology,
    removed_cell_id: str,
    *,
    revision: str = "fixture-carved-hole",
) -> LatticeTopology:
    remaining_ids = {cell.id for cell in topology.cells if cell.id != removed_cell_id}
    return LatticeTopology(
        geometry=topology.geometry,
        width=topology.width,
        height=topology.height,
        topology_revision=revision,
        patch_depth=topology.patch_depth,
        cells=tuple(
            replace(
                cell,
                neighbors=tuple(
                    neighbor_id if neighbor_id in remaining_ids else None
                    for neighbor_id in cell.neighbors
                ),
            )
            for cell in topology.cells
            if cell.id != removed_cell_id
        ),
    )


def _catalog_hole_sample_parameters(
    tiling_family: str, geometry: str
) -> tuple[int, int, int | None]:
    policy = TOPOLOGY_SIZING_POLICIES[tiling_family]
    if policy.control == PATCH_DEPTH_CONTROL:
        return 0, 0, min(policy.default, 3)
    sample_size = max(3, GEOMETRY_MINIMUM_GRID_DIMENSIONS[geometry])
    return sample_size, sample_size, None


class TopologyValidationTests(unittest.TestCase):
    def test_periodic_face_tilings_pass_geometry_and_graph_validation(self) -> None:
        for geometry in PERIODIC_FACE_TILING_GEOMETRIES:
            with self.subTest(geometry=geometry):
                topology = build_topology(geometry, 3, 3)
                validation = validate_topology(topology, **recommended_validation_options(geometry))
                self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_penrose_modes_pass_geometry_and_graph_validation(self) -> None:
        for geometry in (PENROSE_GEOMETRY, PENROSE_VERTEX_GEOMETRY):
            with self.subTest(geometry=geometry):
                topology = build_topology(geometry, 0, 0, patch_depth=3)
                validation = validate_topology(topology, **recommended_validation_options(geometry))
                self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_spectre_patch_passes_geometry_and_graph_validation(self) -> None:
        topology = build_topology(SPECTRE_GEOMETRY, 0, 0, patch_depth=3)
        validation = validate_topology(topology, **recommended_validation_options(SPECTRE_GEOMETRY))

        self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_taylor_socolar_patch_passes_geometry_and_graph_validation(self) -> None:
        topology = build_topology(TAYLOR_SOCOLAR_GEOMETRY, 0, 0, patch_depth=3)
        validation = validate_topology(
            topology, **recommended_validation_options(TAYLOR_SOCOLAR_GEOMETRY)
        )

        self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_sphinx_patch_passes_geometry_and_graph_validation(self) -> None:
        topology = build_topology(SPHINX_GEOMETRY, 0, 0, patch_depth=3)
        validation = validate_topology(topology, **recommended_validation_options(SPHINX_GEOMETRY))

        self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_chair_patch_passes_geometry_and_graph_validation(self) -> None:
        topology = build_topology(CHAIR_GEOMETRY, 0, 0, patch_depth=3)
        validation = validate_topology(topology, **recommended_validation_options(CHAIR_GEOMETRY))

        self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_robinson_triangles_patch_passes_geometry_and_graph_validation(self) -> None:
        topology = build_topology(ROBINSON_TRIANGLES_GEOMETRY, 0, 0, patch_depth=3)
        validation = validate_topology(
            topology, **recommended_validation_options(ROBINSON_TRIANGLES_GEOMETRY)
        )

        self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_new_aperiodic_wave_patches_pass_geometry_and_graph_validation(self) -> None:
        for geometry in (
            HAT_MONOTILE_GEOMETRY,
            PENROSE_P1_PBS_GEOMETRY,
            TUEBINGEN_TRIANGLE_GEOMETRY,
            DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY,
            SHIELD_GEOMETRY,
            PINWHEEL_GEOMETRY,
        ):
            with self.subTest(geometry=geometry):
                topology = build_topology(geometry, 0, 0, patch_depth=3)
                validation = validate_topology(topology, **recommended_validation_options(geometry))
                self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_overlap_only_validation_passes_for_known_good_polygon_tilings(self) -> None:
        for geometry, patch_depth in (
            (CHAIR_GEOMETRY, 3),
            (TUEBINGEN_TRIANGLE_GEOMETRY, 3),
            (HAT_MONOTILE_GEOMETRY, 3),
            (DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY, 3),
            (PINWHEEL_GEOMETRY, 3),
        ):
            with self.subTest(geometry=geometry):
                topology = build_topology(geometry, 0, 0, patch_depth=patch_depth)
                validation = validate_topology(
                    topology,
                    check_surface=False,
                    check_overlaps=True,
                    check_edge_multiplicity=False,
                    check_graph_connectivity=False,
                )

                self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))

    def test_canonical_sample_connectivity_passes_for_known_good_representative_families(
        self,
    ) -> None:
        for geometry, patch_depth in (
            (CHAIR_GEOMETRY, 3),
            (TUEBINGEN_TRIANGLE_GEOMETRY, 3),
            (HAT_MONOTILE_GEOMETRY, 3),
            (PINWHEEL_GEOMETRY, 3),
            (DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY, 3),
            (SHIELD_GEOMETRY, 3),
        ):
            with self.subTest(geometry=geometry):
                topology = build_topology(geometry, 0, 0, patch_depth=patch_depth)
                validation = validate_topology(
                    topology,
                    check_surface=False,
                    check_overlaps=False,
                    check_edge_multiplicity=False,
                    check_graph_connectivity=True,
                )

                self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))
                self.assertEqual(validation.disconnected_components, ())

    def test_pinwheel_canonical_sample_connectivity_passes_with_segment_overlap_neighbors(
        self,
    ) -> None:
        topology = build_topology(PINWHEEL_GEOMETRY, 0, 0, patch_depth=3)
        validation = validate_topology(
            topology,
            check_surface=False,
            check_overlaps=False,
            check_edge_multiplicity=False,
            check_graph_connectivity=True,
        )

        self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))
        self.assertEqual(validation.disconnected_components, ())

    def test_canonical_sample_surface_holes_pass_for_known_good_representative_families(
        self,
    ) -> None:
        for geometry, patch_depth in (
            (CHAIR_GEOMETRY, 3),
            (HAT_MONOTILE_GEOMETRY, 3),
            (DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY, 3),
            (TUEBINGEN_TRIANGLE_GEOMETRY, 3),
        ):
            with self.subTest(geometry=geometry):
                topology = build_topology(geometry, 0, 0, patch_depth=patch_depth)
                validation = validate_topology(
                    topology,
                    check_surface=True,
                    check_overlaps=False,
                    check_edge_multiplicity=False,
                    check_graph_connectivity=False,
                )

                self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))
                self.assertEqual(validation.hole_count, 0)

    def test_shipped_polygon_tilings_with_surface_checks_are_hole_free(self) -> None:
        checked_geometries: set[str] = set()
        for variant in TOPOLOGY_VARIANTS:
            geometry = variant.geometry_key
            if geometry in checked_geometries:
                continue
            validation_options = recommended_validation_options(geometry)
            if not validation_options["check_surface"]:
                continue
            width, height, patch_depth = _catalog_hole_sample_parameters(
                variant.tiling_family, geometry
            )
            topology = build_topology(geometry, width, height, patch_depth=patch_depth)
            if not any(cell.vertices is not None for cell in topology.cells):
                continue
            checked_geometries.add(geometry)

            with self.subTest(geometry=geometry):
                validation = validate_topology(
                    topology,
                    check_surface=True,
                    check_overlaps=False,
                    check_edge_multiplicity=False,
                    check_graph_connectivity=False,
                )

                self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))
                self.assertEqual(validation.surface_component_count, 1)
                self.assertEqual(validation.hole_count, 0)

        self.assertGreaterEqual(len(checked_geometries), 40)

    def test_builder_derived_periodic_face_hole_is_detected(self) -> None:
        full_topology = build_topology("archimedean-4-8-8", 3, 3)
        topology = _topology_without_cell(full_topology, "o:1:1")

        validation = validate_topology(
            topology,
            check_surface=True,
            check_overlaps=False,
            check_edge_multiplicity=False,
            check_graph_connectivity=False,
        )

        self.assertFalse(validation.is_valid)
        self.assertEqual(validation.surface_component_count, 1)
        self.assertEqual(validation.hole_count, 1)

    def test_snub_square_regression_is_covered_by_shared_validator(self) -> None:
        topology = build_topology("archimedean-3-3-4-3-4", 3, 3)
        validation = validate_topology(
            topology,
            **recommended_validation_options("archimedean-3-3-4-3-4"),
        )

        self.assertTrue(validation.is_valid, "\n".join(validation.summary_lines()))
        self.assertEqual(validation.hole_count, 0)
        self.assertFalse(validation.edge_multiplicity_issues)

    def test_strict_validation_defaults_apply_to_periodic_and_repaired_aperiodic_families(
        self,
    ) -> None:
        for geometry in (
            "trihexagonal-3-6-3-6",
            CHAIR_GEOMETRY,
            HAT_MONOTILE_GEOMETRY,
            TUEBINGEN_TRIANGLE_GEOMETRY,
            DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY,
        ):
            with self.subTest(geometry=geometry):
                options = recommended_validation_options(geometry)

                self.assertEqual(
                    options,
                    {
                        "check_surface": True,
                        "check_overlaps": True,
                        "check_edge_multiplicity": True,
                        "check_graph_connectivity": True,
                    },
                )

        # The similarity-correct pinwheel subdivision is not edge-to-edge, so
        # its polygon-union surface check is waived like pinwheel-2-1's; the
        # remaining strict checks stay on.
        self.assertEqual(
            recommended_validation_options(PINWHEEL_GEOMETRY),
            {
                "check_surface": False,
                "check_overlaps": True,
                "check_edge_multiplicity": True,
                "check_graph_connectivity": True,
            },
        )
        self.assertEqual(
            recommended_validation_options(SHIELD_GEOMETRY),
            {
                "check_surface": True,
                "check_overlaps": True,
                "check_edge_multiplicity": True,
                "check_graph_connectivity": True,
            },
        )

    def test_validator_flags_asymmetric_neighbor_links(self) -> None:
        topology = LatticeTopology(
            geometry="fixture",
            width=1,
            height=1,
            topology_revision="fixture-v1",
            cells=(
                LatticeCell(
                    id="a",
                    kind="square",
                    neighbors=("b",),
                    vertices=((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)),
                ),
                LatticeCell(
                    id="b",
                    kind="square",
                    neighbors=(),
                    vertices=((1.0, 0.0), (2.0, 0.0), (2.0, 1.0), (1.0, 1.0)),
                ),
            ),
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertIn(("a", "b"), validation.asymmetric_neighbor_links)

    def test_validator_flags_neighbor_links_that_do_not_share_geometry(self) -> None:
        topology = LatticeTopology(
            geometry="fixture",
            width=1,
            height=1,
            topology_revision="fixture-v2",
            cells=(
                LatticeCell(
                    id="a",
                    kind="square",
                    neighbors=("b",),
                    vertices=((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)),
                ),
                LatticeCell(
                    id="b",
                    kind="square",
                    neighbors=("a",),
                    vertices=((1.1, 0.0), (2.1, 0.0), (2.1, 1.0), (1.1, 1.0)),
                ),
            ),
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertEqual(validation.surface_component_count, 2)

    def test_validator_flags_invalid_polygon_shapes(self) -> None:
        topology = _topology(
            _polygon_cell(
                "bowtie",
                ((0.0, 0.0), (1.0, 1.0), (0.0, 1.0), (1.0, 0.0)),
            ),
            revision="fixture-invalid-polygon",
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertTrue(any(issue.cell_id == "bowtie" for issue in validation.polygon_issues))

    def test_validator_flags_zero_area_polygons(self) -> None:
        topology = _topology(
            _polygon_cell(
                "line",
                ((0.0, 0.0), (1.0, 0.0), (2.0, 0.0)),
            ),
            revision="fixture-zero-area",
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertIn(
            ("line", "non-positive area"),
            {(issue.cell_id, issue.reason) for issue in validation.polygon_issues},
        )

    def test_validator_flags_overlapping_polygons(self) -> None:
        topology = _topology(
            _polygon_cell(
                "a",
                ((0.0, 0.0), (1.2, 0.0), (1.2, 1.0), (0.0, 1.0)),
            ),
            _polygon_cell(
                "b",
                ((0.8, 0.0), (1.8, 0.0), (1.8, 1.0), (0.8, 1.0)),
            ),
            revision="fixture-overlap",
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertEqual(validation.overlapping_pairs, (("a", "b"),))

    def test_overlap_area_diagnostics_report_max_area_and_sorted_top_pairs(self) -> None:
        topology = _topology(
            _polygon_cell(
                "a",
                ((0.0, 0.0), (1.2, 0.0), (1.2, 1.0), (0.0, 1.0)),
            ),
            _polygon_cell(
                "b",
                ((0.8, 0.0), (1.8, 0.0), (1.8, 1.0), (0.8, 1.0)),
            ),
            _polygon_cell(
                "c",
                ((1.0, 0.0), (2.0, 0.0), (2.0, 1.0), (1.0, 1.0)),
            ),
            revision="fixture-overlap-areas",
        )

        diagnostics = analyze_topology_overlap_areas(topology, top_limit=2)

        self.assertEqual(diagnostics.pair_count, 3)
        self.assertGreater(diagnostics.max_area, 0)
        self.assertEqual(len(diagnostics.top_pairs), 2)
        self.assertGreaterEqual(diagnostics.top_pairs[0].area, diagnostics.top_pairs[1].area)
        self.assertEqual(
            (diagnostics.top_pairs[0].left_id, diagnostics.top_pairs[0].right_id), ("b", "c")
        )

    def test_overlap_checks_accept_regular_grids_without_polygons(self) -> None:
        topology = build_topology("square", 4, 3)

        self.assertEqual(validate_topology(topology, check_overlaps=True).overlapping_pairs, ())
        self.assertEqual(analyze_topology_overlap_areas(topology).pair_count, 0)

    def test_validator_flags_missing_neighbor_references(self) -> None:
        topology = _topology(
            _square_cell("a", 0, 0, neighbors=("b",)),
            _square_cell("b", 1, 0, neighbors=("a",)),
            revision="fixture-missing-neighbor",
        )
        object.__setattr__(topology, "_index_by_id", {"a": 0})

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertEqual(validation.missing_neighbor_cells, (("a", "b"),))

    def test_validator_flags_duplicate_neighbor_ids(self) -> None:
        topology = _topology(
            _square_cell("a", 0, 0, neighbors=("b", "b")),
            _square_cell("b", 1, 0, neighbors=("a",)),
            revision="fixture-duplicate-neighbors",
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertEqual(validation.duplicate_neighbor_cells, ("a",))

    def test_validator_flags_disconnected_graph_components(self) -> None:
        topology = _topology(
            _square_cell("a", 0, 0, neighbors=("b",)),
            _square_cell("b", 1, 0, neighbors=("a",)),
            _square_cell("c", 4, 0),
            revision="fixture-disconnected",
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertEqual(validation.disconnected_components, (("a", "b"), ("c",)))

    def test_validator_flags_edge_multiplicity_issues(self) -> None:
        topology = _topology(
            _square_cell("a", 0, 0),
            _square_cell("b", 1, 0),
            _polygon_cell(
                "c",
                ((1.0, 0.0), (1.0, 1.0), (2.0, 0.5)),
                kind="triangle",
            ),
            revision="fixture-edge-multiplicity",
        )

        validation = validate_topology(topology, check_overlaps=False)

        self.assertFalse(validation.is_valid)
        self.assertEqual(len(validation.edge_multiplicity_issues), 1)
        self.assertEqual(validation.edge_multiplicity_issues[0].multiplicity, 3)
        self.assertEqual(validation.edge_multiplicity_issues[0].owners, ("a", "b", "c"))

    def test_validator_flags_surface_holes(self) -> None:
        neighbor_map = {
            "c00": ("c10", "c01"),
            "c10": ("c00", "c20"),
            "c20": ("c10", "c21"),
            "c01": ("c00", "c02"),
            "c21": ("c20", "c22"),
            "c02": ("c01", "c12"),
            "c12": ("c02", "c22"),
            "c22": ("c12", "c21"),
        }
        topology = _topology(
            *(
                _square_cell(cell_id, int(cell_id[1]), int(cell_id[2]), neighbors=neighbors)
                for cell_id, neighbors in neighbor_map.items()
            ),
            revision="fixture-hole",
        )

        validation = validate_topology(topology)

        self.assertFalse(validation.is_valid)
        self.assertEqual(validation.surface_component_count, 1)
        self.assertEqual(validation.hole_count, 1)


if __name__ == "__main__":
    unittest.main()
