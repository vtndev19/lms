import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth, getFirebaseErrorMessage } from "../../context/AuthContext";
import {
  GraduationCap,
  LogIn,
  Sparkles,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
  X,
  Mail,
  User,
} from "lucide-react";

export function GoogleIcon() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

export default function LoginPage() {
  const {
    currentUser,
    userProfile,
    role,
    loading: authLoading,
    authNotice,
    clearAuthNotice,
    login,
    loginWithGoogle,
    resetPassword,
  } = useAuth();
  const navigate = useNavigate();

  // Tự động chuyển hướng nếu người dùng đã đăng nhập sẵn
  useEffect(() => {
    if (authLoading) return;
    if (userProfile?.role) {
      navigate(userProfile.role === "teacher" ? "/t" : "/s", { replace: true });
    } else if (currentUser && !userProfile?.role) {
      navigate("/select-role", { replace: true });
    }
  }, [currentUser, userProfile, authLoading, navigate]);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    if (authNotice) {
      setError(authNotice);
      clearAuthNotice();
    }
  }, [authNotice, clearAuthNotice]);

  // Modal quên mật khẩu
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetStatus, setResetStatus] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim()) {
      setError("Vui lòng nhập tên đăng nhập hoặc email.");
      return;
    }
    if (!password) {
      setError("Vui lòng nhập mật khẩu.");
      return;
    }
    setLoading(true);
    try {
      const profile = await login(username.trim(), password);
      if (profile?.role) {
        navigate(profile.role === "teacher" ? "/t" : "/s");
      } else {
        navigate("/select-role");
      }
    } catch (err: any) {
      setError(getFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const result = await loginWithGoogle();
      if (result.redirecting) return;
      if (result.needsRoleSelection || !result.profile?.role) {
        // Lần đầu đăng nhập bằng Google: Hiện màn hình chọn vai trò
        navigate("/select-role");
      } else {
        // Đã có vai trò lưu trong hệ thống: Chuyển thẳng vào màn hình tương ứng
        navigate(result.profile.role === "teacher" ? "/t" : "/s");
      }
    } catch (err: any) {
      setError(getFirebaseErrorMessage(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = resetEmail.trim();
    if (!val) return;
    if (!val.includes("@")) {
      setResetStatus("Tài khoản học sinh nội bộ được quản lý bởi nhà trường. Vui lòng liên hệ trực tiếp giáo viên bộ môn hoặc chủ nhiệm để được cấp lại mật khẩu!");
      return;
    }
    setResetLoading(true);
    setResetStatus(null);
    try {
      await resetPassword(val);
      setResetStatus("Đã gửi email khôi phục mật khẩu. Vui lòng kiểm tra hộp thư đến hoặc thư rác!");
    } catch (err: any) {
      setResetStatus("Lỗi: " + getFirebaseErrorMessage(err));
    } finally {
      setResetLoading(false);
    }
  };


  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col justify-center py-12 sm:px-6 lg:px-8 font-body">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex w-12 h-12 bg-slate-900 items-center justify-center text-white mb-3">
          <span className="material-symbols-outlined text-[26px]">fact_check</span>
        </div>
        <h2 className="font-headline text-display-lg font-bold text-light-on-surface tracking-tight">
          Hệ Thống LMS Trắc Nghiệm
        </h2>
        <p className="mt-1 text-body-sm text-light-on-surface-variant">
          Đăng nhập tài khoản
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-light-surface-container-lowest py-gutter-lg px-gutter-md sm:px-gutter-lg border border-light-outline-variant">
          {/* NÚT ĐĂNG NHẬP BẰNG GMAIL / GOOGLE */}
          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleLogin}
            className="w-full py-2.5 px-4 bg-light-surface hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface font-bold text-sm transition-colors flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
          >
            <GoogleIcon />
            <span>{googleLoading ? "Đang kết nối Google..." : "Đăng nhập bằng Gmail (Google)"}</span>
          </button>

          {/* Dòng phân cách */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-light-outline-variant" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-light-surface-container-lowest text-light-on-surface-variant font-bold uppercase tracking-wider text-xs">
                hoặc đăng nhập bằng Tên tài khoản
              </span>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-light-error-container text-on-error-container text-xs flex items-start gap-2 font-semibold">
              <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* Form đăng nhập tên tài khoản / mật khẩu */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-label-md font-bold text-light-on-surface mb-1">
                Tên đăng nhập hoặc Email
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Tên đăng nhập hoặc email..."
                  className="w-full pl-10 pr-3.5 py-2 border border-light-outline-variant text-body-sm focus:outline-none focus:border-light-primary bg-light-surface"
                />
                <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  person
                </span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-label-md font-bold text-light-on-surface">Mật khẩu</label>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(true)}
                  className="text-xs font-bold text-action-add hover:underline cursor-pointer"
                >
                  Quên mật khẩu?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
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
              className="w-full py-2.5 px-4 bg-light-primary hover:bg-light-primary-hover text-light-on-primary font-bold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 mt-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">login</span>
              {loading ? "Đang xác thực..." : "Đăng nhập"}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-light-outline-variant text-center text-xs text-light-on-surface-variant">
            Chưa có tài khoản?{" "}
            <Link to="/register" className="font-bold text-action-add hover:underline">
              Đăng ký ngay
            </Link>
          </div>
        </div>
      </div>

      {/* Modal Quên mật khẩu */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md p-gutter-lg">
            <div className="flex items-center justify-between pb-3 border-b border-light-outline-variant mb-4">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-action-add">mail</span>
                <div>
                  <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                    Khôi phục mật khẩu
                  </h3>
                  <p className="text-xs text-light-on-surface-variant">Nhận liên kết qua Email</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {resetStatus && (
              <div
                className={`mb-4 p-3 text-xs flex items-start gap-2 font-semibold ${
                  resetStatus.startsWith("Đã gửi")
                    ? "bg-light-success-container text-on-success-container"
                    : "bg-light-error-container text-on-error-container"
                }`}
              >
                <span className="material-symbols-outlined text-[18px] shrink-0">
                  {resetStatus.startsWith("Đã gửi") ? "check_circle" : "error"}
                </span>
                <span>{resetStatus}</span>
              </div>
            )}

            <form onSubmit={handleSendReset} className="space-y-4">
              <div>
                <label className="block text-label-md font-bold text-light-on-surface mb-1">
                  Địa chỉ Email
                </label>
                <input
                  type="email"
                  required
                  autoFocus
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="email@example.com"
                  className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="px-5 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs disabled:opacity-50 cursor-pointer"
                >
                  {resetLoading ? "Đang gửi..." : "Gửi email khôi phục"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
