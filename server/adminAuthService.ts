import { initializeApp, cert, getApps, deleteApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import fs from "fs";
import path from "path";

export function findServiceAccountKey(): { exists: boolean; path?: string; data?: any } {
  const candidatePaths = [
    path.resolve(process.cwd(), "serviceAccountKey.json"),
    path.resolve(process.cwd(), "..", "serviceAccountKey.json"),
    path.resolve(process.cwd(), "service-account.json"),
    path.resolve(process.cwd(), "..", "service-account.json"),
    path.resolve(process.cwd(), "config", "serviceAccountKey.json"),
  ];

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        const raw = fs.readFileSync(p, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed.project_id && parsed.private_key) {
          return { exists: true, path: p, data: parsed };
        }
      } catch (err) {}
    }
  }

  return { exists: false };
}

export function getFirebaseAdminApp(serviceAccountInput?: any): App {
  const currentApps = getApps();

  if (serviceAccountInput) {
    if (currentApps.length > 0) {
      for (const a of currentApps) {
        try {
          deleteApp(a);
        } catch (e) {}
      }
    }
    return initializeApp({
      credential: cert(serviceAccountInput),
    });
  }

  if (currentApps.length > 0) {
    return currentApps[0];
  }

  const found = findServiceAccountKey();
  if (found.exists && found.data) {
    return initializeApp({
      credential: cert(found.data),
    });
  }

  // Tự động nhận diện chứng thực môi trường Firebase Cloud Functions / Google Cloud Serverless
  if (
    process.env.K_SERVICE ||
    process.env.FIREBASE_CONFIG ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.GCLOUD_PROJECT
  ) {
    return initializeApp();
  }

  throw new Error(
    "Chưa cấu hình tệp serviceAccountKey.json. Vui lòng tải tệp Private Key từ Firebase Console (Project Settings > Service Accounts > Generate new private key) và đặt vào thư mục dự án (d:\\LMS\\serviceAccountKey.json) hoặc tải lên trực tiếp trên giao diện."
  );
}

/**
 * Auth Guard: Xác thực Firebase ID Token từ request header và kiểm tra quyền Giáo viên
 */
export async function verifyTeacherAuth(
  authHeader?: string,
  serviceAccountInput?: any
): Promise<{ uid: string; email?: string; role: string }> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Missing or invalid Authorization header. Expected Bearer token.");
  }
  const token = authHeader.substring(7).trim();
  if (!token) {
    throw new Error("Token trống.");
  }

  const app = getFirebaseAdminApp(serviceAccountInput);
  const auth = getAuth(app);
  const firestore = getFirestore(app);

  let decodedToken;
  try {
    decodedToken = await auth.verifyIdToken(token);
  } catch (err: any) {
    throw new Error(`Xác thực token thất bại: ${err?.message || "Token không hợp lệ hoặc đã hết hạn"}`);
  }

  let role = (decodedToken as any).role;
  if (!role) {
    const userDoc = await firestore.collection("users").doc(decodedToken.uid).get();
    if (userDoc.exists) {
      role = userDoc.data()?.role;
    }
  }

  if (role !== "teacher" && role !== "admin") {
    throw new Error("Từ chối truy cập: Chỉ giáo viên hoặc quản trị viên mới có quyền thực thi thao tác này.");
  }

  return { uid: decodedToken.uid, email: decodedToken.email, role };
}

export async function deleteAllAuthUsers(options?: {
  serviceAccountInput?: any;
  preserveUid?: string;
  deleteFirestoreUsers?: boolean;
}): Promise<{
  success: boolean;
  deletedCount: number;
  failureCount: number;
  message: string;
}> {
  const app = getFirebaseAdminApp(options?.serviceAccountInput);
  const auth = getAuth(app);
  const firestore = getFirestore(app);

  let totalDeleted = 0;
  let totalFailed = 0;
  let nextPageToken: string | undefined = undefined;

  do {
    const listUsersResult: { users: { uid: string }[]; pageToken?: string } = await auth.listUsers(1000, nextPageToken);
    let uids = listUsersResult.users.map((u) => u.uid);

    // Loại trừ UID tài khoản đang đăng nhập nếu có yêu cầu giữ lại
    if (options?.preserveUid) {
      uids = uids.filter((uid) => uid !== options.preserveUid);
    }

    if (uids.length > 0) {
      const deleteResult = await auth.deleteUsers(uids);
      totalDeleted += deleteResult.successCount;
      totalFailed += deleteResult.failureCount;

      // Đồng thời xóa khỏi Firestore collection users nếu có tùy chọn
      if (options?.deleteFirestoreUsers) {
        for (let i = 0; i < uids.length; i += 400) {
          const chunk = uids.slice(i, i + 400);
          const batch = firestore.batch();
          for (const uid of chunk) {
            batch.delete(firestore.collection("users").doc(uid));
          }
          await batch.commit().catch(() => {});
        }
      }
    }

    nextPageToken = listUsersResult.pageToken;
  } while (nextPageToken);

  return {
    success: true,
    deletedCount: totalDeleted,
    failureCount: totalFailed,
    message: `Đã xóa thành công ${totalDeleted} người dùng khỏi Firebase Authentication.${
      totalFailed > 0 ? ` Có ${totalFailed} tài khoản xóa thất bại.` : ""
    }`,
  };
}

export interface StudentAccountInput {
  name: string;
  studentCode?: string;
  dob?: string;
  className?: string;
  classId?: string;
  password?: string;
  email?: string;
  gender?: string;
  phone?: string;
}

/**
 * Tạo tài khoản học sinh hàng loạt bằng Firebase Admin SDK
 * Tối ưu hóa: Không bị rate-limit, tạo đồng thời cả Auth và Firestore users
 */
export async function createStudentAccountsBatch(options: {
  students: StudentAccountInput[];
  serviceAccountInput?: any;
  teacherId?: string;
}): Promise<{
  success: boolean;
  total: number;
  created: number;
  updated: number;
  classCount: number;
  classesCreated: string[];
  errors: string[];
  students: any[];
}> {
  const app = getFirebaseAdminApp(options.serviceAccountInput);
  const auth = getAuth(app);
  const firestore = getFirestore(app);

  const results: any[] = [];
  const errors: string[] = [];
  let createdCount = 0;
  let updatedCount = 0;

  const distinctClassNames = new Set<string>();
  for (const item of options.students) {
    if (item.className?.trim()) {
      distinctClassNames.add(item.className.trim());
    }
  }

  const { generateStudentUsername, formatDobToPassword } = await import("../app/lib/utils.ts");

  for (let i = 0; i < options.students.length; i++) {
    const item = options.students[i];
    if (!item.name || !item.name.trim()) {
      errors.push(`Dòng ${i + 1}: Thiếu họ tên học sinh, đã bỏ qua.`);
      continue;
    }

    try {
      const username = generateStudentUsername(item.name, item.studentCode);
      const password = formatDobToPassword(item.dob);
      const cleanCode = item.studentCode?.trim().toLowerCase().replace(/[^a-z0-9]/g, "") || username;
      const finalUsername = item.studentCode
        ? item.studentCode.trim().toLowerCase().replace(/[^a-z0-9]/g, "")
        : username;
      const finalPassword = item.password?.trim() || password;
      const finalEmail = item.email?.trim().toLowerCase() || `${cleanCode}@lms.local`;
      const code = item.studentCode?.trim().toUpperCase() || `HS${Math.floor(1000 + Math.random() * 9000)}`;

      // 1. Tạo hoặc kiểm tra trong Firebase Authentication qua Admin SDK
      let uid: string;
      let isNew = false;
      try {
        const existingAuth = await auth.getUserByEmail(finalEmail);
        uid = existingAuth.uid;
        if (finalPassword) {
          await auth.updateUser(uid, { password: finalPassword });
        }
      } catch (err: any) {
        if (err.code === "auth/user-not-found") {
          const newAuth = await auth.createUser({
            email: finalEmail,
            password: finalPassword,
            displayName: item.name.trim(),
          });
          uid = newAuth.uid;
          isNew = true;
        } else {
          throw err;
        }
      }

      // 2. Đồng bộ Firestore document
      const userRef = firestore.collection("users").doc(uid);
      const userSnap = await userRef.get();
      let prevClassIds: string[] = [];
      if (userSnap.exists) {
        prevClassIds = userSnap.data()?.classIds || [];
      }

      const targetClassId = item.classId;
      const classIds = Array.from(new Set([...prevClassIds, ...(targetClassId ? [targetClassId] : [])]));

      const profile = {
        uid,
        name: item.name.trim(),
        email: finalEmail,
        role: "student",
        studentCode: code,
        username: finalUsername,
        dob: item.dob?.trim() || "",
        initialPassword: finalPassword,
        isBlocked: false,
        gender: item.gender?.trim() || "",
        phone: item.phone?.trim() || "",
        className: item.className?.trim() || "",
        classIds,
        updatedAt: new Date().toISOString(),
        ...(userSnap.exists ? {} : { createdAt: new Date().toISOString() }),
      };

      await userRef.set(profile, { merge: true });

      if (isNew) {
        createdCount++;
      } else {
        updatedCount++;
      }

      results.push(profile);
    } catch (err: any) {
      errors.push(`Dòng ${i + 1} (${item.name}): ${err?.message || "Lỗi xử lý"}`);
    }
  }

  return {
    success: true,
    total: options.students.length,
    created: createdCount,
    updated: updatedCount,
    classCount: distinctClassNames.size,
    classesCreated: Array.from(distinctClassNames),
    errors,
    students: results,
  };
}
