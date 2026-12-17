import React, { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router";
import { Navbar } from "../../components/Navbar";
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
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />

        <main className="flex-1 max-w-xl w-full mx-auto px-4 py-10 flex flex-col justify-start">
          <Link
            to="/s"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors mb-6 self-start"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại danh sách lớp & bài tập
          </Link>

          {/* Card Nhập mã lớp */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-8 shadow-xs text-center mb-6">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center mx-auto mb-4">
              <PlusCircle className="w-7 h-7" />
            </div>

            <h1 className="text-xl font-black text-slate-900 tracking-tight mb-2">
              Xin tham gia Lớp học phần
            </h1>
            <p className="text-xs text-slate-500 mb-6">
              Nhập mã 6 ký tự do giáo viên cung cấp. Khi gửi mã thành công, giáo viên phụ trách lớp sẽ nhận được yêu cầu để phê duyệt.
            </p>

            {error && (
              <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="mb-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2 text-left">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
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
                  placeholder="MÃ 6 KÝ TỰ"
                  className="w-full text-center tracking-widest font-mono font-black text-2xl uppercase px-4 py-3 rounded-2xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 bg-slate-50/50"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md shadow-indigo-200 transition-all disabled:opacity-50"
              >
                {loading ? "Đang gửi yêu cầu..." : "Gửi yêu cầu tham gia lớp"}
              </button>
            </form>
          </div>

          {/* Danh sách yêu cầu đang chờ duyệt */}
          {pendingClasses.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-500" />
                  <h3 className="font-bold text-slate-800 text-xs">
                    Lớp đang chờ thầy/cô phê duyệt ({pendingClasses.length})
                  </h3>
                </div>
                <span className="text-[10px] text-slate-400 font-medium">
                  Tự động cập nhật khi được duyệt
                </span>
              </div>

              <div className="space-y-3">
                {pendingClasses.map((item) => (
                  <div
                    key={item.classId}
                    className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center font-bold text-xs shrink-0">
                        <School className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900 text-xs">
                          {item.className}
                        </h4>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                          <span className="flex items-center gap-1">
                            <GraduationCap className="w-3 h-3 text-slate-400" />
                            {item.teacherName}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-amber-600 font-medium bg-amber-50 px-2 py-0.5 rounded-full text-[10px]">
                            <Clock className="w-3 h-3" /> Đang chờ duyệt
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={cancellingId === item.classId}
                      onClick={() => handleCancelPending(item.classId)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-500 font-semibold text-[11px] transition-colors flex items-center gap-1 disabled:opacity-50"
                      title="Hủy yêu cầu xin vào lớp này"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{cancellingId === item.classId ? "Đang hủy..." : "Hủy"}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </ProtectedRoute>
  );
}

