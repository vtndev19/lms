import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { LottieLoading } from "../../components/LottieLoading";
import { OmrConfigTab } from "../../components/omr/OmrConfigTab";
import { OmrResultsTab } from "../../components/omr/OmrResultsTab";
import { OmrReviewTab } from "../../components/omr/OmrReviewTab";
import { OmrScannerTab } from "../../components/omr/OmrScannerTab";
import { useAuth } from "../../context/AuthContext";
import {
  getPaperAnswerKeys,
  getPaperAuditLogs,
  getPaperCandidates,
  getPaperExam,
  getPaperResults,
  getPaperScans,
} from "../../lib/omrDb";
import type {
  PaperAnswerKey,
  PaperAuditLog,
  PaperCandidate,
  PaperExam,
  PaperResult,
  PaperScan,
} from "../../lib/types";
import {
  ArrowLeft,
  BarChart3,
  Camera,
  ClipboardCheck,
  Lock,
  LockOpen,
  Settings,
  X,
} from "lucide-react";

type OmrTabId = "config" | "scan" | "review" | "results";

export default function TeacherOmrDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { userProfile } = useAuth();

  const [exam, setExam] = useState<PaperExam | null>(null);
  const [candidates, setCandidates] = useState<PaperCandidate[]>([]);
  const [answerKeys, setAnswerKeys] = useState<PaperAnswerKey[]>([]);
  const [scans, setScans] = useState<PaperScan[]>([]);
  const [results, setResults] = useState<PaperResult[]>([]);
  const [auditLogs, setAuditLogs] = useState<PaperAuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<OmrTabId>("config");
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    if (!id) return;
    try {
      const [examDoc, candList, keyList, scanList, resultList, logList] =
        await Promise.all([
          getPaperExam(id),
          getPaperCandidates(id),
          getPaperAnswerKeys(id),
          getPaperScans(id),
          getPaperResults(id),
          getPaperAuditLogs(id),
        ]);
      setExam(examDoc);
      setCandidates(candList);
      setAnswerKeys(keyList);
      setScans(scanList);
      setResults(resultList);
      setAuditLogs(logList);
    } catch (err: any) {
      setToast({
        type: "error",
        text: err?.message || "Không tải được dữ liệu bài chấm phiếu.",
      });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const answerKeysMap = useMemo(() => {
    const map: Record<string, PaperAnswerKey> = {};
    answerKeys.forEach((k) => {
      map[k.examCode] = k;
    });
    return map;
  }, [answerKeys]);

  const pendingReviewCount = useMemo(
    () => scans.filter((s) => s.status === "needs_review").length,
    [scans]
  );

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const tabs: { id: OmrTabId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "config", label: "Cấu hình & Đáp án", icon: <Settings className="w-4 h-4" /> },
    { id: "scan", label: "Quét Camera", icon: <Camera className="w-4 h-4" /> },
    {
      id: "review",
      label: "Hàng chờ Rà soát",
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: pendingReviewCount > 0 ? pendingReviewCount : undefined,
    },
    { id: "results", label: "Bảng điểm & Thống kê", icon: <BarChart3 className="w-4 h-4" /> },
  ];

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <div className="min-h-screen bg-slate-100 text-slate-900">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4">
            {/* Header */}
            <div className="bg-white border border-slate-300 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-none">
              <div className="flex items-center gap-3 min-w-0">
                <Link
                  to="/t/omr"
                  className="shrink-0 h-9 px-3 bg-slate-200 hover:bg-slate-300 text-slate-900 text-xs font-medium inline-flex items-center gap-1 rounded-none"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Danh sách
                </Link>
                <div className="min-w-0">
                  <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                    {exam?.title || "Chấm phiếu camera"}
                  </h1>
                  <div className="text-xs text-slate-600 font-mono tabular-nums truncate">
                    {exam?.className || exam?.classId || ""}
                  </div>
                </div>
              </div>

              {exam && (
                <div className="flex items-center gap-2">
                  {exam.locked ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#DCFCE7] text-[#14532D] text-xs font-bold rounded-none">
                      <Lock className="w-3.5 h-3.5" />
                      Đã chốt điểm
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#DBEAFE] text-[#1E3A8A] text-xs font-bold rounded-none">
                      <LockOpen className="w-3.5 h-3.5" />
                      Đang chấm
                    </span>
                  )}
                </div>
              )}
            </div>

            {toast && (
              <div
                role="status"
                className={`fixed top-4 right-4 z-50 max-w-md border px-4 py-3 text-sm flex items-start justify-between gap-3 rounded-none ${
                  toast.type === "success"
                    ? "bg-[#DCFCE7] border-green-700 text-[#14532D]"
                    : "bg-[#FEE2E2] border-red-700 text-[#7F1D1D]"
                }`}
              >
                <span className="font-medium">{toast.text}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="p-0.5 shrink-0 cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Tabs (2x2 on mobile/tablet, 4 columns on desktop) */}
            <div className="bg-slate-300 border border-slate-300 grid grid-cols-2 lg:grid-cols-4 gap-px rounded-none">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-10 px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-medium inline-flex items-center justify-center lg:justify-start gap-1.5 sm:gap-2 rounded-none cursor-pointer ${
                      active
                        ? "bg-slate-700 text-white"
                        : "bg-white text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    <span className="shrink-0">{tab.icon}</span>
                    <span className="truncate">{tab.label}</span>
                    {tab.badge !== undefined && (
                      <span className="shrink-0 px-1.5 py-0.5 bg-[#DC2626] text-white font-mono tabular-nums text-xs font-bold">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Body */}
            {loading ? (
              <div className="bg-white border border-slate-300 p-8 flex justify-center rounded-none">
                <LottieLoading size="md" label="Đang tải dữ liệu..." />
              </div>
            ) : !exam ? (
              <div className="bg-white border border-slate-300 p-8 text-center text-sm text-[#7F1D1D] rounded-none">
                Không tìm thấy bài chấm phiếu
              </div>
            ) : activeTab === "config" ? (
              <OmrConfigTab
                exam={exam}
                candidates={candidates}
                answerKeys={answerKeys}
                onRefresh={loadAll}
                onToast={showToast}
              />
            ) : activeTab === "scan" ? (
              <OmrScannerTab
                exam={exam}
                answerKeysMap={answerKeysMap}
                userId={userProfile?.uid || ""}
                onRefresh={loadAll}
                onOpenReview={() => setActiveTab("review")}
                onToast={showToast}
              />
            ) : activeTab === "review" ? (
              <OmrReviewTab
                exam={exam}
                scans={scans}
                results={results}
                answerKeysMap={answerKeysMap}
                actorId={userProfile?.uid || ""}
                actorName={userProfile?.name || "Giáo viên"}
                onRefresh={loadAll}
                onToast={showToast}
              />
            ) : (
              <OmrResultsTab
                exam={exam}
                candidates={candidates}
                results={results}
                answerKeysMap={answerKeysMap}
                auditLogs={auditLogs}
                actorId={userProfile?.uid || ""}
                actorName={userProfile?.name || "Giáo viên"}
                onRefresh={loadAll}
                onToast={showToast}
              />
            )}
          </div>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
