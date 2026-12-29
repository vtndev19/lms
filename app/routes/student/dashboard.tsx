import { useState, useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { LottieLoading } from "../../components/LottieLoading";
import { useAuth } from "../../context/AuthContext";
import {
  getExams,
  getStudentClasses,
  getClassStudents,
  getAttemptsByExamId,
  getStudentJoinRequests,
  cancelPendingJoinRequest,
  type StudentJoinRequestItem,
} from "../../lib/db";
import type { Exam, ClassRoom, ClassStudent, Attempt } from "../../lib/types";
import { formatDate } from "../../lib/utils";

function getExamScheduleStatus(exam: Exam): {
  label: string;
  badgeClass: string;
  isClosed: boolean;
} {
  const now = Date.now();
  const openTime = exam.openAt
    ? typeof exam.openAt?.toMillis === "function"
      ? exam.openAt.toMillis()
      : new Date(exam.openAt).getTime()
    : null;
  const closeTime = exam.closeAt
    ? typeof exam.closeAt?.toMillis === "function"
      ? exam.closeAt.toMillis()
      : new Date(exam.closeAt).getTime()
    : null;

  if (openTime && now < openTime) {
    return {
      label: "Sắp mở",
      badgeClass: "bg-light-warning-container text-on-warning-container",
      isClosed: false,
    };
  }
  if (closeTime && now > closeTime) {
    return {
      label: "Đã đóng",
      badgeClass: "bg-light-surface-container text-light-on-surface-variant",
      isClosed: true,
    };
  }
  return {
    label: "Đang mở",
    badgeClass: "bg-light-success-container text-on-success-container",
    isClosed: false,
  };
}

export default function StudentDashboard() {
  const { userProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [studentClasses, setStudentClasses] = useState<ClassRoom[]>([]);
  const [joinRequests, setJoinRequests] = useState<StudentJoinRequestItem[]>([]);
  const [requestStatusFilter, setRequestStatusFilter] = useState<
    "all" | "pending" | "approved" | "rejected"
  >("all");
  const [cancellingRequestId, setCancellingRequestId] = useState<string | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [attemptsMap, setAttemptsMap] = useState<Record<string, Attempt[]>>({});

  // URL param sync for class view
  const urlClassId = searchParams.get("classId");
  const [selectedClassId, setSelectedClassId] = useState<string | null>(urlClassId);

  // Filters for class & exam lists
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [classSearch, setClassSearch] = useState("");
  const [examStatusFilter, setExamStatusFilter] = useState<
    "all" | "pending" | "completed"
  >("all");
  const [examSearch, setExamSearch] = useState("");

  // Active class detail state
  const [classActiveTab, setClassActiveTab] = useState<"exams" | "classmates">(
    "exams"
  );
  const [classmates, setClassmates] = useState<ClassStudent[]>([]);
  const [loadingClassmates, setLoadingClassmates] = useState(false);
  const [classmateSearch, setClassmateSearch] = useState("");

  useEffect(() => {
    setSelectedClassId(urlClassId);
  }, [urlClassId]);

  const loadData = async () => {
    if (!userProfile) return;
    setLoading(true);
    try {
      const [classes, reqs] = await Promise.all([
        getStudentClasses(userProfile.uid, userProfile),
        getStudentJoinRequests(userProfile.uid),
      ]);
      setStudentClasses(classes);
      setJoinRequests(reqs);

      const allowedClassIds = classes.map((c) => c.id);
      if (allowedClassIds.length > 0) {
        const publishedExams = await getExams({
          status: "published",
          classIds: allowedClassIds,
        });
        setExams(publishedExams);

        const attEntries = await Promise.all(
          publishedExams.map(async (ex) => {
            const allAtts = await getAttemptsByExamId(ex.id);
            const mine = allAtts.filter((a) => a.studentId === userProfile.uid);
            return [ex.id, mine] as [string, Attempt[]];
          })
        );
        setAttemptsMap(Object.fromEntries(attEntries));
      } else {
        setExams([]);
        setAttemptsMap({});
      }
    } catch (err) {
      console.error("Error loading student dashboard:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [userProfile?.uid]);

  // Chỉ cho phép truy cập lớp mà user được gán key lớp (studentClasses)
  const activeClass = useMemo(() => {
    if (!selectedClassId) return null;
    return studentClasses.find((c) => c.id === selectedClassId) || null;
  }, [studentClasses, selectedClassId]);

  useEffect(() => {
    if (!activeClass?.id) {
      setClassmates([]);
      return;
    }
    const loadClassRoster = async () => {
      setLoadingClassmates(true);
      try {
        const roster = await getClassStudents(activeClass.id);
        setClassmates(
          roster.filter((s) => !s.status || s.status === "approved")
        );
      } catch (err) {
        console.error("Error loading classmates:", err);
      } finally {
        setLoadingClassmates(false);
      }
    };
    loadClassRoster();
  }, [activeClass?.id]);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    studentClasses.forEach((c) => {
      if (c.subject) set.add(c.subject);
    });
    return Array.from(set);
  }, [studentClasses]);

  const filteredClasses = useMemo(() => {
    return studentClasses.filter((cls) => {
      if (subjectFilter !== "all" && cls.subject !== subjectFilter) {
        return false;
      }
      if (classSearch.trim()) {
        const q = classSearch.trim().toLowerCase();
        const matchName = (cls.name || "").toLowerCase().includes(q);
        const matchTeacher = (cls.teacherName || "").toLowerCase().includes(q);
        const matchCode = (cls.joinCode || "").toLowerCase().includes(q);
        if (!matchName && !matchTeacher && !matchCode) return false;
      }
      return true;
    });
  }, [studentClasses, subjectFilter, classSearch]);

  const activeClassExams = useMemo(() => {
    if (!activeClass) return [];
    return exams.filter((e) => e.classIds && e.classIds.includes(activeClass.id));
  }, [exams, activeClass]);

  const getFilteredExams = (examList: Exam[]) => {
    return examList.filter((e) => {
      const studentAtts = attemptsMap[e.id] || [];
      const hasSubmitted = studentAtts.some((a) => a.status === "submitted");

      if (examStatusFilter === "pending" && hasSubmitted) return false;
      if (examStatusFilter === "completed" && !hasSubmitted) return false;

      if (examSearch.trim()) {
        const q = examSearch.trim().toLowerCase();
        const matchTitle = (e.title || "").toLowerCase().includes(q);
        const matchDesc = (e.description || "").toLowerCase().includes(q);
        if (!matchTitle && !matchDesc) return false;
      }

      return true;
    });
  };

  const handleSelectClass = (cls: ClassRoom) => {
    setSelectedClassId(cls.id);
    setSearchParams({ classId: cls.id });
    setClassActiveTab("exams");
    setExamStatusFilter("all");
    setExamSearch("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBackToClasses = () => {
    setSelectedClassId(null);
    setSearchParams({});
  };

  const handleCancelJoinRequest = async (classId: string) => {
    if (!userProfile?.uid) return;
    setCancellingRequestId(classId);
    try {
      await cancelPendingJoinRequest(classId, userProfile.uid);
      const freshReqs = await getStudentJoinRequests(userProfile.uid);
      setJoinRequests(freshReqs);
    } catch (err: any) {
      alert("Lỗi khi hủy yêu cầu: " + (err?.message || "Vui lòng thử lại"));
    } finally {
      setCancellingRequestId(null);
    }
  };

  const filteredJoinRequests = useMemo(() => {
    if (requestStatusFilter === "all") return joinRequests;
    return joinRequests.filter((r) => r.status === requestStatusFilter);
  }, [joinRequests, requestStatusFilter]);

  const pendingRequestCount = useMemo(
    () => joinRequests.filter((r) => r.status === "pending").length,
    [joinRequests]
  );

  const stats = useMemo(() => {
    let completed = 0;
    exams.forEach((e) => {
      if (attemptsMap[e.id]?.some((a) => a.status === "submitted")) {
        completed++;
      }
    });
    return {
      totalClasses: studentClasses.length,
      totalExams: exams.length,
      completedExams: completed,
      pendingExams: exams.length - completed,
    };
  }, [exams, attemptsMap, studentClasses]);

  const filteredClassmates = useMemo(() => {
    if (!classmateSearch.trim()) return classmates;
    const q = classmateSearch.trim().toLowerCase();
    return classmates.filter(
      (s) =>
        (s.studentName || "").toLowerCase().includes(q) ||
        (s.studentCode || "").toLowerCase().includes(q) ||
        (s.className || "").toLowerCase().includes(q)
    );
  }, [classmates, classmateSearch]);

  const renderExamRow = (exam: Exam) => {
    const myAtts = attemptsMap[exam.id] || [];
    const submittedAtts = myAtts.filter((a) => a.status === "submitted");
    const inProgressAtt = myAtts.find((a) => a.status === "in_progress");
    const bestScore =
      submittedAtts.length > 0
        ? Math.max(...submittedAtts.map((a) => a.score ?? 0))
        : null;
    const maxScore =
      submittedAtts.length > 0
        ? submittedAtts[0].maxScore ?? exam.totalPoints ?? 10
        : exam.totalPoints ?? 10;
    const schedule = getExamScheduleStatus(exam);
    const hasSubmitted = submittedAtts.length > 0;
    const canTakeMore =
      !schedule.isClosed &&
      (exam.maxAttempts === 0 || submittedAtts.length < exam.maxAttempts);

    const matchedClasses = studentClasses.filter((c) =>
      exam.classIds?.includes(c.id)
    );

    return (
      <article
        key={exam.id}
        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span
              className={`px-gutter-sm py-gutter-xs font-label text-label-sm rounded-none ${schedule.badgeClass}`}
            >
              {schedule.label}
            </span>
            {hasSubmitted ? (
              <span className="px-gutter-sm py-gutter-xs bg-light-success-container text-on-success-container font-label text-label-sm rounded-none tabular-nums">
                {bestScore !== null ? `${bestScore}/${maxScore}đ` : "Đã nộp"}
              </span>
            ) : inProgressAtt ? (
              <span className="px-gutter-sm py-gutter-xs bg-light-warning-container text-on-warning-container font-label text-label-sm rounded-none">
                Đang làm dở
              </span>
            ) : (
              <span className="px-gutter-sm py-gutter-xs bg-action-add-container text-on-action-add-container font-label text-label-sm rounded-none">
                Chưa làm
              </span>
            )}
            {matchedClasses.slice(0, 2).map((c) => (
              <span
                key={c.id}
                className="px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm rounded-none"
              >
                {c.name}
              </span>
            ))}
          </div>

          <h3 className="font-headline text-headline-sm text-light-on-surface truncate">
            {exam.title}
          </h3>

          <div className="flex flex-wrap items-center gap-gutter-md text-light-on-surface-variant font-body text-body-sm tabular-nums">
            <span>{exam.questionCount || 0} câu</span>
            <span>{exam.durationMin ? `${exam.durationMin} phút` : "Không giới hạn"}</span>
            <span>
              {submittedAtts.length}/{exam.maxAttempts === 0 ? "∞" : exam.maxAttempts} lượt
            </span>
            {exam.closeAt && <span>Hạn: {formatDate(exam.closeAt)}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
          {inProgressAtt ? (
            <Link
              to={`/s/attempts/${inProgressAtt.id}`}
              prefetch="intent"
              className="px-gutter-md py-gutter-xs bg-action-add text-on-action-add font-label text-label-md rounded-none hover:bg-action-add-hover transition-colors duration-state-change"
            >
              Tiếp tục
            </Link>
          ) : canTakeMore ? (
            <Link
              to={`/s/exams/${exam.id}`}
              prefetch="intent"
              className="px-gutter-md py-gutter-xs bg-light-primary text-light-on-primary font-label text-label-md rounded-none hover:bg-light-primary-hover transition-colors duration-state-change"
            >
              {hasSubmitted ? "Làm lại" : "Làm bài"}
            </Link>
          ) : (
            <Link
              to={`/s/exams/${exam.id}`}
              prefetch="intent"
              className="px-gutter-md py-gutter-xs border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md rounded-none transition-colors duration-state-change"
            >
              Kết quả
            </Link>
          )}
        </div>
      </article>
    );
  };

  return (
    <ProtectedRoute allowedRole="student">
      <AppShell
        navbarSearch={{
          value: classSearch,
          onChange: setClassSearch,
          placeholder: "Tìm kiếm lớp học, mã lớp...",
          results: filteredClasses.slice(0, 8).map((cls) => ({
            id: cls.id,
            title: cls.name,
            subtitle: [cls.subject, cls.teacherName].filter(Boolean).join(" • ") || undefined,
            badge: cls.joinCode,
            onSelect: () => handleSelectClass(cls),
          })),
        }}
      >
        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
          {/* Welcome Banner (Matching Teacher Dashboard) */}
          <section className="bg-light-surface-container-lowest text-light-on-surface p-gutter-lg border border-light-outline-variant rounded-none flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Không gian Học sinh
                  {userProfile?.className ? ` • Lớp ${userProfile.className}` : ""}
                </span>
                {userProfile?.studentCode && (
                  <span className="font-mono text-mono-md px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface rounded-none tabular-nums">
                    {userProfile.studentCode}
                  </span>
                )}
              </div>
              <h1 className="font-headline text-headline-lg text-light-on-surface">
                Xin chào, {userProfile?.name || "Học sinh"}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Link
                to="/s/join"
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-action-add text-on-action-add rounded-none hover:bg-action-add-hover transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  add
                </span>
                <span className="font-label text-label-lg">Tham gia lớp mới</span>
              </Link>
            </div>
          </section>

          {/* 3 Stat Cards (Matching Teacher Dashboard) */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
            <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg flex items-center justify-between">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Lớp tham gia
                </span>
                <span className="font-headline text-display-lg text-light-on-surface tabular-nums">
                  {String(stats.totalClasses).padStart(2, "0")}
                </span>
              </div>
              <div className="w-11 h-11 bg-light-primary-container text-light-on-primary-container flex items-center justify-center rounded-none">
                <span className="material-symbols-outlined" aria-hidden="true">
                  school
                </span>
              </div>
            </article>

            <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg flex items-center justify-between">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Bài cần nộp
                </span>
                <span className="font-headline text-display-lg text-light-on-surface tabular-nums">
                  {String(stats.pendingExams).padStart(2, "0")}
                </span>
              </div>
              <div className="w-11 h-11 bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-center rounded-none">
                <span className="material-symbols-outlined" aria-hidden="true">
                  description
                </span>
              </div>
            </article>

            <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg flex items-center justify-between">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Đã hoàn thành
                </span>
                <span className="font-headline text-display-lg text-light-on-surface tabular-nums">
                  {String(stats.completedExams).padStart(2, "0")}
                </span>
              </div>
              <div className="w-11 h-11 bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center rounded-none">
                <span className="material-symbols-outlined" aria-hidden="true">
                  check_circle
                </span>
              </div>
            </article>
          </section>

          {activeClass ? (
            /* ===================== VIEW 1: CHI TIẾT MỘT LỚP HỌC (ACTIVE CLASS) ===================== */
            <div className="flex flex-col gap-gutter-md">
              {/* Top Breadcrumb Bar */}
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant px-gutter-md py-gutter-sm">
                <div className="flex items-center gap-gutter-sm text-body-sm">
                  <button
                    type="button"
                    onClick={handleBackToClasses}
                    className="inline-flex items-center gap-gutter-xs font-label text-label-md text-light-primary hover:underline cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      arrow_back
                    </span>
                    Lớp học phần
                  </button>
                  <span className="text-light-outline">/</span>
                  <span className="font-label text-label-md text-light-on-surface">
                    {activeClass.name}
                  </span>
                </div>
                <span className="font-mono text-mono-md px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface rounded-none">
                  {activeClass.joinCode}
                </span>
              </div>

              {/* Class Info Card */}
              <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
                <div>
                  <div className="flex flex-wrap items-center gap-gutter-xs mb-gutter-xs">
                    {activeClass.subject && (
                      <span className="px-gutter-sm py-gutter-xs bg-action-add-container text-on-action-add-container text-xs font-bold">
                        {activeClass.subject}
                      </span>
                    )}
                    {activeClass.grade && (
                      <span className="px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface-variant text-xs font-bold">
                        {activeClass.grade}
                      </span>
                    )}
                  </div>
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    {activeClass.name}
                  </h2>
                  <p className="text-body-sm text-light-on-surface-variant mt-gutter-xs">
                    Giáo viên: <strong className="text-light-on-surface">{activeClass.teacherName || "Giáo viên"}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-gutter-sm">
                  <div className="px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant text-center">
                    <div className="text-xs text-light-on-surface-variant font-bold uppercase">
                      Bài tập
                    </div>
                    <div className="font-mono text-headline-md font-bold tabular-nums text-light-on-surface">
                      {activeClassExams.length}
                    </div>
                  </div>
                  <div className="px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant text-center">
                    <div className="text-xs text-light-on-surface-variant font-bold uppercase">
                      Thành viên
                    </div>
                    <div className="font-mono text-headline-md font-bold tabular-nums text-light-on-surface">
                      {classmates.length}
                    </div>
                  </div>
                </div>
              </div>

              {/* Sub-tabs inside Active Class */}
              <div className="bg-light-surface-container-lowest border border-light-outline-variant">
                <div className="flex border-b border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setClassActiveTab("exams")}
                    className={`px-gutter-md py-gutter-sm font-label text-label-lg border-b-2 transition-colors cursor-pointer flex items-center gap-gutter-xs ${
                      classActiveTab === "exams"
                        ? "border-light-primary text-light-on-surface bg-light-surface"
                        : "border-transparent text-light-on-surface-variant hover:text-light-on-surface"
                    }`}
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      assignment
                    </span>
                    Bài tập lớp ({activeClassExams.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setClassActiveTab("classmates")}
                    className={`px-gutter-md py-gutter-sm font-label text-label-lg border-b-2 transition-colors cursor-pointer flex items-center gap-gutter-xs ${
                      classActiveTab === "classmates"
                        ? "border-light-primary text-light-on-surface bg-light-surface"
                        : "border-transparent text-light-on-surface-variant hover:text-light-on-surface"
                    }`}
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      groups
                    </span>
                    Thành viên lớp ({classmates.length})
                  </button>
                </div>

                <div className="p-gutter-md">
                  {classActiveTab === "exams" ? (
                    activeClassExams.length === 0 ? (
                      <div className="py-10 text-center bg-light-surface border border-light-outline-variant text-body-md text-light-on-surface-variant">
                        Chưa có bài tập nào
                      </div>
                    ) : (
                      <div className="flex flex-col gap-gutter-md">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                          <div className="flex flex-wrap items-center gap-gutter-xs">
                            {[
                              { id: "all", label: `Tất cả (${activeClassExams.length})` },
                              {
                                id: "pending",
                                label: `Chưa làm (${
                                  activeClassExams.filter(
                                    (e) =>
                                      !attemptsMap[e.id]?.some((a) => a.status === "submitted")
                                  ).length
                                })`,
                              },
                              {
                                id: "completed",
                                label: `Đã xong (${
                                  activeClassExams.filter((e) =>
                                    attemptsMap[e.id]?.some((a) => a.status === "submitted")
                                  ).length
                                })`,
                              },
                            ].map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => setExamStatusFilter(st.id as any)}
                                className={`px-gutter-sm py-gutter-xs text-xs font-bold rounded-none transition-colors cursor-pointer ${
                                  examStatusFilter === st.id
                                    ? "bg-light-primary text-light-on-primary"
                                    : "bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface"
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>

                          <div className="relative w-full sm:w-64">
                            <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2">
                              search
                            </span>
                            <input
                              type="text"
                              value={examSearch}
                              onChange={(e) => setExamSearch(e.target.value)}
                              placeholder="Tìm bài tập trong lớp..."
                              className="w-full h-8 pl-9 pr-3 bg-light-surface border border-light-outline-variant text-xs text-light-on-surface focus:outline-none focus:border-light-primary"
                            />
                          </div>
                        </div>

                        {getFilteredExams(activeClassExams).length === 0 ? (
                          <div className="py-10 text-center bg-light-surface border border-light-outline-variant text-body-md text-light-on-surface-variant">
                            Không có bài tập phù hợp
                          </div>
                        ) : (
                          <div className="flex flex-col gap-gutter-sm">
                            {getFilteredExams(activeClassExams).map((exam) =>
                              renderExamRow(exam)
                            )}
                          </div>
                        )}
                      </div>
                    )
                  ) : loadingClassmates ? (
                    <div className="py-10 flex justify-center">
                      <LottieLoading size="sm" label="Đang tải danh sách lớp..." />
                    </div>
                  ) : (
                    <div className="flex flex-col gap-gutter-md">
                      <div className="relative max-w-sm">
                        <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2">
                          search
                        </span>
                        <input
                          type="text"
                          value={classmateSearch}
                          onChange={(e) => setClassmateSearch(e.target.value)}
                          placeholder="Tìm học sinh..."
                          className="w-full pl-9 pr-3 py-2 bg-light-surface border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary"
                        />
                      </div>

                      <div className="overflow-x-auto border border-light-outline-variant">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-light-surface border-b border-light-outline-variant text-label-sm font-bold uppercase text-light-on-surface-variant">
                              <th className="py-2.5 px-3">STT</th>
                              <th className="py-2.5 px-3">Họ và tên</th>
                              <th className="py-2.5 px-3">Mã HS</th>
                              <th className="py-2.5 px-3">Lớp HC</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-light-outline-variant text-body-sm">
                            {filteredClassmates.map((st, idx) => (
                              <tr
                                key={st.studentId}
                                className="hover:bg-light-surface transition-colors"
                              >
                                <td className="py-2.5 px-3 font-mono tabular-nums text-light-on-surface-variant">
                                  {idx + 1}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-light-on-surface">
                                  {st.studentName}
                                  {st.studentId === userProfile?.uid && (
                                    <span className="ml-2 px-1.5 py-0.5 bg-action-add-container text-on-action-add-container text-xs font-bold uppercase">
                                      Bạn
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-light-on-surface-variant">
                                  {st.studentCode || "—"}
                                </td>
                                <td className="py-2.5 px-3 text-light-on-surface-variant">
                                  {st.className || "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* ===================== VIEW 2: DANH SÁCH LỚP THAM GIA + YÊU CẦU CHỜ DUYỆT ===================== */
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-start">
              {/* Left 2/3: Danh sách lớp đã tham gia */}
              <section className="lg:col-span-2 flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    Lớp học đã tham gia
                  </h2>

                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    {availableSubjects.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setSubjectFilter("all")}
                          className={`px-gutter-sm py-gutter-xs text-xs font-bold rounded-none transition-colors cursor-pointer ${
                            subjectFilter === "all"
                              ? "bg-light-primary text-light-on-primary"
                              : "bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface"
                          }`}
                        >
                          Tất cả
                        </button>
                        {availableSubjects.map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => setSubjectFilter(sub)}
                            className={`px-gutter-sm py-gutter-xs text-xs font-bold rounded-none transition-colors cursor-pointer ${
                              subjectFilter === sub
                                ? "bg-light-primary text-light-on-primary"
                                : "bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface"
                            }`}
                          >
                            {sub}
                          </button>
                        ))}
                      </>
                    )}
                    <span className="font-sans text-label-md text-light-on-surface-variant tabular-nums ml-1">
                      {filteredClasses.length} lớp
                    </span>
                  </div>
                </div>

                {classSearch.trim() && (
                  <div className="flex items-center justify-between gap-2 px-gutter-md py-gutter-xs bg-action-add-container text-on-action-add-container text-xs font-bold">
                    <span>Kết quả tìm kiếm: "{classSearch}" ({filteredClasses.length} lớp)</span>
                    <button
                      type="button"
                      onClick={() => setClassSearch("")}
                      className="underline cursor-pointer"
                    >
                      Xóa lọc
                    </button>
                  </div>
                )}

                {loading ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex justify-center rounded-none">
                    <LottieLoading size="md" label="Đang tải danh sách lớp học..." />
                  </div>
                ) : filteredClasses.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-xl text-center space-y-3 rounded-none">
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      {studentClasses.length === 0
                        ? "Bạn chưa tham gia lớp học phần nào"
                        : "Không tìm thấy lớp học phù hợp"}
                    </p>
                    {studentClasses.length === 0 && (
                      <Link
                        to="/s/join"
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-xs font-bold rounded-none"
                      >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        <span>Tham gia lớp mới</span>
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
                    {filteredClasses.map((cls) => {
                      const clsExams = exams.filter(
                        (e) => e.classIds && e.classIds.includes(cls.id)
                      );
                      const pendingCount = clsExams.filter(
                        (e) =>
                          !attemptsMap[e.id]?.some((a) => a.status === "submitted")
                      ).length;

                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => handleSelectClass(cls)}
                          className="w-full text-left bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex flex-col justify-between gap-gutter-sm hover:border-light-primary transition-colors duration-state-change cursor-pointer group"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1 min-w-0">
                                {cls.subject && (
                                  <span className="px-1.5 py-0.5 bg-action-add-container text-on-action-add-container text-xs font-bold">
                                    {cls.subject}
                                  </span>
                                )}
                                {cls.grade && (
                                  <span className="px-1.5 py-0.5 bg-light-surface-container-low text-light-on-surface-variant text-xs font-bold">
                                    {cls.grade}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-mono-md px-1.5 py-0.5 bg-light-surface text-light-on-surface border border-light-outline-variant shrink-0">
                                {cls.joinCode}
                              </span>
                            </div>

                            <h3 className="font-headline text-headline-md font-bold text-light-on-surface group-hover:text-action-add transition-colors line-clamp-1">
                              {cls.name}
                            </h3>

                            <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                              Giáo viên: {cls.teacherName || "Giáo viên"}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant w-full">
                            <div className="flex items-center gap-2 font-sans text-xs font-semibold tabular-nums">
                              <span className="text-light-on-surface">
                                {clsExams.length} bài tập
                              </span>
                              {pendingCount > 0 ? (
                                <span className="px-1.5 py-0.5 bg-light-warning-container text-on-warning-container font-bold">
                                  {pendingCount} chưa làm
                                </span>
                              ) : clsExams.length > 0 ? (
                                <span className="px-1.5 py-0.5 bg-light-success-container text-on-success-container font-bold">
                                  Đã hoàn thành
                                </span>
                              ) : null}
                            </div>

                            <span className="inline-flex items-center gap-1 text-xs font-bold text-action-add shrink-0">
                              <span>Vào lớp</span>
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                arrow_forward
                              </span>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Right 1/3: Yêu cầu tham gia lớp & Trạng thái */}
              <div className="flex flex-col gap-gutter-lg">
                {/* Component Lớp đã gửi yêu cầu chờ duyệt & Trạng thái */}
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Yêu cầu tham gia lớp
                    </h2>
                    <span className="font-sans text-label-md text-light-on-surface-variant tabular-nums">
                      {pendingRequestCount} chờ duyệt
                    </span>
                  </div>

                  {joinRequests.length > 0 && (
                    <div className="flex flex-wrap gap-gutter-xs">
                      {[
                        { id: "all", label: "Tất cả" },
                        { id: "pending", label: "Chờ duyệt" },
                        { id: "approved", label: "Đã duyệt" },
                        { id: "rejected", label: "Từ chối" },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRequestStatusFilter(tab.id as any)}
                          className={`px-gutter-sm py-gutter-xs text-xs font-bold cursor-pointer ${
                            requestStatusFilter === tab.id
                              ? "bg-light-primary text-light-on-primary"
                              : "bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {filteredJoinRequests.length === 0 ? (
                    <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex items-center justify-between gap-gutter-sm rounded-none">
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Chưa có yêu cầu nào
                      </span>
                      <Link
                        to="/s/join"
                        className="font-label text-label-md text-action-add hover:underline shrink-0"
                      >
                        Nhập mã lớp
                      </Link>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-gutter-sm">
                      {filteredJoinRequests.map((req) => {
                        const statusMeta =
                          req.status === "pending"
                            ? {
                                label: "Chờ duyệt",
                                badgeClass:
                                  "bg-light-warning-container text-on-warning-container",
                              }
                            : req.status === "approved"
                            ? {
                                label: "Đã duyệt",
                                badgeClass:
                                  "bg-light-success-container text-on-success-container",
                              }
                            : {
                                label: "Từ chối",
                                badgeClass:
                                  "bg-light-error-container text-on-error-container",
                              };

                        return (
                          <article
                            key={req.classId}
                            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex flex-col gap-gutter-xs"
                          >
                            <div className="flex items-start justify-between gap-gutter-sm">
                              <div className="min-w-0">
                                <h3 className="font-label text-label-lg text-light-on-surface truncate">
                                  {req.className}
                                </h3>
                                <p className="font-body text-body-sm text-light-on-surface-variant truncate tabular-nums">
                                  {req.teacherName}
                                  {req.requestedAt ? ` • ${formatDate(req.requestedAt)}` : ""}
                                </p>
                              </div>
                              {req.joinCode && (
                                <span className="font-mono text-mono-md px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface rounded-none shrink-0">
                                  {req.joinCode}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-gutter-sm pt-1 border-t border-light-outline-variant">
                              <span
                                className={`px-gutter-sm py-gutter-xs font-label text-label-sm rounded-none ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>

                              {req.status === "pending" && (
                                <button
                                  type="button"
                                  disabled={cancellingRequestId === req.classId}
                                  onClick={() => handleCancelJoinRequest(req.classId)}
                                  className="px-gutter-sm py-gutter-xs border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-error-container hover:text-on-error-container hover:border-light-error text-light-on-surface-variant font-label text-label-sm rounded-none transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  {cancellingRequestId === req.classId ? "Đang hủy..." : "Hủy yêu cầu"}
                                </button>
                              )}

                              {req.status === "rejected" && req.rejectionReason && (
                                <span className="font-body text-body-sm text-light-error truncate">
                                  {req.rejectionReason}
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
