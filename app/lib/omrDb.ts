import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import * as XLSX from "xlsx";
import { db } from "./firebase";
import { getClassStudents } from "./db";
import type {
  PaperAnswerKey,
  PaperAuditLog,
  PaperCandidate,
  PaperExam,
  PaperExamConfig,
  PaperGradingResult,
  PaperReading,
  PaperResult,
  PaperScan,
  PaperTfSubChoice,
} from "./types";

export const OMR_SCALE = 100_000;
export const OMR_TARGET_TOTAL_UNITS = 10 * OMR_SCALE;

export function getOmrApiUrl(path: string): string {
  const base = (import.meta.env.VITE_OMR_API_BASE_URL || "").trim().replace(/\/+$/, "");
  return `${base}${path}`;
}

export async function parseOmrApiJson(res: Response): Promise<any> {
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) {
    throw new Error(
      "Máy chủ hiện tại không có OMR Python Engine (/api/omr). Hãy chạy server Node/Python cục bộ (npm run dev / npm start) hoặc cấu hình VITE_OMR_API_BASE_URL."
    );
  }
  return res.json();
}

export function toOmrUnits(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = Number(String(value).trim().replace(",", "."));
  if (!Number.isFinite(parsed)) {
    throw new Error(`Giá trị điểm không hợp lệ: ${value}`);
  }
  return Math.round(parsed * OMR_SCALE);
}

export function formatOmrUnits(units: number): string {
  const rounded = Math.round(units) / OMR_SCALE;
  return Number.isInteger(rounded)
    ? String(rounded)
    : Number(rounded.toFixed(4)).toString();
}

export function getDefaultPaperConfig(): PaperExamConfig {
  return {
    mcCount: 20,
    mcPoint: 0.25,
    tfCount: 2,
    tfPoint: 1.0,
    tfPercents: [10, 25, 50, 100],
    essayMax: 3.0,
    essayStep: 0.25,
  };
}

export function validatePaperExamConfig(cfg: PaperExamConfig): {
  ok: boolean;
  error: string;
  totalUnits: number;
} {
  const mcCount = Math.trunc(Number(cfg.mcCount ?? 0));
  const tfCount = Math.trunc(Number(cfg.tfCount ?? 0));

  if (mcCount < 0 || mcCount > 40) {
    return { ok: false, error: "Số câu nhiều lựa chọn phải từ 0 đến 40.", totalUnits: 0 };
  }
  if (tfCount < 0 || tfCount > 8) {
    return { ok: false, error: "Số câu đúng/sai phải từ 0 đến 8.", totalUnits: 0 };
  }

  let mcPointUnits = 0;
  let tfPointUnits = 0;
  let essayMaxUnits = 0;
  let essayStepUnits = 0;
  try {
    mcPointUnits = toOmrUnits(cfg.mcPoint);
    tfPointUnits = toOmrUnits(cfg.tfPoint);
    essayMaxUnits = toOmrUnits(cfg.essayMax);
    essayStepUnits = toOmrUnits(cfg.essayStep ?? 0.25);
  } catch (err: any) {
    return { ok: false, error: err?.message || "Điểm số không hợp lệ.", totalUnits: 0 };
  }

  if (mcPointUnits < 0 || tfPointUnits < 0 || essayMaxUnits < 0) {
    return { ok: false, error: "Điểm số không được âm.", totalUnits: 0 };
  }
  if (essayMaxUnits > 0 && essayStepUnits <= 0) {
    return { ok: false, error: "Bước điểm tự luận phải lớn hơn 0.", totalUnits: 0 };
  }

  const totalUnits = mcCount * mcPointUnits + tfCount * tfPointUnits + essayMaxUnits;
  if (totalUnits !== OMR_TARGET_TOTAL_UNITS) {
    return {
      ok: false,
      error: `Tổng điểm tối đa hiện là ${formatOmrUnits(totalUnits)}, bắt buộc bằng 10.`,
      totalUnits,
    };
  }

  return { ok: true, error: "", totalUnits };
}

export function evaluatePaperReading(
  cfg: PaperExamConfig,
  answerKey: PaperAnswerKey | null | undefined,
  reading: PaperReading,
  existingFlags: string[] = []
): PaperGradingResult {
  const flags = [...existingFlags.filter((f) => f !== "invalid_exam_code" && f !== "essay_blank" && f !== "essay_invalid")];
  const mcCount = Math.trunc(Number(cfg.mcCount ?? 0));
  const tfCount = Math.trunc(Number(cfg.tfCount ?? 0));
  const mcPointUnits = toOmrUnits(cfg.mcPoint);
  const tfPointUnits = toOmrUnits(cfg.tfPoint);
  const tfPercents = cfg.tfPercents || [10, 25, 50, 100];
  const essayMaxUnits = toOmrUnits(cfg.essayMax);
  const essayStepUnits = toOmrUnits(cfg.essayStep ?? 0.25);

  const examCode = reading.examCode?.trim() || "";
  if (!examCode || !answerKey) {
    if (!flags.includes("invalid_exam_code")) {
      flags.push("invalid_exam_code");
    }
    return {
      mcUnits: 0,
      tfUnits: 0,
      essayUnits: 0,
      totalUnits: 0,
      mcDetail: [],
      tfDetail: [],
      flags,
      canAutoSave: false,
    };
  }

  let mcUnits = 0;
  const mcDetail: PaperGradingResult["mcDetail"] = [];
  const mcAns = reading.mc || [];
  const mcKeys = answerKey.mc || [];

  for (let i = 0; i < mcCount; i++) {
    const a = mcAns[i] ?? null;
    const k = mcKeys[i] ?? null;
    let earned = 0;
    if (a === "MULTI" || a === "AMBIGUOUS") {
      earned = 0;
      const flag = a === "MULTI" ? `mc_${i + 1}_multi` : `mc_${i + 1}_ambiguous`;
      if (!flags.includes(flag)) flags.push(flag);
    } else if (a && k && a.toUpperCase() === k.toUpperCase()) {
      earned = mcPointUnits;
    }
    mcUnits += earned;
    mcDetail.push({ q: i + 1, answer: a, correct: k, earnedUnits: earned });
  }

  let tfUnits = 0;
  const tfDetail: PaperGradingResult["tfDetail"] = [];
  const tfAns = reading.tf || [];
  const tfKeys = answerKey.tf || [];

  for (let i = 0; i < tfCount; i++) {
    const subAns: PaperTfSubChoice[] = tfAns[i] || [null, null, null, null];
    const subKey: ("T" | "F")[] = tfKeys[i] || ["T", "T", "T", "T"];
    let correctSubs = 0;
    for (let s = 0; s < 4; s++) {
      const a = subAns[s] ?? null;
      const k = subKey[s] ?? null;
      if (a === "MULTI" || a === "AMBIGUOUS") {
        const flag =
          a === "MULTI" ? `tf_${i + 1}_${s + 1}_multi` : `tf_${i + 1}_${s + 1}_ambiguous`;
        if (!flags.includes(flag)) flags.push(flag);
      } else if (a && k && a.toUpperCase() === k.toUpperCase()) {
        correctSubs++;
      }
    }
    const pct = correctSubs > 0 ? Number(tfPercents[correctSubs - 1] ?? 0) : 0;
    const earned = Math.floor((tfPointUnits * pct) / 100);
    tfUnits += earned;
    tfDetail.push({
      q: i + 1,
      answers: subAns,
      correct: subKey,
      correctCount: correctSubs,
      earnedUnits: earned,
    });
  }

  let essayUnits = 0;
  if (essayMaxUnits > 0) {
    const raw = reading.essay;
    if (raw === null || raw === undefined || String(raw).trim() === "") {
      if (!flags.includes("essay_blank")) flags.push("essay_blank");
    } else if (raw === "MULTI" || raw === "AMBIGUOUS" || raw === "INVALID") {
      if (!flags.includes("essay_invalid")) flags.push("essay_invalid");
    } else {
      try {
        const candidate = toOmrUnits(raw);
        if (
          candidate < 0 ||
          candidate > essayMaxUnits ||
          (essayStepUnits > 0 && candidate % essayStepUnits !== 0)
        ) {
          if (!flags.includes("essay_invalid")) flags.push("essay_invalid");
        } else {
          essayUnits = candidate;
        }
      } catch {
        if (!flags.includes("essay_invalid")) flags.push("essay_invalid");
      }
    }
  }

  const totalUnits = mcUnits + tfUnits + essayUnits;
  return {
    mcUnits,
    tfUnits,
    essayUnits,
    totalUnits,
    mcDetail,
    tfDetail,
    flags,
    canAutoSave: flags.length === 0,
  };
}

// ===== FIRESTORE CRUD FOR PAPER EXAMS =====

export async function getPaperExams(ownerId?: string): Promise<PaperExam[]> {
  const colRef = collection(db, "paperExams");
  const q = ownerId ? query(colRef, where("createdBy", "==", ownerId)) : query(colRef);
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as PaperExam));
  items.sort((a, b) => {
    const ta = a.createdAt?.seconds || 0;
    const tb = b.createdAt?.seconds || 0;
    return tb - ta;
  });
  return items;
}

export async function getPaperExam(examId: string): Promise<PaperExam | null> {
  const snap = await getDoc(doc(db, "paperExams", examId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as any) } as PaperExam;
}

export async function createPaperExam(params: {
  title: string;
  classId: string;
  className?: string;
  createdBy: string;
  config: PaperExamConfig;
}): Promise<string> {
  const check = validatePaperExamConfig(params.config);
  if (!check.ok) throw new Error(check.error);

  const ref = await addDoc(collection(db, "paperExams"), {
    title: params.title.trim(),
    classId: params.classId,
    className: params.className || "",
    createdBy: params.createdBy,
    locked: false,
    config: params.config,
    templateVersion: "TNTL-A4-V1",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updatePaperExamConfig(
  examId: string,
  updates: { title?: string; config?: PaperExamConfig }
): Promise<void> {
  if (updates.config) {
    const check = validatePaperExamConfig(updates.config);
    if (!check.ok) throw new Error(check.error);
  }
  await updateDoc(doc(db, "paperExams", examId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function deletePaperExam(examId: string): Promise<void> {
  const subcollections = ["candidates", "answerKeys", "scans", "results", "auditLogs"];
  for (const sub of subcollections) {
    const snap = await getDocs(collection(db, "paperExams", examId, sub));
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(doc(db, "paperExams", examId));
}

// ===== CANDIDATES & SBD ROSTER SYNC =====

export async function getPaperCandidates(examId: string): Promise<PaperCandidate[]> {
  const snap = await getDocs(collection(db, "paperExams", examId, "candidates"));
  const list = snap.docs.map((d) => d.data() as PaperCandidate);
  list.sort((a, b) => a.sbd.localeCompare(b.sbd));
  return list;
}

export async function syncPaperCandidatesFromClass(
  examId: string,
  classId: string
): Promise<{ added: number; total: number; candidates: PaperCandidate[] }> {
  const [classStudents, existing] = await Promise.all([
    getClassStudents(classId),
    getPaperCandidates(examId),
  ]);

  const approvedStudents = classStudents
    .filter((s) => !s.status || s.status === "approved")
    .sort((a, b) => (a.studentName || "").localeCompare(b.studentName || "", "vi"));

  const byStudentId = new Map<string, PaperCandidate>();
  const usedSbds = new Set<string>();
  existing.forEach((c) => {
    usedSbds.add(c.sbd);
    if (c.studentId) byStudentId.set(c.studentId, c);
  });

  let nextNumber = 1;
  const allocateNextSbd = (): string => {
    while (usedSbds.has(String(nextNumber).padStart(6, "0"))) {
      nextNumber++;
    }
    const sbd = String(nextNumber).padStart(6, "0");
    usedSbds.add(sbd);
    nextNumber++;
    return sbd;
  };

  let added = 0;
  for (let i = 0; i < approvedStudents.length; i += 400) {
    const chunk = approvedStudents.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const stu of chunk) {
      const existingCand = byStudentId.get(stu.studentId);
      const sbd = existingCand ? existingCand.sbd : allocateNextSbd();
      if (!existingCand) added++;

      const payload: PaperCandidate = {
        sbd,
        studentId: stu.studentId,
        studentCode: stu.studentCode || "",
        fullName: stu.studentName || "Học sinh",
        email: stu.studentEmail || "",
      };
      batch.set(doc(db, "paperExams", examId, "candidates", sbd), payload, { merge: true });
    }
    await batch.commit();
  }

  const finalList = await getPaperCandidates(examId);
  return { added, total: finalList.length, candidates: finalList };
}

export async function upsertPaperCandidate(
  examId: string,
  candidate: PaperCandidate
): Promise<void> {
  const cleanSbd = candidate.sbd.trim().padStart(6, "0").slice(-6);
  if (!/^\d{6}$/.test(cleanSbd)) {
    throw new Error("Số báo danh phải gồm đúng 6 chữ số.");
  }
  await setDoc(doc(db, "paperExams", examId, "candidates", cleanSbd), {
    ...candidate,
    sbd: cleanSbd,
  });
}

export async function deletePaperCandidate(examId: string, sbd: string): Promise<void> {
  await deleteDoc(doc(db, "paperExams", examId, "candidates", sbd));
}

// ===== ANSWER KEYS & EXCEL IMPORT =====

type SerializedTfRow = { a: any; b: any; c: any; d: any };

function serializeTfMatrix<T>(rows: T[][] | undefined | null): SerializedTfRow[] {
  return (rows || []).map((row) => ({
    a: row?.[0] ?? null,
    b: row?.[1] ?? null,
    c: row?.[2] ?? null,
    d: row?.[3] ?? null,
  }));
}

function deserializeTfMatrix<T>(raw: any): T[][] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (Array.isArray(item)) {
      return [item[0] ?? null, item[1] ?? null, item[2] ?? null, item[3] ?? null] as T[];
    }
    if (item && typeof item === "object") {
      return [item.a ?? null, item.b ?? null, item.c ?? null, item.d ?? null] as T[];
    }
    return [null, null, null, null] as T[];
  });
}

export async function getPaperAnswerKeys(examId: string): Promise<PaperAnswerKey[]> {
  const snap = await getDocs(collection(db, "paperExams", examId, "answerKeys"));
  const list = snap.docs.map((d) => {
    const data = d.data() as any;
    return {
      examCode: String(data.examCode || d.id),
      mc: Array.isArray(data.mc) ? data.mc : [],
      tf: deserializeTfMatrix<"T" | "F">(data.tf),
      updatedAt: data.updatedAt,
    } as PaperAnswerKey;
  });
  list.sort((a, b) => a.examCode.localeCompare(b.examCode));
  return list;
}

export async function savePaperAnswerKey(examId: string, key: PaperAnswerKey): Promise<void> {
  const code = key.examCode.trim().padStart(3, "0").slice(-3);
  if (!/^\d{3}$/.test(code)) {
    throw new Error("Mã đề phải gồm đúng 3 chữ số (ví dụ 101).");
  }
  await setDoc(doc(db, "paperExams", examId, "answerKeys", code), {
    examCode: code,
    mc: key.mc,
    tf: serializeTfMatrix(key.tf),
    updatedAt: serverTimestamp(),
  });
}

export async function deletePaperAnswerKey(examId: string, examCode: string): Promise<void> {
  await deleteDoc(doc(db, "paperExams", examId, "answerKeys", examCode));
}

function normalizeTfCell(raw: unknown): ("T" | "F")[] {
  const text = String(raw ?? "")
    .toUpperCase()
    .replace(/Đ/g, "T")
    .replace(/D/g, "T")
    .replace(/1/g, "T")
    .replace(/0/g, "F")
    .replace(/S/g, "F");
  const chars = text.replace(/[^TF]/g, "").slice(0, 4).split("") as ("T" | "F")[];
  while (chars.length < 4) chars.push("T");
  return chars;
}

export async function parseAnswerKeysFromExcel(
  file: File,
  mcCount: number,
  tfCount: number
): Promise<PaperAnswerKey[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error("Tệp Excel trống.");
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });
  if (rows.length === 0) throw new Error("Không có dòng dữ liệu đáp án nào.");

  const keys: PaperAnswerKey[] = [];
  for (const row of rows) {
    const rawCode =
      row.MaDe ?? row.ma_de ?? row.examCode ?? row["Mã đề"] ?? row["Code"] ?? "";
    const digits = String(rawCode).replace(/\D/g, "");
    if (!digits) continue;
    const examCode = digits.padStart(3, "0").slice(-3);

    const mc: string[] = [];
    for (let i = 1; i <= mcCount; i++) {
      const val =
        row[`Q${i}`] ?? row[`q${i}`] ?? row[`Cau${i}`] ?? row[`Câu ${i}`] ?? row[String(i)] ?? "A";
      const ch = String(val).trim().toUpperCase();
      mc.push(["A", "B", "C", "D"].includes(ch) ? ch : "A");
    }

    const tf: ("T" | "F")[][] = [];
    for (let j = 1; j <= tfCount; j++) {
      const val =
        row[`TF${j}`] ?? row[`tf${j}`] ?? row[`DS${j}`] ?? row[`ĐS ${j}`] ?? "TTTT";
      tf.push(normalizeTfCell(val));
    }

    keys.push({ examCode, mc, tf });
  }

  if (keys.length === 0) {
    throw new Error("Không tìm thấy cột Mã đề hợp lệ (MaDe / Mã đề / examCode).");
  }
  return keys;
}

export function downloadSampleAnswerKeyTemplate(mcCount: number, tfCount: number) {
  const sampleRow: Record<string, string> = { MaDe: "101" };
  const sampleChoices = ["A", "B", "C", "D"];
  for (let i = 1; i <= mcCount; i++) {
    sampleRow[`Q${i}`] = sampleChoices[(i - 1) % 4];
  }
  for (let j = 1; j <= tfCount; j++) {
    sampleRow[`TF${j}`] = "T,F,T,F";
  }
  const ws = XLSX.utils.json_to_sheet([sampleRow]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "DapAn");
  XLSX.writeFile(wb, "Mau_Dap_An_OMR.xlsx");
}

// ===== SCANS, RESULTS, REVIEW, REGRADE, LOCK & AUDIT =====

export async function getPaperScans(examId: string): Promise<PaperScan[]> {
  const snap = await getDocs(collection(db, "paperExams", examId, "scans"));
  const items = snap.docs.map((d) => {
    const data = d.data() as any;
    const rawReading = data.reading || {};
    return {
      id: d.id,
      ...data,
      reading: {
        ...rawReading,
        tf: deserializeTfMatrix<PaperTfSubChoice>(rawReading.tf),
      },
    } as PaperScan;
  });
  items.sort((a, b) => (b.uploadedAt?.seconds || 0) - (a.uploadedAt?.seconds || 0));
  return items;
}

export async function getPaperResults(examId: string): Promise<PaperResult[]> {
  const snap = await getDocs(collection(db, "paperExams", examId, "results"));
  const items = snap.docs.map((d) => {
    const data = d.data() as any;
    return {
      ...data,
      answersTf: deserializeTfMatrix<PaperTfSubChoice>(data.answersTf),
    } as PaperResult;
  });
  items.sort((a, b) => a.sbd.localeCompare(b.sbd));
  return items;
}

export async function getPaperAuditLogs(examId: string): Promise<PaperAuditLog[]> {
  const q = query(
    collection(db, "paperExams", examId, "auditLogs"),
    orderBy("createdAt", "desc")
  );
  const snap = await getDocs(q).catch(() =>
    getDocs(collection(db, "paperExams", examId, "auditLogs"))
  );
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as PaperAuditLog));
}

export async function persistProcessedScanOnClient(params: {
  exam: PaperExam;
  scanId: string;
  uploadedBy: string;
  previewImageUrl?: string;
  scanResponse: {
    flags: string[];
    confidence: number;
    reading: PaperReading;
    qr?: { e?: string; v?: string; t?: string; raw?: string; generic?: boolean } | null;
    grading: PaperGradingResult;
    duplicateInfo?: { existingScore?: number; existingScanId?: string } | null;
    persistedByServer?: boolean;
  };
}): Promise<{ status: "final" | "needs_review"; flags: string[]; result?: PaperResult }> {
  const { exam, scanId, uploadedBy, previewImageUrl, scanResponse } = params;
  const reading = scanResponse.reading;
  const grading = scanResponse.grading;
  const sbd = (reading.sbd || "").trim();

  if (scanResponse.persistedByServer) {
    if (previewImageUrl) {
      await updateDoc(doc(db, "paperExams", exam.id, "scans", scanId), {
        previewImageUrl,
      }).catch(() => {});
    }
    const status =
      scanResponse.flags.length > 0 || !grading.canAutoSave || !sbd
        ? "needs_review"
        : "final";
    return { status, flags: scanResponse.flags };
  }

  const flags = [...(scanResponse.flags || [])];
  let duplicateInfo: PaperScan["duplicateInfo"] = scanResponse.duplicateInfo || null;

  if (sbd) {
    const existingResultSnap = await getDoc(doc(db, "paperExams", exam.id, "results", sbd));
    if (existingResultSnap.exists()) {
      const existingData = existingResultSnap.data() as PaperResult;
      if (!flags.includes("score_exists")) flags.push("score_exists");
      duplicateInfo = {
        existingScore: existingData.totalScore,
        existingScanId: existingData.scanId,
      };
    }
  }

  const needsReview = flags.length > 0 || !grading.canAutoSave || !sbd;
  const scanStatus = needsReview ? "needs_review" : "final";

  await setDoc(doc(db, "paperExams", exam.id, "scans", scanId), {
    examId: exam.id,
    uploadedBy,
    uploadedAt: serverTimestamp(),
    previewImageUrl: previewImageUrl || "",
    reading: {
      ...reading,
      tf: serializeTfMatrix(reading.tf),
    },
    qr: scanResponse.qr || null,
    confidence: scanResponse.confidence,
    flags,
    grading: { ...grading, flags },
    status: scanStatus,
    duplicateInfo,
  });

  if (!needsReview && sbd) {
    const candSnap = await getDoc(doc(db, "paperExams", exam.id, "candidates", sbd));
    const candData = candSnap.exists() ? (candSnap.data() as PaperCandidate) : null;
    const totalScore = Number((grading.totalUnits / OMR_SCALE).toFixed(2));
    const resultPayload: PaperResult = {
      sbd,
      studentId: candData?.studentId || null,
      studentName: candData?.fullName || null,
      examCode: reading.examCode || "",
      mcUnits: grading.mcUnits,
      tfUnits: grading.tfUnits,
      essayUnits: grading.essayUnits,
      totalUnits: grading.totalUnits,
      totalScore,
      scanId,
      status: "final",
      gradedAt: serverTimestamp(),
      gradedBy: "omr-camera",
      answersMc: reading.mc || [],
      answersTf: reading.tf || [],
      essayScoreRaw: reading.essay ?? null,
    };
    await setDoc(doc(db, "paperExams", exam.id, "results", sbd), {
      ...resultPayload,
      answersTf: serializeTfMatrix(resultPayload.answersTf),
    });
    return { status: "final", flags, result: resultPayload };
  }

  return { status: "needs_review", flags };
}

export async function confirmScanReview(params: {
  exam: PaperExam;
  scan: PaperScan;
  editedReading: PaperReading;
  answerKeysMap: Record<string, PaperAnswerKey>;
  action: "save" | "overwrite" | "reject";
  actorId: string;
  actorName: string;
  reason?: string;
}): Promise<PaperResult | null> {
  if (params.exam.locked) {
    throw new Error("Đề thi đã chốt điểm. Hãy mở chốt trước khi chỉnh sửa.");
  }

  const { exam, scan, editedReading, answerKeysMap, action, actorId, actorName, reason } = params;

  if (action === "reject") {
    await updateDoc(doc(db, "paperExams", exam.id, "scans", scan.id), {
      status: "rejected",
      reviewedBy: actorId,
      reviewedByName: actorName,
      reviewedAt: serverTimestamp(),
    });
    await addDoc(collection(db, "paperExams", exam.id, "auditLogs"), {
      action: "review_reject",
      actorId,
      actorName,
      sbd: scan.reading?.sbd || "",
      scanId: scan.id,
      reason: reason || "Từ chối phiếu chụp lỗi",
      createdAt: serverTimestamp(),
    });
    return null;
  }

  const cleanSbd = (editedReading.sbd || "").trim().padStart(6, "0").slice(-6);
  if (!/^\d{6}$/.test(cleanSbd)) {
    throw new Error("Số báo danh phải gồm đúng 6 chữ số trước khi lưu.");
  }

  const cleanCode = (editedReading.examCode || "").trim().padStart(3, "0").slice(-3);
  const key = answerKeysMap[cleanCode];
  if (!key) {
    throw new Error(`Chưa có đáp án cho mã đề ${cleanCode}.`);
  }

  const normalizedReading: PaperReading = {
    ...editedReading,
    sbd: cleanSbd,
    examCode: cleanCode,
  };

  // Khi giáo viên đã kiểm tra trực tiếp, loại bỏ cờ cảnh báo chất lượng ảnh/QR cũ
  const freshGrading = evaluatePaperReading(exam.config, key, normalizedReading, []);
  if (!freshGrading.canAutoSave) {
    throw new Error(
      `Vẫn còn mục chưa hợp lệ: ${freshGrading.flags.join(", ")}. Hãy chỉnh lại trước khi xác nhận.`
    );
  }

  const existingSnap = await getDoc(doc(db, "paperExams", exam.id, "results", cleanSbd));
  const beforeScore = existingSnap.exists()
    ? (existingSnap.data() as PaperResult).totalScore
    : null;

  if (existingSnap.exists() && action !== "overwrite") {
    throw new Error(
      `SBD ${cleanSbd} đã có điểm (${beforeScore}). Hãy bấm "Ghi đè điểm" để xác nhận.`
    );
  }

  const candSnap = await getDoc(doc(db, "paperExams", exam.id, "candidates", cleanSbd));
  const candData = candSnap.exists() ? (candSnap.data() as PaperCandidate) : null;
  const totalScore = Number((freshGrading.totalUnits / OMR_SCALE).toFixed(2));

  const resultPayload: PaperResult = {
    sbd: cleanSbd,
    studentId: candData?.studentId || null,
    studentName: candData?.fullName || null,
    examCode: cleanCode,
    mcUnits: freshGrading.mcUnits,
    tfUnits: freshGrading.tfUnits,
    essayUnits: freshGrading.essayUnits,
    totalUnits: freshGrading.totalUnits,
    totalScore,
    scanId: scan.id,
    status: "final",
    gradedAt: serverTimestamp(),
    gradedBy: `reviewed:${actorId}`,
    answersMc: normalizedReading.mc || [],
    answersTf: normalizedReading.tf || [],
    essayScoreRaw: normalizedReading.essay ?? null,
  };

  await updateDoc(doc(db, "paperExams", exam.id, "scans", scan.id), {
    reading: {
      ...normalizedReading,
      tf: serializeTfMatrix(normalizedReading.tf),
    },
    grading: freshGrading,
    flags: [],
    status: "final",
    reviewedBy: actorId,
    reviewedByName: actorName,
    reviewedAt: serverTimestamp(),
  });

  await setDoc(doc(db, "paperExams", exam.id, "results", cleanSbd), {
    ...resultPayload,
    answersTf: serializeTfMatrix(resultPayload.answersTf),
  });

  await addDoc(collection(db, "paperExams", exam.id, "auditLogs"), {
    action: action === "overwrite" ? "review_overwrite" : "review_confirm",
    actorId,
    actorName,
    sbd: cleanSbd,
    scanId: scan.id,
    reason: reason || "Xác nhận phiếu rà soát",
    beforeTotalScore: beforeScore,
    afterTotalScore: totalScore,
    createdAt: serverTimestamp(),
  });

  return resultPayload;
}

export async function regradePaperExam(
  exam: PaperExam,
  actorId: string,
  actorName: string
): Promise<{ updatedCount: number }> {
  if (exam.locked) {
    throw new Error("Đề thi đang bị chốt điểm. Hãy mở chốt trước khi chấm lại.");
  }

  const [results, keys] = await Promise.all([
    getPaperResults(exam.id),
    getPaperAnswerKeys(exam.id),
  ]);
  const keyMap: Record<string, PaperAnswerKey> = {};
  keys.forEach((k) => (keyMap[k.examCode] = k));

  const batch = writeBatch(db);
  let updatedCount = 0;

  for (const res of results) {
    const key = keyMap[res.examCode];
    if (!key) continue;
    const reading: PaperReading = {
      sbd: res.sbd,
      examCode: res.examCode,
      mc: res.answersMc || [],
      tf: res.answersTf || [],
      essay:
        res.essayScoreRaw !== undefined
          ? res.essayScoreRaw
          : res.essayUnits > 0
            ? formatOmrUnits(res.essayUnits)
            : exam.config.essayMax > 0
              ? "0"
              : null,
    };
    const next = evaluatePaperReading(exam.config, key, reading, []);
    const nextScore = Number((next.totalUnits / OMR_SCALE).toFixed(2));
    batch.update(doc(db, "paperExams", exam.id, "results", res.sbd), {
      mcUnits: next.mcUnits,
      tfUnits: next.tfUnits,
      essayUnits: next.essayUnits,
      totalUnits: next.totalUnits,
      totalScore: nextScore,
      gradedAt: serverTimestamp(),
      gradedBy: `regrade:${actorId}`,
    });
    updatedCount++;
  }

  await batch.commit();
  await addDoc(collection(db, "paperExams", exam.id, "auditLogs"), {
    action: "regrade_all",
    actorId,
    actorName,
    reason: `Chấm lại toàn bộ ${updatedCount} bài`,
    createdAt: serverTimestamp(),
  });
  return { updatedCount };
}

export async function toggleLockPaperExam(
  examId: string,
  lock: boolean,
  actorId: string,
  actorName: string,
  reason: string
): Promise<void> {
  if (!lock && !reason.trim()) {
    throw new Error("Cần nhập lý do khi mở chốt bảng điểm.");
  }
  await updateDoc(doc(db, "paperExams", examId), {
    locked: lock,
    updatedAt: serverTimestamp(),
  });
  await addDoc(collection(db, "paperExams", examId, "auditLogs"), {
    action: lock ? "lock_exam" : "unlock_exam",
    actorId,
    actorName,
    reason: reason.trim() || (lock ? "Chốt bảng điểm" : "Mở chốt bảng điểm"),
    createdAt: serverTimestamp(),
  });
}

export function exportPaperResultsToExcel(
  exam: PaperExam,
  candidates: PaperCandidate[],
  results: PaperResult[]
) {
  const resultMap = new Map<string, PaperResult>();
  results.forEach((r) => resultMap.set(r.sbd, r));

  const seenSbds = new Set<string>();
  const rows: Record<string, any>[] = [];

  for (const cand of candidates) {
    seenSbds.add(cand.sbd);
    const res = resultMap.get(cand.sbd);
    rows.push({
      SBD: cand.sbd,
      HoTen: cand.fullName,
      MaHS: cand.studentCode || "",
      MaDe: res?.examCode || "",
      DiemTN: res ? Number((res.mcUnits / OMR_SCALE).toFixed(2)) : "",
      DiemDungSai: res ? Number((res.tfUnits / OMR_SCALE).toFixed(2)) : "",
      DiemTuLuan: res ? Number((res.essayUnits / OMR_SCALE).toFixed(2)) : "",
      TongDiem: res ? res.totalScore : "",
      TrangThai: res ? "Đã chấm" : "Chưa có phiếu",
    });
  }

  // Thí sinh có phiếu nhưng chưa có trong danh sách
  for (const res of results) {
    if (seenSbds.has(res.sbd)) continue;
    rows.push({
      SBD: res.sbd,
      HoTen: res.studentName || "(Chưa gán)",
      MaHS: "",
      MaDe: res.examCode,
      DiemTN: Number((res.mcUnits / OMR_SCALE).toFixed(2)),
      DiemDungSai: Number((res.tfUnits / OMR_SCALE).toFixed(2)),
      DiemTuLuan: Number((res.essayUnits / OMR_SCALE).toFixed(2)),
      TongDiem: res.totalScore,
      TrangThai: "Ngoài danh sách",
    });
  }

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "BangDiemOMR");
  const safeName = exam.title.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 40);
  XLSX.writeFile(wb, `BangDiem_${safeName || exam.id}.xlsx`);
}

// ===== INDEXEDDB OFFLINE UPLOAD QUEUE (FR-11) =====

export interface OfflineQueuedScan {
  id: string;
  examId: string;
  imageBase64: string;
  previewImageUrl: string;
  createdAt: number;
  lastError?: string;
}

const OFFLINE_DB_NAME = "lms_omr_offline_v1";
const OFFLINE_STORE = "scan_queue";

function openOmrQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OFFLINE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const dbInst = req.result;
      if (!dbInst.objectStoreNames.contains(OFFLINE_STORE)) {
        const store = dbInst.createObjectStore(OFFLINE_STORE, { keyPath: "id" });
        store.createIndex("examId", "examId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineScan(item: OfflineQueuedScan): Promise<void> {
  const dbInst = await openOmrQueueDb();
  return new Promise((resolve, reject) => {
    const tx = dbInst.transaction(OFFLINE_STORE, "readwrite");
    tx.objectStore(OFFLINE_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineScansByExam(examId: string): Promise<OfflineQueuedScan[]> {
  if (typeof indexedDB === "undefined") return [];
  const dbInst = await openOmrQueueDb();
  return new Promise((resolve, reject) => {
    const tx = dbInst.transaction(OFFLINE_STORE, "readonly");
    const index = tx.objectStore(OFFLINE_STORE).index("examId");
    const req = index.getAll(examId);
    req.onsuccess = () => resolve((req.result as OfflineQueuedScan[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function removeOfflineScan(id: string): Promise<void> {
  const dbInst = await openOmrQueueDb();
  return new Promise((resolve, reject) => {
    const tx = dbInst.transaction(OFFLINE_STORE, "readwrite");
    tx.objectStore(OFFLINE_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
