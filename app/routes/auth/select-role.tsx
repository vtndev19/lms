import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import type { UserRole } from "../../lib/types";
import {
  GraduationCap,
  BookOpen,
  Users,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  FileCheck,
  Award,
  LogOut,
  AlertCircle,
} from "lucide-react";

export default function SelectRolePage() {
  const { currentUser, userProfile, loading, selectUserRole, logout } = useAuth();
  const navigate = useNavigate();

  const [selectedRole, setSelectedRole] = useState<UserRole>(userProfile?.role || "student");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Trạng thái đang tải xác thực
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-indigo-200">Đang kiểm tra thông tin tài khoản...</p>
        </div>
      </div>
    );
  }

  // Chưa đăng nhập -> Chuyển về trang đăng nhập
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  // Đã có vai trò cố định -> Chuyển thẳng vào không gian làm việc, không cho phép đổi vai trò
  if (userProfile?.role) {
    return <Navigate to={userProfile.role === "teacher" ? "/t" : "/s"} replace />;
  }

  const handleConfirmRole = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const profile = await selectUserRole(selectedRole);
      // Chuyển hướng ngay sau khi lưu vai trò thành công
      navigate(profile.role === "teacher" ? "/t" : "/s", { replace: true });
    } catch (err: any) {
      console.error("Lỗi lưu vai trò:", err);
      setError(err?.message || "Không thể lưu vai trò. Vui lòng thử lại!");
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 selection:bg-indigo-500 selection:text-white">
      {/* Background glowing effects */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl"></div>
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-violet-500/10 rounded-full blur-3xl"></div>
      </div>

      <div className="relative max-w-2xl mx-auto w-full">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-500 via-indigo-600 to-violet-600 items-center justify-center text-white shadow-2xl shadow-indigo-500/30 mb-4 ring-4 ring-indigo-500/20">
            <GraduationCap className="w-8 h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Chọn Vai Trò Của Bạn
          </h1>
          <p className="mt-2 text-sm text-indigo-200/90 max-w-md mx-auto">
            Hệ thống cần xác định vai trò của bạn để thiết lập giao diện và quyền hạn phù hợp.
          </p>

          {/* Thông tin tài khoản Google vừa đăng nhập */}
          <div className="mt-4 inline-flex items-center gap-3 px-4 py-2 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 text-white text-xs">
            {currentUser.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt="Avatar"
                className="w-6 h-6 rounded-full object-cover ring-2 ring-indigo-400"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-indigo-500 text-white flex items-center justify-center font-bold text-[10px]">
                {currentUser.displayName?.[0] || currentUser.email?.[0] || "U"}
              </div>
            )}
            <span className="font-medium text-slate-200">
              Đăng nhập với: <strong className="text-white font-bold">{currentUser.displayName || currentUser.email}</strong>
            </span>
          </div>

          <div className="mt-4">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                <strong>Lưu ý:</strong> Bạn chỉ được chọn vai trò 1 lần duy nhất trong lần đăng nhập đầu tiên. Hệ thống sẽ cố định vai trò và không cho phép thay đổi sau này.
              </span>
            </span>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-3">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Khung lựa chọn vai trò */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-8">
          {/* LỰA CHỌN: HỌC SINH */}
          <div
            onClick={() => setSelectedRole("student")}
            className={`cursor-pointer group relative p-6 rounded-3xl transition-all duration-300 border backdrop-blur-md ${
              selectedRole === "student"
                ? "bg-gradient-to-b from-emerald-500/20 to-slate-900/90 border-emerald-500/60 shadow-xl shadow-emerald-500/10 ring-2 ring-emerald-500/40 translate-y-[-2px]"
                : "bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20"
            }`}
          >
            {/* Header Card */}
            <div className="flex items-start justify-between mb-4">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${
                  selectedRole === "student"
                    ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/30"
                    : "bg-emerald-500/20 text-emerald-300 group-hover:bg-emerald-500/30"
                }`}
              >
                <GraduationCap className="w-6 h-6" />
              </div>
              <div
                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                  selectedRole === "student"
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : "border-slate-600 bg-slate-800"
                }`}
              >
                {selectedRole === "student" && <CheckCircle2 className="w-4 h-4" />}
              </div>
            </div>

            <div className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold border border-emerald-500/30 mb-2">
              Học tập & Làm bài thi
            </div>

            <h3 className="text-lg font-bold text-white mb-2">
              Tôi là Học sinh
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              Tham gia các lớp học bộ môn của thầy cô, làm bài thi trắc nghiệm trực tuyến và theo dõi tiến độ điểm số.
            </p>

            {/* Quyền lợi */}
            <ul className="space-y-2 text-xs text-slate-300 border-t border-white/10 pt-4">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span>Tham gia nhiều lớp học bộ môn cùng lúc</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span>Làm bài thi trắc nghiệm bấm giờ thực tế</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span>Xem điểm tức thì, đáp án và lời giải chi tiết</span>
              </li>
            </ul>
          </div>

          {/* LỰA CHỌN: GIÁO VIÊN */}
          <div
            onClick={() => setSelectedRole("teacher")}
            className={`cursor-pointer group relative p-6 rounded-3xl transition-all duration-300 border backdrop-blur-md ${
              selectedRole === "teacher"
                ? "bg-gradient-to-b from-indigo-500/20 to-slate-900/90 border-indigo-500/60 shadow-xl shadow-indigo-500/10 ring-2 ring-indigo-500/40 translate-y-[-2px]"
                : "bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20"
            }`}
          >
            {/* Header Card */}
            <div className="flex items-start justify-between mb-4">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${
                  selectedRole === "teacher"
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/30"
                    : "bg-indigo-500/20 text-indigo-300 group-hover:bg-indigo-500/30"
                }`}
              >
                <BookOpen className="w-6 h-6" />
              </div>
              <div
                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                  selectedRole === "teacher"
                    ? "border-indigo-500 bg-indigo-500 text-white"
                    : "border-slate-600 bg-slate-800"
                }`}
              >
                {selectedRole === "teacher" && <CheckCircle2 className="w-4 h-4" />}
              </div>
            </div>

            <div className="inline-block px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[11px] font-bold border border-indigo-500/30 mb-2">
              Giảng dạy & Quản lý
            </div>

            <h3 className="text-lg font-bold text-white mb-2">
              Tôi là Giáo viên
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              Tạo và quản lý các lớp học bộ môn, phân nhóm học sinh từ CSDL trường, soạn đề thi và thống kê kết quả.
            </p>

            {/* Quyền lợi */}
            <ul className="space-y-2 text-xs text-slate-300 border-t border-white/10 pt-4">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400"></span>
                <span>Tạo lớp bộ môn & phân nhóm theo lớp hành chính</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400"></span>
                <span>Soạn đề thi trắc nghiệm (upload Word, AI, thủ công)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400"></span>
                <span>Thống kê phổ điểm & xuất bảng điểm Excel</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Nút xác nhận vai trò */}
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleConfirmRole}
            disabled={submitting}
            className={`w-full py-4 px-6 rounded-2xl font-bold text-sm text-white shadow-xl transition-all flex items-center justify-center gap-2 ${
              selectedRole === "teacher"
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-indigo-500/25 ring-2 ring-indigo-400/30"
                : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-500/25 ring-2 ring-emerald-400/30"
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {submitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>Đang lưu vai trò vào hệ thống...</span>
              </>
            ) : (
              <>
                <span>
                  Xác nhận & Vào không gian {selectedRole === "teacher" ? "Giáo viên" : "Học sinh"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {/* Tùy chọn thoát / đổi tài khoản */}
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={handleLogout}
              disabled={submitting}
              className="text-xs text-indigo-300 hover:text-white transition-colors inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng nhập bằng tài khoản khác</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
