import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { updateProfile } from "firebase/auth";
import { auth, db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";

export interface NavbarSearchResult {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  onSelect: () => void;
}

export interface NavbarSearchConfig {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  results?: NavbarSearchResult[];
}

interface AppShellProps {
  children: React.ReactNode;
  navbarSearch?: NavbarSearchConfig;
}

export const AppShell: React.FC<AppShellProps> = ({ children, navbarSearch }) => {
  const { userProfile, role, logout, refreshUserProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Desktop sidebar open/close state persisted across routes
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("lms_sidebar_open");
      if (saved === "false") return false;
    }
    return true;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Top-right user dropdown menu
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Top navbar search dropdown state
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Edit profile modal state
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileGender, setProfileGender] = useState("");
  const [profileClassName, setProfileClassName] = useState("");
  const [profileDob, setProfileDob] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(e.target as Node)
      ) {
        setUserMenuOpen(false);
      }
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleDesktopSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("lms_sidebar_open", String(next));
      }
      return next;
    });
  };

  const handleOpenProfileModal = () => {
    setUserMenuOpen(false);
    setProfileName(userProfile?.name || "");
    setProfilePhone(userProfile?.phone || "");
    setProfileGender(userProfile?.gender || "");
    setProfileClassName(userProfile?.className || "");
    setProfileDob(userProfile?.dob || "");
    setProfileFeedback(null);
    setShowProfileModal(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile?.uid || !profileName.trim()) return;

    setSavingProfile(true);
    setProfileFeedback(null);
    try {
      const updates: Record<string, any> = {
        name: profileName.trim(),
        phone: profilePhone.trim(),
        gender: profileGender,
        updatedAt: serverTimestamp(),
      };
      if (role === "student") {
        updates.className = profileClassName.trim();
        updates.dob = profileDob.trim();
      }

      await updateDoc(doc(db, "users", userProfile.uid), updates);

      if (auth.currentUser) {
        await updateProfile(auth.currentUser, {
          displayName: profileName.trim(),
        }).catch(() => {});
      }

      await refreshUserProfile();
      setProfileFeedback({ type: "success", text: "Đã cập nhật thông tin cá nhân." });
    } catch (err: any) {
      setProfileFeedback({
        type: "error",
        text: err?.message || "Không thể cập nhật thông tin.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
    await logout();
    navigate("/login");
  };

  const isTeacher = role === "teacher";

  const teacherLinks = [
    { to: "/t", label: "Tổng quan", icon: "dashboard", matchExact: true },
    { to: "/t/classes", label: "Lớp học", icon: "groups", matchExact: false },
    { to: "/t/exams", label: "Đề trắc nghiệm", icon: "assignment", matchExact: false },
    { to: "/t/omr", label: "Chấm phiếu camera", icon: "document_scanner", matchExact: false },
  ];

  const studentLinks = [
    { to: "/s", label: "Lớp học & Bài tập", icon: "school", matchExact: true },
    { to: "/s/join", label: "Tham gia lớp", icon: "add_box", matchExact: false },
  ];

  const links = isTeacher ? teacherLinks : studentLinks;

  const isActive = (link: { to: string; matchExact: boolean }) => {
    if (link.to === "/s" && !isTeacher) {
      return (
        location.pathname === "/s" ||
        location.pathname.startsWith("/s/exams") ||
        location.pathname.startsWith("/s/attempts")
      );
    }
    if (link.matchExact) return location.pathname === link.to;
    return location.pathname.startsWith(link.to);
  };

  const renderSidebarInner = (onItemClick?: () => void) => (
    <div className="flex flex-col h-full bg-light-surface-container-lowest">
      {/* Sidebar Brand Header */}
      <div className="h-14 px-gutter-md border-b border-light-outline-variant flex items-center justify-between shrink-0">
        <Link
          to={isTeacher ? "/t" : "/s"}
          prefetch="intent"
          onClick={onItemClick}
          className="flex items-center gap-gutter-sm text-light-on-surface min-w-0"
        >
          <div
            className={`w-8 h-8 flex items-center justify-center rounded-none shrink-0 ${
              isTeacher
                ? "bg-light-primary text-light-on-primary"
                : "bg-light-secondary text-light-on-secondary"
            }`}
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              fact_check
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-headline text-headline-sm text-light-on-surface truncate">
              LMS Trắc Nghiệm
            </span>
            <span className="font-label text-xs text-light-on-surface-variant">
              {isTeacher ? "Giáo viên" : "Học sinh"}
            </span>
          </div>
        </Link>

        {onItemClick && (
          <button
            type="button"
            aria-label="Đóng thanh bên"
            onClick={onItemClick}
            className="md:hidden w-8 h-8 flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low rounded-none cursor-pointer"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav
        aria-label={isTeacher ? "Điều hướng giáo viên" : "Điều hướng học sinh"}
        className="p-gutter-sm flex-1 overflow-y-auto flex flex-col gap-gutter-xs"
      >
        <span className="px-gutter-sm py-gutter-xs font-label text-xs font-bold uppercase tracking-wider text-light-on-surface-variant">
          Chức năng
        </span>
        {links.map((link) => {
          const active = isActive(link);
          return (
            <Link
              key={link.to}
              to={link.to}
              prefetch="intent"
              onClick={onItemClick}
              className={`px-gutter-md py-gutter-sm rounded-none font-label text-label-lg flex items-center gap-gutter-sm transition-colors duration-state-change border-l-4 ${
                active
                  ? "bg-light-primary-container text-light-on-primary-container border-action-add"
                  : "border-transparent text-light-on-surface-variant hover:bg-light-surface hover:text-light-on-surface"
              }`}
            >
              <span
                className={`material-symbols-outlined text-headline-sm shrink-0 ${
                  active ? "text-action-add" : ""
                }`}
                aria-hidden="true"
              >
                {link.icon}
              </span>
              <span className="truncate">{link.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col md:flex-row font-body">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:shrink-0 md:sticky md:top-0 md:h-screen bg-light-surface-container-lowest z-30 transition-all duration-state-change overflow-hidden ${
          sidebarOpen
            ? "md:w-60 border-r border-light-outline-variant"
            : "md:w-0 border-r-0"
        }`}
      >
        <div className="w-60 h-full">{renderSidebarInner()}</div>
      </aside>

      {/* Mobile Slide-out Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[85vw] h-full border-r border-light-outline-variant bg-light-surface-container-lowest z-10 shadow-sm">
            {renderSidebarInner(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Right Column: Top Navbar + Page Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md md:px-gutter-lg flex items-center justify-between gap-2 sm:gap-gutter-md shrink-0">
          {/* Left: Sidebar Open/Close Toggle + Brand when collapsed */}
          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label={sidebarOpen ? "Đóng thanh bên" : "Mở thanh bên"}
              title={sidebarOpen ? "Thu gọn menu" : "Mở menu"}
              className="hidden md:inline-flex items-center justify-center w-9 h-9 border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low rounded-none cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                {sidebarOpen ? "menu_open" : "menu"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu"
              aria-expanded={mobileMenuOpen}
              className="md:hidden inline-flex items-center justify-center w-9 h-9 border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low rounded-none cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                menu
              </span>
            </button>

            <Link
              to={isTeacher ? "/t" : "/s"}
              className={`items-center gap-gutter-xs text-light-on-surface truncate ${
                sidebarOpen
                  ? "hidden"
                  : navbarSearch
                  ? "hidden lg:flex"
                  : "flex"
              }`}
            >
              <span className="font-headline text-headline-sm font-bold truncate">
                LMS Trắc Nghiệm
              </span>
            </Link>
          </div>

          {/* Center: Optional Class Search Bar on Navbar */}
          {navbarSearch && (
            <div ref={searchBoxRef} className="relative flex-1 min-w-0 max-w-md">
              <span
                className="material-symbols-outlined text-[18px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="text"
                value={navbarSearch.value}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  navbarSearch.onChange(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder={navbarSearch.placeholder || "Tìm kiếm lớp học..."}
                aria-label={navbarSearch.placeholder || "Tìm kiếm lớp học"}
                className="w-full h-9 pl-9 pr-8 border border-light-outline-variant bg-light-surface text-xs font-sans text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary rounded-none"
              />
              {navbarSearch.value && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    navbarSearch.onChange("");
                    setSearchFocused(false);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface rounded-none cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    close
                  </span>
                </button>
              )}

              {searchFocused && navbarSearch.value.trim().length > 0 && navbarSearch.results && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-light-surface-container-lowest border border-light-outline-variant shadow-sm rounded-none z-40 max-h-72 overflow-y-auto">
                  {navbarSearch.results.length === 0 ? (
                    <div className="px-gutter-md py-gutter-sm text-xs text-light-on-surface-variant">
                      Không tìm thấy lớp học phù hợp
                    </div>
                  ) : (
                    <div className="divide-y divide-light-outline-variant">
                      {navbarSearch.results.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            item.onSelect();
                            setSearchFocused(false);
                          }}
                          className="w-full px-gutter-md py-gutter-sm text-left hover:bg-light-surface flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="block font-label text-xs font-bold text-light-on-surface truncate">
                              {item.title}
                            </span>
                            {item.subtitle && (
                              <span className="block font-body text-xs text-light-on-surface-variant truncate">
                                {item.subtitle}
                              </span>
                            )}
                          </div>
                          {item.badge && (
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-light-surface-container-low text-light-on-surface shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Right: User Name & Personal Info Dropdown Menu */}
          <div className="relative flex items-center" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen((prev) => !prev)}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-gutter-sm px-gutter-sm py-1.5 border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface rounded-none transition-colors duration-state-change cursor-pointer"
            >
              <div className="w-7 h-7 bg-slate-900 text-on-slate-900 flex items-center justify-center font-label text-xs font-bold rounded-none uppercase shrink-0">
                {userProfile?.name ? userProfile.name.charAt(0) : "U"}
              </div>
              <div className="hidden sm:flex flex-col text-left max-w-[180px]">
                <span className="font-label text-label-md text-light-on-surface truncate leading-tight">
                  {userProfile?.name || "Người dùng"}
                </span>
                <span className="font-body text-xs text-light-on-surface-variant truncate leading-tight">
                  {isTeacher
                    ? "Giáo viên"
                    : userProfile?.studentCode || "Học sinh"}
                </span>
              </div>
              <span
                className="material-symbols-outlined text-headline-sm text-light-on-surface-variant"
                aria-hidden="true"
              >
                {userMenuOpen ? "expand_less" : "expand_more"}
              </span>
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1 w-64 bg-light-surface-container-lowest border border-light-outline-variant shadow-sm rounded-none z-40"
              >
                <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant bg-light-surface">
                  <p className="font-label text-label-md text-light-on-surface truncate">
                    {userProfile?.name || "Người dùng"}
                  </p>
                  <p className="font-body text-xs text-light-on-surface-variant truncate">
                    {userProfile?.email || userProfile?.username || ""}
                  </p>
                </div>

                <div className="p-gutter-xs flex flex-col gap-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleOpenProfileModal}
                    className="w-full px-gutter-sm py-gutter-sm text-left font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low rounded-none flex items-center gap-gutter-sm cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-headline-sm text-action-add" aria-hidden="true">
                      manage_accounts
                    </span>
                    <span>Thông tin cá nhân</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="w-full px-gutter-sm py-gutter-sm text-left font-label text-label-md text-light-error hover:bg-light-error-container rounded-none flex items-center gap-gutter-sm cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      logout
                    </span>
                    <span>Đăng xuất</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">{children}</div>
      </div>

      {/* Modal Tùy chỉnh Thông tin cá nhân */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md p-gutter-lg rounded-none">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline-variant">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-action-add">
                  manage_accounts
                </span>
                <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                  Thông tin cá nhân
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setShowProfileModal(false)}
                className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {profileFeedback && (
              <div
                className={`mb-4 p-3 text-xs font-semibold flex items-center gap-2 ${
                  profileFeedback.type === "success"
                    ? "bg-light-success-container text-on-success-container"
                    : "bg-light-error-container text-on-error-container"
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  {profileFeedback.type === "success" ? "check_circle" : "error"}
                </span>
                <span>{profileFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="p-3 bg-light-surface border border-light-outline-variant grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-light-on-surface-variant block">Vai trò</span>
                  <strong className="text-light-on-surface">
                    {isTeacher ? "Giáo viên" : "Học sinh"}
                  </strong>
                </div>
                <div>
                  <span className="text-light-on-surface-variant block">
                    {userProfile?.studentCode ? "Mã học sinh" : "Tài khoản"}
                  </span>
                  <strong className="font-mono text-light-on-surface">
                    {userProfile?.studentCode || userProfile?.username || userProfile?.email || "—"}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-label-md font-bold text-light-on-surface mb-1">
                  Họ và tên <span className="text-light-error">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary rounded-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="text"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    placeholder="09xxxxxxxx"
                    className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm font-mono text-light-on-surface focus:outline-none focus:border-light-primary rounded-none"
                  />
                </div>

                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1">
                    Giới tính
                  </label>
                  <select
                    value={profileGender}
                    onChange={(e) => setProfileGender(e.target.value)}
                    className="w-full px-3 py-2 border border-light-outline-variant bg-light-surface text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary rounded-none"
                  >
                    <option value="">-- Chọn --</option>
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                  </select>
                </div>
              </div>

              {!isTeacher && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Lớp hành chính
                    </label>
                    <input
                      type="text"
                      value={profileClassName}
                      onChange={(e) => setProfileClassName(e.target.value)}
                      placeholder="VD: 12A1"
                      className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary rounded-none"
                    />
                  </div>
                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Ngày sinh
                    </label>
                    <input
                      type="text"
                      value={profileDob}
                      onChange={(e) => setProfileDob(e.target.value)}
                      placeholder="dd/mm/yyyy"
                      className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm font-mono text-light-on-surface focus:outline-none focus:border-light-primary rounded-none"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="px-4 py-2 text-xs font-bold text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface rounded-none cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs rounded-none disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const Navbar = AppShell;
