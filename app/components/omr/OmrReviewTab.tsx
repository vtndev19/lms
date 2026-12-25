import React, { useEffect, useMemo, useState } from "react";
import {
  confirmScanReview,
  evaluatePaperReading,
  formatOmrUnits,
} from "../../lib/omrDb";
import type {
  PaperAnswerKey,
  PaperExam,
  PaperReading,
  PaperResult,
  PaperScan,
  PaperTfSubChoice,
} from "../../lib/types";
import { AlertTriangle, Check, CheckSquare, Square, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";

interface Props {
  exam: PaperExam;
  scans: PaperScan[];
  results: PaperResult[];
  answerKeysMap: Record<string, PaperAnswerKey>;
  actorId: string;
  actorName: string;
  onRefresh: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

export function OmrReviewTab({
  exam,
  scans,
  results,
  answerKeysMap,
  actorId,
  actorName,
  onRefresh,
  onToast,
}: Props) {
  const reviewQueue = useMemo(
    () => scans.filter((s) => s.status === "needs_review"),
    [scans]
  );

  const [selectedId, setSelectedId] = useState<string>(reviewQueue[0]?.id || "");
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [editedReading, setEditedReading] = useState<PaperReading | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    scope: "single" | "batch";
    action: "overwrite" | "reject";
    count: number;
  } | null>(null);
  const [confirmReason, setConfirmReason] = useState("");
  const [zoomed, setZoomed] = useState(false);

  const selectedScan = useMemo(
    () => reviewQueue.find((s) => s.id === selectedId) || reviewQueue[0] || null,
    [reviewQueue, selectedId]
  );

  useEffect(() => {
    const validIds = new Set(reviewQueue.map((s) => s.id));
    setCheckedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [reviewQueue]);

  const allChecked = reviewQueue.length > 0 && checkedIds.size === reviewQueue.length;

  const toggleAllChecked = () => {
    if (allChecked) {
      setCheckedIds(new Set());
    } else {
      setCheckedIds(new Set(reviewQueue.map((s) => s.id)));
    }
  };

  const toggleOneChecked = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    if (selectedScan) {
      setSelectedId(selectedScan.id);
      setEditedReading({
        sbd: selectedScan.reading?.sbd || "",
        examCode: selectedScan.reading?.examCode || "",
        mc: [...(selectedScan.reading?.mc || [])],
        tf: (selectedScan.reading?.tf || []).map((row) => [...row]),
        essay: selectedScan.reading?.essay ?? "",
      });
      setReason("");
    } else {
      setEditedReading(null);
    }
  }, [selectedScan?.id]);

  const resultMap = useMemo(() => {
    const m = new Map<string, PaperResult>();
    results.forEach((r) => m.set(r.sbd, r));
    return m;
  }, [results]);

  const cleanSbd = (editedReading?.sbd || "").trim().padStart(6, "0").slice(-6);
  const existingDuplicate = cleanSbd.length === 6 ? resultMap.get(cleanSbd) : undefined;

  const liveGrading = useMemo(() => {
    if (!editedReading) return null;
    const code = (editedReading.examCode || "").trim().padStart(3, "0").slice(-3);
    const key = answerKeysMap[code];
    return evaluatePaperReading(exam.config, key, editedReading, []);
  }, [editedReading, answerKeysMap, exam.config]);

  const handleAction = async (
    action: "save" | "overwrite" | "reject",
    overrideReason?: string
  ) => {
    if (!selectedScan || !editedReading) return;
    setSubmitting(true);
    try {
      await confirmScanReview({
        exam,
        scan: selectedScan,
        editedReading,
        answerKeysMap,
        action,
        actorId,
        actorName,
        reason: (overrideReason ?? reason).trim() || undefined,
      });
      await onRefresh();
      onToast(
        "success",
        action === "reject" ? "Đã loại phiếu khỏi hàng chờ." : `Đã lưu điểm SBD ${cleanSbd}.`
      );
    } catch (err: any) {
      onToast("error", err?.message || "Không thể xử lý rà soát.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchConfirm = async () => {
    if (!confirmModal) return;
    const { scope, action } = confirmModal;
    const usedReason = confirmReason.trim();

    if (scope === "single") {
      setConfirmModal(null);
      await handleAction(action, usedReason);
      return;
    }

    const targets = reviewQueue.filter((s) => checkedIds.has(s.id));
    if (targets.length === 0) {
      setConfirmModal(null);
      return;
    }

    setConfirmModal(null);
    setSubmitting(true);
    setBatchProgress({ done: 0, total: targets.length });

    let okCount = 0;
    let failCount = 0;
    let firstErr = "";
    const failedIds = new Set<string>();

    try {
      for (let i = 0; i < targets.length; i++) {
        const scan = targets[i];
        const readingToUse =
          selectedScan?.id === scan.id && editedReading ? editedReading : scan.reading;
        try {
          await confirmScanReview({
            exam,
            scan,
            editedReading: readingToUse,
            answerKeysMap,
            action,
            actorId,
            actorName,
            reason:
              usedReason ||
              (action === "reject"
                ? "Từ chối hàng loạt sau rà soát"
                : "Ghi đè điểm cũ hàng loạt sau rà soát"),
          });
          okCount++;
        } catch (err: any) {
          failCount++;
          failedIds.add(scan.id);
          if (!firstErr) firstErr = err?.message || "Lỗi dữ liệu phiếu.";
        }
        setBatchProgress({ done: i + 1, total: targets.length });
      }

      setCheckedIds(failedIds);
      await onRefresh();
      if (failCount === 0) {
        onToast(
          "success",
          action === "reject"
            ? `Đã từ chối ${okCount} phiếu đã chọn.`
            : `Đã ghi đè / lưu điểm ${okCount} phiếu đã chọn.`
        );
      } else {
        onToast(
          okCount > 0 ? "success" : "error",
          `Hoàn tất: ${okCount} thành công, ${failCount} thất bại (${firstErr}).`
        );
      }
    } finally {
      setSubmitting(false);
      setBatchProgress(null);
    }
  };

  const openConfirmModal = (scope: "single" | "batch", action: "overwrite" | "reject") => {
    const count = scope === "single" ? 1 : checkedIds.size;
    if (count === 0) return;
    setConfirmReason(scope === "single" ? reason : "");
    setConfirmModal({ scope, action, count });
  };

  if (reviewQueue.length === 0) {
    return (
      <div className="bg-white border border-slate-300 p-8 text-center text-sm text-slate-600 rounded-none">
        Không có phiếu nào cần rà soát
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Thanh thao tác hàng loạt */}
      <div className="bg-white border border-slate-300 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-none">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={toggleAllChecked}
            disabled={submitting}
            className="h-9 px-3 bg-slate-200 hover:bg-slate-300 text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 rounded-none cursor-pointer"
          >
            {allChecked ? (
              <CheckSquare className="w-4 h-4 text-[#1D4ED8]" />
            ) : (
              <Square className="w-4 h-4 text-slate-600" />
            )}
            {allChecked ? "Bỏ chọn toàn bộ" : "Chọn toàn bộ"}
          </button>
          <span className="font-mono tabular-nums text-xs text-slate-900">
            Đã chọn: <strong>{checkedIds.size}</strong> / {reviewQueue.length}
          </span>
          {batchProgress && (
            <span className="font-mono tabular-nums text-xs font-bold text-[#1D4ED8]">
              Đang xử lý {batchProgress.done}/{batchProgress.total}...
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openConfirmModal("batch", "overwrite")}
            disabled={checkedIds.size === 0 || submitting || exam.locked}
            className="h-9 px-3 bg-[#1D4ED8] disabled:bg-slate-400 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Ghi đè điểm cũ ({checkedIds.size})
          </button>
          <button
            type="button"
            onClick={() => openConfirmModal("batch", "reject")}
            disabled={checkedIds.size === 0 || submitting || exam.locked}
            className="h-9 px-3 bg-[#DC2626] disabled:bg-slate-400 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Từ chối đã chọn ({checkedIds.size})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Danh sách hàng chờ */}
        <div className="lg:col-span-3 bg-white border border-slate-300 rounded-none overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-200 border-b border-slate-300 flex items-center justify-between text-xs font-bold text-slate-900">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allChecked}
                onChange={toggleAllChecked}
                disabled={submitting}
                className="w-4 h-4 accent-[#1D4ED8] rounded-none"
              />
              <span>Chờ rà soát ({reviewQueue.length})</span>
            </label>
          </div>
          <div className="divide-y divide-slate-300 max-h-56 lg:max-h-[600px] overflow-y-auto">
            {reviewQueue.map((item) => {
              const active = selectedScan?.id === item.id;
              const checked = checkedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className={`flex items-start gap-2.5 p-3 rounded-none ${
                    active ? "bg-[#DBEAFE]" : "bg-white hover:bg-slate-100"
                  }`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Chọn phiếu ${item.reading?.sbd || item.id}`}
                    checked={checked}
                    disabled={submitting}
                    onChange={() => toggleOneChecked(item.id)}
                    className="mt-0.5 w-4 h-4 shrink-0 accent-[#1D4ED8] rounded-none cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-mono text-xs font-bold text-slate-900">
                      <span>SBD: {item.reading?.sbd || "Trống"}</span>
                      <span>Mã {item.reading?.examCode || "---"}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(item.flags || []).slice(0, 3).map((f) => (
                        <span
                          key={f}
                          className="px-1.5 py-0.5 bg-[#FEE2E2] text-[#7F1D1D] font-mono text-xs"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

      {/* Đối chiếu song song ảnh phiếu + dữ liệu đọc */}
      {selectedScan && editedReading && (
        <div className="lg:col-span-9 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Ảnh phiếu gốc */}
          <div className="bg-white border border-slate-300 p-3 space-y-2 rounded-none">
            <div className="flex items-center justify-between border-b border-slate-300 pb-2">
              <span className="text-xs font-bold text-slate-900">Ảnh chụp phiếu</span>
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                className="h-7 px-2 bg-slate-200 text-slate-900 text-xs inline-flex items-center gap-1 rounded-none cursor-pointer"
              >
                {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                {zoomed ? "Thu gọn" : "Phóng to"}
              </button>
            </div>
            <div className="border border-slate-300 bg-slate-100 max-h-[45vh] md:max-h-[620px] overflow-auto">
              {selectedScan.previewImageUrl ? (
                <img
                  src={selectedScan.previewImageUrl}
                  alt={`Phiếu ${selectedScan.id}`}
                  className={zoomed ? "w-[160%] max-w-none" : "w-full h-auto"}
                />
              ) : (
                <div className="p-8 text-center text-xs text-slate-600">
                  Không có ảnh xem trước
                </div>
              )}
            </div>
          </div>

          {/* Form sửa tay */}
          <div className="bg-white border border-slate-300 p-4 space-y-3 rounded-none">
            <div className="flex items-center justify-between border-b border-slate-300 pb-2">
              <span className="text-xs font-bold text-slate-900">Dữ liệu nhận diện</span>
              {liveGrading && (
                <span className="font-mono tabular-nums text-sm font-bold text-[#1D4ED8]">
                  Dự kiến: {formatOmrUnits(liveGrading.totalUnits)} đ
                </span>
              )}
            </div>

            {/* Cờ lỗi */}
            {selectedScan.flags?.length > 0 && (
              <div className="bg-[#FEE2E2] border border-red-700 p-2 text-xs text-[#7F1D1D] flex flex-wrap gap-1.5 rounded-none">
                {selectedScan.flags.map((f) => (
                  <span key={f} className="font-mono font-semibold bg-white px-1.5 py-0.5">
                    {f}
                  </span>
                ))}
              </div>
            )}

            {/* Cảnh báo trùng SBD */}
            {existingDuplicate && (
              <div className="bg-[#DBEAFE] border border-blue-800 p-2.5 text-xs text-[#1E3A8A] flex items-center gap-2 rounded-none">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  SBD {cleanSbd} đã có điểm{" "}
                  <strong className="font-mono">{existingDuplicate.totalScore}</strong>
                </span>
              </div>
            )}

            {/* SBD, Mã đề, Tự luận */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-900 mb-1">SBD (6 số)</label>
                <input
                  type="text"
                  maxLength={6}
                  value={editedReading.sbd || ""}
                  onChange={(e) =>
                    setEditedReading((p) => (p ? { ...p, sbd: e.target.value } : p))
                  }
                  className="w-full h-9 px-2.5 border border-slate-300 font-mono text-sm rounded-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-900 mb-1">Mã đề</label>
                <input
                  type="text"
                  maxLength={3}
                  value={editedReading.examCode || ""}
                  onChange={(e) =>
                    setEditedReading((p) => (p ? { ...p, examCode: e.target.value } : p))
                  }
                  className="w-full h-9 px-2.5 border border-slate-300 font-mono text-sm rounded-none"
                />
              </div>
              {exam.config.essayMax > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-900 mb-1">
                    Điểm TL (0–{exam.config.essayMax})
                  </label>
                  <input
                    type="text"
                    value={editedReading.essay || ""}
                    onChange={(e) =>
                      setEditedReading((p) => (p ? { ...p, essay: e.target.value } : p))
                    }
                    placeholder="0.00"
                    className="w-full h-9 px-2.5 border border-slate-300 font-mono text-sm rounded-none"
                  />
                </div>
              )}
            </div>

            {/* Sửa TN */}
            {exam.config.mcCount > 0 && (
              <div className="max-h-48 overflow-y-auto border border-slate-300 p-2 space-y-1">
                <div className="text-xs font-semibold text-slate-900 mb-1">Nhiều lựa chọn</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-1.5">
                  {Array.from({ length: exam.config.mcCount }, (_, idx) => {
                    const ans = editedReading.mc[idx] || "";
                    const isFlag = ans === "MULTI" || ans === "AMBIGUOUS";
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-between px-1.5 py-1 border text-xs font-mono ${
                          isFlag
                            ? "bg-[#FEE2E2] border-red-700"
                            : "bg-slate-100 border-slate-300"
                        }`}
                      >
                        <span>{idx + 1}.</span>
                        <select
                          value={ans}
                          onChange={(e) => {
                            const val = e.target.value || null;
                            setEditedReading((p) => {
                              if (!p) return p;
                              const nextMc = [...p.mc];
                              nextMc[idx] = val;
                              return { ...p, mc: nextMc };
                            });
                          }}
                          className="bg-white border border-slate-300 px-1 py-0.5 text-xs font-mono rounded-none"
                        >
                          <option value="">--</option>
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sửa Đúng/Sai */}
            {exam.config.tfCount > 0 && (
              <div className="max-h-40 overflow-y-auto border border-slate-300 p-2 space-y-1.5">
                <div className="text-xs font-semibold text-slate-900">Đúng / Sai</div>
                {Array.from({ length: exam.config.tfCount }, (_, qIdx) => {
                  const row = editedReading.tf[qIdx] || [null, null, null, null];
                  return (
                    <div
                      key={qIdx}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 border border-slate-300 px-2 py-1.5 bg-slate-100 text-xs font-mono"
                    >
                      <span>Câu {qIdx + 1}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {["a", "b", "c", "d"].map((lbl, sIdx) => {
                          const v = row[sIdx] || "";
                          const isFlag = v === "MULTI" || v === "AMBIGUOUS";
                          return (
                            <select
                              key={lbl}
                              aria-label={`Câu ${qIdx + 1} ý ${lbl}`}
                              value={v}
                              onChange={(e) => {
                                const val = (e.target.value || null) as PaperTfSubChoice;
                                setEditedReading((p) => {
                                  if (!p) return p;
                                  const nextTf = p.tf.map((r) => [...r]);
                                  while (nextTf.length <= qIdx) {
                                    nextTf.push([null, null, null, null]);
                                  }
                                  nextTf[qIdx][sIdx] = val;
                                  return { ...p, tf: nextTf };
                                });
                              }}
                              className={`border px-1 py-0.5 text-xs font-mono rounded-none ${
                                isFlag
                                  ? "bg-[#FEE2E2] border-red-700"
                                  : "bg-white border-slate-300"
                              }`}
                            >
                              <option value="">{lbl}:-</option>
                              <option value="T">{lbl}:Đ</option>
                              <option value="F">{lbl}:S</option>
                            </select>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ghi chú nhật ký rà soát (tùy chọn)"
              className="w-full h-9 px-3 border border-slate-300 text-xs rounded-none"
            />

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => openConfirmModal("single", "reject")}
                disabled={submitting || exam.locked}
                className="h-9 px-3 bg-[#DC2626] disabled:bg-slate-400 text-white text-xs font-medium inline-flex items-center justify-center gap-1 rounded-none cursor-pointer w-full sm:w-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Từ chối phiếu
              </button>

              {existingDuplicate ? (
                <button
                  type="button"
                  onClick={() => openConfirmModal("single", "overwrite")}
                  disabled={submitting || exam.locked}
                  className="h-9 px-4 bg-[#1D4ED8] disabled:bg-slate-400 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer w-full sm:w-auto"
                >
                  <Check className="w-4 h-4" />
                  Ghi đè điểm cũ
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAction("save")}
                  disabled={submitting || exam.locked}
                  className="h-9 px-4 bg-[#15803D] disabled:bg-slate-400 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer w-full sm:w-auto"
                >
                  <Check className="w-4 h-4" />
                  Xác nhận lưu
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Confirm Dialog */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-300 w-full max-w-md rounded-none">
            <div className="px-4 py-3 bg-slate-200 border-b border-slate-300 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {confirmModal.action === "reject"
                  ? "Xác nhận từ chối phiếu"
                  : "Xác nhận ghi đè điểm cũ"}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                aria-label="Đóng hộp thoại"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div
                className={`border p-3 text-xs font-medium rounded-none ${
                  confirmModal.action === "reject"
                    ? "bg-[#FEE2E2] border-red-700 text-[#7F1D1D]"
                    : "bg-[#DBEAFE] border-blue-800 text-[#1E3A8A]"
                }`}
              >
                {confirmModal.action === "reject"
                  ? `Bạn chắc chắn muốn từ chối ${confirmModal.count} phiếu đã chọn?`
                  : `Bạn chắc chắn muốn ghi đè / lưu điểm cho ${confirmModal.count} phiếu đã chọn?`}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-900 mb-1">
                  Ghi chú nhật ký (tùy chọn)
                </label>
                <input
                  type="text"
                  value={confirmReason}
                  onChange={(e) => setConfirmReason(e.target.value)}
                  placeholder="Nhập lý do xử lý..."
                  className="w-full h-9 px-3 border border-slate-300 bg-white text-xs rounded-none"
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="h-9 px-4 bg-slate-200 text-slate-900 text-xs font-medium rounded-none cursor-pointer w-full sm:w-auto"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfirm}
                  className={`h-9 px-4 text-white text-xs font-bold rounded-none cursor-pointer w-full sm:w-auto ${
                    confirmModal.action === "reject" ? "bg-[#DC2626]" : "bg-[#1D4ED8]"
                  }`}
                >
                  {confirmModal.action === "reject" ? "Xác nhận từ chối" : "Xác nhận ghi đè"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
