import React, { useEffect, useRef, useState } from "react";
import { auth } from "../../lib/firebase";
import { streamPdfPagesForOmr } from "../../lib/omrPdfImport";
import { processOmrSheetInBrowser } from "../../lib/omrProcessorBrowser";
import {
  enqueueOfflineScan,
  formatOmrUnits,
  getOfflineScansByExam,
  getOmrApiUrl,
  parseOmrApiJson,
  persistProcessedScanOnClient,
  removeOfflineScan,
  type OfflineQueuedScan,
} from "../../lib/omrDb";
import type { PaperAnswerKey, PaperExam } from "../../lib/types";
import {
  Camera,
  CheckCircle2,
  Flashlight,
  RefreshCw,
  Upload,
  WifiOff,
  AlertTriangle,
} from "lucide-react";

interface Props {
  exam: PaperExam;
  answerKeysMap: Record<string, PaperAnswerKey>;
  userId: string;
  onRefresh: () => Promise<void>;
  onOpenReview: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}

function resizeCanvasToDataUrl(
  source: HTMLCanvasElement,
  maxLongEdge: number,
  quality: number
): string {
  const sw = source.width;
  const sh = source.height;
  const scale = Math.min(1, maxLongEdge / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const out = document.createElement("canvas");
  out.width = dw;
  out.height = dh;
  const ctx = out.getContext("2d");
  if (!ctx) return source.toDataURL("image/jpeg", quality);
  ctx.drawImage(source, 0, 0, dw, dh);
  return out.toDataURL("image/jpeg", quality);
}

async function fileToResizedDataUrls(
  file: File
): Promise<{ uploadBase64: string; previewDataUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const fullCanvas = document.createElement("canvas");
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  fullCanvas.width = Math.max(1, Math.round(bitmap.width * scale));
  fullCanvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = fullCanvas.getContext("2d");
  if (!ctx) throw new Error("Không khởi tạo được canvas xử lý ảnh.");
  ctx.drawImage(bitmap, 0, 0, fullCanvas.width, fullCanvas.height);
  bitmap.close();

  const uploadBase64 = fullCanvas.toDataURL("image/jpeg", 0.88);
  const previewDataUrl = resizeCanvasToDataUrl(fullCanvas, 900, 0.65);
  return { uploadBase64, previewDataUrl };
}

function computeFrameQuality(video: HTMLVideoElement): {
  sharpness: number;
  brightness: number;
  isReady: boolean;
} {
  const w = 240;
  const h = 340;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx || video.videoWidth === 0) {
    return { sharpness: 0, brightness: 0, isReady: false };
  }
  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const gray = new Float32Array(w * h);
  let sumBright = 0;
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const g = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    gray[i] = g;
    sumBright += g;
  }
  const brightness = sumBright / (w * h);

  let sumLap = 0;
  let sumLapSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap =
        gray[idx - w] +
        gray[idx + w] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      sumLap += lap;
      sumLapSq += lap * lap;
      count++;
    }
  }
  const meanLap = sumLap / Math.max(1, count);
  const sharpness = sumLapSq / Math.max(1, count) - meanLap * meanLap;
  const isReady = sharpness >= 45 && brightness >= 55 && brightness <= 240;
  return { sharpness, brightness, isReady };
}

export function OmrScannerTab({
  exam,
  answerKeysMap,
  userId,
  onRefresh,
  onOpenReview,
  onToast,
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stableCountRef = useRef(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [autoCapture, setAutoCapture] = useState(false);
  const [qualityState, setQualityState] = useState<{
    sharpness: number;
    brightness: number;
    isReady: boolean;
  }>({ sharpness: 0, brightness: 0, isReady: false });

  const [processing, setProcessing] = useState(false);
  const [skipPagesWithoutQr, setSkipPagesWithoutQr] = useState(true);
  const [batchProgress, setBatchProgress] = useState<{
    fileName: string;
    current: number;
    total: number;
    saved: number;
    review: number;
    skipped: number;
    failed: number;
  } | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedScan[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    status?: "final" | "needs_review" | "queued";
    sbd?: string | null;
    examCode?: string | null;
    score?: string;
    flags?: string[];
    error?: string;
  } | null>(null);

  useEffect(() => {
    refreshQueue();
    const onOnline = () => {
      flushQueue();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      stopCamera();
    };
  }, [exam.id]);

  // Theo dõi độ nét ~2.5 lần/giây khi bật camera
  useEffect(() => {
    if (!cameraActive) return;
    const timer = window.setInterval(() => {
      if (!videoRef.current || processing) return;
      const q = computeFrameQuality(videoRef.current);
      setQualityState(q);
      if (autoCapture && q.isReady) {
        stableCountRef.current += 1;
        if (stableCountRef.current >= 3) {
          stableCountRef.current = 0;
          handleCaptureFromCamera();
        }
      } else {
        stableCountRef.current = 0;
      }
    }, 450);
    return () => window.clearInterval(timer);
  }, [cameraActive, autoCapture, processing]);

  async function refreshQueue() {
    const items = await getOfflineScansByExam(exam.id);
    setOfflineQueue(items);
  }

  async function startCamera() {
    setCameraError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const track = stream.getVideoTracks()[0];
      const caps: any = track?.getCapabilities?.() || {};
      setTorchSupported(Boolean(caps.torch));
      setCameraActive(true);
    } catch (err: any) {
      setCameraError(
        err?.message || "Không mở được camera. Hãy dùng nút Tải ảnh phiếu."
      );
      setCameraActive(false);
    }
  }

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await (track as any).applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      onToast("error", "Thiết bị không hỗ trợ bật đèn flash.");
    }
  }

  async function runOmrDetection(scanId: string, uploadBase64: string) {
    const remoteBase = (import.meta.env.VITE_OMR_API_BASE_URL || "").trim();
    if (!remoteBase) {
      return await processOmrSheetInBrowser({
        imageSource: uploadBase64,
        expectedExamId: exam.id,
        config: exam.config,
        answerKeysMap,
      });
    }

    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Vui lòng đăng nhập lại.");
    const res = await fetch(getOmrApiUrl("/api/omr/process-scan"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        examId: exam.id,
        scanId,
        uploadedBy: userId,
        imageBase64: uploadBase64,
        config: exam.config,
        answerKeys: answerKeysMap,
      }),
    });
    return await parseOmrApiJson(res);
  }

  async function submitImagePair(
    uploadBase64: string,
    previewDataUrl: string,
    options?: { isBatch?: boolean }
  ): Promise<"saved" | "review" | "queued" | "skipped_no_qr" | "error"> {
    if (exam.locked) {
      if (!options?.isBatch) onToast("error", "Đề thi đã chốt điểm. Không thể chấm thêm.");
      return "error";
    }

    const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (!options?.isBatch) setProcessing(true);
    try {
      const data = await runOmrDetection(scanId, uploadBase64);
      if (!data.ok || !data.reading || !data.grading) {
        const flags: string[] = data.flags || [];
        if (options?.isBatch && skipPagesWithoutQr && flags.includes("qr_missing")) {
          return "skipped_no_qr";
        }
        setLastResult({
          ok: false,
          flags,
          error: data.error || "Không nhận diện được phiếu OMR.",
        });
        if (!options?.isBatch) {
          onToast("error", data.error || "Phiếu lỗi: chụp lại rõ 4 góc vuông.");
        }
        return "error";
      }

      if (!navigator.onLine) {
        await enqueueOfflineScan({
          id: scanId,
          examId: exam.id,
          imageBase64: uploadBase64,
          previewImageUrl: previewDataUrl,
          createdAt: Date.now(),
        });
        if (!options?.isBatch) {
          await refreshQueue();
          onToast("success", "Mất mạng: đã chấm tạm và lưu vào hàng chờ Offline.");
        }
        setLastResult({
          ok: true,
          status: "queued",
          sbd: data.reading.sbd,
          examCode: data.reading.examCode,
          score: formatOmrUnits(data.grading.totalUnits || 0),
        });
        return "queued";
      }

      const persisted = await persistProcessedScanOnClient({
        exam,
        scanId,
        uploadedBy: userId,
        previewImageUrl: previewDataUrl,
        scanResponse: {
          flags: data.flags,
          confidence: data.confidence,
          reading: data.reading,
          qr: data.qr,
          grading: data.grading,
        },
      });

      if (!options?.isBatch) {
        await onRefresh();
      }
      setLastResult({
        ok: true,
        status: persisted.status,
        sbd: data.reading?.sbd,
        examCode: data.reading?.examCode,
        score: formatOmrUnits(data.grading?.totalUnits || 0),
        flags: persisted.flags,
      });
      return persisted.status === "final" ? "saved" : "review";
    } catch (err: any) {
      await enqueueOfflineScan({
        id: scanId,
        examId: exam.id,
        imageBase64: uploadBase64,
        previewImageUrl: previewDataUrl,
        createdAt: Date.now(),
        lastError: err?.message,
      });
      if (!options?.isBatch) {
        await refreshQueue();
      }
      setLastResult({
        ok: false,
        status: "queued",
        error: "Lỗi kết nối Firestore: đã xếp hàng chờ đồng bộ lại.",
      });
      return "queued";
    } finally {
      if (!options?.isBatch) setProcessing(false);
    }
  }

  async function handleCaptureFromCamera() {
    if (!videoRef.current || processing) return;
    const v = videoRef.current;
    if (v.videoWidth === 0 || v.videoHeight === 0) return;

    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2000 / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);

    const uploadBase64 = canvas.toDataURL("image/jpeg", 0.88);
    const previewDataUrl = resizeCanvasToDataUrl(canvas, 900, 0.65);
    await submitImagePair(uploadBase64, previewDataUrl);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    if (exam.locked) {
      onToast("error", "Đề thi đã chốt điểm. Không thể chấm thêm.");
      return;
    }

    const isSingleImage =
      files.length === 1 &&
      files[0].type !== "application/pdf" &&
      !files[0].name.toLowerCase().endsWith(".pdf");

    if (isSingleImage) {
      try {
        const { uploadBase64, previewDataUrl } = await fileToResizedDataUrls(files[0]);
        await submitImagePair(uploadBase64, previewDataUrl);
      } catch (err: any) {
        onToast("error", err?.message || `Không đọc được ảnh ${files[0].name}`);
      }
      return;
    }

    setProcessing(true);
    let saved = 0;
    let review = 0;
    let skipped = 0;
    let failed = 0;

    const recordOutcome = (res: "saved" | "review" | "queued" | "skipped_no_qr" | "error") => {
      if (res === "saved") saved++;
      else if (res === "review") review++;
      else if (res === "skipped_no_qr") skipped++;
      else if (res === "error") failed++;
    };

    try {
      for (const file of files) {
        const isPdf =
          file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
        if (isPdf) {
          try {
            await streamPdfPagesForOmr(file, async (page) => {
              setBatchProgress({
                fileName: file.name,
                current: page.pageNumber,
                total: page.totalPages,
                saved,
                review,
                skipped,
                failed,
              });
              const outcome = await submitImagePair(
                page.uploadBase64,
                page.previewDataUrl,
                { isBatch: true }
              );
              recordOutcome(outcome);
              setBatchProgress({
                fileName: file.name,
                current: page.pageNumber,
                total: page.totalPages,
                saved,
                review,
                skipped,
                failed,
              });
            });
          } catch (err: any) {
            failed++;
            onToast("error", err?.message || `Không đọc được tệp PDF ${file.name}`);
          }
        } else {
          try {
            setBatchProgress({
              fileName: file.name,
              current: saved + review + skipped + failed + 1,
              total: files.length,
              saved,
              review,
              skipped,
              failed,
            });
            const { uploadBase64, previewDataUrl } = await fileToResizedDataUrls(file);
            const outcome = await submitImagePair(uploadBase64, previewDataUrl, {
              isBatch: true,
            });
            recordOutcome(outcome);
          } catch {
            failed++;
          }
        }
      }

      await refreshQueue();
      await onRefresh();
      onToast(
        saved + review > 0 ? "success" : "error",
        `Xong lô quét: ${saved} đã lưu, ${review} chờ rà soát${skipped > 0 ? `, ${skipped} bỏ qua (mặt sau)` : ""}${failed > 0 ? `, ${failed} lỗi` : ""}.`
      );
    } finally {
      setProcessing(false);
    }
  }

  async function flushQueue() {
    const items = await getOfflineScansByExam(exam.id);
    if (items.length === 0 || !navigator.onLine) return;
    setSyncingQueue(true);
    let synced = 0;
    try {
      for (const item of items) {
        try {
          const data = await runOmrDetection(item.id, item.imageBase64);
          if (data.ok && data.reading && data.grading) {
            await persistProcessedScanOnClient({
              exam,
              scanId: item.id,
              uploadedBy: userId,
              previewImageUrl: item.previewImageUrl,
              scanResponse: {
                flags: data.flags,
                confidence: data.confidence,
                reading: data.reading,
                qr: data.qr,
                grading: data.grading,
              },
            });
            await removeOfflineScan(item.id);
            synced++;
          } else {
            await removeOfflineScan(item.id);
          }
        } catch {
          // Giữ lại trong queue
        }
      }
      await refreshQueue();
      if (synced > 0) {
        await onRefresh();
        onToast("success", `Đã đồng bộ ${synced} phiếu từ hàng chờ.`);
      }
    } finally {
      setSyncingQueue(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
      {/* Cột trái: Camera & Fallback upload */}
      <div className="lg:col-span-7 bg-white border border-slate-300 p-3 sm:p-4 space-y-3 rounded-none">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-300 pb-3">
          <h2 className="text-sm font-bold text-slate-900">Máy ảnh quét phiếu</h2>
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                disabled={exam.locked}
                className="h-9 px-3 bg-[#1D4ED8] disabled:bg-slate-400 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Mở camera sau
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="h-9 px-3 bg-slate-700 text-white text-xs font-medium inline-flex items-center justify-center rounded-none cursor-pointer"
              >
                Tắt camera
              </button>
            )}

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <div
                className={`relative overflow-hidden h-9 px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none ${
                  exam.locked || processing
                    ? "bg-slate-300 text-slate-600 pointer-events-none"
                    : "bg-slate-200 hover:bg-slate-300 text-slate-900 cursor-pointer"
                }`}
              >
                <Upload className="w-4 h-4 pointer-events-none shrink-0" />
                <span className="pointer-events-none">Chọn ảnh</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={exam.locked || processing}
                  onChange={handleFileSelect}
                  aria-label="Chọn ảnh phiếu làm bài"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>

              <div
                className={`relative overflow-hidden h-9 px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none ${
                  exam.locked || processing
                    ? "bg-slate-300 text-slate-600 pointer-events-none"
                    : "bg-slate-700 hover:bg-slate-800 text-white cursor-pointer"
                }`}
              >
                <Upload className="w-4 h-4 pointer-events-none shrink-0" />
                <span className="pointer-events-none">Tải tệp PDF</span>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  disabled={exam.locked || processing}
                  onChange={handleFileSelect}
                  aria-label="Tải tệp PDF phiếu làm bài"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 bg-slate-100 border border-slate-300 px-3 py-2 text-xs rounded-none">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-900">
            <input
              type="checkbox"
              checked={skipPagesWithoutQr}
              onChange={(e) => setSkipPagesWithoutQr(e.target.checked)}
              className="w-4 h-4 accent-[#1D4ED8] rounded-none"
            />
            <span>PDF scan 2 mặt: tự bỏ qua trang mặt sau không có mã QR</span>
          </label>
        </div>

        {batchProgress && (
          <div className="bg-white border border-slate-300 p-3 space-y-2 rounded-none">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 truncate">
                {batchProgress.fileName}
              </span>
              <span className="font-mono tabular-nums font-bold text-[#1D4ED8] shrink-0">
                {batchProgress.current} / {batchProgress.total}
              </span>
            </div>
            <div className="h-2.5 bg-slate-200 border border-slate-300 rounded-none">
              <div
                className="h-full bg-[#1D4ED8] transition-all"
                style={{
                  width: `${Math.round(
                    (batchProgress.current / Math.max(1, batchProgress.total)) * 100
                  )}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-mono tabular-nums">
              <span className="px-2 py-0.5 bg-[#DCFCE7] text-[#14532D]">
                Lưu: {batchProgress.saved}
              </span>
              <span className="px-2 py-0.5 bg-[#DBEAFE] text-[#1E3A8A]">
                Rà soát: {batchProgress.review}
              </span>
              <span className="px-2 py-0.5 bg-slate-200 text-slate-900">
                Bỏ qua: {batchProgress.skipped}
              </span>
              <span className="px-2 py-0.5 bg-[#FEE2E2] text-[#7F1D1D]">
                Lỗi: {batchProgress.failed}
              </span>
            </div>
          </div>
        )}

        {/* Khung video dọc A4 (210x297) — giới hạn chiều cao trên mobile để nút chụp luôn nằm trong tầm nhìn */}
        <div className="relative bg-slate-900 w-full max-w-[320px] sm:max-w-md max-h-[55vh] sm:max-h-[65vh] lg:max-h-none mx-auto aspect-[210/297] border border-slate-300 overflow-hidden rounded-none">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? "block" : "hidden"}`}
          />
          {!cameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white gap-2 p-4 text-center">
              <Camera className="w-10 h-10 text-slate-300" />
              <span className="text-xs text-slate-300">
                {cameraError || "Bấm Mở camera sau hoặc Chọn ảnh phiếu"}
              </span>
            </div>
          )}

          {/* Khung ngắm 4 góc định vị */}
          {cameraActive && (
            <div className="pointer-events-none absolute inset-4 border border-white/60">
              <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-[#15803D]" />
              <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-[#15803D]" />
              <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-[#15803D]" />
              <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-[#15803D]" />
              <div className="absolute top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 text-xs font-mono tabular-nums bg-slate-900/80 text-white">
                {qualityState.isReady ? "Đủ nét" : "Giữ thẳng & đủ sáng"}
              </div>
            </div>
          )}
        </div>

        {/* Điều khiển chụp */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoCapture((p) => !p)}
              disabled={!cameraActive}
              className={`h-9 px-3 text-xs font-medium border inline-flex items-center justify-center rounded-none cursor-pointer ${
                autoCapture
                  ? "bg-[#DCFCE7] border-green-700 text-[#14532D]"
                  : "bg-white border-slate-300 text-slate-900"
              }`}
            >
              Tự động: {autoCapture ? "BẬT" : "TẮT"}
            </button>

            {torchSupported && cameraActive && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`h-9 px-3 text-xs font-medium border inline-flex items-center justify-center gap-1 rounded-none cursor-pointer ${
                  torchOn
                    ? "bg-[#1D4ED8] border-blue-800 text-white"
                    : "bg-white border-slate-300 text-slate-900"
                }`}
              >
                <Flashlight className="w-3.5 h-3.5" />
                Đèn Flash
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleCaptureFromCamera}
            disabled={!cameraActive || processing || exam.locked}
            className="h-10 px-5 bg-[#15803D] disabled:bg-slate-400 text-white text-sm font-bold inline-flex items-center justify-center gap-2 rounded-none cursor-pointer w-full sm:w-auto"
          >
            <Camera className="w-4 h-4" />
            {processing ? "Đang chấm..." : "Chụp & Chấm"}
          </button>
        </div>
      </div>

      {/* Cột phải: Kết quả tức thời & Hàng chờ Offline */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-white border border-slate-300 p-4 space-y-3 rounded-none">
          <h2 className="text-sm font-bold text-slate-900 border-b border-slate-300 pb-2">
            Kết quả quét gần nhất
          </h2>

          {!lastResult ? (
            <div className="py-6 text-center text-xs text-slate-600">
              Chưa có lượt quét nào trong phiên này
            </div>
          ) : !lastResult.ok && lastResult.status !== "queued" ? (
            <div className="bg-[#FEE2E2] border border-red-700 p-3 space-y-1 text-xs text-[#7F1D1D] rounded-none">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Lỗi đọc phiếu
              </div>
              <p>{lastResult.error}</p>
            </div>
          ) : lastResult.status === "queued" ? (
            <div className="bg-slate-200 border border-slate-300 p-3 text-xs text-slate-900 flex items-center gap-2 rounded-none">
              <WifiOff className="w-4 h-4" />
              Đã lưu vào hàng chờ ngoại tuyến
            </div>
          ) : (
            <div
              className={`border p-3 space-y-2 rounded-none ${
                lastResult.status === "final"
                  ? "bg-[#DCFCE7] border-green-700 text-[#14532D]"
                  : "bg-[#DBEAFE] border-blue-800 text-[#1E3A8A]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  {lastResult.status === "final" ? "Đã lưu điểm" : "Chuyển rà soát"}
                </span>
                <span className="font-mono tabular-nums text-lg font-bold">
                  {lastResult.score} đ
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                <div>SBD: {lastResult.sbd || "Trống"}</div>
                <div>Mã đề: {lastResult.examCode || "Trống"}</div>
              </div>
              {lastResult.flags && lastResult.flags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  {lastResult.flags.map((f) => (
                    <span
                      key={f}
                      className="px-1.5 py-0.5 bg-white text-[#7F1D1D] font-mono text-xs border border-red-700"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              )}
              {lastResult.status === "needs_review" && (
                <button
                  type="button"
                  onClick={onOpenReview}
                  className="h-8 px-3 bg-[#1D4ED8] text-white text-xs font-medium rounded-none cursor-pointer"
                >
                  Mở hàng chờ rà soát
                </button>
              )}
            </div>
          )}
        </div>

        {/* Offline Queue */}
        <div className="bg-white border border-slate-300 p-4 space-y-3 rounded-none">
          <div className="flex items-center justify-between border-b border-slate-300 pb-2">
            <h2 className="text-sm font-bold text-slate-900 font-mono tabular-nums">
              Hàng chờ ngoại tuyến ({offlineQueue.length})
            </h2>
            <button
              type="button"
              onClick={flushQueue}
              disabled={syncingQueue || offlineQueue.length === 0}
              className="h-8 px-3 bg-slate-700 disabled:bg-slate-400 text-white text-xs font-medium inline-flex items-center gap-1 rounded-none cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? "animate-spin" : ""}`} />
              Đồng bộ
            </button>
          </div>
          {offlineQueue.length === 0 ? (
            <p className="text-xs text-slate-600">Không có ảnh đang chờ mạng</p>
          ) : (
            <ul className="divide-y divide-slate-300 text-xs font-mono">
              {offlineQueue.map((item) => (
                <li key={item.id} className="py-2 flex items-center justify-between">
                  <span>{item.id}</span>
                  <span className="text-slate-600">
                    {new Date(item.createdAt).toLocaleTimeString("vi-VN")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
