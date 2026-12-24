// Runs the model that reads one line of text, off the main thread, so that the camera picture stays smooth.
import * as ort from "onnxruntime-web/wasm";

const me = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; x: Float32Array; w: number; h: number }>) => void) | null; postMessage: (m: unknown, t?: Transferable[]) => void };
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = "/ocr/";
const model = ort.InferenceSession.create("/ocr/numbers.bin", { executionProviders: ["wasm"] });
model.then(() => me.postMessage({ ready: true }), (e: unknown) => me.postMessage({ failed: String(e) }));
let line = Promise.resolve();
me.onmessage = ({ data: { id, x, w, h } }) => {
  line = line.then(async () => {
    try {
      const m = await model, y = (await m.run({ [m.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, h, w]) }))[m.outputNames[0]], p = Float32Array.from(y.data as Float32Array);
      me.postMessage({ id, p, n: y.dims[1], k: y.dims[2] }, [p.buffer]);
    } catch (e) { me.postMessage({ id, failed: String(e) }); }
  });
};
