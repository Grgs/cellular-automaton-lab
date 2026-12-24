import type { BootstrappedAperiodicFamilyDefinition } from "./types/domain.js";

let cachedSource: ReadonlyArray<BootstrappedAperiodicFamilyDefinition> | null = null;
let cachedFamilies: readonly Readonly<BootstrappedAperiodicFamilyDefinition>[] | null = null;
let cachedByTilingFamily: ReadonlyMap<
    string,
    Readonly<BootstrappedAperiodicFamilyDefinition>
> | null = null;

function normalizeAperiodicFamilyDefinition(
    definition: BootstrappedAperiodicFamilyDefinition,
): Readonly<BootstrappedAperiodicFamilyDefinition> {
    return Object.freeze({
        tiling_family: definition.tiling_family,
        label: definition.label,
        experimental: Boolean(definition.experimental),
        implementation_status: definition.implementation_status,
        promotion_blocker: definition.promotion_blocker,
        public_cell_kinds: Object.freeze([...definition.public_cell_kinds]),
    });
}

function ensureAperiodicFamilyRegistry(): {
    families: readonly Readonly<BootstrappedAperiodicFamilyDefinition>[];
    byTilingFamily: ReadonlyMap<string, Readonly<BootstrappedAperiodicFamilyDefinition>>;
} {
    const bootstrapped = Array.isArray(window.APP_APERIODIC_FAMILIES)
        ? window.APP_APERIODIC_FAMILIES
        : [];
    if (cachedSource === bootstrapped && cachedFamilies !== null && cachedByTilingFamily !== null) {
        return {
            families: cachedFamilies,
            byTilingFamily: cachedByTilingFamily,
        };
    }
    const families = Object.freeze(bootstrapped.map(normalizeAperiodicFamilyDefinition));
    const byTilingFamily = new Map(
        families.map((definition) => [definition.tiling_family, definition] as const),
    );
    cachedSource = bootstrapped;
    cachedFamilies = families;
    cachedByTilingFamily = byTilingFamily;
    return {
        families,
        byTilingFamily,
    };
}

export function listAperiodicFamilyMetadata(): readonly Readonly<BootstrappedAperiodicFamilyDefinition>[] {
    return ensureAperiodicFamilyRegistry().families;
}

export function getAperiodicFamilyMetadata(
    tilingFamily: string | null | undefined,
): Readonly<BootstrappedAperiodicFamilyDefinition> | null {
    return ensureAperiodicFamilyRegistry().byTilingFamily.get(String(tilingFamily)) ?? null;
}

export function isExperimentalAperiodicFamily(tilingFamily: string | null | undefined): boolean {
    return getAperiodicFamilyMetadata(tilingFamily)?.experimental === true;
}

const CHECKED = "then checked against reference tile counts and neighbors";

/**
 * One sentence, for visitors, on how a tiling was built and how far it has
 * been checked. docs/TILING_VERIFICATION_STATUS.md holds the full record.
 */
export function describeTilingEvidence(tilingFamily: string, family?: string): string {
    if (family === "hyperbolic") {
        return `Built ring by ring in exact arithmetic, ${CHECKED}.`;
    }
    const metadata = getAperiodicFamilyMetadata(tilingFamily);
    if (metadata === null) {
        return "A repeating tiling, checked against a reference sample of its tile counts and neighbors.";
    }
    const built = ((): string => {
        switch (metadata.implementation_status) {
            case "true_substitution":
                return `Grown by its published substitution rule, ${CHECKED}.`;
            case "exact_affine":
                return `Grown by its published substitution rule in exact arithmetic, ${CHECKED}.`;
            case "canonical_patch":
                return `Built in one piece by a projection method rather than grown by substitution, ${CHECKED}.`;
            case "known_deviation":
                return "Differs from the published tiling in documented ways.";
        }
    })();
    return metadata.experimental
        ? `${built} Experimental until it passes a visual review against published pictures.`
        : built;
}
