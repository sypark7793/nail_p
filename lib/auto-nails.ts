import { segmentNails } from "./nail-segmentation";
import { findNail } from "./fitting";
import type { NailMask } from "./fitting";

type Landmark = { x: number; y: number };
type Detector = { detect(image: HTMLCanvasElement): { landmarks: Landmark[][] } };
let detector: Promise<Detector> | undefined;

function loadDetector() {
  const base = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/hand-model";
  return import(/* webpackIgnore: true */ base + "/vision_bundle.mjs").then(async ({ FilesetResolver, HandLandmarker }) =>
    HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(base + "/wasm"), {
      baseOptions: { modelAssetPath: base + "/hand_landmarker.task" },
      runningMode: "IMAGE",
      numHands: 1,
      minHandDetectionConfidence: 0.15, minHandPresenceConfidence: 0.15,
    }) as Promise<Detector>,
  ).catch((error) => { detector = undefined; throw error; });
}

export async function detectNails(canvas: HTMLCanvasElement, photo: ImageData): Promise<NailMask[]> {
  let masks: NailMask[] = [];
  try { masks = await segmentNails(canvas); } catch (error) { console.warn("손톱 분할을 실행하지 못했습니다.", error); }
  detector ??= loadDetector();
  const hand = await detector.then((model) => model.detect(canvas).landmarks[0]).catch(() => undefined);
  if (!hand) return masks;
  const tips = [4, 8, 12, 16, 20];
  if (masks.length) return masks.map((mask) => {
    const cx = mask.x + mask.width / 2;
    const cy = mask.y + mask.alpha.length / mask.width / 2;
    const distance = (i: number) => Math.hypot(hand[i].x * photo.width - cx, hand[i].y * photo.height - cy);
    const index = tips.reduce((best, i) => distance(i) < distance(best) ? i : best);
    const dx = (hand[index].x - hand[index - 1].x) * photo.width;
    const dy = (hand[index].y - hand[index - 1].y) * photo.height;
    const length = Math.hypot(dx, dy);
    return length > 0 && distance(index) < Math.max(mask.width, mask.alpha.length / mask.width) ?
      { ...mask, finger: tips.indexOf(index), direction: { x: dx / length, y: dy / length } } : mask;
  });
  return [4, 8, 12, 16, 20].flatMap((index) => {
    const tip = hand[index];
    const joint = hand[index - 1];
    const dx = (joint.x - tip.x) * photo.width;
    const dy = (joint.y - tip.y) * photo.height;
    const thumb = index === 4;
    const x = tip.x * photo.width;
    const y = tip.y * photo.height;
    const offset = thumb ? 0.09 : 0.23;
    const reach = thumb ? 0.30 : 0.32;
    const mask = findNail(photo,
      { x: x - dx * offset, y: y - dy * offset },
      { x: x + dx * reach, y: y + dy * reach });
    const length = Math.hypot(dx, dy);
    return mask && length ? [{ ...mask, finger: tips.indexOf(index), direction: { x: -dx / length, y: -dy / length } }] : [];
  });
}
