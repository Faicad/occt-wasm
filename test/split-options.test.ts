/**
 * splitWithOptions: fuzzy tolerance is forwarded to OCCT, and keepDegenerate
 * selects the general-fuse piece collection (all pieces derived from the base
 * in history order) instead of BOPAlgo_Splitter.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let kernel: any;

beforeAll(async () => {
    const jsPath = resolve(__dirname, "../dist/occt-wasm.js");
    const wasmPath = resolve(__dirname, "../dist/occt-wasm.wasm");
    const createModule = (await import(jsPath)).default;
    const Module = await createModule({
        locateFile: (p: string) => (p.endsWith(".wasm") ? wasmPath : p),
    });
    const mod = await import(resolve(__dirname, "../ts/src/index.ts"));
    kernel = new mod.OcctKernel(Module);
}, 30_000);

afterEach(() => kernel.releaseAll());
afterAll(() => kernel.releaseAll());

describe("splitWithOptions", () => {
    it("splits a solid into two solids like split", () => {
        const box = kernel.makeBox(10, 10, 10);
        const knife = kernel.makeBox(5, 20, 20);
        const plain = kernel.getSubShapes(kernel.split(box, [knife]), "solid");
        const result = kernel.splitWithOptions(box, [knife], {});
        const solids = kernel.getSubShapes(result, "solid");
        expect(solids).toHaveLength(2);
        expect(solids).toHaveLength(plain.length);
        const total = solids.reduce((s: number, h: number) => s + kernel.getVolume(h), 0);
        expect(total).toBeCloseTo(kernel.getVolume(box), 6);
    });

    it("forwards the fuzzy tolerance", () => {
        const box = kernel.makeBox(10, 10, 10);
        const knife = kernel.makeBox(5, 20, 20);
        const started = kernel.splitWithOptions(box, [knife], { fuzzy: 0 });
        const fuzzed = kernel.splitWithOptions(box, [knife], { fuzzy: 1e-4 });
        expect(kernel.getSubShapes(started, "solid")).toHaveLength(2);
        expect(kernel.getSubShapes(fuzzed, "solid")).toHaveLength(2);
        expect(kernel.getVolume(fuzzed)).toBeCloseTo(kernel.getVolume(box), 6);
    });

    it("keepDegenerate collects the base pieces through the general fuse path", () => {
        const box = kernel.makeBox(10, 10, 10);
        const knife = kernel.makeBox(5, 20, 20);
        const result = kernel.splitWithOptions(box, [knife], { keepDegenerate: true });
        const solids = kernel.getSubShapes(result, "solid");
        expect(solids).toHaveLength(2);
        expect(kernel.getVolume(result)).toBeCloseTo(kernel.getVolume(box), 6);
    });

    it("keepDegenerate on a face split returns the face pieces", () => {
        // makeBox face: split a vertical face by a plane at x=5 through it.
        const box = kernel.makeBox(10, 10, 10);
        const face = kernel.getSubShapes(box, "face")[0];
        const knife = kernel.makeBox(5, 20, 20);
        const result = kernel.splitWithOptions(face, [knife], { keepDegenerate: true });
        const faces = kernel.getSubShapes(result, "face");
        expect(faces.length).toBeGreaterThanOrEqual(1);
    });

    it("without tools returns the shape itself", () => {
        const box = kernel.makeBox(10, 10, 10);
        const result = kernel.splitWithOptions(box, [], {});
        expect(kernel.getVolume(result)).toBeCloseTo(kernel.getVolume(box), 6);
    });
});