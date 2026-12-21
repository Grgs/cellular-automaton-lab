import unittest

from backend.rules import RuleRegistry
from backend.simulation.topology_catalog import (
    GEOMETRY_DEFAULT_RULES,
    get_topology_variant_for_geometry,
)

UNIVERSAL_RULE = "conway"
KIND_RULE = "kagome-life"
KIND_RULE_FAMILY = "trihexagonal-3-6-3-6"


class RuleTopologyCompatibilityTests(unittest.TestCase):
    def setUp(self) -> None:
        self.registry = RuleRegistry()

    def test_universal_rule_supports_any_family(self) -> None:
        rule = self.registry.get(UNIVERSAL_RULE)
        self.assertTrue(rule.supports_all_topologies)
        self.assertIsNone(rule.compatible_tiling_families)
        self.assertTrue(rule.supports_tiling_family("square"))
        self.assertTrue(rule.supports_tiling_family("spectre"))

    def test_kind_rule_only_supports_declared_families(self) -> None:
        rule = self.registry.get(KIND_RULE)
        self.assertFalse(rule.supports_all_topologies)
        self.assertTrue(rule.supports_tiling_family(KIND_RULE_FAMILY))
        self.assertFalse(rule.supports_tiling_family("square"))

    def test_every_geometry_default_rule_supports_its_own_family(self) -> None:
        # Drift guard: a geometry's default rule must always be allowed on that
        # geometry. If a new geometry defaults to a restricted rule, this fails
        # until the rule declares the geometry's family.
        for geometry, rule_name in GEOMETRY_DEFAULT_RULES.items():
            with self.subTest(geometry=geometry):
                rule = self.registry.get(rule_name)
                tiling_family = get_topology_variant_for_geometry(geometry).tiling_family
                self.assertTrue(
                    rule.supports_tiling_family(tiling_family),
                    f"default rule '{rule_name}' rejects its own family '{tiling_family}'",
                )


if __name__ == "__main__":
    unittest.main()
