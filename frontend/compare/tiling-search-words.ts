/**
 * Words that tiling search finds a tiling by, besides its own name and group: the shapes
 * of its tiles, and other names a newcomer might try. A search finds a word by its
 * beginning, so "triangles" also covers "triangle". List only shapes the tiling has.
 */

const RHOMBS = ["rhombs", "rhombus", "rhombi", "diamonds"];
const RIGHT_TRIANGLES = ["triangles", "right triangles"];
const BRICKS = ["bricks", "rectangles", "parquet"];
/** The dual of a tiling with one kind of corner. */
const LAVES = ["dual", "laves"];
const CONVEX_PENTAGONS = ["pentagons", "convex pentagons", "monohedral"];
const EINSTEIN = ["monotile", "einstein"];

const SHAPES: Readonly<Record<string, string>> = {
    "3": "triangles",
    "4": "squares",
    "6": "hexagons",
    "8": "octagons",
    "12": "dodecagons",
};

const WORDS: Readonly<Record<string, readonly string[]>> = {
    square: ["squares", "quadrilaterals", "checkerboard", "grid", "lattice", "cartesian"],
    hex: ["hexagons", "honeycomb", "beehive", "grid"],
    triangle: ["triangles", "equilateral", "grid"],
    "archimedean-4-8-8": ["truncated square"],
    "cairo-pentagonal": [...LAVES, "pentagons"],
    rhombille: [...LAVES, ...RHOMBS, "lozenges"],
    "deltoidal-trihexagonal": [...LAVES, "kites", "deltoids"],
    kisrhombille: [...LAVES, ...RIGHT_TRIANGLES],
    "tetrakis-square": [...LAVES, ...RIGHT_TRIANGLES],
    "triakis-triangular": [...LAVES, "triangles"],
    "prismatic-pentagonal": [...LAVES, "pentagons"],
    "floret-pentagonal": [...LAVES, "pentagons", "flower"],
    "right-triangle": RIGHT_TRIANGLES,
    tiltwork: ["squares", "diamonds", ...RIGHT_TRIANGLES],
    pythagorean: ["squares", "two squares", "unequal squares", "theorem"],
    herringbone: [...BRICKS, "zigzag"],
    basketweave: [...BRICKS, "woven", "weave"],
    "pentagon-crosses": ["pentagons", "pentagonal"],
    "house-pentagonal": ["pentagons"],
    "type-3-pentagonal": [...CONVEX_PENTAGONS, "reinhardt"],
    "type-6-pentagonal": [...CONVEX_PENTAGONS, "kershner"],
    "type-7-pentagonal": [...CONVEX_PENTAGONS, "kershner"],
    "type-8-pentagonal": [...CONVEX_PENTAGONS, "kershner"],
    "type-9-pentagonal": [...CONVEX_PENTAGONS, "rice"],
    "type-10-pentagonal": [...CONVEX_PENTAGONS, "james"],
    "type-11-pentagonal": [...CONVEX_PENTAGONS, "rice"],
    "type-12-pentagonal": [...CONVEX_PENTAGONS, "rice"],
    "type-13-pentagonal": [...CONVEX_PENTAGONS, "rice"],
    "stein-14-pentagonal": [...CONVEX_PENTAGONS, "type 14"],
    "type-15-pentagonal": [...CONVEX_PENTAGONS, "mann"],
    "uniform-2-3-dual": ["squares", "pentagons"],
    "uniform-2-4-dual": ["squares", "pentagons"],
    "uniform-2-8-dual": ["kites", "pentagons"],
    "uniform-2-9-dual": ["kites", "pentagons"],
    "uniform-2-12-dual": ["trapezoids", "pentagons"],
    "penrose-p1": ["pentagons", "stars", "boats", "diamonds", "fivefold"],
    "penrose-p2-kite-dart": ["kites", "darts", "fivefold"],
    "penrose-p3-rhombs": [...RHOMBS, "thick thin", "fat skinny", "fivefold"],
    "ammann-beenker": [...RHOMBS, "squares", "eightfold", "8 fold"],
    "socolar-12-fold": [...RHOMBS, "squares", "twelvefold"],
    "socolar-hexagonal": [...RHOMBS, "hexagons", "squares"],
    "heptagonal-7-fold": [...RHOMBS, "sevenfold"],
    "enneagonal-9-fold": [...RHOMBS, "ninefold"],
    "hendecagonal-11-fold": [...RHOMBS, "elevenfold"],
    "tridecagonal-13-fold": [...RHOMBS, "thirteenfold"],
    "goodman-strauss-7-fold": [...RHOMBS, "sevenfold"],
    "harriss-9-fold": [...RHOMBS, "ninefold"],
    "binary-rhombs": [...RHOMBS, "fivefold", "godreche", "lancon", "billard", "glb"],
    "danzer-7-fold": ["triangles", "sevenfold"],
    spectre: [...EINSTEIN, "chiral", "vampire"],
    "hat-monotile": [...EINSTEIN, "polykite"],
    "turtle-monotile": [...EINSTEIN, "polykite"],
    "taylor-socolar": ["half hexagons", "trapezoids"],
    sphinx: ["reptile", "rep tile"],
    chair: ["l shape", "reptile", "rep tile", "polyomino"],
    "l-tetromino": ["l shape", "reptile", "rep tile", "polyomino"],
    "p-pentomino": ["reptile", "rep tile", "polyomino"],
    "robinson-triangles": ["triangles", "fivefold"],
    "tuebingen-triangle": ["triangles", "tubingen", "tübingen", "fivefold"],
    "dodecagonal-square-triangle": ["squares", "triangles", "twelvefold", "12 fold"],
    shield: ["squares", "triangles", "hexagons", "twelvefold", "12 fold"],
    pinwheel: RIGHT_TRIANGLES,
    "pinwheel-2-1": RIGHT_TRIANGLES,
    equithirds: ["triangles", "equilateral"],
    "ammann-a2": ["l shape", "chair", "golden ratio"],
    "ammann-a3": ["golden ratio"],
    "ammann-a4": ["silver ratio"],
    conch: ["parallelograms"],
    girih: ["bowties", "hexagons", "decagons", "islamic", "fivefold"],
};

/** What the numbers in a name such as "#15 (3⁶; 3³.4²)" or "Square-Octagon (4.8.8)" say. */
function cornerWords(label: string): string[] {
    const corners = /\((\d[^)]*)\)$/.exec(label)?.[1];
    if (!corners) {
        return [];
    }
    const sides = new Set(corners.match(/\d+/g));
    const shapes = Object.keys(SHAPES).flatMap((count) =>
        sides.has(count) ? [SHAPES[count] ?? ""] : [],
    );
    return corners.includes(";")
        ? shapes
        : [...shapes, "archimedean", "semiregular", "1-uniform", corners.replaceAll(".", "")];
}

export function tilingSearchWords(tilingFamily: string, label: string): readonly string[] {
    return [...cornerWords(label), ...(WORDS[tilingFamily] ?? [])];
}

export function tilingsWithSearchWords(): string[] {
    return Object.keys(WORDS);
}
