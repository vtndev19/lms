import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth, getFirebaseErrorMessage } from "../../context/AuthContext";
import type { UserRole } from "../../lib/types";
import { GoogleIcon } from "./login";
import {
  GraduationCap,
  UserPlus,
  AlertCircle,
  Eye,
  EyeOff,
  UserCheck,
  BookOpen,
} from "lucide-react";

export default function RegisterPage() {
  const {
    currentUser,
    userProfile,
    loading: authLoading,
    authNotice,
    clearAuthNotice,
    register,
    loginWithGoogle,
  } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authLoading) return;
    if (userProfile?.role) {
      navigate(userProfile.role === "teacher" ? "/t" : "/s", { replace: true });
    } else if (currentUser && !userProfile?.role) {
      navigate("/select-role", { replace: true });
    }
  }, [currentUser, userProfile, authLoading, navigate]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>("student");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (authNotice) {
      setError(authNotice);
      clearAuthNotice();
    }
  }, [authNotice, clearAuthNotice]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Mật khẩu phải có ít nhất 6 ký tự.");
      return;
    }

    setLoading(true);
    try {
      const profile = await register(email.trim(), password, name.trim(), role);
      navigate(profile.role === "teacher" ? "/t" : "/s");
    } catch (err: any) {
      setError(getFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleRegister = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const result = await loginWithGoogle(role);
      if (result.redirecting) return;
      if (result.needsRoleSelection || !result.profile?.role) {
        navigate("/select-role");
      } else {
        navigate(result.profile.role === "teacher" ? "/t" : "/s");
      }
    } catch (err: any) {
      setError(getFirebaseErrorMessage(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col justify-center py-12 sm:px-6 lg:px-8 font-body">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex w-12 h-12 bg-slate-900 items-center justify-center text-white mb-3">
          <span className="material-symbols-outlined text-[26px]">fact_check</span>
        </div>
        <h2 className="font-headline text-display-lg font-bold text-light-on-surface tracking-tight">
          Tạo tài khoản mới
        </h2>
        <p className="mt-1 text-body-sm text-light-on-surface-variant">
          Đăng ký tài khoản LMS
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-light-surface-container-lowest py-gutter-lg px-gutter-md sm:px-gutter-lg border border-light-outline-variant">
          {/* LỰA CHỌN VAI TRÒ TRƯỚC TIÊN */}
          <div className="mb-5">
            <label className="block text-label-md font-bold text-light-on-surface mb-2">
              Vai trò
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole("student")}
                className={`p-3 border text-left transition-colors cursor-pointer ${
                  role === "student"
                    ? "bg-light-success-container border-light-success text-on-success-container"
                    : "bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:border-light-primary"
                }`}
              >
                <div className="flex items-center gap-2 mb-0.5">
                  <span className={`material-symbols-outlined text-[18px] ${role === "student" ? "text-light-success" : "text-light-on-surface-variant"}`}>
                    school
                  </span>
                  <span className="font-bold text-xs text-light-on-surface">Học sinh</span>
                </div>
                <span className="text-xs opacity-80 block">
                  Làm bài &amp; xem điểm
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRole("teacher")}
                className={`p-3 border text-left transition-colors cursor-pointer ${
                  role === "teacher"
                    ? "bg-action-add-container border-action-add text-on-action-add-container"
                    : "bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:border-light-primary"
                }`}
              >
                <div className="flex items-center gap-2 mb-0.5">
                  <span className={`material-symbols-outlined text-[18px] ${role === "teacher" ? "text-action-add" : "text-light-on-surface-variant"}`}>
                    menu_book
                  </span>
                  <span className="font-bold text-xs text-light-on-surface">Giáo viên</span>
                </div>
                <span className="text-xs opacity-80 block">
                  Tạo lớp &amp; ra đề
                </span>
              </button>
            </div>
          </div>

          {/* ĐĂNG KÝ BẰNG GMAIL / GOOGLE */}
          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleRegister}
            className="w-full py-2.5 px-4 bg-light-surface hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface font-bold text-sm transition-colors flex items-center justify-center gap-3 disabled:opacity-60 mb-5 cursor-pointer"
          >
            <GoogleIcon />
            <span>
              {googleLoading
                ? "Đang kết nối Google..."
                : `Đăng ký nhanh bằng Gmail (${role === "teacher" ? "Giáo viên" : "Học sinh"})`}
            </span>
          </button>

          {/* Dòng phân cách */}
          <div className="relative mb-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-light-outline-variant" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-light-surface-container-lowest text-light-on-surface-variant font-bold uppercase tracking-wider text-xs">
                hoặc điền thông tin
              </span>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-light-error-container text-on-error-container text-xs flex items-start gap-2 font-semibold">
              <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-label-md font-bold text-light-on-surface mb-1">Họ và tên</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Văn An"
                className="w-full px-3.5 py-2 border border-light-outline-variant text-body-sm focus:outline-none focus:border-light-primary bg-light-surface"
              />
            </div>

            <div>
              <label className="block text-label-md font-bold text-light-on-surface mb-1">Địa chỉ Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@example.com"
                className="w-full px-3.5 py-2 border border-light-outline-variant text-body-sm focus:outline-none focus:border-light-primary bg-light-surface"
              />
            </div>

            <div>
              <label className="block text-label-md font-bold text-light-on-surface mb-1">Mật khẩu</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="w-full px-3.5 py-2 pr-10 border border-light-outline-variant text-body-sm focus:outline-none focus:border-light-primary bg-light-surface"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant hover:text-light-on-surface p-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPassword ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 mt-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">person_add</span>
              {loading ? "Đang tạo tài khoản..." : "Hoàn tất đăng ký"}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-light-outline-variant text-center text-xs text-light-on-surface-variant">
            Đã có tài khoản?{" "}
            <Link to="/login" className="font-bold text-action-add hover:underline">
              Đăng nhập ngay
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
