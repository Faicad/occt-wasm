/**
 * Regularized cut: a tool whose interior does not intersect the base removes
 * nothing. The base comes back with its original topology (no dropped solids,
 * no rewritten faces) and, with history, with an identity mapping and the tool
 * reported absent.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let kernel: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mod: any;
const BOUND = 2_147_483_647;

beforeAll(async () => {
    const jsPath = resolve(__dirname, "../dist/occt-wasm.js");
    const wasmPath = resolve(__dirname, "../dist/occt-wasm.wasm");
    const createModule = (await import(jsPath)).default;
    const Module = await createModule({
        locateFile: (p: string) => (p.endsWith(".wasm") ? wasmPath : p),
    });
    mod = await import(resolve(__dirname, "../ts/src/index.ts"));
    kernel = new (mod.OcctKernel as any)(Module);
}, 30_000);

afterEach(() => kernel.releaseAll());
afterAll(() => kernel[Symbol.dispose]());

const volume = (shape: number): number => kernel.getVolume(shape);
const faceHashes = (shape: number): number[] =>
    kernel.getSubShapes(shape, "face").map((f: number) => kernel.hashCode(f, BOUND));
const sorted = (values: number[]): number[] => [...values].sort((a, b) => a - b);

describe("regularized cut", () => {
    it("leaves the base untouched when the tool only touches its top face", () => {
        const base = kernel.makeBox(100, 100, 10);
        const tool = kernel.translate(kernel.makeBox(20, 20, 5), 40, 40, 10);
        const out = kernel.cut(base, tool);
        expect(volume(out)).toBeCloseTo(volume(base), 6);
        expect(sorted(faceHashes(out))).toEqual(sorted(faceHashes(base)));
    });

    it("leaves the base untouched for a rotated tool hanging on the top face", () => {
        const base = kernel.makeBox(100, 100, 10);
        const tool = kernel.rotate(
            kernel.translate(kernel.makeBox(20, 20, 5), 0, 0, 10),
            { point: { x: 10, y: 10, z: 10 }, direction: { x: 0, y: 0, z: 1 } },
            Math.PI / 4,
        );
        const out = kernel.cut(base, tool);
        expect(volume(out)).toBeCloseTo(volume(base), 6);
        expect(kernel.getSubShapes(out, "face").length).toBe(kernel.getSubShapes(base, "face").length);
    });

    it("still cuts a shallow penetration instead of treating it as contact", () => {
        const base = kernel.makeBox(10, 10, 10);
        // The tool's bottom sits 0.005 mm below the top face.
        const tool = kernel.translate(kernel.makeBox(5, 5, 5), 2.5, 2.5, 10 - 5 + 0.005);
        const out = kernel.cut(base, tool);
        expect(volume(out)).toBeCloseTo(10 * 10 * 10 - 5 * 5 * 0.005, 6);
    });

    it("returns an identity history for the base and none for the tool", () => {
        const base = kernel.makeBox(10, 10, 10);
        const tool = kernel.translate(kernel.makeBox(4, 4, 4), 3, 3, 10);
        const baseFaces = faceHashes(base);
        const toolFaces = faceHashes(tool);
        const evo = kernel.cutWithHistory(base, tool, [...baseFaces, ...toolFaces], BOUND);
        expect(volume(evo.result)).toBeCloseTo(volume(base), 6);
        expect(sorted(faceHashes(evo.result))).toEqual(sorted(baseFaces));
        // Every base face maps to itself: `modified` runs are [input, 1, output].
        const modified: number[] = Array.from(evo.modified);
        const outputs: number[] = [];
        for (let i = 0; i + 1 < modified.length; i += 2 + modified[i + 1]!) {
            outputs.push(...modified.slice(i + 2, i + 2 + modified[i + 1]!));
        }
        expect(sorted(outputs)).toEqual(sorted(baseFaces));
        // The tool contributes nothing, so none of its faces appear as outputs.
        const held = new Set(faceHashes(evo.result));
        expect(outputs.every((h) => held.has(h))).toBe(true);
        expect(toolFaces.some((h) => held.has(h))).toBe(false);
        // And the tool is reported gone.
        const deleted: number[] = Array.from(evo.deleted);
        expect(sorted(deleted)).toEqual(sorted(toolFaces));
    });

    it("skips only the tools that miss, across booleanOp and cutAll", () => {
        const base = kernel.makeBox(30, 10, 10);
        const above = kernel.translate(kernel.makeBox(4, 4, 4), 2, 2, 10);
        const through = kernel.translate(kernel.makeBox(4, 20, 20), 20, -5, -5);
        const expected = 3000 - 4 * 10 * 10;
        expect(volume(kernel.cutAll(base, [above]))).toBeCloseTo(3000, 6);
        expect(kernel.getSubShapes(kernel.cutAll(base, [above]), "face").length).toBe(
            kernel.getSubShapes(base, "face").length,
        );
        expect(volume(kernel.cutAll(base, [above, through]))).toBeCloseTo(expected, 6);
        const { Cut } = mod.BooleanOp;
        expect(volume(kernel.booleanOp(Cut, [base], [above]).result)).toBeCloseTo(3000, 6);
        expect(volume(kernel.booleanOp(Cut, [base], [above, through]).result)).toBeCloseTo(expected, 6);
    });

    it("keeps every solid of a compound whose inner solid only touches the tool", () => {
        const base = kernel.makeCompound([
            kernel.makeBox(20, 20, 10),
            kernel.translate(kernel.makeBox(5, 5, 10), 40, 40, 0),
        ]);
        const tool = kernel.translate(kernel.makeBox(3, 3, 10), 41, 41, 10);
        const out = kernel.cut(base, tool);
        expect(volume(out)).toBeCloseTo(volume(base), 6);
        expect(kernel.getSubShapes(out, "solid").length).toBe(2);
    });

    it("skips a cut step that misses in booleanPipeline and keeps the base topology", () => {
        const base = kernel.makeBox(20, 20, 10);
        const above = kernel.translate(kernel.makeBox(4, 4, 4), 2, 2, 10);
        const { Cut } = mod.BooleanOp;
        const skipped = kernel.booleanPipeline(base, [Cut], [above]);
        expect(volume(skipped)).toBeCloseTo(volume(base), 6);
        expect(sorted(faceHashes(skipped))).toEqual(sorted(faceHashes(base)));

        const through = kernel.translate(kernel.makeBox(4, 30, 30), 8, -5, -5);
        const cut = kernel.booleanPipeline(base, [Cut], [through]);
        expect(volume(cut)).toBeCloseTo(4000 - 4 * 10 * 10, 6);
    });
});