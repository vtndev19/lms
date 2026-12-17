import React from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../lib/types";
import { AlertCircle, BookOpen } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRole?: UserRole;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRole }) => {
  const { currentUser, userProfile, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-slate-500">Đang tải dữ liệu...</p>
        </div>
      </div>
    );
  }

  if (!userProfile) {
    if (currentUser) {
      return <Navigate to="/select-role" replace />;
    }
    return <Navigate to="/login" replace />;
  }

  if (allowedRole && role !== allowedRole) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 max-w-md w-full text-center shadow-xs space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Không có quyền truy cập
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Khu vực này yêu cầu quyền <strong>{allowedRole === "teacher" ? "Giáo viên" : "Học sinh"}</strong>. Tài khoản của bạn (<strong>{userProfile.name}</strong>) đã được đăng ký cố định với vai trò <strong>{role === "teacher" ? "Giáo viên" : "Học sinh"}</strong> và không thể thay đổi.
          </p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <Link
              to={role === "teacher" ? "/t" : "/s"}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-100 flex items-center justify-center gap-2"
            >
              <BookOpen className="w-4 h-4" />
              <span>Quay về trang {role === "teacher" ? "Giáo viên" : "Học sinh"}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
