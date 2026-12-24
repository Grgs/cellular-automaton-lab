import type {
    AdjacencyModeOption,
    BootstrappedTopologyDefinition,
    SizingControl,
    SizingPolicy,
    TopologyDefinition,
    TopologySpec,
} from "./types/domain.js";

function normalizeSizingPolicy(
    definition: Pick<TopologyDefinition, "sizing_mode" | "sizing_policy">,
): Readonly<SizingPolicy> {
    const policy = definition.sizing_policy;
    const control: SizingControl =
        String(policy.control) === "patch_depth" ? "patch_depth" : "cell_size";
    const normalized: SizingPolicy = {
        control,
        default: Number(policy.default),
        min: Number(policy.min),
        max: Number(policy.max),
    };
    const unsafeMax = Number(policy.unsafe_max);
    if (Number.isFinite(unsafeMax)) {
        normalized.unsafe_max = unsafeMax;
    }
    return Object.freeze(normalized);
}

function normalizeTopologyDefinition(
    definition: BootstrappedTopologyDefinition,
): Readonly<TopologyDefinition> {
    const supportedAdjacencyModes = definition.supported_adjacency_modes.map((value) =>
        String(value),
    );
    return Object.freeze({
        tiling_family: definition.tiling_family,
        label: definition.label,
        picker_group: definition.picker_group,
        picker_order: definition.picker_order,
        mode_type: definition.mode_type || "adjacency",
        mode_label: definition.mode_label || "Mode",
        mode_labels: Object.freeze({ ...(definition.mode_labels || {}) }),
        sizing_mode: definition.sizing_mode,
        family: definition.family,
        render_kind: definition.render_kind,
        viewport_sync_mode: definition.viewport_sync_mode,
        supported_adjacency_modes: Object.freeze(supportedAdjacencyModes),
        default_adjacency_mode: definition.default_adjacency_mode,
        default_rules: Object.freeze({ ...definition.default_rules }),
        geometry_keys: Object.freeze({ ...definition.geometry_keys }),
        sizing_policy: normalizeSizingPolicy(definition),
    });
}

function bootstrappedTopologyCatalog(): readonly TopologyDefinition[] {
    const bootstrapped = window.APP_TOPOLOGIES;
    if (bootstrapped.length === 0) {
        throw new Error("Missing bootstrapped topology catalog.");
    }
    return Object.freeze(bootstrapped.map(normalizeTopologyDefinition));
}

export const FRONTEND_TOPOLOGY_CATALOG = bootstrappedTopologyCatalog();

const TOPOLOGY_BY_FAMILY = new Map<string, TopologyDefinition>(
    FRONTEND_TOPOLOGY_CATALOG.map((definition) => [definition.tiling_family, definition]),
);

const PENROSE_P1_FAMILY = "penrose-p1";
type TopologyFamilyAlias = Readonly<{
    tiling_family: string;
    adjacency_mode: string;
}>;
const LEGACY_TOPOLOGY_FAMILY_ALIASES: Readonly<Record<string, TopologyFamilyAlias>> = {
    "penrose-p1-pentagon-diamond": Object.freeze({
        tiling_family: PENROSE_P1_FAMILY,
        adjacency_mode: "distributed",
    }),
    "penrose-p1-pentagon-boat-star": Object.freeze({
        tiling_family: PENROSE_P1_FAMILY,
        adjacency_mode: "boat-star",
    }),
};

function canonicalizeTopologyIdentity(
    tilingFamily: string | null | undefined,
    adjacencyMode: string | null = null,
): { tilingFamily: string; adjacencyMode: string | null } {
    const normalizedFamily = String(tilingFamily || "");
    const alias = LEGACY_TOPOLOGY_FAMILY_ALIASES[normalizedFamily];
    if (!alias) {
        return {
            tilingFamily: normalizedFamily,
            adjacencyMode,
        };
    }
    return {
        tilingFamily: alias.tiling_family,
        adjacencyMode: alias.adjacency_mode,
    };
}

function definitionFromSpecOrFamily(
    topologySpecOrFamily: string | Partial<TopologySpec> | null | undefined,
): TopologyDefinition | null {
    if (typeof topologySpecOrFamily === "string") {
        return getTopologyDefinition(topologySpecOrFamily);
    }
    return getTopologyDefinition(topologySpecOrFamily?.tiling_family);
}

export function listTopologyDefinitions(): readonly TopologyDefinition[] {
    return FRONTEND_TOPOLOGY_CATALOG;
}

export function getTopologyDefinition(
    tilingFamily: string | null | undefined,
): TopologyDefinition | null {
    const canonical = canonicalizeTopologyIdentity(tilingFamily);
    return TOPOLOGY_BY_FAMILY.get(canonical.tilingFamily) ?? null;
}

export function getTopologySizingPolicy(
    tilingFamily: string | null | undefined,
): Readonly<SizingPolicy> {
    const definition = getTopologyDefinition(tilingFamily) ?? getTopologyDefinition("square");
    if (!definition) {
        throw new Error("Missing bootstrapped square topology definition.");
    }
    return definition.sizing_policy;
}

export function resolveAdjacencyMode(
    tilingFamily: string | null | undefined,
    adjacencyMode: string | null = null,
): string {
    const canonical = canonicalizeTopologyIdentity(tilingFamily, adjacencyMode);
    const definition = getTopologyDefinition(canonical.tilingFamily);
    if (!definition) {
        return "edge";
    }
    const normalized = String(canonical.adjacencyMode ?? "");
    if (definition.supported_adjacency_modes.includes(normalized)) {
        return normalized;
    }
    return definition.default_adjacency_mode;
}

export function resolveTopologyVariantKey(
    tilingFamily: string | null | undefined,
    adjacencyMode: string | null = null,
): string {
    const canonical = canonicalizeTopologyIdentity(tilingFamily, adjacencyMode);
    const definition = getTopologyDefinition(canonical.tilingFamily);
    if (!definition) {
        return "square";
    }
    const resolvedAdjacencyMode = resolveAdjacencyMode(
        canonical.tilingFamily,
        canonical.adjacencyMode,
    );
    return (
        definition.geometry_keys[resolvedAdjacencyMode] ||
        definition.geometry_keys[definition.default_adjacency_mode] ||
        "square"
    );
}

export function describeTopologySpec(topologySpec: Partial<TopologySpec> = {}): TopologySpec {
    const canonical = canonicalizeTopologyIdentity(
        topologySpec.tiling_family || "square",
        topologySpec.adjacency_mode || null,
    );
    const tilingFamily = canonical.tilingFamily;
    const adjacencyMode = resolveAdjacencyMode(tilingFamily, canonical.adjacencyMode);
    const definition = getTopologyDefinition(tilingFamily) || getTopologyDefinition("square");
    return {
        tiling_family: tilingFamily,
        adjacency_mode: adjacencyMode,
        sizing_mode: definition?.sizing_mode || "grid",
        width: Number(topologySpec.width) || 0,
        height: Number(topologySpec.height) || 0,
        patch_depth: Number(topologySpec.patch_depth) || 0,
    };
}

export function topologyUsesPatchDepth(
    topologySpecOrFamily: string | Partial<TopologySpec> | null | undefined,
    adjacencyMode: string | null = null,
): boolean {
    void adjacencyMode;
    const definition = definitionFromSpecOrFamily(topologySpecOrFamily);
    return definition?.sizing_mode === "patch_depth";
}

function fallbackTopologyModeLabel(definition: TopologyDefinition | null, mode: string): string {
    const formattedMode = `${mode.charAt(0).toUpperCase()}${mode.slice(1)}`;
    if ((definition?.mode_type || "adjacency") === "adjacency") {
        return `${formattedMode} adjacency`;
    }
    return formattedMode;
}

export function topologyModeLabel(
    tilingFamily: string | null | undefined,
    mode: string | null | undefined,
): string {
    const normalizedMode = String(mode || "edge");
    const definition = getTopologyDefinition(tilingFamily);
    const catalogLabel = definition?.mode_labels?.[normalizedMode];
    if (catalogLabel) {
        return catalogLabel;
    }
    return fallbackTopologyModeLabel(definition, normalizedMode);
}

export function topologyModeFieldLabel(tilingFamily: string | null | undefined): string {
    return getTopologyDefinition(tilingFamily)?.mode_label || "Mode";
}

export function topologyModeOptions(
    tilingFamily: string | null | undefined,
): AdjacencyModeOption[] {
    const definition = getTopologyDefinition(tilingFamily);
    if (!definition) {
        return [];
    }
    return definition.supported_adjacency_modes.map((mode) => ({
        value: mode,
        label: topologyModeLabel(tilingFamily, mode),
    }));
}
