import type { NailMask } from "./fitting";

type Tensor = { dims: readonly number[]; data: Float32Array };
type Session = {
  inputNames: readonly string[];
  inputMetadata: readonly { shape: readonly number[] }[];
  run(input: Record<string, unknown>): Promise<Record<string, Tensor>>;
};

async function initialize() {
  const path = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/nail-model";
  const ort = await import(/* webpackIgnore: true */ path + "/ort.wasm.min.mjs");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = path + "/";
  const session: Session = await ort.InferenceSession.create(path + "/nail-seg.onnx", { executionProviders: ["wasm"] });
  return { ort, session };
}
let engine: ReturnType<typeof initialize> | undefined;

export function preloadNailModel() {
  engine ??= initialize().catch((error) => { engine = undefined; throw error; });
  return engine;
}

export async function segmentNails(photo: HTMLCanvasElement): Promise<NailMask[]> {
  const { ort, session } = await preloadNailModel();
  const [, , h, w] = session.inputMetadata[0].shape;
  const scale = Math.min(w / photo.width, h / photo.height);
  const left = (w - photo.width * scale) / 2;
  const top = (h - photo.height * scale) / 2;
  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const context = work.getContext("2d");
  if (!context) return [];
  context.fillStyle = "#727272";
  context.fillRect(0, 0, w, h);
  context.drawImage(photo, left, top, photo.width * scale, photo.height * scale);
  const pixels = context.getImageData(0, 0, w, h).data;
  const plane = w * h;
  const input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) input[c * plane + i] = pixels[4 * i + c] / 255;
  }
  const results = Object.values(await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, h, w]) }));
  const boxes = results.find((item) => item.dims.length === 3);
  const prototypes = results.find((item) => item.dims.length === 4);
  if (!boxes || !prototypes) throw new Error("손톱 모델의 출력 형식이 다릅니다.");
  const [, fields, count] = boxes.dims;
  const [, channels, mh, mw] = prototypes.dims;
  const classesEnd = fields - channels;
  const at = (field: number, i: number) => boxes.data[field * count + i];
  const candidates: { i: number; score: number; x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let i = 0; i < count; i++) {
    let score = 0;
    for (let c = 4; c < classesEnd; c++) score = Math.max(score, at(c, i));
    if (score < 0.25) continue;
    const x = at(0, i), y = at(1, i), rx = at(2, i) / 2, ry = at(3, i) / 2;
    candidates.push({ i, score, x1: x - rx, y1: y - ry, x2: x + rx, y2: y + ry });
  }
  const area = ({ x1, x2, y1, y2 }: typeof candidates[number]) => (x2 - x1) * (y2 - y1);
  const chosen: typeof candidates = [];
  for (const box of candidates.sort((a, b) => b.score - a.score)) {
    if (chosen.some((other) => {
      const overlap = Math.max(0, Math.min(box.x2, other.x2) - Math.max(box.x1, other.x1)) *
        Math.max(0, Math.min(box.y2, other.y2) - Math.max(box.y1, other.y1));
      return overlap / (area(box) + area(other) - overlap) > 0.45;
    })) continue;
    chosen.push(box);
    if (chosen.length === 5) break;
  }
  return chosen.flatMap((box) => {
    const x = Math.max(0, Math.floor((box.x1 - left) / scale));
    const y = Math.max(0, Math.floor((box.y1 - top) / scale));
    const width = Math.min(photo.width, Math.ceil((box.x2 - left) / scale)) - x;
    const height = Math.min(photo.height, Math.ceil((box.y2 - top) / scale)) - y;
    if (width < 2 || height < 2) return [];
    const alpha = new Uint8Array(width * height);
    const cache = new Map<number, number>();
    function logit(px: number, py: number) {
      const p = Math.max(0, Math.min(mh - 1, py)) * mw + Math.max(0, Math.min(mw - 1, px));
      const cached = cache.get(p);
      if (cached !== undefined) return cached;
      let value = 0;
      for (let c = 0; c < channels; c++) value += at(classesEnd + c, box.i) * prototypes!.data[c * mh * mw + p];
      cache.set(p, value);
      return value;
    }
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const u = ((x + px + 0.5) * scale + left) * mw / w - 0.5;
        const v = ((y + py + 0.5) * scale + top) * mh / h - 0.5;
        const a = Math.floor(u), b = Math.floor(v), dx = u - a, dy = v - b;
        const value = (logit(a, b) * (1 - dx) + logit(a + 1, b) * dx) * (1 - dy) +
          (logit(a, b + 1) * (1 - dx) + logit(a + 1, b + 1) * dx) * dy;
        alpha[py * width + px] = Math.round(255 * Math.max(0, Math.min(1, value / 1.2)));
      }
    }
    // 윤곽 안쪽에서만 평균을 적용해 낮은 해상도에서 생긴 각진 모서리를 완화한다.
    const softened = alpha.slice();
    const radius = Math.max(2, Math.min(9, Math.round(Math.min(width, height) * 0.09)));
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const index = py * width + px;
        if (!alpha[index]) continue;
        let weighted = 0;
        let total = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const weight = radius + 1 - Math.hypot(dx, dy);
            if (weight <= 0) continue;
            total += weight;
            const nx = px + dx, ny = py + dy;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              weighted += alpha[ny * width + nx] * weight;
            }
          }
        }
        const average = weighted / total;
        softened[index] = Math.min(alpha[index], Math.round(255 * Math.max(0, Math.min(1, (average - 55) / 170))));
      }
    }
    return softened.some((value) => value > 128) ? [{ x, y, width, alpha: softened }] : [];
  });
}
