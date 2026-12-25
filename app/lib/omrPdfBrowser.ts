import templateSpec from "./template_TNTL_A4_V1.json";
import type { PaperCandidate, PaperExam } from "./types";

const PX_PER_MM = 8; // 210x297mm -> 1680x2376px (chuẩn laser A4 & khớp tọa độ OMR)
const PAGE_W_MM = templateSpec.page[0];
const PAGE_H_MM = templateSpec.page[1];
const CANVAS_W = Math.round(PAGE_W_MM * PX_PER_MM);
const CANVAS_H = Math.round(PAGE_H_MM * PX_PER_MM);
const BUBBLE_R_MM = templateSpec.bubbleRadius;
const PT_TO_PX = (25.4 / 72) * PX_PER_MM;

function mm(val: number): number {
  return val * PX_PER_MM;
}

function setFont(ctx: CanvasRenderingContext2D, pt: number, bold = false) {
  const px = pt * PT_TO_PX;
  ctx.font = `${bold ? "700" : "400"} ${px.toFixed(2)}px "Inter", Arial, Helvetica, sans-serif`;
}

function drawText(
  ctx: CanvasRenderingContext2D,
  xMm: number,
  yMm: number,
  text: string,
  pt = 8,
  bold = false,
  align: CanvasTextAlign = "left",
  gray = 0
) {
  const gVal = Math.round(Math.max(0, Math.min(1, gray)) * 255);
  ctx.fillStyle = `rgb(${gVal},${gVal},${gVal})`;
  setFont(ctx, pt, bold);
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, mm(xMm), mm(yMm));
  ctx.fillStyle = "#000000";
}

function drawRect(
  ctx: CanvasRenderingContext2D,
  xMm: number,
  yMm: number,
  wMm: number,
  hMm: number,
  fill = false,
  lwPt = 0.6
) {
  if (fill) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(mm(xMm), mm(yMm), mm(wMm), mm(hMm));
  }
  if (lwPt > 0) {
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = lwPt * PT_TO_PX;
    ctx.strokeRect(mm(xMm), mm(yMm), mm(wMm), mm(hMm));
  }
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  x1Mm: number,
  yMm: number,
  x2Mm: number,
  gray = 0
) {
  const gVal = Math.round(Math.max(0, Math.min(1, gray)) * 255);
  ctx.strokeStyle = `rgb(${gVal},${gVal},${gVal})`;
  ctx.lineWidth = 0.4 * PT_TO_PX;
  ctx.beginPath();
  ctx.moveTo(mm(x1Mm), mm(yMm));
  ctx.lineTo(mm(x2Mm), mm(yMm));
  ctx.stroke();
  ctx.strokeStyle = "#000000";
}

function drawBubble(
  ctx: CanvasRenderingContext2D,
  xMm: number,
  yMm: number,
  label = "",
  filled = false
) {
  ctx.beginPath();
  ctx.arc(mm(xMm), mm(yMm), mm(BUBBLE_R_MM), 0, Math.PI * 2);
  if (filled) {
    ctx.fillStyle = "#0d0d0d";
    ctx.fill();
    ctx.strokeStyle = "#0d0d0d";
    ctx.lineWidth = 0.6 * PT_TO_PX;
    ctx.stroke();
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "rgb(64,64,64)";
    ctx.lineWidth = 0.6 * PT_TO_PX;
    ctx.stroke();
    if (label) {
      drawText(ctx, xMm, yMm + 0.8, label, 6, false, "center", 0.6);
    }
  }
  ctx.strokeStyle = "#000000";
  ctx.fillStyle = "#000000";
}

function drawMarkers(ctx: CanvasRenderingContext2D) {
  const size = templateSpec.markerSize;
  const half = size / 2;
  for (const [mx, my] of templateSpec.markerCenters) {
    drawRect(ctx, mx - half, my - half, size, size, true, 0);
  }
}

function renderFrontCanvas(
  exam: PaperExam & { blankSheet?: boolean },
  candidate: PaperCandidate | null,
  qrCanvas: HTMLCanvasElement
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  drawMarkers(ctx);
  drawText(ctx, 96, 15, "PHIẾU TRẢ LỜI TRẮC NGHIỆM", 14, true, "center");

  const fields: [string, string, number][] = [
    ["Trường: ", "", 23],
    ["Bài kiểm tra: ", exam.blankSheet ? "" : exam.title || "", 30],
    ["Họ và tên: ", candidate?.fullName || "", 37],
    ["Lớp: ", exam.blankSheet ? "" : exam.className || "", 44],
  ];
  for (const [prefix, val, y] of fields) {
    drawText(ctx, 20, y, prefix, 9);
    drawLine(ctx, 43, y + 0.6, 158, 0.4);
    if (val) {
      drawText(ctx, 44, y, val, 9, prefix === "Họ và tên: ");
    }
  }

  // QR Code
  const qrCfg = templateSpec.qr;
  ctx.drawImage(qrCanvas, mm(qrCfg.x), mm(qrCfg.y), mm(qrCfg.size), mm(qrCfg.size));

  // SBD (6 cột) & Mã đề (3 cột)
  const sbdStr = candidate?.sbd ? candidate.sbd.padStart(6, "0") : "";
  const grids: [string, number[][][], number, string][] = [
    ["SỐ BÁO DANH", templateSpec.sbd, 21, sbdStr],
    ["MÃ ĐỀ", templateSpec.examCode, 63, ""],
  ];
  for (const [title, cols, x0, prefill] of grids) {
    const n = cols.length;
    drawText(ctx, x0 + (n * 6) / 2, 52, title, 8, true, "center");
    cols.forEach((colBubbles, i) => {
      const x = x0 + 3 + i * 6;
      drawRect(ctx, x - 2.7, 55, 5.4, 6, false, 0.6);
      const digit = prefill && i < prefill.length ? prefill[i] : "";
      if (digit) {
        drawText(ctx, x, 59.5, digit, 8.5, true, "center");
      }
      colBubbles.forEach(([bx, by], v) => {
        drawBubble(ctx, bx, by, String(v), digit === String(v));
      });
    });
  }

  // Điểm tự luận (3 hàng ngang)
  drawRect(ctx, 93, 49, 101, 56, false, 1.0);
  drawText(ctx, 143.5, 55, "ĐIỂM TỰ LUẬN (chỉ giáo viên tô)", 8, true, "center");
  const essayRows: [keyof typeof templateSpec.essayScore, string, number][] = [
    ["integer", "Phần nguyên", 66],
    ["tenths", "Phần mười", 76],
    ["hundredths", "Phần trăm", 86],
  ];
  for (const [key, lab, y] of essayRows) {
    drawText(ctx, 96, y + 1, lab, 7.5);
    for (const item of templateSpec.essayScore[key]) {
      drawBubble(ctx, item.center[0], item.center[1], String(item.value));
    }
  }
  drawText(ctx, 96, 99, "Bằng số: ............      Chữ ký GV: .......................", 8);
  drawText(ctx, 143.5, 111, "Ví dụ 2,25: nguyên 2, mười 2, trăm 5", 7, false, "center", 0.3);

  // PHẦN I: 40 câu nhiều lựa chọn
  drawLine(ctx, 20, 120, 190);
  drawText(ctx, 20, 126, "PHẦN I. Nhiều lựa chọn. Mỗi câu tô 1 đáp án.", 9, true);
  for (let col = 0; col < 4; col++) {
    const x0 = 24 + col * 44;
    ["A", "B", "C", "D"].forEach((ch, k) => {
      drawText(ctx, x0 + 9 + k * 6.5, 132, ch, 8, true, "center");
    });
  }
  for (const item of templateSpec.mc) {
    const qNum = item.q;
    const col = Math.floor((qNum - 1) / 10);
    const x0 = 24 + col * 44;
    const opts = item.options as Record<string, number[]>;
    drawText(ctx, x0 + 4, opts.A[1] + 1, String(qNum), 8, true, "right");
    for (const ch of ["A", "B", "C", "D"]) {
      drawBubble(ctx, opts[ch][0], opts[ch][1], ch);
    }
  }

  // PHẦN II: 8 câu Đúng / Sai
  drawLine(ctx, 20, 195, 190);
  drawText(ctx, 20, 201, "PHẦN II. Đúng/Sai. Mỗi ý tô Đúng (Đ) hoặc Sai (S).", 9, true);
  templateSpec.tf.forEach((tfEntry, idx) => {
    const x0 = 24 + (idx % 4) * 44;
    const y0 = 208 + Math.floor(idx / 4) * 31;
    drawRect(ctx, x0 - 2, y0 - 4, 36, 29, false, 0.4);
    drawText(ctx, x0, y0, `Câu ${tfEntry.q}`, 8, true);
    drawText(ctx, x0 + 15, y0, "Đ", 8, true, "center");
    drawText(ctx, x0 + 25, y0, "S", 8, true, "center");
    const items = tfEntry.items as Record<string, { D: number[]; S: number[] }>;
    (["a", "b", "c", "d"] as const).forEach((subLbl) => {
      const pair = items[subLbl];
      drawText(ctx, x0 + 4, pair.D[1] + 1, `${subLbl})`, 8);
      drawBubble(ctx, pair.D[0], pair.D[1]);
      drawBubble(ctx, pair.S[0], pair.S[1]);
    });
  });

  drawText(
    ctx,
    105,
    272,
    "Dùng bút chì đậm hoặc bút mực đen, tô kín ô tròn. Tẩy sạch khi sửa.",
    8,
    false,
    "center"
  );
  drawText(
    ctx,
    105,
    277,
    "Không gạch, viết hoặc làm bẩn 4 ô vuông đen và mã QR.",
    8,
    false,
    "center"
  );

  return canvas;
}

function renderBackCanvas(
  exam: PaperExam & { blankSheet?: boolean },
  candidate: PaperCandidate | null
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  drawMarkers(ctx);
  drawText(ctx, 105, 15, "PHẦN III. TỰ LUẬN", 13, true, "center");

  const candName = candidate?.fullName || "";
  const clsName = exam.blankSheet ? "" : exam.className || "";
  const candSbd = candidate?.sbd || "";
  if (candName || candSbd || clsName) {
    drawText(
      ctx,
      20,
      25,
      `Họ và tên: ${candName || ".............................................."}   Lớp: ${clsName || "............"}   SBD: ${candSbd || "................"}`,
      9
    );
  } else {
    drawText(
      ctx,
      20,
      25,
      "Họ và tên: ..............................................   Lớp: ............   SBD: ................",
      9
    );
  }

  drawRect(ctx, 18, 30, 174, 246, false, 0.6);
  for (let i = 0; i < 29; i++) {
    drawLine(ctx, 22, 39 + i * 8, 188, 0.7);
  }

  return canvas;
}

export async function generatePaperSheetsPdfBrowser(
  exam: PaperExam & { blankSheet?: boolean },
  candidates: PaperCandidate[],
  filename: string
): Promise<number> {
  const [jspdfMod, qrMod] = await Promise.all([import("jspdf"), import("qrcode")]);
  const jsPDF = jspdfMod.jsPDF || (jspdfMod as any).default?.jsPDF || (jspdfMod as any).default;
  const toCanvas = qrMod.toCanvas || (qrMod as any).default?.toCanvas;

  const qrPayload =
    exam.blankSheet || !exam.id
      ? templateSpec.templateId
      : JSON.stringify({ t: templateSpec.templateId, e: exam.id });

  const qrCanvas = document.createElement("canvas");
  await toCanvas(qrCanvas, qrPayload, {
    width: Math.round(templateSpec.qr.size * PX_PER_MM),
    margin: 1,
    errorCorrectionLevel: "M",
  });

  const targetList: (PaperCandidate | null)[] =
    !exam.blankSheet && candidates.length > 0 ? candidates : [null];

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  targetList.forEach((cand, idx) => {
    if (idx > 0) doc.addPage("a4", "portrait");
    const front = renderFrontCanvas(exam, cand, qrCanvas);
    doc.addImage(
      front.toDataURL("image/jpeg", 0.92),
      "JPEG",
      0,
      0,
      PAGE_W_MM,
      PAGE_H_MM,
      undefined,
      "FAST"
    );

    doc.addPage("a4", "portrait");
    const back = renderBackCanvas(exam, cand);
    doc.addImage(
      back.toDataURL("image/jpeg", 0.88),
      "JPEG",
      0,
      0,
      PAGE_W_MM,
      PAGE_H_MM,
      undefined,
      "FAST"
    );
  });

  const blob = doc.output("blob");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return targetList.length;
}
