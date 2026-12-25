import React, { useMemo, useState } from "react";
import { auth } from "../../lib/firebase";
import { generatePaperSheetsPdfBrowser } from "../../lib/omrPdfBrowser";
import {
  deletePaperAnswerKey,
  deletePaperCandidate,
  downloadSampleAnswerKeyTemplate,
  formatOmrUnits,
  getOmrApiUrl,
  parseAnswerKeysFromExcel,
  parseOmrApiJson,
  savePaperAnswerKey,
  syncPaperCandidatesFromClass,
  updatePaperExamConfig,
  upsertPaperCandidate,
  validatePaperExamConfig,
} from "../../lib/omrDb";
import type {
  PaperAnswerKey,
  PaperCandidate,
  PaperExam,
  PaperExamConfig,
} from "../../lib/types";
import {
  Download,
  FileSpreadsheet,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";

interface Props {
  exam: PaperExam;
  candidates: PaperCandidate[];
  answerKeys: PaperAnswerKey[];
  onRefresh: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

export function OmrConfigTab({
  exam,
  candidates,
  answerKeys,
  onRefresh,
  onToast,
}: Props) {
  const [cfg, setCfg] = useState<PaperExamConfig>(exam.config);
  const [title, setTitle] = useState(exam.title);
  const [savingCfg, setSavingCfg] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [newSbd, setNewSbd] = useState("");
  const [newName, setNewName] = useState("");
  const [newCode, setNewCode] = useState("");

  // Đáp án
  const [editingCode, setEditingCode] = useState<string>(
    answerKeys[0]?.examCode || "101"
  );
  const [keyMc, setKeyMc] = useState<string[]>(() => {
    const existing = answerKeys[0]?.mc || [];
    return Array.from({ length: exam.config.mcCount }, (_, i) => existing[i] || "A");
  });
  const [keyTf, setKeyTf] = useState<("T" | "F")[][]>(() => {
    const existing = answerKeys[0]?.tf || [];
    return Array.from({ length: exam.config.tfCount }, (_, i) =>
      existing[i] ? [...existing[i]] : ["T", "T", "T", "T"]
    );
  });
  const [savingKey, setSavingKey] = useState(false);

  const cfgCheck = useMemo(() => validatePaperExamConfig(cfg), [cfg]);

  const handleSelectKey = (k: PaperAnswerKey) => {
    setEditingCode(k.examCode);
    setKeyMc(
      Array.from({ length: cfg.mcCount }, (_, i) => k.mc[i] || "A")
    );
    setKeyTf(
      Array.from({ length: cfg.tfCount }, (_, i) =>
        k.tf[i] ? [...k.tf[i]] : ["T", "T", "T", "T"]
      )
    );
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (exam.locked) {
      onToast("error", "Bảng điểm đã chốt. Hãy mở chốt trước khi sửa cấu hình.");
      return;
    }
    if (!cfgCheck.ok) {
      onToast("error", cfgCheck.error);
      return;
    }
    setSavingCfg(true);
    try {
      await updatePaperExamConfig(exam.id, { title: title.trim() || exam.title, config: cfg });
      await onRefresh();
      onToast("success", "Đã lưu cấu hình thang điểm 10.");
    } catch (err: any) {
      onToast("error", err?.message || "Không thể lưu cấu hình.");
    } finally {
      setSavingCfg(false);
    }
  };

  const handleSyncCandidates = async () => {
    setSyncing(true);
    setSyncFeedback(null);
    try {
      if (!exam.classId) {
        throw new Error("Bài kiểm tra chưa gắn với lớp học phần nào.");
      }
      const res = await syncPaperCandidatesFromClass(exam.id, exam.classId);
      await onRefresh();
      const msg =
        res.total === 0
          ? "Lớp này chưa có học sinh nào được duyệt (hoặc chưa thêm học sinh vào lớp)."
          : `Đã đồng bộ ${res.total} thí sinh (thêm mới ${res.added}).`;
      setSyncFeedback({ type: res.total === 0 ? "error" : "success", text: msg });
      onToast(res.total === 0 ? "error" : "success", msg);
    } catch (err: any) {
      const errMsg = err?.message || "Không thể đồng bộ danh sách lớp.";
      setSyncFeedback({ type: "error", text: errMsg });
      onToast("error", errMsg);
    } finally {
      setSyncing(false);
    }
  };

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onToast("error", "Nhập họ tên thí sinh.");
      return;
    }
    const nextNum = candidates.length + 1;
    const sbd = (newSbd.trim() || String(nextNum)).padStart(6, "0").slice(-6);
    try {
      await upsertPaperCandidate(exam.id, {
        sbd,
        fullName: newName.trim(),
        studentCode: newCode.trim(),
      });
      setNewSbd("");
      setNewName("");
      setNewCode("");
      await onRefresh();
      onToast("success", `Đã lưu thí sinh SBD ${sbd}.`);
    } catch (err: any) {
      onToast("error", err?.message || "Lỗi thêm thí sinh.");
    }
  };

  const handleDownloadPdf = async (blankSheet = false) => {
    setGeneratingPdf(true);
    try {
      const listForPdf = blankSheet
        ? []
        : candidates.length > 0
          ? candidates
          : [{ sbd: "", fullName: "" }];
      const filename = blankSheet
        ? "Phieu_TNTL_A4_V1.pdf"
        : `Phieu_OMR_${exam.id.slice(0, 8)}.pdf`;

      const remoteBase = (import.meta.env.VITE_OMR_API_BASE_URL || "").trim();
      if (!remoteBase) {
        // Chạy trực tiếp trên trình duyệt — hoạt động trên Vercel & Firebase miễn phí không cần server
        const sheetCount = await generatePaperSheetsPdfBrowser(
          blankSheet ? { ...exam, blankSheet: true } : exam,
          listForPdf,
          filename
        );
        onToast(
          "success",
          blankSheet
            ? "Đã xuất phiếu mẫu trống TNTL-A4-V1."
            : `Đã xuất PDF (${sheetCount} phiếu).`
        );
        return;
      }

      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("Vui lòng đăng nhập lại.");
      const res = await fetch(getOmrApiUrl("/api/omr/generate-pdf"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          exam: blankSheet ? { ...exam, blankSheet: true } : exam,
          candidates: listForPdf,
        }),
      });
      const data = await parseOmrApiJson(res);
      if (!res.ok || !data.success || !data.pdfBase64) {
        throw new Error(data.error || "Không tạo được PDF phiếu OMR.");
      }

      const bin = atob(data.pdfBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onToast(
        "success",
        blankSheet
          ? "Đã xuất phiếu mẫu trống TNTL-A4-V1."
          : `Đã xuất PDF (${listForPdf.length} phiếu).`
      );
    } catch (err: any) {
      onToast("error", err?.message || "Lỗi xuất PDF phiếu.");
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleSaveKey = async () => {
    if (exam.locked) {
      onToast("error", "Đề thi đã chốt điểm.");
      return;
    }
    setSavingKey(true);
    try {
      await savePaperAnswerKey(exam.id, {
        examCode: editingCode,
        mc: keyMc.slice(0, cfg.mcCount),
        tf: keyTf.slice(0, cfg.tfCount),
      });
      await onRefresh();
      onToast("success", `Đã lưu đáp án mã đề ${editingCode.padStart(3, "0").slice(-3)}.`);
    } catch (err: any) {
      onToast("error", err?.message || "Không thể lưu đáp án.");
    } finally {
      setSavingKey(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (exam.locked) {
      onToast("error", "Đề thi đã chốt điểm.");
      return;
    }
    try {
      const parsed = await parseAnswerKeysFromExcel(file, cfg.mcCount, cfg.tfCount);
      for (const item of parsed) {
        await savePaperAnswerKey(exam.id, item);
      }
      await onRefresh();
      handleSelectKey(parsed[0]);
      onToast("success", `Đã nhập ${parsed.length} mã đề từ Excel.`);
    } catch (err: any) {
      onToast("error", err?.message || "Lỗi đọc tệp đáp án Excel.");
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Cấu hình thang điểm 10 */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-white border border-slate-300 p-4 space-y-4 rounded-none"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-300 pb-3">
          <h2 className="text-sm font-bold text-slate-900">Cấu trúc đề & Thang điểm</h2>
          <div
            className={`px-3 py-1 border text-xs font-mono tabular-nums font-bold rounded-none ${
              cfgCheck.ok
                ? "bg-[#DCFCE7] border-green-700 text-[#14532D]"
                : "bg-[#FEE2E2] border-red-700 text-[#7F1D1D]"
            }`}
          >
            Tổng tối đa: {formatOmrUnits(cfgCheck.totalUnits)} / 10
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Tên bài kiểm tra
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={exam.locked}
              className="w-full h-9 px-3 border border-slate-300 bg-white text-sm rounded-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Số câu TN (0–40)
            </label>
            <input
              type="number"
              min={0}
              max={40}
              value={cfg.mcCount}
              disabled={exam.locked}
              onChange={(e) =>
                setCfg((p) => ({ ...p, mcCount: Number(e.target.value) || 0 }))
              }
              className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Điểm mỗi câu TN
            </label>
            <input
              type="number"
              step="0.05"
              min={0}
              value={cfg.mcPoint}
              disabled={exam.locked}
              onChange={(e) =>
                setCfg((p) => ({ ...p, mcPoint: Number(e.target.value) || 0 }))
              }
              className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Số câu Đ/S (0–8)
            </label>
            <input
              type="number"
              min={0}
              max={8}
              value={cfg.tfCount}
              disabled={exam.locked}
              onChange={(e) =>
                setCfg((p) => ({ ...p, tfCount: Number(e.target.value) || 0 }))
              }
              className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Điểm tối đa Đ/S
            </label>
            <input
              type="number"
              step="0.25"
              min={0}
              value={cfg.tfPoint}
              disabled={exam.locked}
              onChange={(e) =>
                setCfg((p) => ({ ...p, tfPoint: Number(e.target.value) || 0 }))
              }
              className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Điểm Tự luận tối đa
            </label>
            <input
              type="number"
              step="0.25"
              min={0}
              max={10}
              value={cfg.essayMax}
              disabled={exam.locked}
              onChange={(e) =>
                setCfg((p) => ({ ...p, essayMax: Number(e.target.value) || 0 }))
              }
              className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Bước điểm Tự luận
            </label>
            <select
              value={cfg.essayStep}
              disabled={exam.locked}
              onChange={(e) =>
                setCfg((p) => ({ ...p, essayStep: Number(e.target.value) }))
              }
              className="w-full h-9 px-3 border border-slate-300 bg-white font-mono text-sm rounded-none"
            >
              <option value={0.25}>0.25</option>
              <option value={0.5}>0.50</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingCfg || !cfgCheck.ok || exam.locked}
            className="h-9 px-4 bg-[#1D4ED8] disabled:bg-slate-400 text-white text-sm font-medium inline-flex items-center gap-1.5 rounded-none cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingCfg ? "Đang lưu..." : "Lưu cấu hình"}
          </button>
        </div>
      </form>

      {/* 2. Danh sách thí sinh & In PDF Phiếu A4 */}
      <div className="bg-white border border-slate-300 p-3 sm:p-4 space-y-4 rounded-none">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 border-b border-slate-300 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Danh sách thí sinh ({candidates.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncCandidates}
              disabled={syncing}
              className="h-9 px-3 bg-slate-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              Đồng bộ từ lớp
            </button>
            <button
              type="button"
              onClick={() => handleDownloadPdf(true)}
              disabled={generatingPdf}
              className="h-9 px-3 bg-slate-200 text-slate-900 text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              In phiếu trống (TNTL-A4-V1)
            </button>
            <button
              type="button"
              onClick={() => handleDownloadPdf(false)}
              disabled={generatingPdf}
              className="h-9 px-3 bg-[#15803D] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {generatingPdf ? "Đang xuất PDF..." : "Xuất PDF theo SBD"}
            </button>
          </div>
        </div>

        <form onSubmit={handleAddCandidate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <input
            type="text"
            value={newSbd}
            onChange={(e) => setNewSbd(e.target.value)}
            placeholder="SBD 6 số (tự động nếu trống)"
            className="h-9 px-3 border border-slate-300 bg-white font-mono text-xs rounded-none"
          />
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Họ và tên thí sinh"
            className="h-9 px-3 border border-slate-300 bg-white text-xs rounded-none"
          />
          <input
            type="text"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="Mã HS (tùy chọn)"
            className="h-9 px-3 border border-slate-300 bg-white font-mono text-xs rounded-none"
          />
          <button
            type="submit"
            className="h-9 px-3 bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center justify-center gap-1 rounded-none cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm thí sinh
          </button>
        </form>

        {syncFeedback && (
          <div
            className={`px-3 py-2 border text-xs font-medium rounded-none ${
              syncFeedback.type === "success"
                ? "bg-[#DCFCE7] border-green-700 text-[#14532D]"
                : "bg-[#FEE2E2] border-red-700 text-[#7F1D1D]"
            }`}
          >
            {syncFeedback.text}
          </div>
        )}

        <div className="overflow-x-auto max-h-64 border border-slate-300 rounded-none">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-200 border-b border-slate-300 sticky top-0">
              <tr>
                <th className="py-2 px-3 font-semibold text-slate-900">SBD</th>
                <th className="py-2 px-3 font-semibold text-slate-900">Họ và tên</th>
                <th className="py-2 px-3 font-semibold text-slate-900">Mã HS</th>
                <th className="py-2 px-3 font-semibold text-slate-900 text-right">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {candidates.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 px-3 text-center text-slate-600">
                    Chưa có thí sinh
                  </td>
                </tr>
              ) : (
                candidates.map((c) => (
                  <tr key={c.sbd} className="hover:bg-slate-100">
                    <td className="py-2 px-3 font-mono tabular-nums font-bold text-slate-900">
                      {c.sbd}
                    </td>
                    <td className="py-2 px-3 text-slate-900">{c.fullName}</td>
                    <td className="py-2 px-3 font-mono text-slate-600">
                      {c.studentCode || "—"}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePaperCandidate(exam.id, c.sbd);
                          await onRefresh();
                        }}
                        className="p-1 text-[#DC2626] hover:bg-[#FEE2E2] rounded-none cursor-pointer"
                        aria-label={`Xóa ${c.sbd}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Đáp án theo Mã đề */}
      <div className="bg-white border border-slate-300 p-3 sm:p-4 space-y-4 rounded-none">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-300 pb-3">
          <h2 className="text-sm font-bold text-slate-900">
            Đáp án theo mã đề ({answerKeys.length})
          </h2>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadSampleAnswerKeyTemplate(cfg.mcCount, cfg.tfCount)}
              className="h-9 px-3 bg-slate-200 text-slate-900 text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Tải mẫu Excel
            </button>
            <div
              className={`relative overflow-hidden h-9 px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none ${
                exam.locked
                  ? "bg-slate-300 text-slate-600 pointer-events-none"
                  : "bg-slate-700 text-white cursor-pointer"
              }`}
            >
              <Upload className="w-3.5 h-3.5 pointer-events-none shrink-0" />
              <span className="pointer-events-none">Nhập Excel</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={exam.locked}
                onChange={handleExcelUpload}
                aria-label="Nhập file đáp án Excel"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Thanh chọn mã đề */}
        <div className="flex flex-wrap items-center gap-2">
          {answerKeys.map((k) => (
            <div key={k.examCode} className="inline-flex items-center border border-slate-300">
              <button
                type="button"
                onClick={() => handleSelectKey(k)}
                className={`h-8 px-3 font-mono text-xs font-bold rounded-none cursor-pointer ${
                  editingCode === k.examCode
                    ? "bg-[#1D4ED8] text-white"
                    : "bg-white text-slate-900 hover:bg-slate-100"
                }`}
              >
                Mã {k.examCode}
              </button>
              {!exam.locked && (
                <button
                  type="button"
                  onClick={async () => {
                    await deletePaperAnswerKey(exam.id, k.examCode);
                    await onRefresh();
                  }}
                  aria-label={`Xóa mã đề ${k.examCode}`}
                  className="h-8 px-2 bg-slate-100 text-[#DC2626] hover:bg-[#FEE2E2] border-l border-slate-300 rounded-none cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-slate-300 pt-3">
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              Mã đề (3 chữ số)
            </label>
            <input
              type="text"
              maxLength={3}
              value={editingCode}
              onChange={(e) => setEditingCode(e.target.value.replace(/\D/g, "").slice(0, 3))}
              placeholder="101"
              className="w-28 h-9 px-3 border border-slate-300 bg-white font-mono font-bold text-sm rounded-none"
            />
          </div>
          <button
            type="button"
            onClick={handleSaveKey}
            disabled={savingKey || exam.locked}
            className="h-9 px-4 bg-[#15803D] disabled:bg-slate-400 text-white text-xs font-medium inline-flex items-center gap-1.5 rounded-none cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {savingKey ? "Đang lưu..." : `Lưu đáp án mã ${editingCode || "---"}`}
          </button>
        </div>

        {/* Lưới đáp án TN */}
        {cfg.mcCount > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Phần I: Nhiều lựa chọn ({cfg.mcCount} câu)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
              {Array.from({ length: cfg.mcCount }, (_, idx) => {
                const val = keyMc[idx] || "A";
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between border border-slate-300 px-2.5 py-2 sm:py-1.5 bg-slate-100 rounded-none"
                  >
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-900">
                      C{idx + 1}
                    </span>
                    <div className="flex gap-1.5 sm:gap-1">
                      {["A", "B", "C", "D"].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setKeyMc((prev) => {
                              const next = [...prev];
                              next[idx] = opt;
                              return next;
                            })
                          }
                          className={`w-8 h-8 sm:w-6 sm:h-6 text-xs font-mono font-bold rounded-none cursor-pointer ${
                            val === opt
                              ? "bg-[#1D4ED8] text-white"
                              : "bg-white border border-slate-300 text-slate-900"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Lưới đáp án Đ/S */}
        {cfg.tfCount > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-2">
              Phần II: Đúng / Sai ({cfg.tfCount} câu)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Array.from({ length: cfg.tfCount }, (_, qIdx) => {
                const sub = keyTf[qIdx] || ["T", "T", "T", "T"];
                const subLabels = ["a", "b", "c", "d"];
                return (
                  <div
                    key={qIdx}
                    className="border border-slate-300 p-2.5 bg-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-none"
                  >
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-900">
                      Câu {qIdx + 1}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {subLabels.map((lbl, sIdx) => {
                        const curr = sub[sIdx] || "T";
                        return (
                          <div key={lbl} className="inline-flex items-center gap-1">
                            <span className="text-xs font-mono text-slate-600">{lbl})</span>
                            <button
                              type="button"
                              onClick={() =>
                                setKeyTf((prev) => {
                                  const next = prev.map((row) => [...row]);
                                  while (next.length <= qIdx) {
                                    next.push(["T", "T", "T", "T"]);
                                  }
                                  next[qIdx][sIdx] = curr === "T" ? "F" : "T";
                                  return next;
                                })
                              }
                              className={`w-8 h-7 sm:w-7 sm:h-6 text-xs font-mono font-bold rounded-none cursor-pointer ${
                                curr === "T"
                                  ? "bg-[#15803D] text-white"
                                  : "bg-[#DC2626] text-white"
                              }`}
                            >
                              {curr === "T" ? "Đ" : "S"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
