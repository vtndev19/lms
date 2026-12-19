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
  username?: string;
  password?: string;
  email?: string;
  gender?: string;
  phone?: string;
}

/**
 * Tạo tài khoản học sinh hàng loạt bằng Firebase Admin SDK
 * - Tạo username từ tên học sinh (viết liền không dấu), tự động thêm số random nếu trùng
 * - Dùng ngày sinh (ddMMyyyy) làm mật khẩu
 * - Lưu đồng thời vào Firebase Authentication và Firestore users
 */
export async function createStudentAccountsBatch(options: {
  students: StudentAccountInput[];
  serviceAccountInput?: any;
  teacherId?: string;
  classId?: string;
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

  const {
    generateBaseUsernameFromName,
    appendRandomDigitsToUsername,
    formatDobToPassword,
  } = await import("../app/lib/utils.ts");

  // Nạp các username / studentCode / email liên quan (theo từng batch nhỏ để tối ưu hiệu năng)
  const usedUsernames = new Set<string>();
  const existingByCode = new Map<string, { uid: string; data: any }>();
  const existingByEmail = new Map<string, { uid: string; data: any }>();

  const baseNamesToCheck = Array.from(
    new Set(
      options.students
        .map((s) => generateBaseUsernameFromName(s.name || ""))
        .filter(Boolean)
    )
  );
  for (const base of baseNamesToCheck) {
    const prefixSnap = await firestore
      .collection("users")
      .where("username", ">=", base)
      .where("username", "<=", `${base}\uf8ff`)
      .get();
    prefixSnap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.username) {
        usedUsernames.add(String(data.username).trim().toLowerCase());
      }
    });
  }

  const explicitUsernames = Array.from(
    new Set(
      options.students
        .map((s) => s.username?.trim().toLowerCase())
        .filter((v): v is string => Boolean(v))
    )
  );
  for (let idx = 0; idx < explicitUsernames.length; idx += 30) {
    const chunk = explicitUsernames.slice(idx, idx + 30);
    const snap = await firestore.collection("users").where("username", "in", chunk).get();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.username) {
        usedUsernames.add(String(data.username).trim().toLowerCase());
      }
    });
  }

  const codesToCheck = Array.from(
    new Set(
      options.students
        .map((s) => s.studentCode?.trim().toUpperCase())
        .filter((v): v is string => Boolean(v))
    )
  );
  for (let idx = 0; idx < codesToCheck.length; idx += 30) {
    const chunk = codesToCheck.slice(idx, idx + 30);
    const snap = await firestore.collection("users").where("studentCode", "in", chunk).get();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.studentCode) {
        existingByCode.set(String(data.studentCode).trim().toUpperCase(), {
          uid: docSnap.id,
          data,
        });
      }
      if (data.username) {
        usedUsernames.add(String(data.username).trim().toLowerCase());
      }
    });
  }

  const emailsToCheck = Array.from(
    new Set(
      options.students
        .map((s) => s.email?.trim().toLowerCase())
        .filter((v): v is string => Boolean(v))
    )
  );
  for (let idx = 0; idx < emailsToCheck.length; idx += 30) {
    const chunk = emailsToCheck.slice(idx, idx + 30);
    const snap = await firestore.collection("users").where("email", "in", chunk).get();
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.email) {
        existingByEmail.set(String(data.email).trim().toLowerCase(), {
          uid: docSnap.id,
          data,
        });
      }
      if (data.username) {
        usedUsernames.add(String(data.username).trim().toLowerCase());
      }
    });
  }

  for (let i = 0; i < options.students.length; i++) {
    const item = options.students[i];
    if (!item.name || !item.name.trim()) {
      errors.push(`Dòng ${i + 1}: Thiếu họ tên học sinh, đã bỏ qua.`);
      continue;
    }

    try {
      const trimmedName = item.name.trim();
      const rawCode = item.studentCode?.trim().toUpperCase() || "";
      const explicitEmail = item.email?.trim().toLowerCase() || "";
      const finalPassword = item.password?.trim() || formatDobToPassword(item.dob);

      // Kiểm tra xem có phải cập nhật chính xác học sinh đã tồn tại (trùng mã HS và tên)
      const matchedByCode = rawCode ? existingByCode.get(rawCode) : undefined;
      const isSameExistingStudent =
        Boolean(
          matchedByCode &&
            matchedByCode.data?.name?.trim().toLowerCase() === trimmedName.toLowerCase()
        ) || Boolean(explicitEmail && existingByEmail.has(explicitEmail));

      let uid = "";
      let isNew = false;
      let finalUsername = "";
      let finalEmail = "";
      let prevClassIds: string[] = [];

      if (isSameExistingStudent) {
        const existingRecord = matchedByCode || existingByEmail.get(explicitEmail)!;
        uid = existingRecord.uid;
        prevClassIds = Array.isArray(existingRecord.data?.classIds)
          ? existingRecord.data.classIds
          : [];
        finalUsername =
          existingRecord.data?.username ||
          generateBaseUsernameFromName(trimmedName);
        finalEmail = explicitEmail || existingRecord.data?.email || `${finalUsername}@lms.local`;

        try {
          await auth.updateUser(uid, {
            password: finalPassword,
            displayName: trimmedName,
          });
        } catch (authErr: any) {
          if (authErr?.code === "auth/user-not-found") {
            const createdAuth = await auth.createUser({
              uid,
              email: finalEmail,
              password: finalPassword,
              displayName: trimmedName,
            });
            uid = createdAuth.uid;
          } else {
            throw authErr;
          }
        }
      } else {
        // Tạo tài khoản mới: dùng tên học sinh làm username gốc, nếu trùng tự động thêm số random
        const baseUsername = item.username?.trim()
          ? item.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") ||
            generateBaseUsernameFromName(trimmedName)
          : generateBaseUsernameFromName(trimmedName);

        finalUsername = usedUsernames.has(baseUsername)
          ? appendRandomDigitsToUsername(baseUsername, usedUsernames)
          : baseUsername;

        // Tạo user trên Firebase Auth, nếu email@lms.local đã tồn tại trong Auth thì thêm số random và thử lại
        let createdInAuth = false;
        for (let attempt = 0; attempt < 10; attempt++) {
          finalEmail = explicitEmail || `${finalUsername}@lms.local`;
          try {
            const newAuth = await auth.createUser({
              email: finalEmail,
              password: finalPassword,
              displayName: trimmedName,
            });
            uid = newAuth.uid;
            isNew = true;
            createdInAuth = true;
            break;
          } catch (authErr: any) {
            if (authErr?.code === "auth/email-already-exists" || authErr?.code === "auth/email-already-in-use") {
              if (explicitEmail) {
                const existingAuth = await auth.getUserByEmail(explicitEmail);
                uid = existingAuth.uid;
                await auth.updateUser(uid, {
                  password: finalPassword,
                  displayName: trimmedName,
                });
                createdInAuth = true;
                break;
              }
              usedUsernames.add(finalUsername);
              finalUsername = appendRandomDigitsToUsername(baseUsername, usedUsernames);
            } else {
              throw authErr;
            }
          }
        }

        if (!createdInAuth || !uid) {
          throw new Error("Không thể tạo tài khoản Firebase Auth không trùng lặp.");
        }
      }

      usedUsernames.add(finalUsername);

      const code = rawCode || `HS${Math.floor(1000 + Math.random() * 9000)}`;
      const userRef = firestore.collection("users").doc(uid);
      const targetClassId = item.classId || options.classId;
      const classIds = Array.from(
        new Set([...prevClassIds, ...(targetClassId ? [targetClassId] : [])])
      );

      const profile = {
        uid,
        name: trimmedName,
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
        ...(isNew ? { createdAt: new Date().toISOString() } : {}),
      };

      await userRef.set(profile, { merge: true });

      // Ghi danh học sinh vào lớp nếu được gán classId
      if (targetClassId) {
        await firestore
          .collection("classes")
          .doc(targetClassId)
          .collection("students")
          .doc(uid)
          .set(
            {
              studentId: uid,
              studentName: profile.name,
              studentEmail: profile.email,
              studentCode: profile.studentCode,
              username: profile.username,
              initialPassword: profile.initialPassword,
              className: profile.className,
              joinedAt: new Date().toISOString(),
              status: "approved",
            },
            { merge: true }
          );
      }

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

  // Cập nhật lại sĩ số lớp học nếu import vào một lớp cụ thể
  if (options.classId) {
    try {
      const classUsersSnap = await firestore
        .collection("users")
        .where("classIds", "array-contains", options.classId)
        .get();
      const studentTotal = classUsersSnap.docs.filter(
        (d) => d.data()?.role === "student"
      ).length;
      await firestore.collection("classes").doc(options.classId).update({
        studentCount: studentTotal,
      });
    } catch {}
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
