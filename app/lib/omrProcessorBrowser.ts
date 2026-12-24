import templateSpec from "./template_TNTL_A4_V1.json";
import { evaluatePaperReading } from "./omrDb";
import type {
  PaperAnswerKey,
  PaperExamConfig,
  PaperGradingResult,
  PaperReading,
  PaperTfSubChoice,
} from "./types";

const TEMPLATE_ID = templateSpec.templateId; // "TNTL-A4-V1"
const ACCEPTED_TEMPLATE_IDS = new Set([TEMPLATE_ID, "v1"]);
const MM_TO_PX = 8.0;
const CANONICAL_W = Math.round(templateSpec.page[0] * MM_TO_PX); // 1680
const CANONICAL_H = Math.round(templateSpec.page[1] * MM_TO_PX); // 2376
const BUBBLE_R_PX = Math.round(templateSpec.bubbleRadius * MM_TO_PX); // 17
const FIDUCIAL_CENTERS = templateSpec.markerCenters.map(([x, y]) => [
  Math.round(x * MM_TO_PX),
  Math.round(y * MM_TO_PX),
]);
const QR_BOX = {
  x: Math.round(templateSpec.qr.x * MM_TO_PX),
  y: Math.round(templateSpec.qr.y * MM_TO_PX),
  w: Math.round(templateSpec.qr.size * MM_TO_PX),
  h: Math.round(templateSpec.qr.size * MM_TO_PX),
};

const BLANK_MAX_RATIO = 0.28;
const FILLED_MIN_RATIO = 0.45;
const MIN_CONTRAST_GAP = 0.14;
const MIN_SHARPNESS_LAPLACIAN = 30.0;

export interface BrowserOmrScanResult {
  ok: boolean;
  flags: string[];
  confidence: number;
  reading: PaperReading | null;
  qr: { t?: string; v?: string; e?: string; raw?: string; generic?: boolean } | null;
  grading: PaperGradingResult | null;
  error?: string;
}

async function decodeToGray(
  dataUrlOrBlob: string | Blob
): Promise<{ gray: Uint8Array; w: number; h: number }> {
  const blob =
    typeof dataUrlOrBlob === "string"
      ? await (await fetch(dataUrlOrBlob)).blob()
      : dataUrlOrBlob;

  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    throw new Error("Không khởi tạo được ngữ cảnh xử lý ảnh.");
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    gray[i] = (77 * rgba[p] + 150 * rgba[p + 1] + 29 * rgba[p + 2]) >> 8;
  }
  return { gray, w, h };
}

function checkImageQuality(gray: Uint8Array, w: number, h: number): string[] {
  const issues: string[] = [];
  let sum = 0;
  let sumSq = 0;
  const total = w * h;
  for (let i = 0; i < total; i++) {
    const v = gray[i];
    sum += v;
    sumSq += v * v;
  }
  const mean = sum / total;
  const std = Math.sqrt(Math.max(0, sumSq / total - mean * mean));

  let lapSum = 0;
  let lapSq = 0;
  let lapCount = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const lap =
        gray[idx - w] + gray[idx + w] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
      lapSum += lap;
      lapSq += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapSum / Math.max(1, lapCount);
  const lapVar = lapSq / Math.max(1, lapCount) - lapMean * lapMean;

  if (lapVar < MIN_SHARPNESS_LAPLACIAN) issues.push("image_blurry");
  if (mean < 50.0) issues.push("image_too_dark");
  else if (mean > 246.0 && std < 12.0) issues.push("image_glare");

  return issues;
}

function otsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;

  const total = gray.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxBetween = -1;
  let thresh = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxBetween) {
      maxBetween = between;
      thresh = t;
    }
  }
  return thresh;
}

interface BlobInfo {
  cx: number;
  cy: number;
  area: number;
  bw: number;
  bh: number;
}

function findFourFiducials(gray: Uint8Array, w: number, h: number): [number, number][] | null {
  const step = Math.max(1, Math.round(Math.max(w, h) / 900));
  const dw = Math.floor(w / step);
  const dh = Math.floor(h / step);
  const dTotal = dw * dh;
  const thresh = otsuThreshold(gray);

  const mask = new Uint8Array(dTotal);
  for (let y = 0; y < dh; y++) {
    const sy = y * step * w;
    const dy = y * dw;
    for (let x = 0; x < dw; x++) {
      mask[dy + x] = gray[sy + x * step] < thresh ? 1 : 0;
    }
  }

  const visited = new Uint8Array(dTotal);
  const stack = new Int32Array(dTotal);
  const minArea = dTotal * 0.00010;
  const maxArea = dTotal * 0.018;
  const candidates: BlobInfo[] = [];

  for (let i = 0; i < dTotal; i++) {
    if (mask[i] === 0 || visited[i]) continue;
    let sp = 0;
    stack[sp++] = i;
    visited[i] = 1;

    let count = 0;
    let sumX = 0;
    let sumY = 0;
    let minX = dw;
    let maxX = 0;
    let minY = dh;
    let maxY = 0;

    while (sp > 0) {
      const curr = stack[--sp];
      const cx = curr % dw;
      const cy = (curr / dw) | 0;
      count++;
      sumX += cx;
      sumY += cy;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      if (cx > 0 && mask[curr - 1] && !visited[curr - 1]) {
        visited[curr - 1] = 1;
        stack[sp++] = curr - 1;
      }
      if (cx + 1 < dw && mask[curr + 1] && !visited[curr + 1]) {
        visited[curr + 1] = 1;
        stack[sp++] = curr + 1;
      }
      if (cy > 0 && mask[curr - dw] && !visited[curr - dw]) {
        visited[curr - dw] = 1;
        stack[sp++] = curr - dw;
      }
      if (cy + 1 < dh && mask[curr + dw] && !visited[curr + dw]) {
        visited[curr + dw] = 1;
        stack[sp++] = curr + dw;
      }
    }

    if (count < minArea || count > maxArea) continue;
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const aspect = bw / bh;
    if (aspect < 0.6 || aspect > 1.5) continue;
    const fillRatio = count / (bw * bh);
    if (fillRatio < 0.55) continue;

    candidates.push({
      cx: (sumX / count) * step,
      cy: (sumY / count) * step,
      area: count * step * step,
      bw: bw * step,
      bh: bh * step,
    });
  }

  if (candidates.length < 4) return null;

  const tlPool = candidates.filter((c) => c.cx < w * 0.45 && c.cy < h * 0.45);
  const trPool = candidates.filter((c) => c.cx > w * 0.55 && c.cy < h * 0.45);
  const brPool = candidates.filter((c) => c.cx > w * 0.55 && c.cy > h * 0.55);
  const blPool = candidates.filter((c) => c.cx < w * 0.45 && c.cy > h * 0.55);

  if (!tlPool.length || !trPool.length || !brPool.length || !blPool.length) return null;

  const pickBest = (pool: BlobInfo[], scoreFn: (b: BlobInfo) => number, minMode: boolean) =>
    pool.reduce((best, cur) =>
      minMode ? (scoreFn(cur) < scoreFn(best) ? cur : best) : scoreFn(cur) > scoreFn(best) ? cur : best
    );

  const tl = pickBest(tlPool, (b) => b.cx + b.cy, true);
  const tr = pickBest(trPool, (b) => b.cx - b.cy, false);
  const br = pickBest(brPool, (b) => b.cx + b.cy, false);
  const bl = pickBest(blPool, (b) => b.cx - b.cy, true);

  const areas = [tl.area, tr.area, br.area, bl.area];
  if (Math.max(...areas) > Math.min(...areas) * 3.5) return null;

  // Tinh chỉnh trọng tâm ở độ phân giải gốc để độ lệch <= 0.5px
  const refineCenter = (b: BlobInfo): [number, number] => {
    const rx1 = Math.max(0, Math.round(b.cx - b.bw));
    const rx2 = Math.min(w - 1, Math.round(b.cx + b.bw));
    const ry1 = Math.max(0, Math.round(b.cy - b.bh));
    const ry2 = Math.min(h - 1, Math.round(b.cy + b.bh));
    let sx = 0;
    let sy = 0;
    let cnt = 0;
    for (let y = ry1; y <= ry2; y++) {
      const row = y * w;
      for (let x = rx1; x <= rx2; x++) {
        if (gray[row + x] < thresh) {
          sx += x;
          sy += y;
          cnt++;
        }
      }
    }
    return cnt > 0 ? [sx / cnt, sy / cnt] : [b.cx, b.cy];
  };

  const pts: [number, number][] = [
    refineCenter(tl),
    refineCenter(tr),
    refineCenter(br),
    refineCenter(bl),
  ];

  // Kiểm tra diện tích tứ giác >= 22% diện tích ảnh
  let shoelace = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % 4];
    shoelace += x1 * y2 - x2 * y1;
  }
  if (Math.abs(shoelace) * 0.5 < w * h * 0.22) return null;

  return pts;
}

function solveHomography(
  src: [number, number][],
  dst: [number, number][]
): Float64Array {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = A[col][col] || 1e-12;
    for (let r = col + 1; r < 8; r++) {
      const factor = A[r][col] / div;
      for (let c = col; c < 8; c++) A[r][c] -= factor * A[col][c];
      b[r] -= factor * b[col];
    }
  }

  const h = new Float64Array(9);
  h[8] = 1;
  for (let r = 7; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < 8; c++) sum -= A[r][c] * h[c];
    h[r] = sum / (A[r][r] || 1e-12);
  }
  return h;
}

function warpToCanonical(
  gray: Uint8Array,
  w: number,
  h: number,
  srcPts: [number, number][]
): Uint8Array {
  // Tính ma trận biến đổi nghịch (Canonical -> Source) để nội suy song tuyến tính nhanh & sắc nét
  const H = solveHomography(FIDUCIAL_CENTERS as [number, number][], srcPts);
  const out = new Uint8Array(CANONICAL_W * CANONICAL_H);

  const h0 = H[0], h1 = H[1], h2 = H[2];
  const h3 = H[3], h4 = H[4], h5 = H[5];
  const h6 = H[6], h7 = H[7], h8 = H[8];

  for (let y = 0; y < CANONICAL_H; y++) {
    const outRow = y * CANONICAL_W;
    const hy1 = h1 * y + h2;
    const hy4 = h4 * y + h5;
    const hy7 = h7 * y + h8;
    for (let x = 0; x < CANONICAL_W; x++) {
      const denom = h6 * x + hy7;
      const sx = (h0 * x + hy1) / denom;
      const sy = (h3 * x + hy4) / denom;

      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) {
        out[outRow + x] = 255;
        continue;
      }
      const fx = sx - ix;
      const fy = sy - iy;
      const idx = iy * w + ix;
      const v00 = gray[idx];
      const v10 = gray[idx + 1];
      const v01 = gray[idx + w];
      const v11 = gray[idx + w + 1];
      const val =
        v00 * (1 - fx) * (1 - fy) +
        v10 * fx * (1 - fy) +
        v01 * (1 - fx) * fy +
        v11 * fx * fy;
      out[outRow + x] = val & 0xff;
    }
  }
  return out;
}

async function decodeQrFromWarped(
  warped: Uint8Array
): Promise<BrowserOmrScanResult["qr"]> {
  const jsqrMod: any = await import("jsqr");
  const jsQR = jsqrMod.default || jsqrMod;
  const pad = 48;
  const x1 = Math.max(0, QR_BOX.x - pad);
  const y1 = Math.max(0, QR_BOX.y - pad);
  const x2 = Math.min(CANONICAL_W, QR_BOX.x + QR_BOX.w + pad);
  const y2 = Math.min(CANONICAL_H, QR_BOX.y + QR_BOX.h + pad);
  const rw = x2 - x1;
  const rh = y2 - y1;

  const rgba = new Uint8ClampedArray(rw * rh * 4);
  for (let y = 0; y < rh; y++) {
    const srcRow = (y1 + y) * CANONICAL_W + x1;
    const dstRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const g = warped[srcRow + x];
      const p = (dstRow + x) * 4;
      rgba[p] = g;
      rgba[p + 1] = g;
      rgba[p + 2] = g;
      rgba[p + 3] = 255;
    }
  }

  const decoded = jsQR(rgba, rw, rh, { inversionAttempts: "attemptBoth" });
  if (decoded?.data) {
    const cleaned = decoded.data.trim();
    if (ACCEPTED_TEMPLATE_IDS.has(cleaned)) {
      return { t: cleaned, generic: true };
    }
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      return { raw: cleaned };
    }
  }
  return null;
}

function buildAdaptiveBinary(warped: Uint8Array): Uint8Array {
  const w = CANONICAL_W;
  const h = CANONICAL_H;
  const total = w * h;

  // Làm mịn nhẹ 3x3 để khử nhiễu ảnh chụp
  const blurred = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const s =
        warped[ym * w + xm] + warped[ym * w + x] + warped[ym * w + xp] +
        warped[y * w + xm] + warped[y * w + x] + warped[y * w + xp] +
        warped[yp * w + xm] + warped[yp * w + x] + warped[yp * w + xp];
      blurred[y * w + x] = (s / 9) | 0;
    }
  }

  // Integral image cho adaptiveThreshold bán kính 25 (51x51), C = 24
  const stride = w + 1;
  const integral = new Int32Array(stride * (h + 1));
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * w;
    const curRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= w; x++) {
      rowSum += blurred[srcRow + (x - 1)];
      integral[curRow + x] = integral[prevRow + x] + rowSum;
    }
  }

  const binInv = new Uint8Array(total);
  const rad = 25;
  const C = 24;
  for (let y = 0; y < h; y++) {
    const y1 = Math.max(0, y - rad);
    const y2 = Math.min(h - 1, y + rad);
    const r1 = y1 * stride;
    const r2 = (y2 + 1) * stride;
    const outRow = y * w;
    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - rad);
      const x2 = Math.min(w - 1, x + rad);
      const area = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[r2 + x2 + 1] - integral[r1 + x2 + 1] - integral[r2 + x1] + integral[r1 + x1];
      const mean = sum / area;
      binInv[outRow + x] = blurred[outRow + x] < mean - C ? 1 : 0;
    }
  }
  return binInv;
}

function bubbleFillRatio(binInv: Uint8Array, cx: number, cy: number, r: number): number {
  const rInner = Math.max(4, Math.round(r * 0.72));
  const rSq = rInner * rInner;
  const x1 = Math.max(0, cx - rInner);
  const x2 = Math.min(CANONICAL_W - 1, cx + rInner);
  const y1 = Math.max(0, cy - rInner);
  const y2 = Math.min(CANONICAL_H - 1, cy + rInner);

  let area = 0;
  let filled = 0;
  for (let y = y1; y <= y2; y++) {
    const dy = y - cy;
    const row = y * CANONICAL_W;
    for (let x = x1; x <= x2; x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= rSq) {
        area++;
        if (binInv[row + x]) filled++;
      }
    }
  }
  return area > 0 ? filled / area : 0;
}

function classifyGroup(
  ratios: number[]
): { tag: "OK" | "MULTI" | "AMBIGUOUS" | null; best: number; conf: number } {
  if (!ratios.length) return { tag: null, best: -1, conf: 1 };

  const filled = ratios
    .map((v, i) => (v >= FILLED_MIN_RATIO ? i : -1))
    .filter((i) => i >= 0);
  const ambiguous = ratios
    .map((v, i) => (v >= BLANK_MAX_RATIO && v < FILLED_MIN_RATIO ? i : -1))
    .filter((i) => i >= 0);

  const sorted = [...ratios].sort((a, b) => b - a);
  const top1 = sorted[0];
  const top2 = sorted[1] ?? 0;
  const gap = top1 - top2;

  if (filled.length >= 2) {
    return { tag: "MULTI", best: filled[0], conf: Math.max(0, 1 - gap) };
  }
  if (filled.length === 1) {
    const best = filled[0];
    if (gap < MIN_CONTRAST_GAP || ambiguous.some((i) => i !== best)) {
      return { tag: "AMBIGUOUS", best, conf: Math.max(0.2, Math.min(0.85, gap / 0.4)) };
    }
    return { tag: "OK", best, conf: Math.min(1, 0.75 + gap * 0.5) };
  }
  if (ambiguous.length > 0) {
    let best = 0;
    for (let i = 1; i < ratios.length; i++) {
      if (ratios[i] > ratios[best]) best = i;
    }
    return { tag: "AMBIGUOUS", best, conf: 0.4 };
  }
  return { tag: null, best: -1, conf: Math.min(1, 0.9 - top1) };
}

function readSheetBubbles(
  warped: Uint8Array,
  mcCount: number,
  tfCount: number
): { reading: PaperReading; flags: string[]; confidence: number } {
  const binInv = buildAdaptiveBinary(warped);
  const flags: string[] = [];
  const confs: number[] = [];

  const toPx = (pt: number[]) => [Math.round(pt[0] * MM_TO_PX), Math.round(pt[1] * MM_TO_PX)];

  // 1. SBD (6 chữ số)
  let sbdOk = true;
  const sbdChars: string[] = [];
  for (const col of templateSpec.sbd) {
    const ratios = col.map((pt) => {
      const [cx, cy] = toPx(pt);
      return bubbleFillRatio(binInv, cx, cy, BUBBLE_R_PX);
    });
    const { tag, best, conf } = classifyGroup(ratios);
    confs.push(conf);
    if (tag === "OK" && best >= 0) {
      sbdChars.push(String(best));
    } else {
      sbdOk = false;
      if (!flags.includes("sbd_invalid")) flags.push("sbd_invalid");
    }
  }
  const sbd = sbdOk ? sbdChars.join("") : null;

  // 2. Mã đề (3 chữ số)
  let codeOk = true;
  const codeChars: string[] = [];
  for (const col of templateSpec.examCode) {
    const ratios = col.map((pt) => {
      const [cx, cy] = toPx(pt);
      return bubbleFillRatio(binInv, cx, cy, BUBBLE_R_PX);
    });
    const { tag, best, conf } = classifyGroup(ratios);
    confs.push(conf);
    if (tag === "OK" && best >= 0) {
      codeChars.push(String(best));
    } else {
      codeOk = false;
      if (!flags.includes("exam_code_invalid")) flags.push("exam_code_invalid");
    }
  }
  const examCode = codeOk ? codeChars.join("") : null;

  // 3. Phần I: Nhiều lựa chọn
  const mcChoices = ["A", "B", "C", "D"];
  const mc: (string | null)[] = [];
  for (const entry of templateSpec.mc.slice(0, Math.max(0, Math.min(40, mcCount)))) {
    const opts = entry.options as Record<string, number[]>;
    const ratios = mcChoices.map((ch) => {
      const [cx, cy] = toPx(opts[ch]);
      return bubbleFillRatio(binInv, cx, cy, BUBBLE_R_PX);
    });
    const { tag, best, conf } = classifyGroup(ratios);
    confs.push(conf);
    if (tag === "OK" && best >= 0) mc.push(mcChoices[best]);
    else if (tag === "MULTI") mc.push("MULTI");
    else if (tag === "AMBIGUOUS") mc.push("AMBIGUOUS");
    else mc.push(null);
  }

  // 4. Phần II: Đúng / Sai
  const tf: PaperTfSubChoice[][] = [];
  for (const entry of templateSpec.tf.slice(0, Math.max(0, Math.min(8, tfCount)))) {
    const items = entry.items as Record<string, { D: number[]; S: number[] }>;
    const subRow: PaperTfSubChoice[] = [];
    for (const lbl of ["a", "b", "c", "d"]) {
      const [dx, dy] = toPx(items[lbl].D);
      const [sx, sy] = toPx(items[lbl].S);
      const { tag, best, conf } = classifyGroup([
        bubbleFillRatio(binInv, dx, dy, BUBBLE_R_PX),
        bubbleFillRatio(binInv, sx, sy, BUBBLE_R_PX),
      ]);
      confs.push(conf);
      if (tag === "OK") subRow.push(best === 0 ? "T" : "F");
      else if (tag === "MULTI") subRow.push("MULTI");
      else if (tag === "AMBIGUOUS") subRow.push("AMBIGUOUS");
      else subRow.push(null);
    }
    tf.push(subRow);
  }

  // 5. Điểm Tự luận (3 hàng ngang)
  const intRes = classifyGroup(
    templateSpec.essayScore.integer.map((item) => {
      const [cx, cy] = toPx(item.center);
      return bubbleFillRatio(binInv, cx, cy, BUBBLE_R_PX);
    })
  );
  const tenthRes = classifyGroup(
    templateSpec.essayScore.tenths.map((item) => {
      const [cx, cy] = toPx(item.center);
      return bubbleFillRatio(binInv, cx, cy, BUBBLE_R_PX);
    })
  );
  const hundRes = classifyGroup(
    templateSpec.essayScore.hundredths.map((item) => {
      const [cx, cy] = toPx(item.center);
      return bubbleFillRatio(binInv, cx, cy, BUBBLE_R_PX);
    })
  );
  confs.push(intRes.conf, tenthRes.conf, hundRes.conf);

  let essay: string | null = null;
  if (intRes.tag === null && tenthRes.tag === null && hundRes.tag === null) {
    essay = null;
  } else if (intRes.tag === "OK" && tenthRes.tag === "OK" && hundRes.tag === "OK") {
    const iv = templateSpec.essayScore.integer[intRes.best].value;
    const tv = templateSpec.essayScore.tenths[tenthRes.best].value;
    const hv = templateSpec.essayScore.hundredths[hundRes.best].value;
    essay = `${iv}.${tv}${hv}`;
  } else if (
    intRes.tag === "OK" &&
    templateSpec.essayScore.integer[intRes.best].value === 10 &&
    (tenthRes.tag === null || tenthRes.tag === "OK") &&
    (hundRes.tag === null || hundRes.tag === "OK")
  ) {
    const tv = tenthRes.tag === "OK" ? templateSpec.essayScore.tenths[tenthRes.best].value : 0;
    const hv = hundRes.tag === "OK" ? templateSpec.essayScore.hundredths[hundRes.best].value : 0;
    essay = `10.${tv}${hv}`;
  } else if (
    intRes.tag === "AMBIGUOUS" ||
    tenthRes.tag === "AMBIGUOUS" ||
    hundRes.tag === "AMBIGUOUS"
  ) {
    essay = "AMBIGUOUS";
  } else {
    essay = "INVALID";
  }

  const avgConf = confs.length
    ? Number((confs.reduce((a, b) => a + b, 0) / confs.length).toFixed(4))
    : 0;

  return {
    reading: { sbd, examCode, mc, tf, essay },
    flags,
    confidence: avgConf,
  };
}

export async function processOmrSheetInBrowser(params: {
  imageSource: string | Blob;
  expectedExamId: string;
  config: PaperExamConfig;
  answerKeysMap: Record<string, PaperAnswerKey>;
}): Promise<BrowserOmrScanResult> {
  const { gray, w, h } = await decodeToGray(params.imageSource);
  const qualityFlags = checkImageQuality(gray, w, h);
  if (qualityFlags.includes("image_blurry") || qualityFlags.includes("image_too_dark")) {
    return {
      ok: false,
      flags: qualityFlags,
      confidence: 0,
      reading: null,
      qr: null,
      grading: null,
      error: "Ảnh bị mờ hoặc quá tối, vui lòng chụp lại rõ nét hơn.",
    };
  }

  const srcPts = findFourFiducials(gray, w, h);
  if (!srcPts) {
    return {
      ok: false,
      flags: [...qualityFlags, "missing_corners"],
      confidence: 0,
      reading: null,
      qr: null,
      grading: null,
      error: "Không nhận diện đủ 4 ô vuông định vị ở 4 góc hoặc chụp nhầm mặt sau.",
    };
  }

  const warped = warpToCanonical(gray, w, h, srcPts);
  const qr = await decodeQrFromWarped(warped);
  const flags = [...qualityFlags];

  const qrTpl = qr?.t || qr?.v;
  const qrExamId = qr?.e;

  if (!qr || (!qrTpl && !qrExamId)) {
    flags.push("qr_missing");
    return {
      ok: false,
      flags,
      confidence: 0,
      reading: null,
      qr,
      grading: null,
      error: "Không đọc được mã QR trên phiếu hoặc chụp nhầm mặt sau.",
    };
  }

  if (qrTpl && !ACCEPTED_TEMPLATE_IDS.has(qrTpl)) {
    flags.push("template_mismatch");
    return {
      ok: false,
      flags,
      confidence: 0,
      reading: null,
      qr,
      grading: null,
      error: `Phiên bản mẫu phiếu không khớp (${qrTpl}).`,
    };
  }

  if (params.expectedExamId && qrExamId && qrExamId !== params.expectedExamId) {
    flags.push("qr_mismatch");
    return {
      ok: false,
      flags,
      confidence: 0,
      reading: null,
      qr,
      grading: null,
      error: `Mã QR thuộc bài kiểm tra khác (${qrExamId}), không khớp bài hiện tại.`,
    };
  }

  const { reading, flags: readFlags, confidence } = readSheetBubbles(
    warped,
    params.config.mcCount,
    params.config.tfCount
  );

  const combinedFlags = Array.from(new Set([...flags, ...readFlags]));
  const key = reading.examCode ? params.answerKeysMap[reading.examCode] : undefined;
  const grading = evaluatePaperReading(params.config, key, reading, combinedFlags);

  return {
    ok: true,
    flags: grading.flags,
    confidence,
    reading,
    qr,
    grading,
  };
}
