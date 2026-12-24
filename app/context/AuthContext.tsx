import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, firebaseConfig } from "../lib/firebase";
import type { UserProfile, UserRole } from "../lib/types";

let pendingRedirectResultPromise: ReturnType<typeof getRedirectResult> | null = null;

function consumeRedirectResultOnce() {
  if (!pendingRedirectResultPromise) {
    pendingRedirectResultPromise = getRedirectResult(auth);
  }
  return pendingRedirectResultPromise;
}

function isLocalDevHost(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1";
}

function isSameOriginAuthDomain(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.location.host === firebaseConfig.authDomain ||
    window.location.hostname.endsWith(".web.app") ||
    window.location.hostname.endsWith(".firebaseapp.com")
  );
}

export function getFirebaseErrorMessage(error: any): string {
  const code = error?.code || "";
  switch (code) {
    case "auth/invalid-email":
      return "Tên đăng nhập hoặc địa chỉ email không hợp lệ.";
    case "auth/user-not-found":
      return "Tài khoản không tồn tại. Vui lòng kiểm tra lại tên đăng nhập hoặc mật khẩu.";
    case "auth/wrong-password":
      return "Mật khẩu không chính xác. Vui lòng thử lại.";
    case "auth/invalid-credential":
      return "Tên đăng nhập hoặc mật khẩu không chính xác. Vui lòng thử lại.";
    case "auth/email-already-in-use":
      return "Email này đã được đăng ký. Bạn có thể đăng nhập hoặc dùng email khác.";
    case "auth/weak-password":
      return "Mật khẩu quá yếu. Vui lòng đặt mật khẩu từ 6 ký tự trở lên.";
    case "auth/popup-closed-by-user":
      return "Cửa sổ đăng nhập Google đã bị đóng trước khi hoàn tất.";
    case "auth/popup-blocked":
      return "Trình duyệt đã chặn cửa sổ pop-up Google. Hãy bấm cho phép Pop-up trên thanh địa chỉ trình duyệt rồi thử lại, hoặc đăng nhập bằng email/mật khẩu.";
    case "auth/cancelled-popup-request":
      return "Yêu cầu đăng nhập pop-up đã bị hủy.";
    case "auth/network-request-failed":
      return "Lỗi kết nối mạng. Vui lòng kiểm tra lại đường truyền internet.";
    case "auth/too-many-requests":
      return "Tài khoản bị tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau ít phút.";
    case "auth/unauthorized-domain":
      return "Tên miền hoặc địa chỉ IP hiện tại chưa được ủy quyền trong Firebase Auth. Hãy truy cập qua 'http://localhost' thay vì '127.0.0.1', hoặc thêm tên miền này vào mục 'Authorized domains' trên Firebase Console.";
    default:
      return error?.message || "Đã xảy ra lỗi trong quá trình xác thực.";
  }
}

export interface GoogleLoginResult {
  profile: UserProfile | null;
  needsRoleSelection: boolean;
  user: FirebaseUser | null;
  redirecting?: boolean;
}

interface AuthContextType {
  currentUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  role: UserRole | null;
  loading: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  login: (identifier: string, pass: string) => Promise<UserProfile | null>;
  register: (email: string, pass: string, name: string, role: UserRole) => Promise<UserProfile>;
  loginWithGoogle: (preferredRole?: UserRole) => Promise<GoogleLoginResult>;
  selectUserRole: (role: UserRole) => Promise<UserProfile>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUserProfile: () => Promise<UserProfile | null>;
  switchRole: (newRole: UserRole) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  const fetchProfile = useCallback(async (uid: string, fallbackUser?: FirebaseUser | null): Promise<UserProfile | null> => {
    try {
      // Giới hạn thời gian chờ Firestore tối đa 3 giây tránh treo màn hình khi mạng chập chờn
      const fetchPromise = getDoc(doc(db, "users", uid));
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000));
      const userDoc = await Promise.race([fetchPromise, timeoutPromise]);

      if (userDoc && userDoc.exists()) {
        const data = userDoc.data() as Omit<UserProfile, "uid">;
        if (data.role) {
          const profile: UserProfile = {
            uid,
            ...data,
            classIds: Array.isArray(data.classIds) ? data.classIds : [],
          };
          setUserProfile(profile);
          return profile;
        }
      }
    } catch (err) {
      console.warn("Lỗi đọc Firestore users:", err);
    }

    // Nếu document chưa tồn tại hoặc chưa chọn role:
    // KHÔNG tự động tạo fallback với role mặc định để tránh mất quyền lựa chọn của người dùng!
    setUserProfile(null);
    return null;
  }, []);

  const refreshUserProfile = useCallback(async (): Promise<UserProfile | null> => {
    if (!auth.currentUser) return null;
    return await fetchProfile(auth.currentUser.uid, auth.currentUser);
  }, [fetchProfile]);

  const switchRole = async (_newRole: UserRole): Promise<void> => {
    console.warn("Hành động bị chặn: Hệ thống không cho phép đổi vai trò sau khi đã thiết lập.");
    throw new Error("Không được phép thay đổi vai trò sau khi đã kích hoạt tài khoản.");
  };

  const resolveGoogleUserProfile = useCallback(
    async (user: FirebaseUser, preferredRole?: UserRole): Promise<GoogleLoginResult> => {
      const userDocRef = doc(db, "users", user.uid);
      const userDoc = await getDoc(userDocRef);

      if (userDoc.exists()) {
        const data = userDoc.data() as Omit<UserProfile, "uid">;
        if (data.role) {
          const profile: UserProfile = {
            uid: user.uid,
            ...data,
            classIds: Array.isArray(data.classIds) ? data.classIds : [],
          };
          setUserProfile(profile);
          return { profile, needsRoleSelection: false, user };
        }
      }

      if (preferredRole) {
        const newProfile: UserProfile = {
          uid: user.uid,
          name: user.displayName || user.email?.split("@")[0] || "Người dùng Google",
          email: user.email || "",
          role: preferredRole,
          classIds: [],
        };
        await setDoc(
          userDocRef,
          {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        setUserProfile(newProfile);
        return { profile: newProfile, needsRoleSelection: false, user };
      }

      setUserProfile(null);
      return { profile: null, needsRoleSelection: true, user };
    },
    []
  );

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function initAuth() {
      try {
        const cred = await consumeRedirectResultOnce();
        if (cred?.user && active) {
          const savedRole =
            typeof window !== "undefined"
              ? ((window.sessionStorage.getItem("lms_google_preferred_role") as UserRole | null) || undefined)
              : undefined;
          if (typeof window !== "undefined") {
            window.sessionStorage.removeItem("lms_google_preferred_role");
            window.sessionStorage.removeItem("lms_google_redirect_pending");
          }
          await resolveGoogleUserProfile(cred.user, savedRole);
        } else if (typeof window !== "undefined") {
          const wasPending = window.sessionStorage.getItem("lms_google_redirect_pending") === "1";
          if (wasPending) {
            window.sessionStorage.removeItem("lms_google_redirect_pending");
            window.sessionStorage.removeItem("lms_google_preferred_role");
            if (!auth.currentUser && active) {
              const hostLabel = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
                ? "trên localhost"
                : `trên ${window.location.hostname}`;
              setAuthNotice(
                `Trình duyệt đã chặn lưu phiên sau khi chuyển hướng Google (do chặn cookie bên thứ ba ${hostLabel}). Hãy bật cho phép Pop-up cho trang này trên thanh địa chỉ trình duyệt rồi thử lại, hoặc đăng nhập bằng email/mật khẩu.`
              );
            }
          }
        }
      } catch (err: any) {
        console.warn("Lỗi xử lý đăng nhập Google Redirect:", err);
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem("lms_google_redirect_pending");
          window.sessionStorage.removeItem("lms_google_preferred_role");
        }
        if (active) {
          setAuthNotice(getFirebaseErrorMessage(err));
        }
      }

      if (!active) return;

      unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (!active) return;
        setCurrentUser(user);
        if (user) {
          try {
            const profile = await fetchProfile(user.uid, user);
            if (profile?.isBlocked) {
              console.warn("Tài khoản bị khóa quyền truy cập.");
              await signOut(auth);
              setUserProfile(null);
              setCurrentUser(null);
            }
          } catch {}
        } else {
          setUserProfile(null);
        }
        if (active) setLoading(false);
      });
    }

    void initAuth();

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [fetchProfile, resolveGoogleUserProfile]);

  const login = async (identifier: string, pass: string): Promise<UserProfile | null> => {
    let loginEmail = identifier.trim();

    // Nếu người dùng không nhập email có dấu @ (nhập mã học sinh hoặc tên đăng nhập username)
    if (!loginEmail.includes("@")) {
      const cleanUsername = loginEmail.toLowerCase().replace(/[^a-z0-9._-]/g, "");
      let resolvedEmail = `${cleanUsername}@lms.local`;

      try {
        const { collection, query, where, getDocs } = await import("firebase/firestore");
        const usersRef = collection(db, "users");
        
        // 1. Thử tìm theo username
        let snap = await getDocs(query(usersRef, where("username", "==", loginEmail.toLowerCase())));
        if (snap.empty) {
          // 2. Thử tìm theo studentCode dạng chữ hoa
          snap = await getDocs(query(usersRef, where("studentCode", "==", loginEmail.toUpperCase())));
        }
        if (snap.empty) {
          // 3. Thử tìm theo studentCode nguyên bản
          snap = await getDocs(query(usersRef, where("studentCode", "==", loginEmail)));
        }

        if (!snap.empty) {
          const uDoc = snap.docs[0].data();
          if (uDoc.isBlocked) {
            throw new Error("Tài khoản của bạn đã bị khóa quyền truy cập. Vui lòng liên hệ giáo viên để được hỗ trợ.");
          }
          if (uDoc.email) {
            resolvedEmail = uDoc.email;
          }
        }
      } catch (lookupErr: any) {
        if (lookupErr?.message?.includes("đã bị khóa")) {
          throw lookupErr;
        }
        console.warn("Tra cứu học sinh trước đăng nhập:", lookupErr);
      }

      loginEmail = resolvedEmail;
    }

    const cred = await signInWithEmailAndPassword(auth, loginEmail, pass);
    let profile = await fetchProfile(cred.user.uid, cred.user);

    if (profile?.isBlocked) {
      await signOut(auth);
      throw new Error("Tài khoản của bạn đã bị khóa quyền truy cập. Vui lòng liên hệ giáo viên để được hỗ trợ.");
    }

    if (!profile) {
      // Document chưa tồn tại hoặc chưa chọn vai trò lần đầu:
      // Không tự động gán role ngầm định để người dùng chọn vai trò lần đầu (/select-role)
      setUserProfile(null);
    }

    return profile;
  };

  const register = async (
    email: string,
    pass: string,
    name: string,
    role: UserRole
  ): Promise<UserProfile> => {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    const newProfile: UserProfile = {
      uid: cred.user.uid,
      name: name.trim() || email.split("@")[0],
      email,
      role,
      classIds: [],
    };

    try {
      await setDoc(doc(db, "users", cred.user.uid), {
        ...newProfile,
        createdAt: serverTimestamp(),
      });
    } catch (err: any) {
      console.warn("Lỗi ghi Firestore users khi đăng ký:", err?.message);
    }

    setUserProfile(newProfile);
    return newProfile;
  };

  const startGoogleRedirect = async (
    provider: GoogleAuthProvider,
    preferredRole?: UserRole
  ): Promise<GoogleLoginResult> => {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("lms_google_redirect_pending", "1");
      if (preferredRole) {
        window.sessionStorage.setItem("lms_google_preferred_role", preferredRole);
      } else {
        window.sessionStorage.removeItem("lms_google_preferred_role");
      }
    }
    try {
      await signInWithRedirect(auth, provider);
      return {
        profile: null,
        needsRoleSelection: false,
        user: null,
        redirecting: true,
      };
    } catch (err) {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("lms_google_redirect_pending");
        window.sessionStorage.removeItem("lms_google_preferred_role");
      }
      throw err;
    }
  };

  const loginWithGoogle = async (preferredRole?: UserRole): Promise<GoogleLoginResult> => {
    setAuthNotice(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    // Trên production (Vercel / Hosting): dùng trực tiếp signInWithRedirect() để không bao giờ bị trình duyệt chặn pop-up
    if (!isLocalDevHost()) {
      return await startGoogleRedirect(provider, preferredRole);
    }

    // Trên localhost: ưu tiên signInWithPopup() để tránh bị Chrome chặn cookie bên thứ ba khi redirect về localhost
    try {
      const cred = await signInWithPopup(auth, provider);
      return await resolveGoogleUserProfile(cred.user, preferredRole);
    } catch (err: any) {
      const code = err?.code || "";
      if (
        (code === "auth/popup-blocked" ||
          code === "auth/operation-not-supported-in-this-environment") &&
        isSameOriginAuthDomain()
      ) {
        return await startGoogleRedirect(provider, preferredRole);
      }
      console.warn("Lỗi đọc/ghi Firestore users Google login:", err?.message);
      throw err;
    }
  };

  const selectUserRole = async (role: UserRole): Promise<UserProfile> => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error("Người dùng chưa đăng nhập tài khoản.");
    }

    const userDocRef = doc(db, "users", user.uid);
    const userDoc = await getDoc(userDocRef);
    const existingData = userDoc.exists() ? userDoc.data() : {};

    // Nếu người dùng đã có role trước đó, KHÔNG cho phép đổi vai trò
    if (existingData.role) {
      const fixedProfile: UserProfile = {
        uid: user.uid,
        name: (existingData.name as string) || user.displayName || user.email?.split("@")[0] || "Người dùng",
        email: user.email || (existingData.email as string) || "",
        role: existingData.role as UserRole,
        classIds: Array.isArray(existingData.classIds) ? existingData.classIds : [],
      };
      setUserProfile(fixedProfile);
      return fixedProfile;
    }

    const profileData: UserProfile = {
      uid: user.uid,
      name: (existingData.name as string) || user.displayName || user.email?.split("@")[0] || "Người dùng",
      email: user.email || (existingData.email as string) || "",
      role,
      classIds: Array.isArray(existingData.classIds) ? existingData.classIds : [],
    };

    await setDoc(
      userDocRef,
      {
        ...existingData,
        ...profileData,
        role,
        updatedAt: serverTimestamp(),
        ...(userDoc.exists() ? {} : { createdAt: serverTimestamp() }),
      },
      { merge: true }
    );

    setUserProfile(profileData);
    return profileData;
  };

  const resetPassword = async (email: string): Promise<void> => {
    await sendPasswordResetEmail(auth, email);
  };

  const logout = async () => {
    setUserProfile(null);
    setCurrentUser(null);
    try {
      await signOut(auth);
    } catch {}
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        role: userProfile?.role || null,
        loading,
        authNotice,
        clearAuthNotice,
        login,
        register,
        loginWithGoogle,
        selectUserRole,
        resetPassword,
        logout,
        refreshUserProfile,
        switchRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
