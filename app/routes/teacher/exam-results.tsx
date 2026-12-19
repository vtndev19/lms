import React, { useEffect, useState, useMemo, useRef } from "react";
import { useParams, useSearchParams, Link } from "react-router";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import {
  getExamById,
  getAttemptsByExamId,
  getQuestionsByExamId,
  getClasses,
  getClassExamProgress,
  getAnswerKeysByExamId,
} from "../../lib/db";
import {
  exportResultsToExcel,
  exportClassExamResultsToExcel,
} from "../../lib/exportExcel";
import type {
  Exam,
  Attempt,
  Question,
  ClassRoom,
  ClassStudentSubmission,
  AnswerKey,
} from "../../lib/types";
import { formatDate } from "../../lib/utils";
import {
  ArrowLeft,
  Download,
  BarChart3,
  Users,
  Award,
  TrendingUp,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  School,
  Search,
  Filter,
  Check,
  Layers,
  ArrowRight,
  Mail,
  AlertTriangle,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  Sparkles,
  SlidersHorizontal,
  HelpCircle,
  Eye,
  PieChart,
  RotateCcw,
} from "lucide-react";

// =============================================================
// HELPER: TÍNH PHỔ ĐIỂM (SCORE DISTRIBUTION)
// =============================================================
function computeScoreDistribution(
  submittedList: Attempt[],
  maxTotalPoints: number = 10
) {
  const scores = submittedList
    .map((a) => a.score)
    .filter((s): s is number => typeof s === "number" && !isNaN(s));

  const total = scores.length;
  if (total === 0) {
    return {
      total: 0,
      avgScore: "0",
      maxScore: 0,
      minScore: 0,
      medianScore: "0",
      passCount: 0,
      passRate: 0,
      goodCount: 0,
      goodRate: 0,
      excellentCount: 0,
      excellentRate: 0,
      buckets: [
        { label: "0 - <1", min: 0, max: 1, count: 0, percent: 0, color: "bg-light-error" },
        { label: "1 - <2", min: 1, max: 2, count: 0, percent: 0, color: "bg-light-error" },
        { label: "2 - <3", min: 2, max: 3, count: 0, percent: 0, color: "bg-light-error" },
        { label: "3 - <4", min: 3, max: 4, count: 0, percent: 0, color: "bg-light-warning" },
        { label: "4 - <5", min: 4, max: 5, count: 0, percent: 0, color: "bg-light-warning" },
        { label: "5 - <6", min: 5, max: 6, count: 0, percent: 0, color: "bg-light-primary" },
        { label: "6 - <7", min: 6, max: 7, count: 0, percent: 0, color: "bg-action-add" },
        { label: "7 - <8", min: 7, max: 8, count: 0, percent: 0, color: "bg-action-add" },
        { label: "8 - <9", min: 8, max: 9, count: 0, percent: 0, color: "bg-light-success" },
        { label: "9 - 10", min: 9, max: 10.01, count: 0, percent: 0, color: "bg-light-success" },
      ],
      classifications: [
        { label: "Kém (< 3.0đ)", count: 0, percent: 0, badge: "bg-light-error-container text-on-error-container", bar: "bg-light-error" },
        { label: "Yếu (3.0 - 4.9đ)", count: 0, percent: 0, badge: "bg-light-warning-container text-on-warning-container", bar: "bg-light-warning" },
        { label: "Trung bình (5.0 - 6.4đ)", count: 0, percent: 0, badge: "bg-light-surface-container-low text-light-on-surface", bar: "bg-light-primary" },
        { label: "Khá (6.5 - 7.9đ)", count: 0, percent: 0, badge: "bg-action-add-container text-on-action-add-container", bar: "bg-action-add" },
        { label: "Giỏi (8.0 - 8.9đ)", count: 0, percent: 0, badge: "bg-light-success-container text-on-success-container", bar: "bg-light-success" },
        { label: "Xuất sắc (9.0 - 10đ)", count: 0, percent: 0, badge: "bg-light-success text-light-on-success", bar: "bg-light-success" },
      ],
    };
  }

  const sortedScores = [...scores].sort((a, b) => a - b);
  const minScore = sortedScores[0];
  const maxScore = sortedScores[sortedScores.length - 1];
  const sum = sortedScores.reduce((acc, s) => acc + s, 0);
  const avgScore = (sum / total).toFixed(2);

  const mid = Math.floor(sortedScores.length / 2);
  const medianScore =
    sortedScores.length % 2 !== 0
      ? sortedScores[mid].toFixed(2)
      : ((sortedScores[mid - 1] + sortedScores[mid]) / 2).toFixed(2);

  const passCount = scores.filter((s) => s >= 5.0).length;
  const passRate = Math.round((passCount / total) * 100);

  const goodCount = scores.filter((s) => s >= 6.5).length;
  const goodRate = Math.round((goodCount / total) * 100);

  const excellentCount = scores.filter((s) => s >= 8.0).length;
  const excellentRate = Math.round((excellentCount / total) * 100);

  const bucketDefs = [
    { label: "0 - <1", min: 0, max: 1, color: "bg-light-error" },
    { label: "1 - <2", min: 1, max: 2, color: "bg-light-error" },
    { label: "2 - <3", min: 2, max: 3, color: "bg-light-error" },
    { label: "3 - <4", min: 3, max: 4, color: "bg-light-warning" },
    { label: "4 - <5", min: 4, max: 5, color: "bg-light-warning" },
    { label: "5 - <6", min: 5, max: 6, color: "bg-light-primary" },
    { label: "6 - <7", min: 6, max: 7, color: "bg-action-add" },
    { label: "7 - <8", min: 7, max: 8, color: "bg-action-add" },
    { label: "8 - <9", min: 8, max: 9, color: "bg-light-success" },
    { label: "9 - 10", min: 9, max: 10.01, color: "bg-light-success" },
  ];

  const buckets = bucketDefs.map((b) => {
    const count = scores.filter((s) => s >= b.min && s < b.max).length;
    const percent = Math.round((count / total) * 100);
    return {
      ...b,
      count,
      percent,
    };
  });

  const cKem = scores.filter((s) => s < 3.0).length;
  const cYeu = scores.filter((s) => s >= 3.0 && s < 5.0).length;
  const cTB = scores.filter((s) => s >= 5.0 && s < 6.5).length;
  const cKha = scores.filter((s) => s >= 6.5 && s < 8.0).length;
  const cGioi = scores.filter((s) => s >= 8.0 && s < 9.0).length;
  const cXS = scores.filter((s) => s >= 9.0).length;

  const classifications = [
    { label: "Kém (< 3.0đ)", count: cKem, percent: Math.round((cKem / total) * 100), badge: "bg-light-error-container text-on-error-container", bar: "bg-light-error" },
    { label: "Yếu (3.0 - 4.9đ)", count: cYeu, percent: Math.round((cYeu / total) * 100), badge: "bg-light-warning-container text-on-warning-container", bar: "bg-light-warning" },
    { label: "Trung bình (5.0 - 6.4đ)", count: cTB, percent: Math.round((cTB / total) * 100), badge: "bg-light-surface-container-low text-light-on-surface", bar: "bg-light-primary" },
    { label: "Khá (6.5 - 7.9đ)", count: cKha, percent: Math.round((cKha / total) * 100), badge: "bg-action-add-container text-on-action-add-container", bar: "bg-action-add" },
    { label: "Giỏi (8.0 - 8.9đ)", count: cGioi, percent: Math.round((cGioi / total) * 100), badge: "bg-light-success-container text-on-success-container", bar: "bg-light-success" },
    { label: "Xuất sắc (9.0 - 10đ)", count: cXS, percent: Math.round((cXS / total) * 100), badge: "bg-light-success text-light-on-success", bar: "bg-light-success" },
  ];

  return {
    total,
    avgScore,
    maxScore,
    minScore,
    medianScore,
    passCount,
    passRate,
    goodCount,
    goodRate,
    excellentCount,
    excellentRate,
    buckets,
    classifications,
  };
}

// =============================================================
// HELPER: TÍNH THỐNG KÊ CÂU HỎI SAI (ERROR RATE PER QUESTION)
// =============================================================
interface QuestionErrorStatItem {
  question: Question;
  originalIndex: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  wrongPercent: number;
  correctPercent: number;
  optionCounts: Record<string, number>;
  correctVal: any;
  explanation: string;
  mostCommonWrongOption: { id: string; count: number; percent: number } | null;
}

function computeQuestionErrorStats(
  questions: Question[],
  submittedList: Attempt[],
  answerKeysMap: Record<string, AnswerKey>
): QuestionErrorStatItem[] {
  return questions.map((q, index) => {
    let answeredCount = 0;
    let correctCount = 0;
    const optionCounts: Record<string, number> = {};

    if (q.options && q.options.length > 0) {
      q.options.forEach((opt, optIdx) => {
        const key = String(opt?.id || String.fromCharCode(97 + optIdx)).toLowerCase();
        optionCounts[key] = 0;
      });
    }

    submittedList.forEach((att) => {
      const studentAns = att.answers?.[q.id];
      const detailItem = att.detail?.[q.id];

      if (studentAns !== undefined || detailItem !== undefined) {
        answeredCount++;

        let isCorrect = false;
        if (detailItem && typeof detailItem.earned === "number") {
          isCorrect = detailItem.earned === (q.points || 1);
        } else if (answerKeysMap[q.id]?.correct !== undefined) {
          const expected = answerKeysMap[q.id].correct;
          if (typeof expected === "string" && typeof studentAns === "string") {
            isCorrect = expected.trim().toLowerCase() === studentAns.trim().toLowerCase();
          }
        }

        if (isCorrect) {
          correctCount++;
        }

        if (studentAns !== undefined && studentAns !== null) {
          if (typeof studentAns === "string") {
            const key = studentAns.toLowerCase();
            optionCounts[key] = (optionCounts[key] || 0) + 1;
          } else if (Array.isArray(studentAns)) {
            studentAns.forEach((item) => {
              const key = String(item).toLowerCase();
              optionCounts[key] = (optionCounts[key] || 0) + 1;
            });
          }
        }
      }
    });

    const wrongCount = answeredCount - correctCount;
    const wrongPercent = answeredCount > 0 ? Math.round((wrongCount / answeredCount) * 100) : 0;
    const correctPercent = 100 - wrongPercent;

    const ak = answerKeysMap[q.id];
    const correctVal = ak?.correct ?? null;
    const explanation = ak?.explanation || "";

    let mostCommonWrongOption: { id: string; count: number; percent: number } | null = null;
    let maxWrongCount = 0;

    Object.entries(optionCounts).forEach(([optId, count]) => {
      const isActuallyCorrect =
        typeof correctVal === "string" && optId.toLowerCase() === correctVal.toLowerCase();

      if (!isActuallyCorrect && count > maxWrongCount && count > 0) {
        maxWrongCount = count;
        mostCommonWrongOption = {
          id: optId,
          count,
          percent: answeredCount > 0 ? Math.round((count / answeredCount) * 100) : 0,
        };
      }
    });

    return {
      question: q,
      originalIndex: index + 1,
      answeredCount,
      correctCount,
      wrongCount,
      wrongPercent,
      correctPercent,
      optionCounts,
      correctVal,
      explanation,
      mostCommonWrongOption,
    };
  });
}

// =============================================================
// COMPONENT 1: PHỔ ĐIỂM CHO TỪNG LỚP
// =============================================================
function ScoreDistributionSection({
  currentClassId,
  assignedClasses,
  attempts,
  classProgressMap,
  exam,
}: {
  currentClassId: string;
  assignedClasses: ClassRoom[];
  attempts: Attempt[];
  classProgressMap: Record<string, any>;
  exam: Exam | null;
}) {
  const [distClassFilter, setDistClassFilter] = useState<string>(currentClassId);

  useEffect(() => {
    setDistClassFilter(currentClassId);
  }, [currentClassId]);

  const targetSubmissions = useMemo(() => {
    if (distClassFilter === "all") {
      return attempts.filter((a) => a.status === "submitted");
    }
    const prog = classProgressMap[distClassFilter];
    if (prog && prog.students.length > 0) {
      const studentIdsInClass = new Set(prog.students.map((s: any) => s.student.studentId));
      return attempts.filter(
        (a) => a.status === "submitted" && (a.classId === distClassFilter || studentIdsInClass.has(a.studentId))
      );
    }
    return attempts.filter((a) => a.status === "submitted" && a.classId === distClassFilter);
  }, [attempts, distClassFilter, classProgressMap]);

  const stats = useMemo(() => {
    return computeScoreDistribution(targetSubmissions, exam?.totalPoints || 10);
  }, [targetSubmissions, exam]);

  const maxBucketCount = useMemo(() => {
    const counts = stats.buckets.map((b) => b.count);
    return Math.max(...counts, 1);
  }, [stats]);

  const activeClassName =
    distClassFilter === "all"
      ? "Toàn bộ các lớp"
      : assignedClasses.find((c) => c.id === distClassFilter)?.name || "Lớp đã chọn";

  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md space-y-gutter-md">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <span className="p-1.5 bg-action-add-container text-on-action-add-container inline-flex">
              <span className="material-symbols-outlined text-[18px]">bar_chart</span>
            </span>
            <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
              Phổ điểm theo lớp
            </h3>
          </div>
          <p className="text-body-sm text-light-on-surface-variant">
            Phân bố điểm & xếp loại
          </p>
        </div>

        {/* Thanh chọn lớp cho Phổ điểm */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          <button
            type="button"
            onClick={() => setDistClassFilter("all")}
            className={`px-3 py-1.5 text-label-md font-bold whitespace-nowrap transition-colors cursor-pointer ${
              distClassFilter === "all"
                ? "bg-slate-900 text-on-slate-900"
                : "bg-light-surface text-light-on-surface-variant hover:text-light-on-surface"
            }`}
          >
            Tất cả các lớp
          </button>
          {assignedClasses.map((cls) => {
            const prog = classProgressMap[cls.id];
            const subCount = prog?.stats.submitted || 0;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setDistClassFilter(cls.id)}
                className={`px-3 py-1.5 text-label-md font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  distClassFilter === cls.id
                    ? "bg-action-add text-on-action-add"
                    : "bg-light-surface text-light-on-surface-variant hover:text-light-on-surface"
                }`}
              >
                {cls.name} ({subCount})
              </button>
            );
          })}
        </div>
      </div>

      {stats.total === 0 ? (
        <div className="py-12 text-center text-body-sm text-light-on-surface-variant bg-light-surface border border-light-outline-variant">
          Chưa có bài thi nào được nộp cho {activeClassName}.
        </div>
      ) : (
        <>
          {/* Hàng chỉ số nhanh */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-xs">
            <div className="p-3 bg-action-add-container">
              <span className="text-xs font-bold text-on-action-add-container uppercase tracking-wider block mb-0.5">
                Điểm trung bình
              </span>
              <span className="font-mono text-xl font-bold text-on-action-add-container tabular-nums">{stats.avgScore}</span>
              <span className="font-sans text-xs text-on-action-add-container block tabular-nums">/ {exam?.totalPoints || 10}đ</span>
            </div>

            <div className="p-3 bg-light-surface border border-light-outline-variant">
              <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-0.5">
                Điểm trung vị
              </span>
              <span className="font-mono text-xl font-bold text-light-on-surface tabular-nums">{stats.medianScore}</span>
            </div>

            <div className="p-3 bg-light-surface border border-light-outline-variant">
              <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-0.5">
                Cao / Thấp nhất
              </span>
              <div className="flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-xl font-bold text-light-success">{stats.maxScore}</span>
                <span className="text-light-outline">/</span>
                <span className="text-base font-bold text-light-error">{stats.minScore}</span>
              </div>
            </div>

            <div className="p-3 bg-light-success-container">
              <span className="text-xs font-bold text-on-success-container uppercase tracking-wider block mb-0.5">
                Tỉ lệ đạt (≥ 5.0)
              </span>
              <span className="font-mono text-xl font-bold text-on-success-container tabular-nums">{stats.passRate}%</span>
              <span className="font-mono text-xs text-on-success-container block tabular-nums">{stats.passCount} / {stats.total} HS</span>
            </div>

            <div className="p-3 bg-light-surface border border-light-outline-variant">
              <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-0.5">
                Khá & Giỏi (≥ 6.5)
              </span>
              <span className="font-mono text-xl font-bold text-action-add tabular-nums">{stats.goodRate}%</span>
              <span className="font-mono text-xs text-light-on-surface-variant block tabular-nums">{stats.goodCount} / {stats.total} HS</span>
            </div>

            <div className="p-3 bg-slate-900 text-white">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider block mb-0.5">
                Xuất sắc (≥ 8.0)
              </span>
              <span className="font-mono text-xl font-bold text-white tabular-nums">{stats.excellentRate}%</span>
              <span className="font-mono text-xs text-slate-300 block tabular-nums">{stats.excellentCount} / {stats.total} HS</span>
            </div>
          </div>

          {/* BIỂU ĐỒ PHỔ ĐIỂM HISTOGRAM */}
          <div className="p-gutter-md bg-light-surface border border-light-outline-variant">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="font-headline text-label-lg font-bold text-light-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-action-add">bar_chart</span>
                  Phổ điểm: {activeClassName} (<span className="font-mono tabular-nums">{stats.total}</span> bài nộp)
                </h4>
              </div>
              <span className="font-mono text-xs font-bold text-light-on-surface-variant bg-light-surface-container-lowest px-2 py-0.5 border border-light-outline-variant">
                Thang điểm 10
              </span>
            </div>

            {/* Trục cột biểu đồ */}
            <div className="grid grid-cols-10 gap-1 sm:gap-2 h-44 sm:h-52 pt-6 pb-2 items-end">
              {stats.buckets.map((b, idx) => {
                const heightPercent =
                  maxBucketCount > 0 ? Math.max((b.count / maxBucketCount) * 100, b.count > 0 ? 10 : 4) : 4;

                return (
                  <div key={idx} className="flex flex-col items-center h-full justify-end group relative">
                    {/* Tooltip khi hover */}
                    <div className="absolute -top-11 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900 text-white text-xs px-2 py-1 pointer-events-none whitespace-nowrap z-20 shadow-sm">
                      Khoảng {b.label}đ: <strong className="font-mono tabular-nums">{b.count} HS</strong> ({b.percent}%)
                    </div>

                    {/* Số lượng HS hiển thị trên đỉnh cột */}
                    <span
                      className={`font-mono text-xs font-bold mb-1 tabular-nums ${
                        b.count > 0 ? "text-light-on-surface" : "text-transparent"
                      }`}
                    >
                      {b.count}
                    </span>

                    {/* Cột Bar */}
                    <div className="w-full bg-light-surface-container border border-light-outline-variant h-full flex items-end">
                      <div
                        className={`w-full transition-all duration-500 ${
                          b.count > 0 ? "bg-action-add group-hover:bg-action-add-hover" : "bg-light-outline-variant"
                        }`}
                        style={{ height: `${heightPercent}%` }}
                      />
                    </div>

                    {/* Nhãn khoảng điểm */}
                    <span className="font-mono text-xs font-bold text-light-on-surface mt-2 tracking-tight text-center tabular-nums">
                      {b.label}
                    </span>
                    <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                      {b.percent}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* BẢNG XẾP LOẠI HỌC LỰC & SO SÁNH LỚP */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <div className="p-gutter-md bg-light-surface border border-light-outline-variant space-y-3">
              <h4 className="font-headline text-label-lg font-bold text-light-on-surface flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-light-warning">workspace_premium</span>
                Phân loại chất lượng học lực ({activeClassName})
              </h4>
              <div className="space-y-2">
                {stats.classifications.map((c, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-light-on-surface">{c.label}</span>
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 text-xs font-mono font-bold border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface tabular-nums">
                          {c.count} HS
                        </span>
                        <span className="font-mono font-bold text-light-on-surface text-xs w-9 text-right tabular-nums">
                          {c.percent}%
                        </span>
                      </div>
                    </div>
                    <div className="w-full bg-light-surface-container border border-light-outline-variant h-2 overflow-hidden">
                      <div
                        className="bg-light-primary h-full transition-all"
                        style={{ width: `${c.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* BẢNG SO SÁNH GIỮA CÁC LỚP */}
            <div className="p-gutter-md bg-light-surface border border-light-outline-variant flex flex-col justify-between">
              <div>
                <h4 className="font-headline text-label-lg font-bold text-light-on-surface flex items-center gap-1.5 mb-2">
                  <span className="material-symbols-outlined text-[16px] text-action-add">school</span>
                  So sánh chất lượng giữa các lớp được giao
                </h4>
                <div className="overflow-x-auto border border-light-outline-variant bg-light-surface-container-lowest">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-light-surface text-light-on-surface-variant uppercase text-xs font-bold border-b border-light-outline-variant">
                      <tr>
                        <th className="py-2 px-2.5">Lớp</th>
                        <th className="py-2 px-2">Đã nộp</th>
                        <th className="py-2 px-2">Điểm TB</th>
                        <th className="py-2 px-2">Max / Min</th>
                        <th className="py-2 px-2 text-right">Đạt (≥5)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {assignedClasses.map((cls) => {
                        const prog = classProgressMap[cls.id];
                        const subCount = prog?.stats.submitted || 0;
                        const totCount = prog?.stats.total || cls.studentCount || 0;
                        const avg = prog?.stats.avgScore || "0";
                        const max = prog?.stats.maxScore || 0;
                        const min = prog?.stats.minScore || 0;

                        return (
                          <tr
                            key={cls.id}
                            onClick={() => setDistClassFilter(cls.id)}
                            className={`cursor-pointer hover:bg-light-surface transition-colors ${
                              distClassFilter === cls.id ? "bg-action-add-container font-bold" : ""
                            }`}
                          >
                            <td className="py-2 px-2.5 font-bold text-light-on-surface">
                              {cls.name}
                            </td>
                            <td className="py-2 px-2 font-mono text-light-on-surface-variant tabular-nums">
                              {subCount}/{totCount}
                            </td>
                            <td className="py-2 px-2 font-mono font-bold text-action-add tabular-nums">
                              {avg}
                            </td>
                            <td className="py-2 px-2 font-mono text-light-on-surface-variant tabular-nums">
                              {max} / {min}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <span className="font-mono text-light-success font-bold tabular-nums">
                                {totCount > 0 ? Math.round((subCount / totCount) * 100) : 0}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// =============================================================
// COMPONENT 2: PHÂN TÍCH CÂU HỎI & LỌC CÂU CÓ TỈ LỆ SAI NHIỀU NHẤT
// =============================================================
function QuestionErrorAnalysisSection({
  currentClassId,
  questions,
  attempts,
  assignedClasses,
  answerKeys,
  classProgressMap,
}: {
  currentClassId: string;
  questions: Question[];
  attempts: Attempt[];
  assignedClasses: ClassRoom[];
  answerKeys: Record<string, AnswerKey>;
  classProgressMap: Record<string, any>;
}) {
  const [qClassFilter, setQClassFilter] = useState<string>(currentClassId);
  const [sortBy, setSortBy] = useState<"wrong_desc" | "wrong_asc" | "order_asc" | "wrong_count">("wrong_desc");
  const [severityFilter, setSeverityFilter] = useState<"all" | "danger" | "warning" | "good">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedExplanations, setExpandedExplanations] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setQClassFilter(currentClassId);
  }, [currentClassId]);

  // Lọc bài nộp theo lớp
  const targetSubmissions = useMemo(() => {
    if (qClassFilter === "all") {
      return attempts.filter((a) => a.status === "submitted");
    }
    const prog = classProgressMap[qClassFilter];
    if (prog && prog.students.length > 0) {
      const studentIdsInClass = new Set(prog.students.map((s: any) => s.student.studentId));
      return attempts.filter(
        (a) => a.status === "submitted" && (a.classId === qClassFilter || studentIdsInClass.has(a.studentId))
      );
    }
    return attempts.filter((a) => a.status === "submitted" && a.classId === qClassFilter);
  }, [attempts, qClassFilter, classProgressMap]);

  // Tính thống kê câu hỏi
  const allQuestionStats = useMemo(() => {
    return computeQuestionErrorStats(questions, targetSubmissions, answerKeys);
  }, [questions, targetSubmissions, answerKeys]);

  // Đếm các mức độ sai
  const dangerCount = allQuestionStats.filter((q) => q.wrongPercent >= 50).length;
  const warningCount = allQuestionStats.filter((q) => q.wrongPercent >= 30 && q.wrongPercent < 50).length;
  const goodCount = allQuestionStats.filter((q) => q.wrongPercent < 30).length;

  // Lọc và sắp xếp
  const filteredQuestions = useMemo(() => {
    let list = [...allQuestionStats];

    if (severityFilter === "danger") {
      list = list.filter((q) => q.wrongPercent >= 50);
    } else if (severityFilter === "warning") {
      list = list.filter((q) => q.wrongPercent >= 30 && q.wrongPercent < 50);
    } else if (severityFilter === "good") {
      list = list.filter((q) => q.wrongPercent < 30);
    }

    const s = searchTerm.trim().toLowerCase();
    if (s) {
      list = list.filter((q) => {
        const textMatch = q.question.text && q.question.text.toLowerCase().includes(s);
        const indexMatch = `câu ${q.originalIndex}`.includes(s) || `${q.originalIndex}` === s;
        return textMatch || indexMatch;
      });
    }

    if (sortBy === "wrong_desc") {
      list.sort((a, b) => b.wrongPercent - a.wrongPercent || b.wrongCount - a.wrongCount);
    } else if (sortBy === "wrong_asc") {
      list.sort((a, b) => a.wrongPercent - b.wrongPercent || a.wrongCount - b.wrongCount);
    } else if (sortBy === "order_asc") {
      list.sort((a, b) => a.originalIndex - b.originalIndex);
    } else if (sortBy === "wrong_count") {
      list.sort((a, b) => b.wrongCount - a.wrongCount || b.wrongPercent - a.wrongPercent);
    }

    return list;
  }, [allQuestionStats, severityFilter, searchTerm, sortBy]);

  const activeClassName =
    qClassFilter === "all"
      ? "Toàn bộ các lớp"
      : assignedClasses.find((c) => c.id === qClassFilter)?.name || "Lớp đã chọn";

  const toggleExplanation = (qId: string) => {
    setExpandedExplanations((prev) => ({
      ...prev,
      [qId]: !prev[qId],
    }));
  };

  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md space-y-gutter-md">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <span className="p-1.5 bg-light-error-container text-on-error-container inline-flex">
              <span className="material-symbols-outlined text-[18px]">warning</span>
            </span>
            <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
              Phân tích câu hỏi sai
            </h3>
          </div>
          <p className="text-body-sm text-light-on-surface-variant">
            Thống kê theo tỉ lệ sai
          </p>
        </div>

        {/* Bộ chọn lớp */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          <button
            type="button"
            onClick={() => setQClassFilter("all")}
            className={`px-3 py-1.5 text-label-md font-bold whitespace-nowrap transition-colors cursor-pointer ${
              qClassFilter === "all"
                ? "bg-slate-900 text-on-slate-900"
                : "bg-light-surface text-light-on-surface-variant hover:text-light-on-surface"
            }`}
          >
            Tất cả các lớp
          </button>
          {assignedClasses.map((cls) => {
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setQClassFilter(cls.id)}
                className={`px-3 py-1.5 text-label-md font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  qClassFilter === cls.id
                    ? "bg-light-error text-light-on-error"
                    : "bg-light-surface text-light-on-surface-variant hover:text-light-on-surface"
                }`}
              >
                {cls.name}
              </button>
            );
          })}
        </div>
      </div>

      {targetSubmissions.length === 0 ? (
        <div className="py-12 text-center text-body-sm text-light-on-surface-variant bg-light-surface border border-light-outline-variant">
          Chưa có bài nộp nào của {activeClassName} để thống kê câu hỏi sai.
        </div>
      ) : (
        <>
          {/* Thẻ đếm mức độ sai */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs">
            <button
              type="button"
              onClick={() => setSeverityFilter("all")}
              className={`p-3.5 text-left transition-colors cursor-pointer ${
                severityFilter === "all"
                  ? "bg-slate-900 text-on-slate-900"
                  : "bg-light-surface text-light-on-surface hover:bg-light-surface-container-low"
              }`}
            >
              <span className="text-xs font-bold uppercase tracking-wider block opacity-80 mb-0.5">
                Tổng số câu hỏi
              </span>
              <span className="font-sans text-headline-lg font-bold tabular-nums">{questions.length} câu</span>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter("danger")}
              className={`p-3.5 text-left transition-colors cursor-pointer ${
                severityFilter === "danger"
                  ? "bg-light-error text-light-on-error"
                  : "bg-light-error-container text-on-error-container hover:opacity-90"
              }`}
            >
              <span className="text-xs font-bold uppercase tracking-wider block opacity-80 mb-0.5">
                Sai ≥ 50%
              </span>
              <span className="font-sans text-headline-lg font-bold tabular-nums">{dangerCount} câu</span>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter("warning")}
              className={`p-3.5 text-left transition-colors cursor-pointer ${
                severityFilter === "warning"
                  ? "bg-light-warning text-white"
                  : "bg-light-warning-container text-on-warning-container hover:opacity-90"
              }`}
            >
              <span className="text-xs font-bold uppercase tracking-wider block opacity-80 mb-0.5">
                Sai 30% - 49%
              </span>
              <span className="font-sans text-headline-lg font-bold tabular-nums">{warningCount} câu</span>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter("good")}
              className={`p-3.5 text-left transition-colors cursor-pointer ${
                severityFilter === "good"
                  ? "bg-light-success text-light-on-success"
                  : "bg-light-success-container text-on-success-container hover:opacity-90"
              }`}
            >
              <span className="text-xs font-bold uppercase tracking-wider block opacity-80 mb-0.5">
                Sai &lt; 30%
              </span>
              <span className="font-sans text-headline-lg font-bold tabular-nums">{goodCount} câu</span>
            </button>
          </div>

          {/* Thanh công cụ: Sắp xếp, Bộ lọc & Tìm kiếm */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 bg-light-surface border border-light-outline-variant">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label-md font-bold text-light-on-surface flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]">tune</span>
                Sắp xếp:
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-1.5 border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-on-surface focus:outline-none focus:border-light-primary"
              >
                <option value="wrong_desc">Tỉ lệ sai cao nhất</option>
                <option value="wrong_count">Số HS sai nhiều nhất</option>
                <option value="wrong_asc">Tỉ lệ đúng cao nhất</option>
                <option value="order_asc">Thứ tự trong đề</option>
              </select>

              <span className="text-light-outline">|</span>

              <div className="flex items-center gap-1">
                {(["all", "danger", "warning", "good"] as const).map((sev) => {
                  const labels = {
                    all: "Tất cả",
                    danger: "Sai ≥ 50%",
                    warning: "Sai 30-49%",
                    good: "Sai < 30%",
                  };
                  return (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                        severityFilter === sev
                          ? "bg-slate-900 text-on-slate-900"
                          : "bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface"
                      }`}
                    >
                      {labels[sev]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative w-full md:w-64">
              <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2">
                search
              </span>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm theo nội dung, câu..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-light-surface-container-lowest border border-light-outline-variant focus:outline-none focus:border-light-primary"
              />
            </div>
          </div>

          {/* DANH SÁCH THẺ CÂU HỎI */}
          {filteredQuestions.length === 0 ? (
            <div className="py-8 text-center text-body-sm text-light-on-surface-variant bg-light-surface border border-light-outline-variant">
              Không có câu hỏi nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="space-y-gutter-sm">
              {filteredQuestions.map((item) => {
                const isDanger = item.wrongPercent >= 50;
                const isWarning = item.wrongPercent >= 30 && item.wrongPercent < 50;
                const isExpanded = Boolean(expandedExplanations[item.question.id]);

                return (
                  <div
                    key={item.question.id}
                    className={`p-gutter-md border transition-colors ${
                      isDanger
                        ? "bg-light-surface-container-lowest border-light-error"
                        : isWarning
                        ? "bg-light-surface-container-lowest border-light-warning"
                        : "bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary"
                    }`}
                  >
                    {/* Header câu hỏi */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 text-xs font-mono font-bold bg-slate-900 text-on-slate-900">
                          Câu {item.originalIndex}
                        </span>
                        <span className="font-mono text-xs font-bold text-light-on-surface-variant tabular-nums">
                          ({item.question.points} điểm)
                        </span>
                        <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                          • {item.answeredCount} học sinh đã làm
                        </span>
                      </div>

                      {/* Huy hiệu tỉ lệ sai */}
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold ${
                            isDanger
                              ? "bg-light-error-container text-on-error-container"
                              : isWarning
                              ? "bg-light-warning-container text-on-warning-container"
                              : "bg-light-success-container text-on-success-container"
                          }`}
                        >
                          Tỉ lệ sai:{" "}
                          <span className="font-mono text-sm font-bold tabular-nums">{item.wrongPercent}%</span>
                          <span className="font-mono text-xs font-semibold opacity-90 tabular-nums">
                            ({item.wrongCount}/{item.answeredCount} HS)
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Thanh Progress so sánh Đúng vs Sai */}
                    <div className="space-y-1 mb-4">
                      <div className="w-full bg-light-surface-container border border-light-outline-variant h-2.5 overflow-hidden flex">
                        <div
                          className="bg-light-success h-full transition-all"
                          style={{ width: `${item.correctPercent}%` }}
                          title={`Đúng: ${item.correctCount} HS (${item.correctPercent}%)`}
                        />
                        <div
                          className={`h-full transition-all ${isDanger ? "bg-light-error" : "bg-light-warning"}`}
                          style={{ width: `${item.wrongPercent}%` }}
                          title={`Sai: ${item.wrongCount} HS (${item.wrongPercent}%)`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="text-light-success font-bold">
                          Đúng: {item.correctCount} HS ({item.correctPercent}%)
                        </span>
                        <span className={isDanger ? "text-light-error font-bold" : "text-on-warning-container font-bold"}>
                          Sai: {item.wrongCount} HS ({item.wrongPercent}%)
                        </span>
                      </div>
                    </div>

                    {/* Nội dung câu hỏi */}
                    <div className="p-3.5 bg-light-surface border border-light-outline-variant mb-4 text-body-sm font-semibold text-light-on-surface leading-relaxed">
                      {item.question.text}
                      {item.question.imageUrl && (
                        <div className="mt-2">
                          <img
                            src={item.question.imageUrl}
                            alt="Hình ảnh câu hỏi"
                            className="max-h-48 border border-light-outline-variant object-contain"
                          />
                        </div>
                      )}
                    </div>

                    {/* PHÂN TÍCH CÁC PHƯƠNG ÁN LỰA CHỌN */}
                    {item.question.options && item.question.options.length > 0 && (
                      <div className="space-y-2 mb-3">
                        <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block">
                          Phân bố phương án
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {item.question.options.map((opt, optIdx) => {
                            const optKey = String(opt?.id || String.fromCharCode(97 + optIdx)).toLowerCase();
                            const count = item.optionCounts[optKey] || 0;
                            const pct = item.answeredCount > 0 ? Math.round((count / item.answeredCount) * 100) : 0;

                            const isCorrectOpt =
                              typeof item.correctVal === "string" &&
                              item.correctVal.trim().toLowerCase() === optKey;

                            const isDistractor =
                              item.mostCommonWrongOption &&
                              item.mostCommonWrongOption.id === optKey &&
                              !isCorrectOpt &&
                              item.mostCommonWrongOption.count > 0;

                            return (
                              <div
                                key={opt.id}
                                className={`p-2.5 border text-xs flex flex-col justify-between transition-colors ${
                                  isCorrectOpt
                                    ? "bg-light-success-container border-light-success"
                                    : isDistractor
                                    ? "bg-light-error-container border-light-error"
                                    : "bg-light-surface border-light-outline-variant"
                                }`}
                              >
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`w-6 h-6 flex items-center justify-center font-mono font-bold text-xs uppercase ${
                                          isCorrectOpt
                                            ? "bg-light-success text-light-on-success"
                                            : isDistractor
                                            ? "bg-light-error text-light-on-error"
                                            : "bg-light-surface-container-low text-light-on-surface"
                                        }`}
                                      >
                                        {opt.id}
                                      </span>
                                      <span className="font-bold text-light-on-surface line-clamp-1">{opt.text}</span>
                                    </div>

                                    {isCorrectOpt && (
                                      <span className="text-xs font-bold text-on-success-container bg-light-surface-container-lowest px-1.5 py-0.5 shrink-0">
                                        Đáp án đúng
                                      </span>
                                    )}
                                    {isDistractor && (
                                      <span className="text-xs font-bold text-on-error-container bg-light-surface-container-lowest px-1.5 py-0.5 shrink-0">
                                        Bẫy phổ biến nhất
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Mini bar */}
                                <div className="mt-2 space-y-1">
                                  <div className="w-full bg-light-surface-container-lowest border border-light-outline-variant h-1.5 overflow-hidden">
                                    <div
                                      className={`h-full transition-all ${
                                        isCorrectOpt
                                          ? "bg-light-success"
                                          : isDistractor
                                          ? "bg-light-error"
                                          : "bg-light-secondary"
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between font-mono text-xs text-light-on-surface-variant font-semibold tabular-nums">
                                    <span>{count} lượt chọn</span>
                                    <span>{pct}%</span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Nút xem lời giải chi tiết */}
                    {item.explanation && (
                      <div className="pt-2 border-t border-light-outline-variant">
                        <button
                          type="button"
                          onClick={() => toggleExplanation(item.question.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-action-add hover:underline cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">help</span>
                          {isExpanded ? "Ẩn lời giải chi tiết" : "Xem lời giải chi tiết"}
                          <span className="material-symbols-outlined text-[16px]">
                            {isExpanded ? "expand_less" : "expand_more"}
                          </span>
                        </button>
                        {isExpanded && (
                          <div className="mt-2 p-3 bg-action-add-container text-xs text-on-action-add-container leading-relaxed">
                            <span className="font-bold block mb-1">Lời giải / Hướng dẫn:</span>
                            {item.explanation}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function TeacherExamResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedClassParam = searchParams.get("classId") || "all";

  const [exam, setExam] = useState<Exam | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [assignedClasses, setAssignedClasses] = useState<ClassRoom[]>([]);
  const [answerKeys, setAnswerKeys] = useState<Record<string, AnswerKey>>({});
  const [loading, setLoading] = useState(true);

  // Active tab: "all" or specific classId
  const [selectedClassId, setSelectedClassId] = useState<string>(selectedClassParam);

  // Per-class progress state
  const [classProgressMap, setClassProgressMap] = useState<
    Record<
      string,
      {
        students: ClassStudentSubmission[];
        stats: {
          total: number;
          submitted: number;
          inProgress: number;
          notStarted: number;
          avgScore: string;
          maxScore: number;
          minScore: number;
        };
      }
    >
  >({});
  const [loadingClassProgress, setLoadingClassProgress] = useState(false);

  // Filter inside class student roster
  const [studentStatusFilter, setStudentStatusFilter] = useState<
    "all" | "submitted" | "in_progress" | "not_started"
  >("all");
  const [studentSearchTerm, setStudentSearchTerm] = useState("");

  const allClassesRef = useRef<ClassRoom[]>([]);
  const examRef = useRef<Exam | null>(null);

  useEffect(() => {
    if (!id) return;
    loadData(id);

    let isFirstSnapshot = true;
    const q = query(collection(db, "attempts"), where("examId", "==", id));
    const unsubscribe = onSnapshot(
      q,
      async (snap) => {
        if (isFirstSnapshot) {
          isFirstSnapshot = false;
          return;
        }
        const aList = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Attempt));
        aList.sort((a, b) => {
          const timeA = new Date(a.submittedAt || a.startedAt || 0).getTime();
          const timeB = new Date(b.submittedAt || b.startedAt || 0).getTime();
          return timeB - timeA;
        });
        setAttempts(aList);

        const cachedClasses =
          allClassesRef.current.length > 0 ? allClassesRef.current : await getClasses();
        allClassesRef.current = cachedClasses;
        const relevantClassIds = new Set([
          ...(examRef.current?.classIds || []),
          ...aList.map((a) => a.classId).filter(Boolean),
        ]);
        const cList = cachedClasses.filter((c) => relevantClassIds.has(c.id));
        if (cList.length > 0) {
          setAssignedClasses(cList);
          const map: Record<string, any> = {};
          await Promise.all(
            cList.map(async (cls) => {
              map[cls.id] = await getClassExamProgress(id, cls.id);
            })
          );
          setClassProgressMap(map);
        }
      },
      (err) => {
        console.warn("Lỗi theo dõi realtime bài nộp:", err);
      }
    );

    return () => unsubscribe();
  }, [id]);

  useEffect(() => {
    setSelectedClassId(selectedClassParam);
  }, [selectedClassParam]);

  async function loadData(examId: string) {
    setLoading(true);
    try {
      const [eDoc, aList, qList, allClasses, aKeysMap] = await Promise.all([
        getExamById(examId),
        getAttemptsByExamId(examId),
        getQuestionsByExamId(examId),
        getClasses(),
        getAnswerKeysByExamId(examId),
      ]);
      examRef.current = eDoc;
      allClassesRef.current = allClasses;
      setExam(eDoc);
      setAttempts(aList);
      setQuestions(qList);
      setAnswerKeys(aKeysMap || {});

      // Filter classes assigned to this exam or having student submissions
      const relevantClassIds = new Set([
        ...(eDoc?.classIds || []),
        ...aList.map((a) => a.classId).filter(Boolean),
      ]);
      const cList = allClasses.filter((c) => relevantClassIds.has(c.id));
      setAssignedClasses(cList);

      // Pre-load progress for all assigned classes
      if (cList.length > 0) {
        setLoadingClassProgress(true);
        const map: Record<string, any> = {};
        await Promise.all(
          cList.map(async (cls) => {
            const prog = await getClassExamProgress(examId, cls.id);
            map[cls.id] = prog;
          })
        );
        setClassProgressMap(map);
        setLoadingClassProgress(false);
      }
    } finally {
      setLoading(false);
    }
  }

  // Switch class tab
  const handleSelectClass = (cId: string) => {
    setSelectedClassId(cId);
    setStudentStatusFilter("all");
    setStudentSearchTerm("");
    if (cId === "all") {
      searchParams.delete("classId");
      setSearchParams(searchParams);
    } else {
      setSearchParams({ classId: cId });
    }
  };

  // Overall Statistics for "all" tab
  const submittedAttempts = attempts.filter((a) => a.status === "submitted");
  const totalSubmissions = submittedAttempts.length;

  const avgScore =
    totalSubmissions > 0
      ? (
          submittedAttempts.reduce((acc, a) => acc + (a.score || 0), 0) /
          totalSubmissions
        ).toFixed(2)
      : "0";

  const maxScoreAchieved =
    totalSubmissions > 0
      ? Math.max(...submittedAttempts.map((a) => a.score || 0))
      : 0;

  // Active class data when a class tab is selected
  const activeClass = assignedClasses.find((c) => c.id === selectedClassId);
  const activeClassProgress = activeClass ? classProgressMap[activeClass.id] : null;

  // Filter students within the active class
  const filteredClassStudents = useMemo(() => {
    if (!activeClassProgress) return [];
    let list = activeClassProgress.students;

    if (studentStatusFilter !== "all") {
      list = list.filter((s) => s.status === studentStatusFilter);
    }

    const q = studentSearchTerm.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          (s.student.studentName && s.student.studentName.toLowerCase().includes(q)) ||
          (s.student.studentEmail && s.student.studentEmail.toLowerCase().includes(q)) ||
          (s.student.studentCode && s.student.studentCode.toLowerCase().includes(q))
      );
    }

    return list;
  }, [activeClassProgress, studentStatusFilter, studentSearchTerm]);

  // Export handlers
  const handleExportAll = async () => {
    if (!exam) return;
    await exportResultsToExcel(exam.title, attempts);
  };

  const handleExportActiveClass = async () => {
    if (!exam || !activeClass || !activeClassProgress) return;
    await exportClassExamResultsToExcel(
      exam.title,
      activeClass.name,
      filteredClassStudents
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg">
          <Link
            to="/t/exams"
            className="inline-flex items-center gap-1.5 text-label-lg font-bold text-light-primary hover:underline transition-colors mb-4"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            Quay lại danh sách đề
          </Link>

          {/* Page Title & Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md pb-gutter-md mb-gutter-md border-b border-light-outline-variant">
            <div>
              <span className="inline-block text-xs font-bold uppercase tracking-wider text-light-on-surface-variant mb-1">
                GIÁO VIÊN • BẢNG ĐIỂM &amp; THỐNG KÊ
              </span>
              <h1 className="font-headline text-display-lg font-bold text-light-on-surface tracking-tight">
                {exam?.title}
              </h1>
              <p className="text-body-sm text-light-on-surface-variant mt-1">
                Thống kê kết quả • <span className="font-mono font-bold tabular-nums">{assignedClasses.length}</span> lớp được giao
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              <button
                type="button"
                onClick={() => id && loadData(id)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-light-surface-container-lowest hover:bg-light-surface-container text-light-on-surface font-bold text-xs border border-light-outline-variant transition-colors disabled:opacity-50 cursor-pointer"
                title="Làm mới để cập nhật các bài nộp mới nhất từ học sinh"
              >
                <span className={`material-symbols-outlined text-[16px] ${loading ? "animate-spin text-action-add" : "text-light-on-surface-variant"}`}>
                  refresh
                </span>
                Làm mới
              </button>

              {selectedClassId === "all" ? (
                <button
                  type="button"
                  onClick={handleExportAll}
                  disabled={attempts.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-light-success hover:bg-light-success-hover text-light-on-success font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">download</span>
                  Xuất toàn bộ bảng điểm (.xlsx)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleExportActiveClass}
                  disabled={!activeClassProgress || activeClassProgress.students.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-light-success hover:bg-light-success-hover text-light-on-success font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">download</span>
                  Xuất bảng điểm {activeClass?.name} (.xlsx)
                </button>
              )}
            </div>
          </div>

          {/* ================= CLASS SELECTOR TABS ================= */}
          <div className="flex items-center gap-1.5 mb-gutter-lg overflow-x-auto pb-2 border-b border-light-outline-variant">
            <button
              type="button"
              onClick={() => handleSelectClass("all")}
              className={`px-4 py-2.5 border text-label-md font-bold transition-colors whitespace-nowrap flex items-center gap-2 cursor-pointer ${
                selectedClassId === "all"
                  ? "bg-slate-900 text-on-slate-900 border-slate-900"
                  : "bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface border-light-outline-variant"
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">bar_chart</span>
              Tổng quan tất cả các lớp (<span className="font-mono tabular-nums">{totalSubmissions}</span> bài nộp)
            </button>

            {assignedClasses.map((cls) => {
              const prog = classProgressMap[cls.id];
              const submitted = prog?.stats.submitted || 0;
              const total = prog?.stats.total || cls.studentCount || 0;

              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => handleSelectClass(cls.id)}
                  className={`px-4 py-2.5 border text-label-md font-bold transition-colors whitespace-nowrap flex items-center gap-2 cursor-pointer ${
                    selectedClassId === cls.id
                      ? "bg-action-add text-on-action-add border-action-add"
                      : "bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container border-light-outline-variant"
                  }`}
                >
                  <span className="material-symbols-outlined text-[17px]">school</span>
                  <span>{cls.name}</span>
                  <span
                    className={`px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                      selectedClassId === cls.id
                        ? "bg-slate-900/20 text-white"
                        : "bg-action-add-container text-on-action-add-container"
                    }`}
                  >
                    {submitted}/{total} đã làm
                  </span>
                </button>
              );
            })}
          </div>

          {/* ================= VIEW A: KHI CHỌN MỘT LỚP CỤ THỂ ================= */}
          {selectedClassId !== "all" && activeClass && (
            <div className="space-y-gutter-md">
              {/* Thống kê tiến độ của riêng lớp này */}
              {loadingClassProgress ? (
                <div className="flex flex-col items-center justify-center p-12 bg-light-surface-container-lowest border border-light-outline-variant">
                  <div className="w-6 h-6 border-2 border-light-primary border-t-transparent animate-spin" />
                  <p className="text-body-sm text-light-on-surface-variant mt-2">
                    Đang tải danh sách học sinh của lớp {activeClass.name}...
                  </p>
                </div>
              ) : activeClassProgress ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
                    {/* Sĩ số lớp */}
                    <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                          Sĩ số lớp
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-display-lg font-bold text-light-on-surface tabular-nums">
                            {activeClassProgress.stats.total}
                          </span>
                          <span className="text-xs text-light-on-surface-variant font-semibold">học sinh</span>
                        </div>
                      </div>
                      <div className="w-10 h-10 bg-action-add-container text-on-action-add-container flex items-center justify-center">
                        <span className="material-symbols-outlined text-[20px]">groups</span>
                      </div>
                    </div>

                    {/* Đã nộp bài */}
                    <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                          Đã nộp bài
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-display-lg font-bold text-light-success tabular-nums">
                            {activeClassProgress.stats.submitted}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant font-semibold tabular-nums">
                            / {activeClassProgress.stats.total} (
                            {activeClassProgress.stats.total > 0
                              ? Math.round(
                                  (activeClassProgress.stats.submitted /
                                    activeClassProgress.stats.total) *
                                    100
                                )
                              : 0}
                            %)
                          </span>
                        </div>
                      </div>
                      <div className="w-10 h-10 bg-light-success-container text-on-success-container flex items-center justify-center">
                        <span className="material-symbols-outlined text-[20px]">check_circle</span>
                      </div>
                    </div>

                    {/* Chưa làm bài */}
                    <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                          Chưa làm bài
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-display-lg font-bold text-light-error tabular-nums">
                            {activeClassProgress.stats.notStarted}
                          </span>
                          <span className="text-xs text-light-on-surface-variant font-semibold">học sinh</span>
                        </div>
                      </div>
                      <div className="w-10 h-10 bg-light-error-container text-on-error-container flex items-center justify-center">
                        <span className="material-symbols-outlined text-[20px]">error</span>
                      </div>
                    </div>

                    {/* Điểm trung bình lớp */}
                    <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                          Điểm trung bình lớp
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-display-lg font-bold text-action-add tabular-nums">
                            {activeClassProgress.stats.avgScore}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant font-semibold tabular-nums">
                            / {exam?.totalPoints || 10}
                          </span>
                        </div>
                      </div>
                      <div className="w-10 h-10 bg-light-surface border border-light-outline-variant text-light-on-surface flex items-center justify-center">
                        <span className="material-symbols-outlined text-[20px]">trending_up</span>
                      </div>
                    </div>
                  </div>

                  {/* Thanh tiến độ hoàn thành bài thi của lớp */}
                  <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
                    <div className="flex items-center justify-between text-xs font-bold mb-2">
                      <span className="text-light-on-surface">Tiến độ nộp bài của lớp {activeClass.name}</span>
                      <span className="font-mono text-action-add tabular-nums">
                        {activeClassProgress.stats.submitted} / {activeClassProgress.stats.total} học sinh đã hoàn thành
                      </span>
                    </div>
                    <div className="w-full bg-light-surface border border-light-outline-variant h-2.5 overflow-hidden flex">
                      <div
                        className="bg-light-success h-full transition-all"
                        style={{
                          width: `${
                            activeClassProgress.stats.total > 0
                              ? (activeClassProgress.stats.submitted / activeClassProgress.stats.total) * 100
                              : 0
                          }%`,
                        }}
                        title={`Đã nộp: ${activeClassProgress.stats.submitted}`}
                      />
                      <div
                        className="bg-light-warning h-full transition-all"
                        style={{
                          width: `${
                            activeClassProgress.stats.total > 0
                              ? (activeClassProgress.stats.inProgress / activeClassProgress.stats.total) * 100
                              : 0
                          }%`,
                        }}
                        title={`Đang làm: ${activeClassProgress.stats.inProgress}`}
                      />
                    </div>
                    <div className="flex items-center gap-5 font-sans text-xs text-light-on-surface-variant mt-2 font-semibold tabular-nums">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 bg-light-success inline-block" />
                        Đã nộp: {activeClassProgress.stats.submitted}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 bg-light-warning inline-block" />
                        Đang làm: {activeClassProgress.stats.inProgress}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 bg-light-outline-variant inline-block" />
                        Chưa làm: {activeClassProgress.stats.notStarted}
                      </span>
                    </div>
                  </div>

                  {/* Phổ điểm riêng của lớp này */}
                  <ScoreDistributionSection
                    currentClassId={activeClass.id}
                    assignedClasses={assignedClasses}
                    attempts={attempts}
                    classProgressMap={classProgressMap}
                    exam={exam}
                  />

                  {/* Phân tích câu hỏi & Lọc câu có tỉ lệ sai nhiều nhất của lớp này */}
                  <QuestionErrorAnalysisSection
                    currentClassId={activeClass.id}
                    questions={questions}
                    attempts={attempts}
                    assignedClasses={assignedClasses}
                    answerKeys={answerKeys}
                    classProgressMap={classProgressMap}
                  />

                  {/* Thanh lọc & tìm kiếm học sinh của lớp */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant p-gutter-sm">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {[
                        { id: "all", label: "Tất cả học sinh", count: activeClassProgress.stats.total },
                        { id: "submitted", label: "Đã nộp bài", count: activeClassProgress.stats.submitted },
                        { id: "in_progress", label: "Đang làm", count: activeClassProgress.stats.inProgress },
                        { id: "not_started", label: "Chưa làm bài", count: activeClassProgress.stats.notStarted },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStudentStatusFilter(tab.id as any)}
                          className={`px-3 py-1.5 border text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                            studentStatusFilter === tab.id
                              ? "bg-slate-900 text-on-slate-900 border-slate-900"
                              : "bg-light-surface text-light-on-surface-variant hover:text-light-on-surface border-light-outline-variant"
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                              studentStatusFilter === tab.id
                                ? "bg-white/20 text-white"
                                : "bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant"
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-72">
                      <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2">
                        search
                      </span>
                      <input
                        type="text"
                        value={studentSearchTerm}
                        onChange={(e) => setStudentSearchTerm(e.target.value)}
                        placeholder="Tìm học sinh theo tên, mã..."
                        className="w-full pl-9 pr-3.5 py-2 border border-light-outline-variant bg-light-surface text-xs text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary"
                      />
                    </div>
                  </div>

                  {/* BẢNG CHI TIẾT HỌC SINH CỦA LỚP */}
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
                    <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between bg-light-surface">
                      <div>
                        <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                          Danh sách học sinh lớp {activeClass.name}
                        </h3>
                        <p className="font-sans text-xs text-light-on-surface-variant mt-0.5 tabular-nums">
                          Hiển thị {filteredClassStudents.length} / {activeClassProgress.stats.total} học sinh
                        </p>
                      </div>
                    </div>

                    {filteredClassStudents.length === 0 ? (
                      <div className="p-12 text-center text-light-on-surface-variant text-sm">
                        Không có học sinh nào trong bộ lọc này.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-light-surface text-light-on-surface-variant font-bold uppercase tracking-wider border-b border-light-outline-variant text-xs">
                            <tr>
                              <th className="py-3 px-4 w-14">STT</th>
                              <th className="py-3 px-4">Học sinh</th>
                              <th className="py-3 px-4">Mã HS / Email</th>
                              <th className="py-3 px-4">Trạng thái bài</th>
                              <th className="py-3 px-4">Điểm số</th>
                              <th className="py-3 px-4">Lần làm</th>
                              <th className="py-3 px-4">Thời gian nộp</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-light-outline-variant text-light-on-surface">
                            {filteredClassStudents.map((item, idx) => {
                              const isSubmitted = item.status === "submitted";
                              const isInProgress = item.status === "in_progress";
                              const isNotStarted = item.status === "not_started";

                              return (
                                <tr
                                  key={item.student.studentId}
                                  className={`transition-colors hover:bg-light-surface ${
                                    isNotStarted ? "bg-light-error-container/30" : ""
                                  }`}
                                >
                                  <td className="py-3.5 px-4 font-mono text-light-on-surface-variant font-semibold tabular-nums">
                                    {idx + 1}
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <div className="flex items-center gap-3">
                                      <div
                                        className={`w-8 h-8 flex items-center justify-center text-xs font-bold shrink-0 ${
                                          isSubmitted
                                            ? "bg-light-success-container text-on-success-container"
                                            : isInProgress
                                            ? "bg-light-warning-container text-on-warning-container"
                                            : "bg-light-surface text-light-on-surface-variant"
                                        }`}
                                      >
                                        {item.student.studentName.charAt(0).toUpperCase()}
                                      </div>
                                      <span className="font-bold text-light-on-surface text-sm">
                                        {item.student.studentName}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-3.5 px-4">
                                    <div className="space-y-0.5">
                                      {item.student.studentCode && (
                                        <span className="font-mono text-xs font-bold text-light-on-surface block tabular-nums">
                                          {item.student.studentCode}
                                        </span>
                                      )}
                                      <span className="text-light-on-surface-variant text-xs block">
                                        {item.student.studentEmail || "—"}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-3.5 px-4">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold ${
                                        isSubmitted
                                          ? "bg-light-success-container text-on-success-container"
                                          : isInProgress
                                          ? "bg-light-warning-container text-on-warning-container"
                                          : "bg-light-error-container text-on-error-container"
                                      }`}
                                    >
                                      <span className="material-symbols-outlined text-[14px]">
                                        {isSubmitted
                                          ? "check_circle"
                                          : isInProgress
                                          ? "schedule"
                                          : "error"}
                                      </span>
                                      {isSubmitted ? "Đã nộp bài" : isInProgress ? "Đang làm bài" : "Chưa làm bài"}
                                    </span>
                                  </td>

                                  <td className="py-3.5 px-4 font-mono tabular-nums">
                                    {isSubmitted && item.score !== null && item.score !== undefined ? (
                                      <div>
                                        <span className="font-bold text-sm text-action-add">
                                          {item.score}
                                        </span>
                                        <span className="text-light-on-surface-variant text-xs">
                                          {" "}
                                          / {item.maxScore || exam?.totalPoints || 10}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-light-outline">—</span>
                                    )}
                                  </td>

                                  <td className="py-3.5 px-4 font-sans text-light-on-surface-variant tabular-nums">
                                    {isSubmitted
                                      ? `Lần ${item.attempt?.attemptNo || 1}`
                                      : isInProgress
                                      ? "Đang thi"
                                      : "—"}
                                  </td>

                                  <td className="py-3.5 px-4 font-mono text-light-on-surface-variant">
                                    {item.submittedAt ? formatDate(item.submittedAt) : "—"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* ================= VIEW B: TỔNG QUAN TẤT CẢ CÁC LỚP ================= */}
          {selectedClassId === "all" && (
            <div className="space-y-gutter-lg">
              {/* Cards Tổng quan chung */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-gutter-sm">
                <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
                  <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                    Tổng bài đã nộp
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-display-lg font-bold text-light-on-surface tabular-nums">
                      {totalSubmissions}
                    </span>
                    <span className="material-symbols-outlined text-[22px] text-action-add">groups</span>
                  </div>
                </div>

                <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
                  <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                    Điểm trung bình chung
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-display-lg font-bold text-light-on-surface tabular-nums">
                      {avgScore}
                    </span>
                    <span className="material-symbols-outlined text-[22px] text-action-add">trending_up</span>
                  </div>
                </div>

                <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
                  <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                    Điểm cao nhất
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-display-lg font-bold text-light-success tabular-nums">
                      {maxScoreAchieved} / {exam?.totalPoints || 10}
                    </span>
                    <span className="material-symbols-outlined text-[22px] text-light-success">workspace_premium</span>
                  </div>
                </div>

                <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
                  <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block mb-1">
                    Tổng số câu hỏi
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-display-lg font-bold text-light-on-surface tabular-nums">
                      {questions.length}
                    </span>
                    <span className="material-symbols-outlined text-[22px] text-light-warning">quiz</span>
                  </div>
                </div>
              </div>

              {/* Tóm tắt từng lớp đã giao (Quick Class Breakdown) */}
              {assignedClasses.length > 0 && (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md">
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface mb-4">
                    Tiến độ theo lớp
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
                    {assignedClasses.map((cls) => {
                      const prog = classProgressMap[cls.id];
                      const submitted = prog?.stats.submitted || 0;
                      const total = prog?.stats.total || cls.studentCount || 0;
                      const percent = total > 0 ? Math.round((submitted / total) * 100) : 0;
                      const clsAvg = prog?.stats.avgScore || "0";

                      return (
                        <div
                          key={cls.id}
                          className="p-gutter-md bg-light-surface border border-light-outline-variant hover:border-light-primary transition-colors flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-headline font-bold text-light-on-surface text-base">{cls.name}</span>
                              <span className="px-2 py-0.5 font-mono text-xs font-bold bg-light-surface-container-lowest text-action-add border border-light-outline-variant tabular-nums">
                                {percent}% nộp bài
                              </span>
                            </div>

                            <div className="w-full bg-light-surface-container border border-light-outline-variant h-2 overflow-hidden mb-3">
                              <div
                                className="bg-light-success h-full transition-all"
                                style={{ width: `${percent}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between text-xs text-light-on-surface-variant mb-4 font-sans tabular-nums">
                              <span>
                                Đã nộp: <strong className="text-light-on-surface">{submitted}</strong> / {total} HS
                              </span>
                              <span>
                                Điểm TB: <strong className="text-action-add">{clsAvg}</strong>
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSelectClass(cls.id)}
                            className="w-full py-2 bg-light-surface-container-lowest hover:bg-light-primary hover:text-light-on-primary text-light-on-surface font-bold text-xs border border-light-outline-variant transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            Xem danh sách học sinh
                            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ================= PHỔ ĐIỂM TOÀN BỘ CÁC LỚP & CHỌN LỚP ================= */}
              <ScoreDistributionSection
                currentClassId="all"
                assignedClasses={assignedClasses}
                attempts={attempts}
                classProgressMap={classProgressMap}
                exam={exam}
              />

              {/* ================= PHÂN TÍCH CÂU HỎI & LỌC CÂU CÓ TỈ LỆ SAI NHIỀU NHẤT ================= */}
              <QuestionErrorAnalysisSection
                currentClassId="all"
                questions={questions}
                attempts={attempts}
                assignedClasses={assignedClasses}
                answerKeys={answerKeys}
                classProgressMap={classProgressMap}
              />

              {/* Bảng điểm chi tiết toàn bộ các lượt làm bài */}
              <div className="bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
                <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between bg-light-surface">
                  <div>
                    <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                      Toàn bộ lượt thi đã nộp
                    </h3>
                    <span className="font-sans text-xs text-light-on-surface-variant tabular-nums">
                      Tổng cộng {attempts.length} lượt thi đã ghi nhận
                    </span>
                  </div>
                </div>

                {attempts.length === 0 ? (
                  <div className="p-12 text-center text-light-on-surface-variant text-sm">
                    Chưa có học sinh nào làm bài thi này.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-light-surface text-light-on-surface-variant font-bold uppercase tracking-wider border-b border-light-outline-variant text-xs">
                        <tr>
                          <th className="py-3 px-4">Học sinh</th>
                          <th className="py-3 px-4">Lớp</th>
                          <th className="py-3 px-4">Lần làm</th>
                          <th className="py-3 px-4">Điểm số</th>
                          <th className="py-3 px-4">Thời lượng</th>
                          <th className="py-3 px-4">Thời điểm nộp</th>
                          <th className="py-3 px-4">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant text-light-on-surface">
                        {attempts.map((att) => {
                          let durationStr = "—";
                          if (att.startedAt && att.submittedAt) {
                            const start = new Date(att.startedAt).getTime();
                            const end = new Date(att.submittedAt).getTime();
                            const mins = Math.round((end - start) / 60000);
                            durationStr = `${mins} phút`;
                          }

                          const matchedClassName =
                            assignedClasses.find((c) => c.id === att.classId)?.name ||
                            att.classId ||
                            "—";

                          return (
                            <tr key={att.id} className="hover:bg-light-surface transition-colors">
                              <td className="py-3.5 px-4 font-bold text-light-on-surface">
                                {att.studentName || "Học sinh"}
                              </td>
                              <td className="py-3.5 px-4 font-semibold text-light-on-surface-variant">
                                {matchedClassName}
                              </td>
                              <td className="py-3.5 px-4 font-sans font-semibold text-light-on-surface-variant tabular-nums">
                                Lần {att.attemptNo || 1}
                              </td>
                              <td className="py-3.5 px-4 font-mono tabular-nums">
                                <span className="font-bold text-sm text-action-add">
                                  {att.score !== null ? att.score : "—"}
                                </span>
                                <span className="text-light-on-surface-variant text-xs">
                                  {" "}
                                  / {att.maxScore || 10}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 font-sans text-light-on-surface-variant tabular-nums">
                                {durationStr}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-light-on-surface-variant">
                                {formatDate(att.submittedAt)}
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2.5 py-1 text-xs font-bold ${
                                    att.status === "submitted"
                                      ? "bg-light-success-container text-on-success-container"
                                      : att.status === "expired"
                                      ? "bg-light-error-container text-on-error-container"
                                      : "bg-light-warning-container text-on-warning-container"
                                  }`}
                                >
                                  {att.status === "submitted"
                                    ? "Đã nộp"
                                    : att.status === "expired"
                                    ? "Hết giờ"
                                    : "Đang làm"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
