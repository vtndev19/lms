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
      <div className="min-h-screen flex items-center justify-center bg-light-surface">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin"></div>
          <p className="text-body-sm font-semibold text-light-on-surface-variant">
            Đang kiểm tra thông tin tài khoản...
          </p>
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
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 font-body">
      <div className="relative max-w-2xl mx-auto w-full">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex w-14 h-14 bg-slate-900 items-center justify-center text-white mb-4">
            <span className="material-symbols-outlined text-[28px]">fact_check</span>
          </div>
          <h1 className="font-headline text-display-lg font-bold text-light-on-surface tracking-tight">
            Chọn Vai Trò
          </h1>
          <p className="mt-1 text-body-sm text-light-on-surface-variant">
            {currentUser.displayName || currentUser.email}
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3.5 bg-light-error-container text-on-error-container text-xs flex items-center gap-2 font-semibold">
            <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
            <span>{error}</span>
          </div>
        )}

        {/* Khung lựa chọn vai trò */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md mb-6">
          {/* LỰA CHỌN: HỌC SINH */}
          <div
            onClick={() => setSelectedRole("student")}
            className={`cursor-pointer p-gutter-md border transition-colors ${
              selectedRole === "student"
                ? "bg-light-success-container border-light-success"
                : "bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary"
            }`}
          >
            <div className="flex items-start justify-between mb-4">
              <div
                className={`w-11 h-11 flex items-center justify-center ${
                  selectedRole === "student"
                    ? "bg-light-success text-light-on-success"
                    : "bg-light-surface text-light-on-surface-variant"
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">school</span>
              </div>
              <div
                className={`w-6 h-6 flex items-center justify-center ${
                  selectedRole === "student"
                    ? "bg-light-success text-white"
                    : "border border-light-outline-variant bg-light-surface"
                }`}
              >
                {selectedRole === "student" && (
                  <span className="material-symbols-outlined text-[16px]">check</span>
                )}
              </div>
            </div>

            <h3 className="font-headline text-headline-sm font-bold text-light-on-surface mb-1">
              Học sinh
            </h3>
            <p className="text-body-sm text-light-on-surface-variant">
              Học tập &amp; Làm bài thi
            </p>
          </div>

          {/* LỰA CHỌN: GIÁO VIÊN */}
          <div
            onClick={() => setSelectedRole("teacher")}
            className={`cursor-pointer p-gutter-md border transition-colors ${
              selectedRole === "teacher"
                ? "bg-action-add-container border-action-add"
                : "bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary"
            }`}
          >
            <div className="flex items-start justify-between mb-4">
              <div
                className={`w-11 h-11 flex items-center justify-center ${
                  selectedRole === "teacher"
                    ? "bg-action-add text-on-action-add"
                    : "bg-light-surface text-light-on-surface-variant"
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">menu_book</span>
              </div>
              <div
                className={`w-6 h-6 flex items-center justify-center ${
                  selectedRole === "teacher"
                    ? "bg-action-add text-white"
                    : "border border-light-outline-variant bg-light-surface"
                }`}
              >
                {selectedRole === "teacher" && (
                  <span className="material-symbols-outlined text-[16px]">check</span>
                )}
              </div>
            </div>

            <h3 className="font-headline text-headline-sm font-bold text-light-on-surface mb-1">
              Giáo viên
            </h3>
            <p className="text-body-sm text-light-on-surface-variant">
              Giảng dạy &amp; Quản lý
            </p>
          </div>
        </div>

        {/* Nút xác nhận vai trò */}
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleConfirmRole}
            disabled={submitting}
            className={`w-full py-3.5 px-6 font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
              selectedRole === "teacher"
                ? "bg-action-add hover:bg-action-add-hover text-on-action-add"
                : "bg-light-success hover:bg-light-success-hover text-light-on-success"
            }`}
          >
            {submitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent animate-spin"></div>
                <span>Đang lưu vai trò vào hệ thống...</span>
              </>
            ) : (
              <>
                <span>
                  Xác nhận &amp; Vào không gian {selectedRole === "teacher" ? "Giáo viên" : "Học sinh"}
                </span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </>
            )}
          </button>

          {/* Tùy chọn thoát / đổi tài khoản */}
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={handleLogout}
              disabled={submitting}
              className="text-xs font-bold text-light-on-surface-variant hover:text-light-on-surface transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">logout</span>
              <span>Đăng nhập bằng tài khoản khác</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
