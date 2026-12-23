export type NailArt = "none" | "french" | "gradient" | "glitter" | "ribbon" | "marble";
export type NailFinish = "syrup" | "solid" | "matte";
export type NailShape = "natural" | "round" | "oval" | "almond" | "square";
export type Point = { x: number; y: number };
export type NailMask = { x: number; y: number; width: number; alpha: Uint8Array; direction?: Point; finger?: number };

// 지정점과 색이 비슷한 연결 영역만 탐색하고, 바깥 경계에서 피부로 번지는 범위를 제한한다.
export function findNail(image: ImageData, start: Point, end: Point): NailMask | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const drag = length > 12;
  const axisX = drag ? dx / length : 0;
  const axisY = drag ? dy / length : 1;
  const size = Math.min(image.width, image.height);
  const ry = drag ? Math.min(size * 0.25, length / 2) : Math.max(7, size * 0.038);
  // 긴 축을 기준으로 폭을 추정한다. 짧게 표시한 손톱에는 좁은 윤곽을 적용한다.
  const rx = ry * 0.73;
  const halfX = Math.abs(axisX) * ry + Math.abs(axisY) * rx;
  const halfY = Math.abs(axisY) * ry + Math.abs(axisX) * rx;
  const cx = Math.round(drag ? (start.x + end.x) / 2 : start.x);
  const cy = Math.round(drag ? (start.y + end.y) / 2 : start.y);
  if (cx < 0 || cy < 0 || cx >= image.width || cy >= image.height) return null;

  const x = Math.max(0, Math.floor(cx - halfX));
  const y = Math.max(0, Math.floor(cy - halfY));
  const width = Math.min(image.width, Math.ceil(cx + halfX) + 1) - x;
  const height = Math.min(image.height, Math.ceil(cy + halfY) + 1) - y;
  const alpha = new Uint8Array(width * height);
  const visited = new Uint8Array(alpha.length);
  const seed = 4 * (cy * image.width + cx);
  const pending = [(cy - y) * width + cx - x];
  visited[pending[0]] = 1;
  let count = 0;
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const index = pending[cursor];
    const px = index % width;
    const py = Math.floor(index / width);
    const offsetX = px + x - cx;
    const offsetY = py + y - cy;
    const across = (offsetX * axisY - offsetY * axisX) / rx;
    const along = (offsetX * axisX + offsetY * axisY) / ry;
    const distance = (Math.abs(across) ** 2.4 + Math.abs(along) ** 2.4) ** (1 / 2.4);
    const source = 4 * ((py + y) * image.width + px + x);
    const difference = Math.hypot(...[0, 1, 2].map((channel) => image.data[source + channel] - image.data[seed + channel]));
    if (distance >= 1 || difference > 72 || image.data[source + 3] < 128) continue;
    // 윤곽 안쪽을 채우고 마지막 1~2px만 부드럽게 처리한다.
    // 탐색 조건은 유지해 윤곽 밖의 피부 픽셀을 새로 포함하지 않는다.
    const edgeWidth = Math.min(0.2, 1.5 / Math.min(rx, ry));
    alpha[index] = Math.round(255 * Math.min(1, (1 - distance) / edgeWidth, (76 - difference) / 24));
    count++;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nx = px + dx;
      const ny = py + dy;
      const next = ny * width + nx;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || visited[next]) continue;
      visited[next] = 1;
      pending.push(next);
    }
  }
  return count >= 16 ? { x, y, width, alpha } : null;
}

// 원본 명암을 섞어 손톱 표면의 밝기 차이를 남긴다.
export function paintNails(image: ImageData, masks: NailMask[], color: string, strength = 1, extension = 0, shape: NailShape = "natural", refine = true, finish: NailFinish = "solid", style: NailArt = "none", reference?: ImageData | null, perNail: Readonly<Partial<Record<number, NailArt>>> | null = null) {
  const output = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
  if (color === "transparent" && style === "none" && !reference && !Object.values(perNail ?? {}).some(value => value !== "none")) return output;
  const rgb = [1, 3, 5].map((offset) => Number.parseInt((color === "transparent" ? "#edd7d3" : color).slice(offset, offset + 2), 16));
  for (const [index, base] of masks.entries()) {
    const art = perNail ? perNail[index] ?? "none" : style;
    const lengthMask = extension > 0 ? stretchTip(base, image, extension) : base;
    const shaped = shape === "natural" ? lengthMask : shapeTip(lengthMask, shape);
    const mask = refine && extension > 0 ? softenExtension(shaped) : shaped;
    const uxTip = base.direction?.x ?? 0, uyTip = base.direction?.y ?? -1;
    let tip = -Infinity, root = Infinity;
    let left = Infinity, right = -Infinity;
    if (art !== "none" || reference) mask.alpha.forEach((alpha, i) => {
      if (alpha < 96) return;
      const axis = (i % mask.width) * uxTip + Math.floor(i / mask.width) * uyTip;
      tip = Math.max(tip, axis);
      root = Math.min(root, axis);
      const side = -(i % mask.width) * uyTip + Math.floor(i / mask.width) * uxTip;
      left = Math.min(left, side); right = Math.max(right, side);
    });
    for (let index = 0; index < mask.alpha.length; index++) {
      if (!mask.alpha[index]) continue;
      const pixel = 4 * ((mask.y + Math.floor(index / mask.width)) * image.width + mask.x + index % mask.width);
      const px = mask.x + index % mask.width;
      const py = mask.y + Math.floor(index / mask.width);
      const height = base.alpha.length / base.width;
      const x = px - base.x - (base.width - 1) / 2;
      const y = py - base.y - (height - 1) / 2;
      const { x: ux, y: uy } = base.direction ?? { x: 0, y: -1 };
      const scale = Math.min(base.width, height);
      const axis = x * ux + y * uy;
      const across = (x * uy - y * ux) / scale;
      const shift = base.direction
        ? Math.max(0, axis - scale * 0.19) * (1 - 1 / (1 + 1.25 * extension))
        : 0;
      const along = (axis - shift) / scale;

      // 원래 손톱 안쪽에서만 빛을 읽어 연장부에 배경색이나 피부색이 비치지 않게 한다.
      const sx = px - shift * ux, sy = py - shift * uy;
      const ix = Math.floor(sx), iy = Math.floor(sy);
      let sum = 0, weight = 0;
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const col = ix + dx - base.x, row = iy + dy - base.y;
          if (col < 0 || col >= base.width || row < 0 || row >= height) continue;
          const a = base.alpha[row * base.width + col] / 255;
          const w = a * (1 - Math.abs(sx - ix - dx)) * (1 - Math.abs(sy - iy - dy));
          const p = 4 * ((iy + dy) * image.width + ix + dx);
          sum += w * (image.data[p] * 0.2126 + image.data[p + 1] * 0.7152 + image.data[p + 2] * 0.0722);
          weight += w;
        }
      }
      const surface = (sum + 145 * 0.3) / (weight + 0.3);
      const light = 0.68 + surface / 450;
      const opaque = Math.min(1, shift / (scale * 0.14));
      const mixAmount = mask.alpha[index] / 255 * strength * (finish === "syrup" ? 0.60 + 0.30 * opaque : 0.78 + 0.21 * opaque);
      const sideShade = 1 - 0.23 * Math.min(1, Math.abs(across) * 2) ** 2;
      // 압축한 길이 좌표를 사용해 같은 반사광이 연장 끝까지 이어지게 한다.
      const band = across + 0.18 - 0.07 * along;
      const sheen = (finish === "matte" ? 0.08 : finish === "syrup" ? 1.15 : 1) * (0.15 * Math.exp(-(band ** 2) / 0.009) +
        0.06 * Math.exp(-(band ** 2) / 0.05)) * Math.exp(-((along - 0.08) ** 2) / 0.40);
      for (let channel = 0; channel < 3; channel++) {
        const axis = (index % mask.width) * uxTip + Math.floor(index / mask.width) * uyTip;
        const t = Number.isFinite(tip) ? (axis - root) / Math.max(1, tip - root) : 0;
        const pinkRamp = Math.max(0, Math.min(1, (t - 0.15) / 0.85));
        const pinkOpacity = 0.88 * pinkRamp * pinkRamp * (3 - 2 * pinkRamp);
        const tipBand = t - 0.90 + Math.min(0.105, across ** 2 * 0.55);
        const frenchEdge = Math.max(0, Math.min(1, tipBand / 0.045));
        const frenchOpacity = 0.88 * frenchEdge * frenchEdge * (3 - 2 * frenchEdge);
        const sparkle = ((Math.imul(px, 73856093) ^ Math.imul(py, 19349663)) >>> 0) % 100;
        const side = -(index % mask.width) * uyTip + Math.floor(index / mask.width) * uxTip;
        const u = Math.max(0, Math.min(1, (side - left) / Math.max(1, right - left)));
        const bowX = Math.abs((u - 0.5) * 2);
        const bowY = (t - 0.57) * 2.6;
        const loopX = (bowX - 0.35) / 0.28;
        const loopY = (bowY - 0.07 - 0.17 * bowX) / 0.13;
        const loop = Math.abs(Math.hypot(loopX, loopY) - 1) * 0.15;
        const tailDepth = Math.max(0, Math.min(0.43, -bowY));
        const tail = Math.hypot(bowX - (0.08 + 0.67 * tailDepth), bowY + tailDepth);
        const knot = Math.hypot(bowX, bowY * 1.25) - 0.055;
        const distance = Math.min(loop, tail, knot);
        const ribbon = Math.max(0, Math.min(1, (0.064 - distance) * 26));
        const relief = Math.max(0, Math.min(1, (0.125 - distance) * 13)) * (1 - ribbon);
        const marbleFlow = across + 0.38 * t + 0.11 * Math.sin(8 * t + 4 * across);
        const mainVein = Math.exp(-((marbleFlow - 0.10) ** 2) / 0.004);
        const fineVein = Math.exp(-((marbleFlow + 0.16 + 0.045 * Math.sin(t * 23)) ** 2) / 0.0007);
        const mist = Math.exp(-((marbleFlow - 0.20) ** 2) / 0.055);
        const marble = (0.34 * mainVein + 0.15 * fineVein + 0.19 * mist)
          * (0.75 + 0.25 * Math.sin(Math.PI * Math.max(0, Math.min(1, t))));
        const opacity = art === "ribbon" ? ribbon
          : art === "marble" ? marble
          : art === "french" ? frenchOpacity
          : art === "gradient" ? pinkOpacity
          : art === "glitter"
            ? 0.14 + sheen * 0.46 + (sparkle < 29 ? 0.10 + (sparkle % 9) * 0.025 : 0)
              + (sparkle < 5 ? 0.28 : 0)
            : 0;
        const accent = art === "ribbon" ? [255, 245, 229] : art === "marble" ? [255, 248, 245] : art === "french" ? [255, 247, 239] : art === "gradient" ? [218, 102, 149] : sparkle % 7 < 2 ? [224, 217, 255] : sparkle % 7 < 4 ? [255, 222, 231] : [255, 242, 213];
        const v = Math.max(0, Math.min(1, 1 - t));
        const texture = reference && Number.isFinite(u) ? reference.data[(Math.round(v * (reference.height - 1)) * reference.width + Math.round(u * (reference.width - 1))) * 4 + channel] : undefined;
        const baseColor = texture === undefined
          ? (rgb[channel] * (1 - opacity) + accent[channel] * opacity) * light * sideShade
          : texture * (0.55 + 0.45 * light) * (0.75 + 0.25 * sideShade);
        const pearl = art === "french" ? opacity * (0.038 + (sparkle < 12 ? 0.055 : 0)) * sideShade : 0;
        const shadow = art === "ribbon" ? baseColor * (1 - 0.30 * relief) : baseColor;
        const glint = shadow + (255 - shadow) * Math.min(1, sheen + pearl);
        output.data[pixel + channel] = image.data[pixel + channel] * (1 - mixAmount) + glint * mixAmount;
      }
    }
  }

  return output;
}

// 손끝 절반만 늘려 원래 끝과 연장부를 한 마스크로 합성한다.
function stretchTip(mask: NailMask, image: ImageData, extension: number): NailMask {
  if (!mask.direction) return mask;
  const { x: ux, y: uy } = mask.direction;
  const height = mask.alpha.length / mask.width;
  const cx = mask.x + (mask.width - 1) / 2;
  const cy = mask.y + (height - 1) / 2;
  const length = Math.min(mask.width, height);
  const anchor = length * 0.19;
  const expansion = 1 + 1.25 * extension;
  const margin = Math.ceil(Math.hypot(mask.width, height) * 0.65 * extension + 2);
  const x = Math.max(0, mask.x - margin), y = Math.max(0, mask.y - margin);
  const width = Math.min(image.width, mask.x + mask.width + margin) - x;
  const bottom = Math.min(image.height, mask.y + height + margin);
  const alpha = new Uint8Array(width * (bottom - y));
  const sample = (px: number, py: number) => {
    const col = px - mask.x, row = py - mask.y;
    return col >= 0 && col < mask.width && row >= 0 && row < height ? mask.alpha[row * mask.width + col] : 0;
  };
  for (let py = y; py < bottom; py++) {
    for (let px = x; px < x + width; px++) {
      const projection = (px - cx) * ux + (py - cy) * uy;
      const shift = Math.max(0, projection - anchor) * (1 - 1 / expansion);
      const sx = px - shift * ux, sy = py - shift * uy;
      const ix = Math.floor(sx), iy = Math.floor(sy);
      const fx = sx - ix, fy = sy - iy;
      const blend = (row: number) => sample(ix, row) * (1 - fx) + sample(ix + 1, row) * fx;
      alpha[(py - y) * width + px - x] = Math.round(blend(iy) * (1 - fy) + blend(iy + 1) * fy);
    }
  }
  return { x, y, width, alpha, direction: mask.direction };
}

function shapeTip(mask: NailMask, shape: Exclude<NailShape, "natural">): NailMask {
  if (!mask.direction) return mask;
  const { x: ux, y: uy } = mask.direction;
  const cx = (mask.width - 1) / 2;
  const cy = (mask.alpha.length / mask.width - 1) / 2;
  const project = (i: number) => {
    const x = i % mask.width - cx, y = Math.floor(i / mask.width) - cy;
    return { along: x * ux + y * uy, across: x * uy - y * ux };
  };
  let tip = -Infinity, root = Infinity, left = Infinity, right = -Infinity;
  mask.alpha.forEach((value, i) => {
    if (value < 96) return;
    const { along, across } = project(i);
    tip = Math.max(tip, along);
    root = Math.min(root, along);
    left = Math.min(left, across);
    right = Math.max(right, across);
  });
  const span = tip - root, half = (right - left) / 2;
  if (!Number.isFinite(span) || span < 6 || half < 3) return mask;
  const start = tip - span * 0.43, center = (left + right) / 2;
  const alpha = mask.alpha.slice();
  // 손톱 끝쪽만 다시 그려 큐티클 방향의 마스크는 유지한다.
  for (let i = 0; i < alpha.length; i++) {
    const { along, across } = project(i);
    if (along <= start) continue;
    const side = Math.abs(across - center);
    const elliptical = (width: number) => Math.sqrt(Math.max(0, 1 - (side / (half * width)) ** 2));
    const cap = shape === "round"
      ? start + (tip - start) * 0.79 * elliptical(1)
      : shape === "oval"
        ? start + (tip - start) * elliptical(0.92)
        : shape === "almond"
          ? tip - (tip - start) * Math.min(1, (side / (half * 0.91)) ** 1.28)
          : tip - span * 0.10 - half * 0.28 * (Math.max(0, side / half - 0.56) / 0.44) ** 2;
    const edge = Math.min(cap - along, half * 0.88 - side);
    const shaped = Math.round(255 * Math.max(0, Math.min(1, edge / 1.8)));
    const blend = Math.min(1, (along - start) / Math.max(2, span * 0.24));
    const transition = blend * blend * (3 - 2 * blend);
    alpha[i] = Math.round(mask.alpha[i] * (1 - transition) + shaped * transition);
  }
  return { ...mask, alpha };
}

function softenExtension(mask: NailMask): NailMask {
  if (!mask.direction) return mask;
  const { x: ux, y: uy } = mask.direction;
  const height = mask.alpha.length / mask.width;
  const cx = (mask.width - 1) / 2, cy = (height - 1) / 2;
  const along = (x: number, y: number) => (x - cx) * ux + (y - cy) * uy;
  let tip = -Infinity, root = Infinity;
  mask.alpha.forEach((value, i) => {
    if (value < 96) return;
    const position = along(i % mask.width, Math.floor(i / mask.width));
    tip = Math.max(tip, position);
    root = Math.min(root, position);
  });
  const span = tip - root;
  if (!Number.isFinite(span) || span < 8) return mask;
  const radius = Math.max(2, Math.min(7, Math.round(span * 0.075)));
  const alpha = mask.alpha.slice();

  // 연장 끝의 안쪽만 둥글게 다듬어 피부 쪽에 새 픽셀을 만들지 않는다.
  for (let i = 0; i < alpha.length; i++) {
    if (!mask.alpha[i]) continue;
    const x = i % mask.width, y = Math.floor(i / mask.width);
    const blend = Math.max(0, Math.min(1, (along(x, y) - (tip - span * 0.60)) / (span * 0.43)));
    const weight = blend * blend * (3 - 2 * blend);
    if (!weight) continue;
    let sum = 0, samples = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        samples++;
        const col = x + dx, row = y + dy;
        if (col >= 0 && col < mask.width && row >= 0 && row < height) {
          sum += mask.alpha[row * mask.width + col];
        }
      }
    }
    const rounded = Math.max(0, Math.min(mask.alpha[i], (sum / samples - 70) * 1.45));
    alpha[i] = Math.round(mask.alpha[i] * (1 - weight) + rounded * weight);
  }
  return { ...mask, alpha };
}
