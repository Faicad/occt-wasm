/**
 * splitWithFuzzy: BOPAlgo_Splitter with SetFuzzyValue forwarded; clean splits
 * match split(), and a small fuzzy tolerance still splits a solid into two.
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

describe("splitWithFuzzy", () => {
    it("splits a solid into two solids like split", () => {
        const box = kernel.makeBox(10, 10, 10);
        const knife = kernel.makeBox(5, 20, 20);
        const result = kernel.splitWithFuzzy(box, [knife], 0);
        const solids = kernel.getSubShapes(result, "solid");
        expect(solids).toHaveLength(2);
        expect(kernel.getVolume(result)).toBeCloseTo(kernel.getVolume(box), 6);
    });

    it("forwards a non-zero fuzzy tolerance", () => {
        const box = kernel.makeBox(10, 10, 10);
        const knife = kernel.makeBox(5, 20, 20);
        const result = kernel.splitWithFuzzy(box, [knife], 1e-4);
        expect(kernel.getSubShapes(result, "solid")).toHaveLength(2);
        expect(kernel.getVolume(result)).toBeCloseTo(kernel.getVolume(box), 6);
    });
});