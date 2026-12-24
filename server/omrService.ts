import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { findServiceAccountKey, getFirebaseAdminApp } from "./adminAuthService.ts";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function resolveOmrPaths(): { pythonExe: string; cliPath: string } {
  const cwd = process.cwd();
  const candidatesRoot = [
    path.resolve(cwd, "omr"),
    path.resolve(cwd, "..", "omr"),
    path.resolve("d:\\LMS\\omr"),
  ];

  let omrDir = candidatesRoot.find((dir) => fs.existsSync(path.join(dir, "cli.py")));
  if (!omrDir) {
    omrDir = path.resolve(cwd, "..", "omr");
  }

  const cliPath = path.join(omrDir, "cli.py");
  const venvCandidates = [
    path.join(omrDir, ".venv", "Scripts", "python.exe"),
    path.join(omrDir, ".venv", "bin", "python"),
  ];

  const foundVenv = venvCandidates.find((exe) => fs.existsSync(exe));
  const pythonExe = foundVenv || (process.platform === "win32" ? "python" : "python3");

  return { pythonExe, cliPath };
}

export async function runOmrCli<T = any>(command: string, payload: unknown): Promise<T> {
  const { pythonExe, cliPath } = resolveOmrPaths();
  if (!fs.existsSync(cliPath)) {
    throw new Error(`Không tìm thấy OMR CLI tại ${cliPath}`);
  }

  return new Promise((resolve, reject) => {
    const child = spawn(pythonExe, [cliPath, command], {
      cwd: path.dirname(cliPath),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));

    child.on("error", (err) => {
      reject(new Error(`Không thể khởi chạy Python OMR engine: ${err.message}`));
    });

    child.on("close", (code) => {
      const stdoutText = Buffer.concat(stdoutChunks).toString("utf-8").trim();
      const stderrText = Buffer.concat(stderrChunks).toString("utf-8").trim();

      if (!stdoutText) {
        reject(
          new Error(
            stderrText || `OMR Python CLI thoát với mã ${code} mà không có dữ liệu trả về.`
          )
        );
        return;
      }

      try {
        const parsed = JSON.parse(stdoutText);
        if (code !== 0 && parsed && typeof parsed === "object" && parsed.error) {
          reject(new Error(String(parsed.error)));
          return;
        }
        resolve(parsed as T);
      } catch {
        reject(
          new Error(
            `OMR CLI trả về JSON không hợp lệ (exit=${code}): ${stdoutText.slice(0, 300)} ${stderrText.slice(0, 200)}`
          )
        );
      }
    });

    child.stdin.write(JSON.stringify(payload ?? {}));
    child.stdin.end();
  });
}

export function hasFirebaseAdminCredentials(): boolean {
  if (
    process.env.K_SERVICE ||
    process.env.FIREBASE_CONFIG ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.GCLOUD_PROJECT
  ) {
    return true;
  }
  return findServiceAccountKey().exists;
}

export async function validateOmrConfig(config: Record<string, any>) {
  return runOmrCli<{ ok: boolean; error?: string; totalUnits?: number }>("validate-config", {
    config,
  });
}

export async function generateOmrPdf(exam: Record<string, any>, candidates: any[]) {
  return runOmrCli<{ ok: boolean; pdfBase64: string; size: number }>("generate-pdf", {
    exam,
    candidates,
  });
}

export interface ProcessOmrScanInput {
  examId: string;
  imageBase64: string;
  config?: Record<string, any>;
  answerKeys?: Record<string, any>;
  scanId?: string;
  uploadedBy?: string;
  persistIfAdmin?: boolean;
}

export async function processOmrScan(input: ProcessOmrScanInput) {
  let config = input.config;
  let answerKeys = input.answerKeys;

  const canUseAdmin = hasFirebaseAdminCredentials();
  if (canUseAdmin && (!config || !answerKeys)) {
    const app = getFirebaseAdminApp();
    const db = getFirestore(app);
    const examSnap = await db.collection("paperExams").doc(input.examId).get();
    if (!examSnap.exists) {
      throw new Error(`Không tìm thấy đề thi giấy ${input.examId}.`);
    }
    const examData = examSnap.data() || {};
    if (!config) {
      config = examData.config;
    }
    if (!answerKeys) {
      const keysSnap = await db
        .collection("paperExams")
        .doc(input.examId)
        .collection("answerKeys")
        .get();
      const loadedKeys: Record<string, any> = {};
      keysSnap.forEach((docSnap) => {
        loadedKeys[docSnap.id] = docSnap.data();
      });
      answerKeys = loadedKeys;
    }
  }

  const cliResult = await runOmrCli<{
    ok: boolean;
    error?: string;
    flags: string[];
    confidence: number;
    reading?: any;
    qr?: any;
    grading?: any;
  }>("scan", {
    imageBase64: input.imageBase64,
    examId: input.examId,
    config,
    answerKeys: answerKeys || {},
  });

  if (!cliResult.ok) {
    return {
      ...cliResult,
      persistedByServer: false,
    };
  }

  // Nếu có Firebase Admin SDK (Production / Service Account), có thể kiểm tra trùng & ghi scan/result trực tiếp
  if (canUseAdmin && input.persistIfAdmin && input.scanId) {
    const app = getFirebaseAdminApp();
    const db = getFirestore(app);
    const examRef = db.collection("paperExams").doc(input.examId);
    const reading = cliResult.reading || {};
    const grading = cliResult.grading || {};
    const sbd = String(reading.sbd || "");
    const flags = new Set<string>(cliResult.flags || []);

    let duplicateInfo: { existingScore?: number; existingScanId?: string } | undefined;
    if (sbd) {
      const existingResultSnap = await examRef.collection("results").doc(sbd).get();
      if (existingResultSnap.exists) {
        const existingData = existingResultSnap.data() || {};
        if (existingData.status === "final" || existingData.totalScoreUnits !== undefined) {
          flags.add("score_exists");
          duplicateInfo = {
            existingScore: existingData.totalScore,
            existingScanId: existingData.scanId,
          };
        }
      }
    }

    const finalFlags = Array.from(flags);
    const needsReview =
      finalFlags.length > 0 || !grading.canAutoSave || !sbd;

    const serializedTf = (reading.tf || []).map((row: any[]) => ({
      a: row?.[0] ?? null,
      b: row?.[1] ?? null,
      c: row?.[2] ?? null,
      d: row?.[3] ?? null,
    }));

    await examRef
      .collection("scans")
      .doc(input.scanId)
      .set({
        examId: input.examId,
        uploadedBy: input.uploadedBy || "",
        uploadedAt: FieldValue.serverTimestamp(),
        reading: {
          ...reading,
          tf: serializedTf,
        },
        qr: cliResult.qr || {},
        confidence: cliResult.confidence,
        flags: finalFlags,
        grading: {
          ...grading,
          flags: finalFlags,
          canAutoSave: !needsReview,
        },
        status: needsReview ? "needs_review" : "final",
        duplicateInfo: duplicateInfo || null,
      });

    if (!needsReview && sbd) {
      const candSnap = await examRef.collection("candidates").doc(sbd).get();
      const candData = candSnap.exists ? candSnap.data() : undefined;
      await examRef
        .collection("results")
        .doc(sbd)
        .set({
          sbd,
          studentId: candData?.studentId || null,
          studentName: candData?.fullName || null,
          examCode: reading.examCode,
          mcUnits: grading.mcUnits,
          tfUnits: grading.tfUnits,
          essayUnits: grading.essayUnits ?? 0,
          totalUnits: grading.totalUnits,
          totalScore: Number((Number(grading.totalUnits || 0) / 100000).toFixed(2)),
          scanId: input.scanId,
          status: "final",
          gradedAt: FieldValue.serverTimestamp(),
          gradedBy: "omr-server",
          answersMc: reading.mc || [],
          answersTf: serializedTf,
          essayScoreRaw: reading.essay ?? null,
        });
    }

    return {
      ...cliResult,
      flags: finalFlags,
      duplicateInfo,
      persistedByServer: true,
    };
  }

  return {
    ...cliResult,
    persistedByServer: false,
  };
}
