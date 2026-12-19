import React, { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { useAuth } from "../../context/AuthContext";
import {
  joinClassByCode,
  getStudentPendingClasses,
  cancelPendingJoinRequest,
} from "../../lib/db";
import {
  PlusCircle,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Clock,
  Trash2,
  School,
  GraduationCap,
} from "lucide-react";

export default function StudentJoinClassPage() {
  const { userProfile, refreshUserProfile } = useAuth();
  const navigate = useNavigate();

  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Danh sách các lớp học sinh đã gửi yêu cầu và đang chờ duyệt
  const [pendingClasses, setPendingClasses] = useState<
    { classId: string; className: string; teacherName: string; requestedAt: any }[]
  >([]);
  const [loadingPending, setLoadingPending] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadPending = async () => {
    if (!userProfile?.uid) return;
    setLoadingPending(true);
    try {
      const list = await getStudentPendingClasses(userProfile.uid);
      setPendingClasses(list);
    } catch (e) {
      console.warn("Lỗi tải lớp chờ duyệt:", e);
    } finally {
      setLoadingPending(false);
    }
  };

  useEffect(() => {
    loadPending();
  }, [userProfile?.uid]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanCode = joinCode.trim().toUpperCase();
    if (cleanCode.length !== 6) {
      setError("Mã tham gia lớp học phải có đúng 6 ký tự!");
      return;
    }

    if (!userProfile) {
      setError("Vui lòng đăng nhập trước khi tham gia lớp học!");
      return;
    }

    setLoading(true);
    try {
      const res = await joinClassByCode(
        cleanCode,
        userProfile.uid,
        userProfile.name,
        userProfile.email || ""
      );
      await refreshUserProfile();
      await loadPending();

      setSuccess(
        `Đã gửi yêu cầu vào lớp "${res.class.name}" thành công! Vui lòng chờ thầy/cô phê duyệt.`
      );
      setJoinCode("");
    } catch (err: any) {
      setError(err.message || "Đã xảy ra lỗi khi tham gia lớp.");
    } finally {
      setLoading(false);
    }
  };

  const handleCancelPending = async (classId: string) => {
    if (!userProfile?.uid) return;
    setCancellingId(classId);
    try {
      await cancelPendingJoinRequest(classId, userProfile.uid);
      await loadPending();
    } catch (err: any) {
      alert("Lỗi khi hủy yêu cầu: " + err.message);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <ProtectedRoute allowedRole="student">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-xl w-full mx-auto px-4 py-gutter-lg flex flex-col justify-start">
          <Link
            to="/s"
            className="inline-flex items-center gap-1.5 text-label-lg font-bold text-light-primary hover:underline mb-4 self-start"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            Quay lại danh sách lớp &amp; bài tập
          </Link>

          {/* Card Nhập mã lớp */}
          <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg text-center mb-gutter-md">
            <div className="w-11 h-11 bg-action-add-container text-on-action-add-container flex items-center justify-center mx-auto mb-4">
              <span className="material-symbols-outlined text-[24px]">add_box</span>
            </div>

            <h1 className="font-headline text-headline-lg font-bold text-light-on-surface tracking-tight mb-1">
              Tham gia Lớp học phần
            </h1>
            <p className="text-body-sm text-light-on-surface-variant mb-6">
              Nhập mã 6 ký tự từ giáo viên
            </p>

            {error && (
              <div className="mb-4 p-3 bg-light-error-container text-on-error-container text-xs flex items-center gap-2 text-left font-semibold">
                <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="mb-4 p-3 bg-light-success-container text-on-success-container text-xs flex items-center gap-2 text-left font-semibold">
                <span className="material-symbols-outlined text-[18px] shrink-0">check_circle</span>
                <span>{success}</span>
              </div>
            )}

            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <input
                  type="text"
                  maxLength={6}
                  required
                  autoFocus
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Nhập mã 6 ký tự"
                  className="w-full h-11 text-center tracking-widest font-mono font-bold text-lg uppercase px-4 border border-light-outline-variant focus:outline-none focus:border-light-primary bg-light-surface tabular-nums placeholder:font-sans placeholder:text-xs placeholder:font-semibold placeholder:tracking-normal placeholder:normal-case placeholder:text-light-on-surface-variant"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 px-4 bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-label-lg font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Đang gửi yêu cầu..." : "Gửi yêu cầu tham gia lớp"}
              </button>
            </form>
          </div>

          {/* Danh sách yêu cầu đang chờ duyệt */}
          {pendingClasses.length > 0 && (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-light-outline-variant">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-light-warning">schedule</span>
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                    Chờ phê duyệt (<span className="tabular-nums">{pendingClasses.length}</span>)
                  </h3>
                </div>
              </div>

              <div className="space-y-2.5">
                {pendingClasses.map((item) => (
                  <div
                    key={item.classId}
                    className="p-3.5 bg-light-surface border border-light-outline-variant flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 bg-light-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[18px]">school</span>
                      </div>
                      <div>
                        <h4 className="font-bold text-light-on-surface text-xs">
                          {item.className}
                        </h4>
                        <div className="flex items-center gap-2 text-xs text-light-on-surface-variant mt-0.5">
                          <span className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-[13px]">person</span>
                            {item.teacherName}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-on-warning-container font-bold bg-light-warning-container px-2 py-0.5 text-xs">
                            <span className="material-symbols-outlined text-[12px]">schedule</span>
                            Đang chờ duyệt
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={cancellingId === item.classId}
                      onClick={() => handleCancelPending(item.classId)}
                      className="px-3 py-1.5 border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-error-container hover:text-on-error-container hover:border-light-error text-light-on-surface-variant font-bold text-xs transition-colors flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                      title="Hủy yêu cầu xin vào lớp này"
                    >
                      <span className="material-symbols-outlined text-[14px]">delete</span>
                      <span>{cancellingId === item.classId ? "Đang hủy..." : "Hủy"}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}

