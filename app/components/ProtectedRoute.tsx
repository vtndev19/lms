import React from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../lib/types";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRole?: UserRole;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRole }) => {
  const { currentUser, userProfile, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-surface">
        <div className="flex flex-col items-center gap-gutter-sm">
          <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
          <p className="font-label text-label-md text-light-on-surface-variant">Đang tải...</p>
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
      <div className="min-h-screen flex items-center justify-center bg-light-surface p-gutter-md">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-xl max-w-md w-full text-center flex flex-col items-center gap-gutter-md rounded-none">
          <div className="w-12 h-12 bg-light-error-container text-light-on-error-container flex items-center justify-center rounded-none">
            <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
              block
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Không có quyền truy cập
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Yêu cầu quyền {allowedRole === "teacher" ? "Giáo viên" : "Học sinh"}
            </p>
          </div>
          <Link
            to={role === "teacher" ? "/t" : "/s"}
            className="w-full px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary font-label text-label-lg rounded-none inline-flex items-center justify-center gap-gutter-xs hover:opacity-90"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              arrow_back
            </span>
            <span>Quay về trang {role === "teacher" ? "Giáo viên" : "Học sinh"}</span>
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
