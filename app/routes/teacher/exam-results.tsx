import React, { useEffect, useState, useMemo } from "react";
import { useParams, useSearchParams, Link } from "react-router";
import { Navbar } from "../../components/Navbar";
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
        { label: "0 - <1", min: 0, max: 1, count: 0, percent: 0, color: "from-rose-500 to-rose-400" },
        { label: "1 - <2", min: 1, max: 2, count: 0, percent: 0, color: "from-rose-500 to-rose-400" },
        { label: "2 - <3", min: 2, max: 3, count: 0, percent: 0, color: "from-rose-500 to-rose-400" },
        { label: "3 - <4", min: 3, max: 4, count: 0, percent: 0, color: "from-amber-500 to-amber-400" },
        { label: "4 - <5", min: 4, max: 5, count: 0, percent: 0, color: "from-amber-500 to-amber-400" },
        { label: "5 - <6", min: 5, max: 6, count: 0, percent: 0, color: "from-yellow-500 to-amber-400" },
        { label: "6 - <7", min: 6, max: 7, count: 0, percent: 0, color: "from-sky-500 to-blue-400" },
        { label: "7 - <8", min: 7, max: 8, count: 0, percent: 0, color: "from-blue-600 to-sky-400" },
        { label: "8 - <9", min: 8, max: 9, count: 0, percent: 0, color: "from-indigo-600 to-indigo-400" },
        { label: "9 - 10", min: 9, max: 10.01, count: 0, percent: 0, color: "from-emerald-600 to-teal-400" },
      ],
      classifications: [
        { label: "Kém (< 3.0đ)", count: 0, percent: 0, badge: "bg-rose-100 text-rose-700 border-rose-200", bar: "bg-rose-500" },
        { label: "Yếu (3.0 - 4.9đ)", count: 0, percent: 0, badge: "bg-amber-100 text-amber-700 border-amber-200", bar: "bg-amber-500" },
        { label: "Trung bình (5.0 - 6.4đ)", count: 0, percent: 0, badge: "bg-yellow-100 text-yellow-800 border-yellow-200", bar: "bg-yellow-500" },
        { label: "Khá (6.5 - 7.9đ)", count: 0, percent: 0, badge: "bg-blue-100 text-blue-700 border-blue-200", bar: "bg-blue-500" },
        { label: "Giỏi (8.0 - 8.9đ)", count: 0, percent: 0, badge: "bg-indigo-100 text-indigo-700 border-indigo-200", bar: "bg-indigo-500" },
        { label: "Xuất sắc (9.0 - 10đ)", count: 0, percent: 0, badge: "bg-emerald-100 text-emerald-700 border-emerald-200", bar: "bg-emerald-500" },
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
    { label: "0 - <1", min: 0, max: 1, color: "from-rose-500 to-rose-400" },
    { label: "1 - <2", min: 1, max: 2, color: "from-rose-500 to-rose-400" },
    { label: "2 - <3", min: 2, max: 3, color: "from-rose-500 to-rose-400" },
    { label: "3 - <4", min: 3, max: 4, color: "from-amber-500 to-amber-400" },
    { label: "4 - <5", min: 4, max: 5, color: "from-amber-500 to-amber-400" },
    { label: "5 - <6", min: 5, max: 6, color: "from-yellow-500 to-amber-400" },
    { label: "6 - <7", min: 6, max: 7, color: "from-sky-500 to-blue-400" },
    { label: "7 - <8", min: 7, max: 8, color: "from-blue-600 to-sky-400" },
    { label: "8 - <9", min: 8, max: 9, color: "from-indigo-600 to-indigo-400" },
    { label: "9 - 10", min: 9, max: 10.01, color: "from-emerald-600 to-teal-400" },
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
    { label: "Kém (< 3.0đ)", count: cKem, percent: Math.round((cKem / total) * 100), badge: "bg-rose-100 text-rose-700 border-rose-200", bar: "bg-rose-500" },
    { label: "Yếu (3.0 - 4.9đ)", count: cYeu, percent: Math.round((cYeu / total) * 100), badge: "bg-amber-100 text-amber-700 border-amber-200", bar: "bg-amber-500" },
    { label: "Trung bình (5.0 - 6.4đ)", count: cTB, percent: Math.round((cTB / total) * 100), badge: "bg-yellow-100 text-yellow-800 border-yellow-200", bar: "bg-yellow-500" },
    { label: "Khá (6.5 - 7.9đ)", count: cKha, percent: Math.round((cKha / total) * 100), badge: "bg-blue-100 text-blue-700 border-blue-200", bar: "bg-blue-500" },
    { label: "Giỏi (8.0 - 8.9đ)", count: cGioi, percent: Math.round((cGioi / total) * 100), badge: "bg-indigo-100 text-indigo-700 border-indigo-200", bar: "bg-indigo-500" },
    { label: "Xuất sắc (9.0 - 10đ)", count: cXS, percent: Math.round((cXS / total) * 100), badge: "bg-emerald-100 text-emerald-700 border-emerald-200", bar: "bg-emerald-500" },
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
      q.options.forEach((opt) => {
        optionCounts[opt.id.toLowerCase()] = 0;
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
    <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-1.5 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 inline-flex">
              <BarChart3 className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-slate-900 text-base">
              Phổ điểm & Phân phối chất lượng theo lớp
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Xem phân bố điểm thi (thang 10) và xếp loại học lực của từng lớp học phần hoặc toàn khối
          </p>
        </div>

        {/* Thanh chọn lớp cho Phổ điểm */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          <button
            type="button"
            onClick={() => setDistClassFilter("all")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              distClassFilter === "all"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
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
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  distClassFilter === cls.id
                    ? "bg-indigo-600 text-white shadow-md shadow-indigo-200"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {cls.name} ({subCount})
              </button>
            );
          })}
        </div>
      </div>

      {stats.total === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">
          Chưa có bài thi nào được nộp cho {activeClassName}.
        </div>
      ) : (
        <>
          {/* Hàng chỉ số nhanh */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-100/80">
              <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block mb-0.5">
                Điểm trung bình
              </span>
              <span className="text-xl font-black text-indigo-900">{stats.avgScore}</span>
              <span className="text-[10px] text-indigo-500 block">/ {exam?.totalPoints || 10}đ</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
                Điểm trung vị
              </span>
              <span className="text-xl font-black text-slate-900">{stats.medianScore}</span>
              <span className="text-[10px] text-slate-400 block">Mức điểm giữa</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
                Cao / Thấp nhất
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-xl font-black text-emerald-600">{stats.maxScore}</span>
                <span className="text-slate-300">/</span>
                <span className="text-base font-bold text-rose-500">{stats.minScore}</span>
              </div>
              <span className="text-[10px] text-slate-400 block">Điểm Max / Min</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-100/80">
              <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block mb-0.5">
                Tỉ lệ đạt (≥ 5.0)
              </span>
              <span className="text-xl font-black text-emerald-800">{stats.passRate}%</span>
              <span className="text-[10px] text-emerald-600 block">{stats.passCount} / {stats.total} HS</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-100/80">
              <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider block mb-0.5">
                Khá & Giỏi (≥ 6.5)
              </span>
              <span className="text-xl font-black text-blue-800">{stats.goodRate}%</span>
              <span className="text-[10px] text-blue-600 block">{stats.goodCount} / {stats.total} HS</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-purple-50/60 border border-purple-100/80">
              <span className="text-[10px] font-bold text-purple-700 uppercase tracking-wider block mb-0.5">
                Xuất sắc (≥ 8.0)
              </span>
              <span className="text-xl font-black text-purple-800">{stats.excellentRate}%</span>
              <span className="text-[10px] text-purple-600 block">{stats.excellentCount} / {stats.total} HS</span>
            </div>
          </div>

          {/* BIỂU ĐỒ PHỔ ĐIỂM HISTOGRAM */}
          <div className="p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                  Đồ thị Phổ điểm: {activeClassName} ({stats.total} bài nộp)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Số lượng và tỷ lệ học sinh theo 10 khoảng điểm từ 0 đến 10
                </p>
              </div>
              <span className="text-[10px] font-semibold text-slate-400 bg-white px-2 py-0.5 rounded-md border border-slate-200">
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
                    <div className="absolute -top-11 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900 text-white text-[10px] rounded-lg px-2 py-1 pointer-events-none whitespace-nowrap z-20 shadow-md">
                      Khoảng {b.label}đ: <strong>{b.count} HS</strong> ({b.percent}%)
                    </div>

                    {/* Số lượng HS hiển thị trên đỉnh cột */}
                    <span
                      className={`text-[10px] font-black mb-1 transition-all ${
                        b.count > 0 ? "text-slate-800" : "text-transparent"
                      }`}
                    >
                      {b.count}
                    </span>

                    {/* Cột Bar */}
                    <div className="w-full bg-slate-200/60 rounded-xl overflow-hidden h-full flex items-end">
                      <div
                        className={`w-full bg-gradient-to-t ${b.color} rounded-xl transition-all duration-500 group-hover:brightness-110 shadow-xs`}
                        style={{ height: `${heightPercent}%` }}
                      />
                    </div>

                    {/* Nhãn khoảng điểm */}
                    <span className="text-[9px] sm:text-[10px] font-bold text-slate-600 mt-2 tracking-tight text-center">
                      {b.label}
                    </span>
                    <span className="text-[8px] text-slate-400">
                      {b.percent}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* BẢNG XẾP LOẠI HỌC LỰC & SO SÁNH LỚP */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-500" />
                Phân loại chất lượng học lực ({activeClassName})
              </h4>
              <div className="space-y-2">
                {stats.classifications.map((c, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">{c.label}</span>
                      <div className="flex items-center gap-2">
                        <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold border ${c.badge}`}>
                          {c.count} HS
                        </span>
                        <span className="font-black text-slate-800 text-[11px] w-9 text-right">
                          {c.percent}%
                        </span>
                      </div>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div
                        className={`${c.bar} h-full rounded-full transition-all`}
                        style={{ width: `${c.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* BẢNG SO SÁNH GIỮA CÁC LỚP */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 flex flex-col justify-between">
              <div>
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-2">
                  <School className="w-3.5 h-3.5 text-indigo-600" />
                  So sánh chất lượng giữa các lớp được giao
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-100">
                      <tr>
                        <th className="py-2 px-2.5">Lớp</th>
                        <th className="py-2 px-2">Đã nộp</th>
                        <th className="py-2 px-2">Điểm TB</th>
                        <th className="py-2 px-2">Max / Min</th>
                        <th className="py-2 px-2 text-right">Đạt (≥5)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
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
                            className={`cursor-pointer hover:bg-slate-50 transition-colors ${
                              distClassFilter === cls.id ? "bg-indigo-50/50 font-bold" : ""
                            }`}
                          >
                            <td className="py-2 px-2.5 font-bold text-slate-800">
                              {cls.name}
                            </td>
                            <td className="py-2 px-2 text-slate-600">
                              {subCount}/{totCount}
                            </td>
                            <td className="py-2 px-2 font-black text-indigo-600">
                              {avg}
                            </td>
                            <td className="py-2 px-2 text-slate-600">
                              {max} / {min}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <span className="text-emerald-700 font-bold">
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
              <p className="text-[10px] text-slate-400 mt-2 italic">
                * Nhấp vào từng dòng lớp để lọc xem phổ điểm của riêng lớp đó
              </p>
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
    <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-1.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 inline-flex">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-slate-900 text-base">
              Phân tích câu hỏi & Lọc câu có tỉ lệ sai nhiều nhất
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Tự động sắp xếp các câu hỏi học sinh làm sai nhiều nhất lên đầu, hỗ trợ phân tích phương án bẫy và đáp án đúng
          </p>
        </div>

        {/* Bộ chọn lớp */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          <button
            type="button"
            onClick={() => setQClassFilter("all")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              qClassFilter === "all"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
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
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  qClassFilter === cls.id
                    ? "bg-rose-600 text-white shadow-md shadow-rose-200"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {cls.name}
              </button>
            );
          })}
        </div>
      </div>

      {targetSubmissions.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">
          Chưa có bài nộp nào của {activeClassName} để thống kê câu hỏi sai.
        </div>
      ) : (
        <>
          {/* Thẻ đếm mức độ sai */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setSeverityFilter("all")}
              className={`p-3.5 rounded-2xl text-left border transition-all ${
                severityFilter === "all"
                  ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider block opacity-70 mb-0.5">
                Tổng số câu hỏi
              </span>
              <span className="text-xl font-black">{questions.length} câu</span>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter("danger")}
              className={`p-3.5 rounded-2xl text-left border transition-all ${
                severityFilter === "danger"
                  ? "bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-200"
                  : "bg-rose-50/70 text-rose-900 border-rose-200 hover:bg-rose-100"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider block opacity-80 mb-0.5">
                🚨 Sai nghiêm trọng (≥ 50%)
              </span>
              <span className="text-xl font-black">{dangerCount} câu</span>
              <span className="text-[10px] block opacity-80 mt-0.5">Cần giảng lại kỹ</span>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter("warning")}
              className={`p-3.5 rounded-2xl text-left border transition-all ${
                severityFilter === "warning"
                  ? "bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-200"
                  : "bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider block opacity-80 mb-0.5">
                ⚠️ Sai nhiều (30% - 49%)
              </span>
              <span className="text-xl font-black">{warningCount} câu</span>
              <span className="text-[10px] block opacity-80 mt-0.5">Nhiều em nhầm lẫn</span>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter("good")}
              className={`p-3.5 rounded-2xl text-left border transition-all ${
                severityFilter === "good"
                  ? "bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-200"
                  : "bg-emerald-50/70 text-emerald-900 border-emerald-200 hover:bg-emerald-100"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider block opacity-80 mb-0.5">
                ✅ Làm tốt (Sai &lt; 30%)
              </span>
              <span className="text-xl font-black">{goodCount} câu</span>
              <span className="text-[10px] block opacity-80 mt-0.5">Nắm vững kiến thức</span>
            </button>
          </div>

          {/* Thanh công cụ: Sắp xếp, Bộ lọc & Tìm kiếm */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200/80">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                <SlidersHorizontal className="w-3.5 h-3.5" /> Sắp xếp:
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              >
                <option value="wrong_desc">🔥 Tỉ lệ sai cao nhất (Mặc định)</option>
                <option value="wrong_count">👥 Số lượng học sinh sai nhiều nhất</option>
                <option value="wrong_asc">📉 Tỉ lệ đúng cao nhất (Sai ít nhất)</option>
                <option value="order_asc">🔢 Thứ tự câu hỏi trong đề</option>
              </select>

              <span className="text-slate-300">|</span>

              <div className="flex items-center gap-1">
                {(["all", "danger", "warning", "good"] as const).map((sev) => {
                  const labels = {
                    all: "Tất cả",
                    danger: "🚨 Sai ≥ 50%",
                    warning: "⚠️ Sai 30-50%",
                    good: "✅ Sai < 30%",
                  };
                  return (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                        severityFilter === sev
                          ? "bg-slate-800 text-white font-bold"
                          : "bg-white text-slate-600 hover:bg-slate-200 border border-slate-200"
                      }`}
                    >
                      {labels[sev]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative w-full md:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm theo nội dung, câu..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
            </div>
          </div>

          {/* DANH SÁCH THẺ CÂU HỎI */}
          {filteredQuestions.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Không có câu hỏi nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredQuestions.map((item) => {
                const isDanger = item.wrongPercent >= 50;
                const isWarning = item.wrongPercent >= 30 && item.wrongPercent < 50;
                const isExpanded = Boolean(expandedExplanations[item.question.id]);

                return (
                  <div
                    key={item.question.id}
                    className={`p-5 rounded-2xl border transition-all ${
                      isDanger
                        ? "bg-rose-50/20 border-rose-200 hover:border-rose-300"
                        : isWarning
                        ? "bg-amber-50/20 border-amber-200 hover:border-amber-300"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    {/* Header câu hỏi */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-slate-900 text-white">
                          Câu {item.originalIndex}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          ({item.question.points} điểm)
                        </span>
                        <span className="text-xs text-slate-400">
                          • {item.answeredCount} học sinh đã làm
                        </span>
                      </div>

                      {/* Huy hiệu tỉ lệ sai */}
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black ${
                            isDanger
                              ? "bg-rose-100 text-rose-700 border border-rose-200"
                              : isWarning
                              ? "bg-amber-100 text-amber-800 border border-amber-200"
                              : "bg-emerald-100 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {isDanger ? "🚨" : isWarning ? "⚠️" : "✅"} Tỉ lệ sai:{" "}
                          <span className="text-sm">{item.wrongPercent}%</span>
                          <span className="text-[11px] font-semibold opacity-80">
                            ({item.wrongCount}/{item.answeredCount} HS sai)
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Thanh Progress so sánh Đúng vs Sai */}
                    <div className="space-y-1 mb-4">
                      <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden flex">
                        <div
                          className="bg-emerald-500 h-full transition-all"
                          style={{ width: `${item.correctPercent}%` }}
                          title={`Đúng: ${item.correctCount} HS (${item.correctPercent}%)`}
                        />
                        <div
                          className={`h-full transition-all ${isDanger ? "bg-rose-500" : "bg-amber-500"}`}
                          style={{ width: `${item.wrongPercent}%` }}
                          title={`Sai: ${item.wrongCount} HS (${item.wrongPercent}%)`}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="text-emerald-700 font-bold">
                          ✓ Làm đúng: {item.correctCount} HS ({item.correctPercent}%)
                        </span>
                        <span className={isDanger ? "text-rose-700 font-bold" : "text-amber-700 font-bold"}>
                          ✗ Làm sai: {item.wrongCount} HS ({item.wrongPercent}%)
                        </span>
                      </div>
                    </div>

                    {/* Nội dung câu hỏi */}
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200/80 mb-4 text-xs font-semibold text-slate-900 leading-relaxed">
                      {item.question.text}
                      {item.question.imageUrl && (
                        <div className="mt-2">
                          <img
                            src={item.question.imageUrl}
                            alt="Hình ảnh câu hỏi"
                            className="max-h-48 rounded-lg border border-slate-200 object-contain"
                          />
                        </div>
                      )}
                    </div>

                    {/* PHÂN TÍCH CÁC PHƯƠNG ÁN LỰA CHỌN */}
                    {item.question.options && item.question.options.length > 0 && (
                      <div className="space-y-2 mb-3">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                          Phân bố các phương án học sinh đã chọn:
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {item.question.options.map((opt) => {
                            const optKey = opt.id.toLowerCase();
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
                                className={`p-2.5 rounded-xl border text-xs flex flex-col justify-between transition-all ${
                                  isCorrectOpt
                                    ? "bg-emerald-50/80 border-emerald-300 ring-1 ring-emerald-400"
                                    : isDistractor
                                    ? "bg-rose-50/70 border-rose-300 ring-1 ring-rose-300"
                                    : "bg-white border-slate-200"
                                }`}
                              >
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`w-5 h-5 rounded-md flex items-center justify-center font-black text-[10px] uppercase ${
                                          isCorrectOpt
                                            ? "bg-emerald-600 text-white"
                                            : isDistractor
                                            ? "bg-rose-600 text-white"
                                            : "bg-slate-100 text-slate-700"
                                        }`}
                                      >
                                        {opt.id}
                                      </span>
                                      <span className="font-bold text-slate-800 line-clamp-1">{opt.text}</span>
                                    </div>

                                    {isCorrectOpt && (
                                      <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-md shrink-0">
                                        ✓ Đáp án đúng
                                      </span>
                                    )}
                                    {isDistractor && (
                                      <span className="text-[10px] font-black text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded-md shrink-0">
                                        ⚠️ Bẫy phổ biến nhất
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Mini bar */}
                                <div className="mt-2 space-y-1">
                                  <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all ${
                                        isCorrectOpt
                                          ? "bg-emerald-500"
                                          : isDistractor
                                          ? "bg-rose-500"
                                          : "bg-slate-400"
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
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
                      <div className="pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => toggleExplanation(item.question.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          {isExpanded ? "Ẩn lời giải chi tiết" : "Xem lời giải chi tiết"}
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                        {isExpanded && (
                          <div className="mt-2 p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl text-xs text-indigo-900 leading-relaxed animate-in fade-in">
                            <span className="font-bold block mb-1">💡 Lời giải / Hướng dẫn:</span>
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

  useEffect(() => {
    if (id) loadData(id);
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <ProtectedRoute allowedRole="teacher">
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Link
            to="/t/exams"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors mb-4"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại danh sách đề
          </Link>

          {/* Page Title & Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase tracking-wider">
                  Bảng điểm & Thống kê
                </span>
                <span className="text-xs text-slate-400">
                  {assignedClasses.length} lớp được giao
                </span>
              </div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
                <BarChart3 className="w-7 h-7 text-indigo-600" />
                {exam?.title}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Theo dõi tiến độ và kết quả làm bài của từng lớp đã giao, thống kê câu hỏi và xuất báo cáo Excel
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              <button
                type="button"
                onClick={() => id && loadData(id)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-200 transition-all shadow-xs disabled:opacity-50"
                title="Làm mới để cập nhật các bài nộp mới nhất từ học sinh"
              >
                <RotateCcw className={`w-4 h-4 ${loading ? "animate-spin text-indigo-600" : "text-slate-500"}`} />
                Làm mới
              </button>

              {selectedClassId === "all" ? (
                <button
                  type="button"
                  onClick={handleExportAll}
                  disabled={attempts.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-200 transition-all disabled:opacity-50"
                >
                  <Download className="w-4 h-4" /> Xuất toàn bộ bảng điểm (.xlsx)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleExportActiveClass}
                  disabled={!activeClassProgress || activeClassProgress.students.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-200 transition-all disabled:opacity-50"
                >
                  <Download className="w-4 h-4" /> Xuất bảng điểm {activeClass?.name} (.xlsx)
                </button>
              )}
            </div>
          </div>

          {/* ================= CLASS SELECTOR TABS ================= */}
          <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-2 border-b border-slate-200">
            <button
              type="button"
              onClick={() => handleSelectClass("all")}
              className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${
                selectedClassId === "all"
                  ? "bg-slate-900 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Tổng quan tất cả các lớp ({totalSubmissions} bài nộp)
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
                  className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${
                    selectedClassId === cls.id
                      ? "bg-indigo-600 text-white shadow-md shadow-indigo-200"
                      : "bg-white text-slate-700 hover:bg-slate-100 border border-slate-200"
                  }`}
                >
                  <School className="w-4 h-4" />
                  <span>{cls.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      selectedClassId === cls.id
                        ? "bg-white/20 text-white"
                        : "bg-indigo-50 text-indigo-700"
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
            <div className="space-y-6">
              {/* Thống kê tiến độ của riêng lớp này */}
              {loadingClassProgress ? (
                <div className="flex flex-col items-center justify-center p-12 bg-white rounded-3xl border border-slate-200">
                  <div className="w-6 h-6 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs text-slate-400 mt-2">Đang tải danh sách học sinh của lớp {activeClass.name}...</p>
                </div>
              ) : activeClassProgress ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Sĩ số lớp */}
                    <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          Sĩ số lớp
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-black text-slate-900">
                            {activeClassProgress.stats.total}
                          </span>
                          <span className="text-xs text-slate-400 font-semibold">học sinh</span>
                        </div>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                        <Users className="w-5 h-5" />
                      </div>
                    </div>

                    {/* Đã nộp bài */}
                    <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          Đã nộp bài
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-black text-emerald-600">
                            {activeClassProgress.stats.submitted}
                          </span>
                          <span className="text-xs text-slate-400 font-semibold">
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
                      <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                    </div>

                    {/* Chưa làm bài */}
                    <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          Chưa làm bài
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-black text-rose-600">
                            {activeClassProgress.stats.notStarted}
                          </span>
                          <span className="text-xs text-slate-400 font-semibold">học sinh</span>
                        </div>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                    </div>

                    {/* Điểm trung bình lớp */}
                    <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          Điểm trung bình lớp
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-black text-indigo-600">
                            {activeClassProgress.stats.avgScore}
                          </span>
                          <span className="text-xs text-slate-400 font-semibold">
                            / {exam?.totalPoints || 10}
                          </span>
                        </div>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                        <TrendingUp className="w-5 h-5" />
                      </div>
                    </div>
                  </div>

                  {/* Thanh tiến độ hoàn thành bài thi của lớp */}
                  <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
                    <div className="flex items-center justify-between text-xs font-bold mb-2">
                      <span className="text-slate-700">Tiến độ nộp bài của lớp {activeClass.name}</span>
                      <span className="text-indigo-600">
                        {activeClassProgress.stats.submitted} / {activeClassProgress.stats.total} học sinh đã hoàn thành
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden flex">
                      <div
                        className="bg-emerald-500 h-full transition-all"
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
                        className="bg-amber-400 h-full transition-all"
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
                    <div className="flex items-center gap-5 text-[11px] text-slate-500 mt-2 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                        Đã nộp: {activeClassProgress.stats.submitted}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                        Đang làm: {activeClassProgress.stats.inProgress}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-200 inline-block" />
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
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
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
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                            studentStatusFilter === tab.id
                              ? "bg-slate-900 text-white shadow-xs"
                              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded-md text-[10px] ${
                              studentStatusFilter === tab.id
                                ? "bg-white/20 text-white"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-72">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearchTerm}
                        onChange={(e) => setStudentSearchTerm(e.target.value)}
                        placeholder="Tìm học sinh theo tên, mã..."
                        className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  {/* BẢNG CHI TIẾT HỌC SINH CỦA LỚP */}
                  <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                      <div>
                        <h3 className="font-bold text-slate-900 text-base">
                          Danh sách học sinh lớp {activeClass.name}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Hiển thị {filteredClassStudents.length} / {activeClassProgress.stats.total} học sinh
                        </p>
                      </div>
                    </div>

                    {filteredClassStudents.length === 0 ? (
                      <div className="p-12 text-center text-slate-400 text-sm">
                        Không có học sinh nào trong bộ lọc này.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider border-b border-slate-100">
                            <tr>
                              <th className="py-3.5 px-6 w-14">STT</th>
                              <th className="py-3.5 px-6">Học sinh</th>
                              <th className="py-3.5 px-4">Mã HS / Email</th>
                              <th className="py-3.5 px-4">Trạng thái bài</th>
                              <th className="py-3.5 px-4">Điểm số</th>
                              <th className="py-3.5 px-4">Lần làm</th>
                              <th className="py-3.5 px-4">Thời gian nộp</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-700">
                            {filteredClassStudents.map((item, idx) => {
                              const isSubmitted = item.status === "submitted";
                              const isInProgress = item.status === "in_progress";
                              const isNotStarted = item.status === "not_started";

                              return (
                                <tr
                                  key={item.student.studentId}
                                  className={`transition-colors hover:bg-slate-50/70 ${
                                    isNotStarted ? "bg-rose-50/20" : ""
                                  }`}
                                >
                                  <td className="py-4 px-6 text-slate-400 font-semibold">{idx + 1}</td>
                                  <td className="py-4 px-6">
                                    <div className="flex items-center gap-3">
                                      <div
                                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                                          isSubmitted
                                            ? "bg-emerald-100 text-emerald-700"
                                            : isInProgress
                                            ? "bg-amber-100 text-amber-700"
                                            : "bg-slate-100 text-slate-500"
                                        }`}
                                      >
                                        {item.student.studentName.charAt(0).toUpperCase()}
                                      </div>
                                      <span className="font-bold text-slate-900 text-sm">
                                        {item.student.studentName}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-4 px-4">
                                    <div className="space-y-0.5">
                                      {item.student.studentCode && (
                                        <span className="font-mono text-xs font-bold text-slate-700 block">
                                          {item.student.studentCode}
                                        </span>
                                      )}
                                      <span className="text-slate-400 text-[11px] block">
                                        {item.student.studentEmail || "—"}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-4 px-4">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                        isSubmitted
                                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                          : isInProgress
                                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                                          : "bg-rose-50 text-rose-700 border border-rose-200"
                                      }`}
                                    >
                                      {isSubmitted ? (
                                        <>
                                          <CheckCircle2 className="w-3.5 h-3.5" /> Đã nộp bài
                                        </>
                                      ) : isInProgress ? (
                                        <>
                                          <Clock className="w-3.5 h-3.5" /> Đang làm bài
                                        </>
                                      ) : (
                                        <>
                                          <AlertCircle className="w-3.5 h-3.5" /> Chưa làm bài
                                        </>
                                      )}
                                    </span>
                                  </td>

                                  <td className="py-4 px-4">
                                    {isSubmitted && item.score !== null && item.score !== undefined ? (
                                      <div>
                                        <span className="font-black text-sm text-indigo-600">
                                          {item.score}
                                        </span>
                                        <span className="text-slate-400 text-[11px]">
                                          {" "}
                                          / {item.maxScore || exam?.totalPoints || 10}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>

                                  <td className="py-4 px-4 text-slate-500">
                                    {isSubmitted
                                      ? `Lần ${item.attempt?.attemptNo || 1}`
                                      : isInProgress
                                      ? "Đang thi"
                                      : "—"}
                                  </td>

                                  <td className="py-4 px-4 text-slate-500">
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
            <div className="space-y-8">
              {/* Cards Tổng quan chung */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-5">
                <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Tổng bài đã nộp
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-black text-slate-900">{totalSubmissions}</span>
                    <Users className="w-5 h-5 text-indigo-500" />
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Điểm trung bình chung
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-black text-slate-900">{avgScore}</span>
                    <TrendingUp className="w-5 h-5 text-blue-500" />
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Điểm cao nhất
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-black text-emerald-600">
                      {maxScoreAchieved} / {exam?.totalPoints || 10}
                    </span>
                    <Award className="w-5 h-5 text-emerald-500" />
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Tổng số câu hỏi
                  </span>
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-black text-slate-900">{questions.length}</span>
                    <Clock className="w-5 h-5 text-amber-500" />
                  </div>
                </div>
              </div>

              {/* Tóm tắt từng lớp đã giao (Quick Class Breakdown) */}
              {assignedClasses.length > 0 && (
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
                  <h3 className="font-bold text-slate-900 text-base mb-1">
                    Tiến độ làm bài theo từng lớp được giao
                  </h3>
                  <p className="text-xs text-slate-500 mb-5">
                    Bấm vào từng lớp để xem danh sách học sinh đã làm hoặc chưa làm bài
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {assignedClasses.map((cls) => {
                      const prog = classProgressMap[cls.id];
                      const submitted = prog?.stats.submitted || 0;
                      const total = prog?.stats.total || cls.studentCount || 0;
                      const percent = total > 0 ? Math.round((submitted / total) * 100) : 0;
                      const clsAvg = prog?.stats.avgScore || "0";

                      return (
                        <div
                          key={cls.id}
                          className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-indigo-300 hover:bg-indigo-50/20 transition-all flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-black text-slate-900 text-base">{cls.name}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-indigo-700 border border-slate-200">
                                {percent}% nộp bài
                              </span>
                            </div>

                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mb-3">
                              <div
                                className="bg-emerald-500 h-full rounded-full transition-all"
                                style={{ width: `${percent}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between text-xs text-slate-500 mb-4">
                              <span>
                                Đã nộp: <strong>{submitted}</strong> / {total} HS
                              </span>
                              <span>
                                Điểm TB: <strong className="text-indigo-600">{clsAvg}</strong>
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSelectClass(cls.id)}
                            className="w-full py-2 rounded-xl bg-white hover:bg-indigo-600 hover:text-white text-indigo-700 font-bold text-xs border border-indigo-200 transition-colors flex items-center justify-center gap-1.5"
                          >
                            Xem danh sách học sinh <ArrowRight className="w-3.5 h-3.5" />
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
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Toàn bộ lượt thi đã nộp</h3>
                    <span className="text-xs text-slate-400">
                      Tổng cộng {attempts.length} lượt thi đã ghi nhận
                    </span>
                  </div>
                </div>

                {attempts.length === 0 ? (
                  <div className="p-12 text-center text-slate-400 text-sm">
                    Chưa có học sinh nào làm bài thi này.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider border-b border-slate-100">
                        <tr>
                          <th className="py-3.5 px-6">Học sinh</th>
                          <th className="py-3.5 px-4">Lớp</th>
                          <th className="py-3.5 px-4">Lần làm</th>
                          <th className="py-3.5 px-4">Điểm số</th>
                          <th className="py-3.5 px-4">Thời lượng</th>
                          <th className="py-3.5 px-4">Thời điểm nộp</th>
                          <th className="py-3.5 px-6">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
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
                            <tr key={att.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-4 px-6 font-bold text-slate-900">
                                {att.studentName || "Học sinh"}
                              </td>
                              <td className="py-4 px-4 font-semibold text-slate-600">
                                {matchedClassName}
                              </td>
                              <td className="py-4 px-4 font-semibold text-slate-500">
                                Lần {att.attemptNo || 1}
                              </td>
                              <td className="py-4 px-4">
                                <span className="font-black text-sm text-indigo-600">
                                  {att.score !== null ? att.score : "—"}
                                </span>
                                <span className="text-slate-400 text-[11px]">
                                  {" "}
                                  / {att.maxScore || 10}
                                </span>
                              </td>
                              <td className="py-4 px-4 text-slate-500">{durationStr}</td>
                              <td className="py-4 px-4 text-slate-500">
                                {formatDate(att.submittedAt)}
                              </td>
                              <td className="py-4 px-6">
                                <span
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                    att.status === "submitted"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : att.status === "expired"
                                      ? "bg-rose-50 text-rose-700 border border-rose-200"
                                      : "bg-amber-50 text-amber-700 border border-amber-200"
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
      </div>
    </ProtectedRoute>
  );
}
