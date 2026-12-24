import React, { useMemo, useState } from "react";
import {
  exportPaperResultsToExcel,
  OMR_SCALE,
  regradePaperExam,
  toggleLockPaperExam,
} from "../../lib/omrDb";
import type {
  PaperAnswerKey,
  PaperAuditLog,
  PaperCandidate,
  PaperExam,
  PaperResult,
} from "../../lib/types";
import {
  Download,
  Lock,
  LockOpen,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

interface Props {
  exam: PaperExam;
  candidates: PaperCandidate[];
  results: PaperResult[];
  answerKeysMap: Record<string, PaperAnswerKey>;
  auditLogs: PaperAuditLog[];
  actorId: string;
  actorName: string;
  onRefresh: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

export function OmrResultsTab({
  exam,
  candidates,
  results,
  answerKeysMap,
  auditLogs,
  actorId,
  actorName,
  onRefresh,
  onToast,
}: Props) {
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "graded" | "missing">("all");
  const [regrading, setRegrading] = useState(false);

  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockReason, setUnlockReason] = useState("");
  const [locking, setLocking] = useState(false);

  const resultMap = useMemo(() => {
    const m = new Map<string, PaperResult>();
    results.forEach((r) => m.set(r.sbd, r));
    return m;
  }, [results]);

  // Kết hợp danh sách thí sinh + các bài chấm có SBD ngoài danh sách
  const combinedRows = useMemo(() => {
    const seen = new Set<string>();
    const rows: {
      sbd: string;
      fullName: string;
      studentCode: string;
      result: PaperResult | null;
    }[] = [];

    for (const c of candidates) {
      seen.add(c.sbd);
      rows.push({
        sbd: c.sbd,
        fullName: c.fullName,
        studentCode: c.studentCode || "",
        result: resultMap.get(c.sbd) || null,
      });
    }
    for (const r of results) {
      if (seen.has(r.sbd)) continue;
      rows.push({
        sbd: r.sbd,
        fullName: r.studentName || "Chưa gán danh sách",
        studentCode: "",
        result: r,
      });
    }
    return rows;
  }, [candidates, results, resultMap]);

  const filteredRows = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return combinedRows.filter((row) => {
      if (filterStatus === "graded" && !row.result) return false;
      if (filterStatus === "missing" && row.result) return false;
      if (!kw) return true;
      return (
        row.sbd.toLowerCase().includes(kw) ||
        row.fullName.toLowerCase().includes(kw) ||
        row.studentCode.toLowerCase().includes(kw)
      );
    });
  }, [combinedRows, filterStatus, search]);

  const stats = useMemo(() => {
    if (results.length === 0) {
      return { count: 0, avg: "0.00", max: "0.00", min: "0.00", missingCount: candidates.length };
    }
    const scores = results.map((r) => r.totalScore);
    const sum = scores.reduce((a, b) => a + b, 0);
    const missingCount = candidates.filter((c) => !resultMap.has(c.sbd)).length;
    return {
      count: results.length,
      avg: (sum / scores.length).toFixed(2),
      max: Math.max(...scores).toFixed(2),
      min: Math.min(...scores).toFixed(2),
      missingCount,
    };
  }, [results, candidates, resultMap]);

  // Phổ điểm 7 khoảng
  const distribution = useMemo(() => {
    const buckets = [
      { label: "0 - <2", min: 0, max: 2, count: 0 },
      { label: "2 - <4", min: 2, max: 4, count: 0 },
      { label: "4 - <5", min: 4, max: 5, count: 0 },
      { label: "5 - <6.5", min: 5, max: 6.5, count: 0 },
      { label: "6.5 - <8", min: 6.5, max: 8, count: 0 },
      { label: "8 - <9", min: 8, max: 9, count: 0 },
      { label: "9 - 10", min: 9, max: 10.01, count: 0 },
    ];
    for (const r of results) {
      const b = buckets.find((item) => r.totalScore >= item.min && r.totalScore < item.max);
      if (b) b.count++;
    }
    const maxCount = Math.max(1, ...buckets.map((b) => b.count));
    return buckets.map((b) => ({
      ...b,
      pct: Math.round((b.count / maxCount) * 100),
    }));
  }, [results]);

  // Tỷ lệ đúng theo từng câu TN
  const mcQuestionStats = useMemo(() => {
    if (results.length === 0 || exam.config.mcCount === 0) return [];
    const items: { q: number; correctCount: number; rate: number }[] = [];
    for (let i = 0; i < exam.config.mcCount; i++) {
      let correct = 0;
      let total = 0;
      for (const r of results) {
        const key = answerKeysMap[r.examCode];
        if (!key) continue;
        total++;
        const ans = r.answersMc?.[i];
        const k = key.mc?.[i];
        if (ans && k && ans.toUpperCase() === k.toUpperCase()) {
          correct++;
        }
      }
      items.push({
        q: i + 1,
        correctCount: correct,
        rate: total > 0 ? Math.round((correct / total) * 100) : 0,
      });
    }
    return items;
  }, [results, exam.config.mcCount, answerKeysMap]);

  const handleRegrade = async () => {
    setRegrading(true);
    try {
      const res = await regradePaperExam(exam, actorId, actorName);
      await onRefresh();
      onToast("success", `Đã chấm lại ${res.updatedCount} bài theo đáp án hiện tại.`);
    } catch (err: any) {
      onToast("error", err?.message || "Không thể chấm lại.");
    } finally {
      setRegrading(false);
    }
  };

  const handleLock = async () => {
    setLocking(true);
    try {
      await toggleLockPaperExam(exam.id, true, actorId, actorName, "Chốt bảng điểm");
      await onRefresh();
      onToast("success", "Đã chốt bảng điểm.");
    } catch (err: any) {
      onToast("error", err?.message || "Không thể chốt bảng điểm.");
    } finally {
      setLocking(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockReason.trim()) return;
    setLocking(true);
    try {
      await toggleLockPaperExam(exam.id, false, actorId, actorName, unlockReason);
      setShowUnlockModal(false);
      setUnlockReason("");
      await onRefresh();
      onToast("success", "Đã mở chốt bảng điểm.");
    } catch (err: any) {
      onToast("error", err?.message || "Không thể mở chốt.");
    } finally {
      setLocking(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Thẻ KPI */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
        <div className="col-span-2 sm:col-span-1 bg-white border border-slate-300 p-3 rounded-none">
          <div className="text-xs text-slate-600">Đã chấm</div>
          <div className="text-lg font-mono tabular-nums font-bold text-slate-900">
            {stats.count} / {candidates.length}
          </div>
        </div>
        <div className="bg-white border border-slate-300 p-3 rounded-none">
          <div className="text-xs text-slate-600">Chưa có phiếu</div>
          <div className="text-lg font-mono tabular-nums font-bold text-[#DC2626]">
            {stats.missingCount}
          </div>
        </div>
        <div className="bg-white border border-slate-300 p-3 rounded-none">
          <div className="text-xs text-slate-600">Điểm trung bình</div>
          <div className="text-lg font-mono tabular-nums font-bold text-[#1D4ED8]">
            {stats.avg}
          </div>
        </div>
        <div className="bg-white border border-slate-300 p-3 rounded-none">
          <div className="text-xs text-slate-600">Điểm cao nhất</div>
          <div className="text-lg font-mono tabular-nums font-bold text-[#15803D]">
            {stats.max}
          </div>
        </div>
        <div className="bg-white border border-slate-300 p-3 rounded-none">
          <div className="text-xs text-slate-600">Điểm thấp nhất</div>
          <div className="text-lg font-mono tabular-nums font-bold text-slate-900">
            {stats.min}
          </div>
        </div>
      </div>

      {/* Thanh thao tác */}
      <div className="bg-white border border-slate-300 p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-none">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-600 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm SBD hoặc tên..."
              className="w-full h-9 pl-8 pr-3 border border-slate-300 bg-white text-xs rounded-none"
            />
          </div>
          <select
            aria-label="Lọc trạng thái"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="w-full sm:w-auto h-9 px-3 border border-slate-300 bg-white text-xs rounded-none"
          >
            <option value="all">Tất cả ({combinedRows.length})</option>
            <option value="graded">Đã chấm ({results.length})</option>
            <option value="missing">Chưa có phiếu ({stats.missingCount})</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRegrade}
            disabled={regrading || exam.locked || results.length === 0}
            className="h-9 px-3 bg-slate-700 disabled:bg-slate-400 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${regrading ? "animate-spin" : ""}`} />
            Chấm lại toàn bộ
          </button>

          {exam.locked ? (
            <button
              type="button"
              onClick={() => setShowUnlockModal(true)}
              className="h-9 px-3 bg-[#DC2626] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
            >
              <LockOpen className="w-3.5 h-3.5" />
              Mở chốt điểm
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLock}
              disabled={locking}
              className="h-9 px-3 bg-[#15803D] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Chốt bảng điểm
            </button>
          )}

          <button
            type="button"
            onClick={() => exportPaperResultsToExcel(exam, candidates, results)}
            className="h-9 px-3 bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel
          </button>
        </div>
      </div>

      {/* Bảng điểm Mobile Card List */}
      <div className="md:hidden space-y-2.5">
        {filteredRows.length === 0 ? (
          <div className="bg-white border border-slate-300 p-6 text-center text-xs text-slate-600 rounded-none">
            Không có dữ liệu phù hợp
          </div>
        ) : (
          filteredRows.map((row) => (
            <div
              key={row.sbd}
              className="bg-white border border-slate-300 p-3 space-y-2 rounded-none"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono tabular-nums text-xs font-bold text-slate-900">
                    SBD: {row.sbd} {row.result?.examCode ? `• Mã ${row.result.examCode}` : ""}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {row.fullName}
                  </div>
                </div>
                {row.result ? (
                  <span className="shrink-0 font-mono tabular-nums text-base font-bold text-[#14532D] bg-[#DCFCE7] px-2 py-0.5">
                    {row.result.totalScore.toFixed(2)} đ
                  </span>
                ) : (
                  <span className="shrink-0 px-2 py-0.5 bg-[#FEE2E2] text-[#7F1D1D] text-xs font-medium">
                    Chưa có phiếu
                  </span>
                )}
              </div>
              {row.result && (
                <div className="grid grid-cols-3 gap-1.5 text-xs font-mono tabular-nums bg-slate-100 border border-slate-300 px-2.5 py-1.5">
                  <div>TN: {(row.result.mcUnits / OMR_SCALE).toFixed(2)}</div>
                  <div>Đ/S: {(row.result.tfUnits / OMR_SCALE).toFixed(2)}</div>
                  <div>TL: {(row.result.essayUnits / OMR_SCALE).toFixed(2)}</div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Bảng điểm Desktop Table */}
      <div className="hidden md:block bg-white border border-slate-300 overflow-x-auto rounded-none">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-200 border-b border-slate-300 text-slate-900 uppercase">
              <th className="py-2.5 px-3">SBD</th>
              <th className="py-2.5 px-3">Họ và tên</th>
              <th className="py-2.5 px-3">Mã đề</th>
              <th className="py-2.5 px-3 text-right">Điểm TN</th>
              <th className="py-2.5 px-3 text-right">Điểm Đ/S</th>
              <th className="py-2.5 px-3 text-right">Điểm TL</th>
              <th className="py-2.5 px-3 text-right">Tổng điểm</th>
              <th className="py-2.5 px-3">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 px-3 text-center text-slate-600">
                  Không có dữ liệu phù hợp
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr key={row.sbd} className="hover:bg-slate-100">
                  <td className="py-2.5 px-3 font-mono tabular-nums font-bold text-slate-900">
                    {row.sbd}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{row.fullName}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900">
                    {row.result?.examCode || "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {row.result ? (row.result.mcUnits / OMR_SCALE).toFixed(2) : "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {row.result ? (row.result.tfUnits / OMR_SCALE).toFixed(2) : "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {row.result ? (row.result.essayUnits / OMR_SCALE).toFixed(2) : "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                    {row.result ? row.result.totalScore.toFixed(2) : "—"}
                  </td>
                  <td className="py-2.5 px-3">
                    {row.result ? (
                      <span className="px-2 py-0.5 bg-[#DCFCE7] text-[#14532D] font-medium">
                        Đã chấm
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 bg-[#FEE2E2] text-[#7F1D1D] font-medium">
                        Chưa có phiếu
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Phổ điểm & Tỷ lệ đúng từng câu */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-300 p-4 space-y-2.5 rounded-none">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-300 pb-2">
            Phổ điểm
          </h3>
          {distribution.map((b) => (
            <div key={b.label} className="grid grid-cols-12 items-center gap-2 text-xs">
              <span className="col-span-4 sm:col-span-3 font-mono tabular-nums text-slate-900">{b.label}</span>
              <div className="col-span-6 sm:col-span-7 h-4 bg-slate-200 border border-slate-300 rounded-none">
                <div
                  className="h-full bg-[#1D4ED8] rounded-none"
                  style={{ width: `${b.pct}%` }}
                />
              </div>
              <span className="col-span-2 text-right font-mono tabular-nums font-bold text-slate-900">
                {b.count}
              </span>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-300 p-4 space-y-2.5 rounded-none">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-300 pb-2">
            Tỷ lệ đúng từng câu (TN)
          </h3>
          {mcQuestionStats.length === 0 ? (
            <p className="text-xs text-slate-600">Chưa có dữ liệu thống kê</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2 max-h-56 overflow-y-auto">
              {mcQuestionStats.map((q) => (
                <div
                  key={q.q}
                  className="border border-slate-300 p-2 bg-slate-100 text-xs font-mono tabular-nums flex items-center justify-between"
                >
                  <span>C{q.q}</span>
                  <span
                    className={`font-bold ${
                      q.rate >= 50 ? "text-[#14532D]" : "text-[#7F1D1D]"
                    }`}
                  >
                    {q.rate}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Nhật ký thay đổi */}
      <div className="bg-white border border-slate-300 p-4 space-y-2 rounded-none">
        <h3 className="text-sm font-bold text-slate-900 border-b border-slate-300 pb-2">
          Nhật ký thao tác ({auditLogs.length})
        </h3>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-600">Chưa có thay đổi thủ công nào</p>
        ) : (
          <div className="overflow-x-auto max-h-48">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-200 border-b border-slate-300">
                <tr>
                  <th className="py-1.5 px-2">Hành động</th>
                  <th className="py-1.5 px-2">SBD</th>
                  <th className="py-1.5 px-2">Người thực hiện</th>
                  <th className="py-1.5 px-2">Điểm</th>
                  <th className="py-1.5 px-2">Lý do</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-1.5 px-2 font-mono">{log.action}</td>
                    <td className="py-1.5 px-2 font-mono tabular-nums">{log.sbd || "—"}</td>
                    <td className="py-1.5 px-2">{log.actorName}</td>
                    <td className="py-1.5 px-2 font-mono tabular-nums">
                      {log.afterTotalScore !== undefined && log.afterTotalScore !== null
                        ? `${log.beforeTotalScore ?? "-"} → ${log.afterTotalScore}`
                        : "—"}
                    </td>
                    <td className="py-1.5 px-2 text-slate-600">{log.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Mở chốt bảng điểm */}
      {showUnlockModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 w-full max-w-md rounded-none">
            <div className="px-4 py-3 bg-slate-200 border-b border-slate-300 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Mở chốt bảng điểm</h3>
              <button
                type="button"
                onClick={() => setShowUnlockModal(false)}
                className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUnlock} className="p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-900 mb-1">
                  Lý do mở chốt
                </label>
                <input
                  type="text"
                  required
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  placeholder="Nhập lý do điều chỉnh điểm"
                  className="w-full h-9 px-3 border border-slate-300 bg-white text-sm rounded-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUnlockModal(false)}
                  className="h-9 px-4 bg-slate-200 text-slate-900 text-xs font-medium rounded-none cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={locking || !unlockReason.trim()}
                  className="h-9 px-4 bg-[#DC2626] text-white text-xs font-bold rounded-none cursor-pointer"
                >
                  Xác nhận mở chốt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
