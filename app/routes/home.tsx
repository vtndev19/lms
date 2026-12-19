import React from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../context/AuthContext";
import {
  GraduationCap,
  Sparkles,
  ArrowRight,
  BookOpen,
  Users,
  Award,
  ShieldCheck,
  Zap,
  Upload,
} from "lucide-react";

export default function HomePage() {
  const { currentUser, userProfile, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-surface">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin"></div>
          <p className="text-body-sm font-semibold text-light-on-surface-variant">Đang tải...</p>
        </div>
      </div>
    );
  }

  if (currentUser && !userProfile?.role) {
    return <Navigate to="/select-role" replace />;
  }

  if (userProfile?.role) {
    return <Navigate to={role === "teacher" ? "/t" : "/s"} replace />;
  }

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col font-body">
      {/* Header */}
      <header className="border-b border-light-outline-variant bg-light-surface-container-lowest sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-slate-900 flex items-center justify-center text-white">
              <span className="material-symbols-outlined text-[20px]">fact_check</span>
            </div>
            <span className="font-headline font-bold text-light-on-surface text-lg tracking-tight">
              LMS Trắc Nghiệm
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="px-4 py-2 text-xs font-bold text-light-on-surface border border-light-outline-variant bg-light-surface hover:bg-light-surface-container transition-colors"
            >
              Đăng nhập
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs transition-colors"
            >
              Đăng ký ngay
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 flex flex-col items-center justify-center text-center">
        <span className="inline-block px-2.5 py-1 bg-slate-900 text-on-slate-900 text-xs font-bold uppercase tracking-wider mb-4">
          HỆ THỐNG E-LEARNING
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-bold text-light-on-surface tracking-tight leading-snug max-w-3xl mb-2">
          Nền tảng Giao Bài &amp; Thi Trắc Nghiệm
        </h1>
        <p className="text-light-on-surface-variant text-body-lg mb-8">
          Hệ thống E-learning Trắc nghiệm
        </p>

        {/* CTA Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto mb-12">
          <Link
            to="/register"
            className="w-full sm:w-auto h-10 px-6 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-label-lg transition-colors flex items-center justify-center gap-2"
          >
            Đăng ký tài khoản
            <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
          </Link>
          <Link
            to="/login"
            className="w-full sm:w-auto h-10 px-6 bg-light-surface-container-lowest hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface font-bold text-label-lg transition-colors flex items-center justify-center gap-2"
          >
            Đăng nhập
            <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
          </Link>
        </div>

        {/* Feature Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md text-left w-full max-w-5xl">
          <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
            <div className="w-10 h-10 bg-action-add-container text-on-action-add-container flex items-center justify-center mb-3">
              <span className="material-symbols-outlined text-[20px]">bolt</span>
            </div>
            <h3 className="font-headline font-bold text-light-on-surface text-headline-md mb-1">4 Dạng câu hỏi</h3>
            <p className="text-body-sm text-light-on-surface-variant">1 đáp án, nhiều đáp án, đúng/sai, điền từ</p>
          </div>

          <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
            <div className="w-10 h-10 bg-light-success-container text-on-success-container flex items-center justify-center mb-3">
              <span className="material-symbols-outlined text-[20px]">upload_file</span>
            </div>
            <h3 className="font-headline font-bold text-light-on-surface text-headline-md mb-1">Import Excel &amp; JSON</h3>
            <p className="text-body-sm text-light-on-surface-variant">Kiểm tra lỗi &amp; xem trước câu hỏi</p>
          </div>

          <div className="bg-light-surface-container-lowest p-gutter-md border border-light-outline-variant">
            <div className="w-10 h-10 bg-slate-900 text-on-slate-900 flex items-center justify-center mb-3">
              <span className="material-symbols-outlined text-[20px]">verified_user</span>
            </div>
            <h3 className="font-headline font-bold text-light-on-surface text-headline-md mb-1">Chấm điểm bảo mật</h3>
            <p className="text-body-sm text-light-on-surface-variant">Đồng bộ thời gian &amp; chấm tự động</p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-light-outline-variant bg-light-surface-container-lowest py-4 text-center text-xs text-light-on-surface-variant font-sans">
        © 2026 LMS Trắc Nghiệm
      </footer>
    </div>
  );
}
