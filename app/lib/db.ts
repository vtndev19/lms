import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  writeBatch,
  increment,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  limit,
  runTransaction,
} from "firebase/firestore";
import { db, getFirebaseStorage, firebaseConfig } from "./firebase";
import {
  formatDobToPassword,
  generateBaseUsernameFromName,
  appendRandomDigitsToUsername,
  generateStudentUsername,
} from "./utils";
import type {
  Exam,
  Question,
  AnswerKey,
  ClassRoom,
  ClassStudent,
  ClassStudentSubmission,
  MemberStatus,
  UserProfile,
  Attempt,
  ExamFile,
  QuestionImportItem,
  StudentImportItem,
  ExamStatus,
} from "./types";

// ==================== 1. LỚP HỌC PHẦN (CLASSES) ====================

/**
 * Lấy danh sách lớp học từ Firestore
 * @param teacherId Nếu truyền vào, chỉ lấy lớp do giáo viên đó tạo hoặc được thêm vào / phân công
 */
export async function getClasses(teacherId?: string): Promise<ClassRoom[]> {
  try {
    const classesRef = collection(db, "classes");
    let snap;
    try {
      snap = await getDocs(query(classesRef, orderBy("createdAt", "desc")));
    } catch {
      snap = await getDocs(classesRef);
    }

    let list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ClassRoom));

    if (teacherId) {
      // Đọc classIds của giáo viên từ document users/{teacherId} (nếu có các lớp được gán thêm cho giáo viên)
      let teacherClassIds: string[] = [];
      try {
        const uDoc = await getDoc(doc(db, "users", teacherId));
        if (uDoc.exists()) {
          const udata = uDoc.data();
          if (Array.isArray(udata.classIds)) {
            teacherClassIds = udata.classIds;
          }
        }
      } catch (uErr) {
        console.warn("Lỗi đọc thông tin giáo viên:", uErr);
      }

      // Lọc CHỈ các lớp do giáo viên này tạo HOẶC giáo viên này được thêm vào / phân công
      list = list.filter((c) => {
        // 1. Giáo viên là người tạo lớp chính
        if (c.teacherId === teacherId) return true;
        // 2. Giáo viên nằm trong danh sách giáo viên phụ trách (teacherIds) của lớp
        if (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherId)) return true;
        // 3. Lớp học có trong danh sách phân công (classIds) của giáo viên
        if (teacherClassIds.includes(c.id)) return true;
        return false;
      });
    }

    // Đảm bảo studentCount luôn là số hợp lệ
    list.forEach((c) => {
      c.studentCount = typeof c.studentCount === "number" ? c.studentCount : 0;
    });

    // Sắp xếp theo ngày tạo mới nhất
    return list.sort((a, b) => {
      const tA = new Date(a.createdAt || 0).getTime();
      const tB = new Date(b.createdAt || 0).getTime();
      return tB - tA;
    });
  } catch (err: any) {
    console.error("Lỗi lấy danh sách lớp học từ Firestore:", err);
    return [];
  }
}

/**
 * Lấy chi tiết một lớp học theo ID
 */
export async function getClassById(classId: string): Promise<ClassRoom | null> {
  try {
    const snap = await getDoc(doc(db, "classes", classId));
    if (snap.exists()) {
      return { id: snap.id, ...snap.data() } as ClassRoom;
    }
    return null;
  } catch (err) {
    console.error("Lỗi đọc lớp học từ Firestore:", err);
    return null;
  }
}

/**
 * Lấy danh sách tất cả giáo viên trong hệ thống
 */
export async function getAllTeachers(): Promise<
  { uid: string; name: string; email: string; subject?: string }[]
> {
  try {
    const snap = await getDocs(query(collection(db, "users"), where("role", "==", "teacher")));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        name: data.name || "Giáo viên",
        email: data.email || "",
        subject: data.subject || "",
      };
    });
  } catch (err) {
    console.error("Lỗi lấy danh sách giáo viên:", err);
    return [];
  }
}

/**
 * Thêm hoặc phân công giáo viên vào phụ trách lớp học
 */
export async function assignTeacherToClass(
  classId: string,
  teacherId: string,
  teacherName?: string
): Promise<void> {
  try {
    // 1. Thêm teacherId vào teacherIds của lớp
    const classRef = doc(db, "classes", classId);
    const classDoc = await getDoc(classRef);
    if (classDoc.exists()) {
      const updateData: Record<string, any> = {
        teacherIds: arrayUnion(teacherId),
        updatedAt: new Date().toISOString(),
      };
      if (teacherName && !classDoc.data().teacherName) {
        updateData.teacherName = teacherName;
      }
      await updateDoc(classRef, updateData);
    }

    // 2. Thêm classId vào classIds của giáo viên
    const teacherRef = doc(db, "users", teacherId);
    await updateDoc(teacherRef, {
      classIds: arrayUnion(classId),
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  } catch (err) {
    console.error("Lỗi phân công giáo viên vào lớp:", err);
    throw err;
  }
}

/**
 * Xóa quyền phụ trách lớp học của một giáo viên
 */
export async function removeTeacherFromClass(
  classId: string,
  teacherId: string
): Promise<void> {
  try {
    // 1. Xóa teacherId khỏi teacherIds của lớp
    await updateDoc(doc(db, "classes", classId), {
      teacherIds: arrayRemove(teacherId),
      updatedAt: new Date().toISOString(),
    });

    // 2. Xóa classId khỏi classIds của giáo viên
    await updateDoc(doc(db, "users", teacherId), {
      classIds: arrayRemove(classId),
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  } catch (err) {
    console.error("Lỗi loại giáo viên khỏi lớp:", err);
    throw err;
  }
}

/**
 * Tạo lớp học mới và lưu vào Firestore
 */
export async function createClass(
  name: string,
  teacherId: string,
  description?: string,
  options?: {
    subject?: string;
    grade?: string;
    teacherName?: string;
    teacherIds?: string[];
  }
): Promise<ClassRoom> {
  const joinCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  const classRef = doc(collection(db, "classes"));
  const initialTeacherIds = Array.from(new Set([teacherId, ...(options?.teacherIds || [])]));

  const newClass: ClassRoom = {
    id: classRef.id,
    name: name.trim(),
    description: description?.trim() || "",
    teacherId,
    teacherName: options?.teacherName?.trim() || "",
    teacherIds: initialTeacherIds,
    subject: options?.subject?.trim() || "",
    grade: options?.grade?.trim() || "",
    joinCode,
    studentCount: 0,
    createdAt: new Date().toISOString(),
  };

  await setDoc(classRef, newClass);

  // Đồng bộ classId vào danh sách lớp của các giáo viên phụ trách
  for (const tid of initialTeacherIds) {
    try {
      await updateDoc(doc(db, "users", tid), {
        classIds: arrayUnion(classRef.id),
        updatedAt: new Date().toISOString(),
      });
    } catch {}
  }

  return newClass;
}

/**
 * Cập nhật thông tin lớp học (tên, mô tả, môn học, khối, giáo viên, danh sách giáo viên phụ trách)
 */
export async function updateClass(
  classId: string,
  updates: Partial<ClassRoom>
): Promise<void> {
  const payload: Record<string, any> = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.description !== undefined) payload.description = updates.description.trim();
  if (updates.subject !== undefined) payload.subject = updates.subject.trim();
  if (updates.grade !== undefined) payload.grade = updates.grade.trim();
  if (updates.teacherName !== undefined) payload.teacherName = updates.teacherName.trim();
  if (updates.teacherId !== undefined) payload.teacherId = updates.teacherId.trim();
  if (updates.teacherIds !== undefined) payload.teacherIds = updates.teacherIds;

  await updateDoc(doc(db, "classes", classId), payload);

  // Nếu cập nhật teacherId hoặc teacherIds, đồng bộ classId vào user
  if (updates.teacherId) {
    try {
      await updateDoc(doc(db, "users", updates.teacherId), {
        classIds: arrayUnion(classId),
      });
    } catch {}
  }
  if (Array.isArray(updates.teacherIds)) {
    for (const tid of updates.teacherIds) {
      try {
        await updateDoc(doc(db, "users", tid), {
          classIds: arrayUnion(classId),
        });
      } catch {}
    }
  }
}

/**
 * Lấy danh sách các lớp học phần mà học sinh tham gia, kèm số lượng bài tập
 */
export async function getStudentClasses(
  studentId: string,
  profile?: UserProfile
): Promise<ClassRoom[]> {
  try {
    let classIds: string[] = Array.isArray(profile?.classIds) ? profile.classIds : [];

    // Đọc trực tiếp từ users/{studentId} để luôn lấy danh sách key lớp mới nhất
    const uSnap = await getDoc(doc(db, "users", studentId)).catch(() => null);
    if (uSnap?.exists()) {
      const udata = uSnap.data();
      if (Array.isArray(udata?.classIds)) {
        classIds = udata.classIds;
      }
    }

    const uniqueClassIds = Array.from(new Set(classIds.filter(Boolean)));
    if (uniqueClassIds.length === 0) {
      return [];
    }

    // Chỉ lấy đúng các lớp mà user được gán key lớp (không quét toàn bộ collection classes)
    const [classDocs, allExams] = await Promise.all([
      Promise.all(uniqueClassIds.map((cid) => getClassById(cid))),
      getExams({ status: "published", classIds: uniqueClassIds }),
    ]);

    const result = classDocs.filter((c): c is ClassRoom => c !== null);

    // Tính toán số lượng bài tập khả dụng cho từng lớp
    result.forEach((cls) => {
      const count = allExams.filter((e) => e.classIds && e.classIds.includes(cls.id)).length;
      cls.examsCount = count;
    });

    return result;
  } catch (err) {
    console.error("Lỗi lấy danh sách lớp học của học sinh:", err);
    return [];
  }
}

/**
 * Lấy danh sách các lớp sinh hoạt hành chính từ CSDL học sinh chung (ví dụ: 11A1, 10A3)
 * kèm số lượng học sinh trong từng lớp
 */
export async function getDistinctStudentClasses(): Promise<
  { className: string; count: number; grade?: string }[]
> {
  try {
    const snap = await getDocs(query(collection(db, "users"), where("role", "==", "student")));
    const map = new Map<string, number>();

    snap.docs.forEach((d) => {
      const data = d.data();
      const cn = (data.className || "").trim();
      if (cn) {
        map.set(cn, (map.get(cn) || 0) + 1);
      }
    });

    const result = Array.from(map.entries()).map(([className, count]) => {
      const match = className.match(/^(\d+)/);
      const grade = match ? `Khối ${match[1]}` : undefined;
      return { className, count, grade };
    });

    return result.sort((a, b) => a.className.localeCompare(b.className, "vi", { numeric: true }));
  } catch (err) {
    console.error("Lỗi lấy danh sách lớp sinh hoạt:", err);
    return [];
  }
}

/**
 * Xóa một lớp học khỏi Firestore và dọn dẹp liên kết
 */
export async function deleteClass(classId: string): Promise<void> {
  try {
    const studentsSnap = await getDocs(collection(db, "classes", classId, "students"));
    const batch = writeBatch(db);
    studentsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, "classes", classId));
    await batch.commit();

    // Dọn dẹp classId trong users nếu có
    try {
      const usersSnap = await getDocs(
        query(collection(db, "users"), where("classIds", "array-contains", classId))
      );
      const userBatch = writeBatch(db);
      usersSnap.docs.forEach((d) => {
        userBatch.update(d.ref, { classIds: arrayRemove(classId) });
      });
      await userBatch.commit();
    } catch {}
  } catch (err) {
    console.error("Lỗi xóa lớp học:", err);
    await deleteDoc(doc(db, "classes", classId));
  }
}

/**
 * Lấy danh sách học sinh thuộc một lớp học
 */
export async function getClassStudents(classId: string): Promise<ClassStudent[]> {
  const list: ClassStudent[] = [];
  const memberStudentIds = new Set<string>();
  const subcollectionStudentMap = new Map<string, any>();

  // 1. Thử đọc từ subcollection classes/{classId}/students
  try {
    const snap = await getDocs(collection(db, "classes", classId, "students"));
    snap.docs.forEach((d) => {
      const data = d.data();
      subcollectionStudentMap.set(d.id, data);
      // Chỉ tính học sinh chính thức (status == 'approved' hoặc bản ghi cũ chưa có field status)
      // Loại trừ các học sinh đang ở trạng thái 'pending' hoặc 'rejected'
      if (data.status === "approved" || (!data.status && data.joinedAt)) {
        memberStudentIds.add(d.id);
      }
    });
  } catch (subErr) {
    // Subcollection có thể bị hạn chế, tiếp tục đối chiếu qua users
  }

  // 2. Chỉ truy vấn các học sinh có key lớp (classId) trong mảng classIds — KHÔNG quét toàn bộ collection users
  const studentProfilesMap = new Map<string, UserProfile>();
  try {
    const usersRef = collection(db, "users");
    const q = query(usersRef, where("classIds", "array-contains", classId));
    const usersSnap = await getDocs(q);

    usersSnap.docs.forEach((ud) => {
      const udata = ud.data() as UserProfile;
      if (udata.role === "student") {
        const profile: UserProfile = { ...udata, uid: ud.id };
        studentProfilesMap.set(ud.id, profile);

        const subData = subcollectionStudentMap.get(ud.id);
        if (subData?.status !== "pending" && subData?.status !== "rejected") {
          if (Array.isArray(udata.classIds) && udata.classIds.includes(classId)) {
            memberStudentIds.add(ud.id);
          }
        }
      }
    });
  } catch (userErr) {
    console.warn("Lỗi đọc users collection theo lớp:", userErr);
  }

  // 3. Hợp nhất dữ liệu học sinh của lớp
  memberStudentIds.forEach((sid) => {
    const profile = studentProfilesMap.get(sid);
    const subData = subcollectionStudentMap.get(sid) || {};

    const studentItem: ClassStudent = {
      studentId: sid,
      studentName: profile?.name || subData.studentName || "Học sinh",
      studentEmail: profile?.email || subData.studentEmail || "",
      studentCode: profile?.studentCode || subData.studentCode || "",
      username: profile?.username || subData.username || "",
      initialPassword: profile?.initialPassword || subData.initialPassword || "",
      className: profile?.className || subData.className || "",
      joinedAt: subData.joinedAt || profile?.createdAt || new Date().toISOString(),
    };
    list.push(studentItem);
  });

  // Luôn cập nhật studentCount chuẩn xác cho lớp học
  updateDoc(doc(db, "classes", classId), {
    studentCount: list.length,
  }).catch(() => {});

  list.sort((a, b) => (a.studentName || "").localeCompare(b.studentName || "", "vi"));
  return list;
}

/**
 * Thêm học sinh vào lớp học (thủ công hoặc gắn tài khoản)
 * Đảm bảo luôn tạo/cập nhật tài khoản trong users và không bao giờ bị chặn bởi Firestore rules
 */
export async function addStudentToClass(
  classId: string,
  studentData: {
    studentId?: string;
    studentName: string;
    studentEmail?: string;
    studentCode?: string;
    className?: string;
    dob?: string;
  },
  teacherId?: string
): Promise<ClassStudent> {
  const cls = await getClassById(classId);
  if (!cls) throw new Error("Không tìm thấy lớp học bộ môn.");

  // Xác thực quyền của giáo viên đối với lớp học bộ môn
  if (teacherId) {
    const isOwner = cls.teacherId === teacherId;
    const isAssigned = Array.isArray(cls.teacherIds) && cls.teacherIds.includes(teacherId);
    if (!isOwner && !isAssigned) {
      throw new Error("Bạn không có quyền quản lý hoặc thêm học sinh vào lớp học bộ môn này.");
    }
  }

  let finalStudentId = studentData.studentId?.trim();
  let resolvedName = studentData.studentName.trim();
  let resolvedEmail = studentData.studentEmail?.trim().toLowerCase() || "";
  let resolvedCode = studentData.studentCode?.trim() || "";
  let resolvedAdminClass = studentData.className?.trim() || "";

  // 1. Nếu chưa có studentId, thử tìm user đã tồn tại theo email hoặc mã học sinh
  if (!finalStudentId) {
    try {
      if (resolvedEmail) {
        const userQ = query(collection(db, "users"), where("email", "==", resolvedEmail));
        const userSnap = await getDocs(userQ);
        if (!userSnap.empty) {
          const uDoc = userSnap.docs[0];
          finalStudentId = uDoc.id;
          const udata = uDoc.data();
          if (!resolvedName) resolvedName = udata.name || "";
          if (!resolvedCode) resolvedCode = udata.studentCode || "";
          if (!resolvedAdminClass) resolvedAdminClass = udata.className || "";
        }
      }
      if (!finalStudentId && resolvedCode) {
        const codeQ = query(collection(db, "users"), where("studentCode", "==", resolvedCode));
        const codeSnap = await getDocs(codeQ);
        if (!codeSnap.empty) {
          const uDoc = codeSnap.docs[0];
          finalStudentId = uDoc.id;
          const udata = uDoc.data();
          if (!resolvedName) resolvedName = udata.name || "";
          if (!resolvedEmail) resolvedEmail = udata.email || "";
          if (!resolvedAdminClass) resolvedAdminClass = udata.className || "";
        }
      }
    } catch (findErr) {
      console.warn("Tìm user có sẵn:", findErr);
    }
  }

  // 2. Nếu đã có tài khoản trên hệ thống, cập nhật quan hệ lớp (classIds) cho user
  // TUYỆT ĐỐI KHÔNG GHI ĐÈ / SỬ DỤNG TRƯỜNG className ĐỂ LƯU TÊN LỚP BỘ MÔN
  if (finalStudentId) {
    try {
      const userRef = doc(db, "users", finalStudentId);
      const userDocSnap = await getDoc(userRef).catch(() => null);
      if (userDocSnap?.exists()) {
        const udata = userDocSnap.data();
        if (!resolvedAdminClass && udata?.className) {
          resolvedAdminClass = udata.className;
        }
        if (!resolvedName && udata?.name) resolvedName = udata.name;
        if (!resolvedCode && udata?.studentCode) resolvedCode = udata.studentCode;
        if (!resolvedEmail && udata?.email) resolvedEmail = udata.email;
      }
      await updateDoc(userRef, {
        classIds: arrayUnion(classId),
        updatedAt: new Date().toISOString(),
      });
    } catch (uErr) {
      console.warn("Cập nhật classIds trong users:", uErr);
    }
  } else {
    // 3. Nếu chưa có tài khoản, tự động tạo tài khoản học sinh mới trong hệ thống
    try {
      const newProfile = await createStudentUser(
        {
          name: resolvedName,
          studentCode: resolvedCode,
          email: resolvedEmail,
          dob: studentData.dob,
          classId: classId,
          className: resolvedAdminClass, // Lớp hành chính cố định của học sinh (nếu có)
        },
        teacherId || cls.teacherId
      );
      finalStudentId = newProfile.uid;
      resolvedName = newProfile.name;
      resolvedEmail = newProfile.email;
      resolvedCode = newProfile.studentCode || "";
      resolvedAdminClass = newProfile.className || "";
    } catch (createErr) {
      console.warn("Tự động tạo học sinh mới:", createErr);
      finalStudentId = `stu-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    }
  }

  // 4. Chuẩn bị studentRecord thành viên của lớp học bộ môn
  const studentRecord: ClassStudent = {
    studentId: finalStudentId,
    studentName: resolvedName || "Học sinh",
    studentEmail: resolvedEmail,
    studentCode: resolvedCode,
    className: resolvedAdminClass,
    joinedAt: new Date().toISOString(),
    status: "approved",
  };

  // 5. Thử ghi vào subcollection classes/{classId}/students
  try {
    const studentRef = doc(db, "classes", classId, "students", finalStudentId);
    await setDoc(studentRef, studentRecord, { merge: true });
  } catch (subErr) {
    console.warn("Subcollection classes/students không khả dụng (lưu thành công qua users collection):", subErr);
  }

  // 6. Cập nhật sĩ số lớp học chuẩn xác
  try {
    const freshStudents = await getClassStudents(classId);
    await updateDoc(doc(db, "classes", classId), {
      studentCount: freshStudents.length,
    });
  } catch {
    await updateDoc(doc(db, "classes", classId), {
      studentCount: increment(1),
    }).catch(() => {});
  }

  return studentRecord;
}

/**
 * Cập nhật thông tin học sinh trong lớp và đồng bộ vào users collection
 */
export async function updateStudentInClass(
  classId: string,
  studentId: string,
  data: Partial<ClassStudent>
): Promise<void> {
  // 1. Cập nhật users collection
  try {
    const updatePayload: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };
    if (data.studentName) updatePayload.name = data.studentName;
    if (data.studentEmail) updatePayload.email = data.studentEmail;
    if (data.studentCode !== undefined) updatePayload.studentCode = data.studentCode;

    await updateDoc(doc(db, "users", studentId), updatePayload);
  } catch (userErr) {
    console.warn("Cập nhật user profile:", userErr);
  }

  // 2. Thử cập nhật subcollection
  try {
    const studentRef = doc(db, "classes", classId, "students", studentId);
    await setDoc(studentRef, data, { merge: true });
  } catch (subErr) {
    console.warn("Cập nhật subcollection classes/students:", subErr);
  }
}

/**
 * Xóa một học sinh khỏi lớp học bộ môn:
 * - Chỉ xóa quan hệ thành viên khỏi lớp học bộ môn này (xóa classId và subcollection document)
 * - Tuyệt đối không xóa hồ sơ học sinh khỏi CSDL dùng chung (users/{studentId})
 * - Không ảnh hưởng đến các lớp học bộ môn khác mà học sinh đang tham gia
 * - Không thay đổi lớp hành chính của học sinh
 */
export async function removeStudentFromClass(
  classId: string,
  studentId: string,
  teacherId?: string
): Promise<void> {
  const cls = await getClassById(classId);
  if (!cls) throw new Error("Không tìm thấy lớp học bộ môn.");

  // Xác thực quyền của giáo viên
  if (teacherId) {
    const isOwner = cls.teacherId === teacherId;
    const isAssigned = Array.isArray(cls.teacherIds) && cls.teacherIds.includes(teacherId);
    if (!isOwner && !isAssigned) {
      throw new Error("Bạn không có quyền xóa học sinh khỏi lớp học bộ môn này.");
    }
  }

  // 1. Xóa classId khỏi danh sách lớp tham gia của học sinh
  try {
    await updateDoc(doc(db, "users", studentId), {
      classIds: arrayRemove(classId),
      updatedAt: new Date().toISOString(),
    });
  } catch (userErr) {
    console.warn("Xóa classId khỏi users:", userErr);
  }

  // 2. Xóa khỏi subcollection của lớp
  try {
    const studentRef = doc(db, "classes", classId, "students", studentId);
    await deleteDoc(studentRef);
  } catch (subErr) {
    console.warn("Xóa khỏi subcollection:", subErr);
  }

  // 3. Cập nhật lại sĩ số lớp chuẩn xác
  try {
    const freshStudents = await getClassStudents(classId);
    await updateDoc(doc(db, "classes", classId), {
      studentCount: freshStudents.length,
    });
  } catch {
    await updateDoc(doc(db, "classes", classId), {
      studentCount: increment(-1),
    }).catch(() => {});
  }
}

/**
 * Xóa nhiều hoặc toàn bộ học sinh khỏi một lớp học bộ môn trong 1 lần thao tác:
 * - Chỉ gỡ quan hệ thành viên (classId và subcollection students) của lớp này
 * - Bảo toàn hồ sơ học sinh và các lớp học phần khác
 * - Chỉ tính lại sĩ số lớp 1 lần sau khi hoàn tất
 */
export async function removeStudentsFromClass(
  classId: string,
  studentIds: string[],
  teacherId?: string
): Promise<number> {
  const uniqueIds = Array.from(new Set(studentIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  const cls = await getClassById(classId);
  if (!cls) throw new Error("Không tìm thấy lớp học bộ môn.");

  if (teacherId) {
    const isOwner = cls.teacherId === teacherId;
    const isAssigned = Array.isArray(cls.teacherIds) && cls.teacherIds.includes(teacherId);
    if (!isOwner && !isAssigned) {
      throw new Error("Bạn không có quyền xóa học sinh khỏi lớp học bộ môn này.");
    }
  }

  const now = new Date().toISOString();
  const CHUNK_SIZE = 200;

  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((sid) => {
      batch.delete(doc(db, "classes", classId, "students", sid));
    });
    await batch.commit().catch(() => {});

    await Promise.all(
      chunk.map((sid) =>
        updateDoc(doc(db, "users", sid), {
          classIds: arrayRemove(classId),
          updatedAt: now,
        }).catch(() => {})
      )
    );
  }

  try {
    const freshStudents = await getClassStudents(classId);
    await updateDoc(doc(db, "classes", classId), {
      studentCount: freshStudents.length,
    });
  } catch {
    await updateDoc(doc(db, "classes", classId), {
      studentCount: increment(-uniqueIds.length),
    }).catch(() => {});
  }

  return uniqueIds.length;
}

/**
 * Tìm kiếm học sinh đã đăng ký trên hệ thống theo truy vấn chính xác (Mã HS, Username hoặc Email)
 * Tránh quét toàn bộ collection users để tối ưu hiệu năng
 */
export async function searchRegisteredStudents(queryStr: string, maxResults: number = 20): Promise<UserProfile[]> {
  const qClean = queryStr.trim();
  const qLower = qClean.toLowerCase();
  if (!qLower) return [];

  try {
    // 1. Truy vấn chính xác theo mã học sinh
    const codeQuery = query(
      collection(db, "users"),
      where("role", "==", "student"),
      where("studentCode", "==", qClean.toUpperCase()),
      limit(maxResults)
    );
    const codeSnap = await getDocs(codeQuery);
    if (!codeSnap.empty) {
      return codeSnap.docs.map((d) => ({ uid: d.id, ...d.data() } as UserProfile));
    }

    // 2. Truy vấn theo tiền tố username
    const usernameQuery = query(
      collection(db, "users"),
      where("username", ">=", qLower),
      where("username", "<=", `${qLower}\uf8ff`),
      limit(maxResults)
    );
    const usernameSnap = await getDocs(usernameQuery);
    const byUsername = usernameSnap.docs
      .map((d) => ({ uid: d.id, ...d.data() } as UserProfile))
      .filter((u) => u.role === "student");
    if (byUsername.length > 0) {
      return byUsername.slice(0, maxResults);
    }

    // 3. Truy vấn chính xác theo email
    if (qLower.includes("@")) {
      const emailQuery = query(
        collection(db, "users"),
        where("email", "==", qLower),
        limit(maxResults)
      );
      const emailSnap = await getDocs(emailQuery);
      return emailSnap.docs
        .map((d) => ({ uid: d.id, ...d.data() } as UserProfile))
        .filter((u) => u.role === "student");
    }

    return [];
  } catch (err) {
    console.error("Lỗi tìm kiếm học sinh:", err);
    return [];
  }
}

// ==================== 1.5. QUẢN LÝ HỌC SINH TẬP TRUNG (STUDENT MANAGEMENT) ====================

/**
 * Thử tạo tài khoản đăng nhập Firebase Auth cho học sinh qua instance phụ
 * (Tránh làm thay đổi session/đăng xuất giáo viên hiện tại)
 */
async function createAuthStudentAccount(
  email: string,
  pass: string
): Promise<{ uid: string | null; emailInUse?: boolean; error?: string }> {
  try {
    const { initializeApp, deleteApp } = await import("firebase/app");
    const { getAuth, createUserWithEmailAndPassword } = await import("firebase/auth");
    const tempName = `auth_app_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const tempApp = initializeApp(firebaseConfig, tempName);
    try {
      const tempAuth = getAuth(tempApp);
      const cred = await createUserWithEmailAndPassword(tempAuth, email, pass);
      const uid = cred.user.uid;
      await deleteApp(tempApp);
      return { uid };
    } catch (err: any) {
      await deleteApp(tempApp).catch(() => {});
      const code = err?.code || "";
      console.warn("Khởi tạo Firebase Auth:", code || err?.message);
      return {
        uid: null,
        emailInUse: code === "auth/email-already-in-use",
        error: err?.message,
      };
    }
  } catch (err: any) {
    return { uid: null, error: err?.message };
  }
}

/**
 * Nạp tập username, email và mã học sinh liên quan (theo tiền tố tên / mã / email) để tránh quét toàn bộ collection users
 */
async function loadExistingStudentIndex(items?: StudentImportItem[]): Promise<{
  usedUsernames: Set<string>;
  existingByCode: Map<string, { uid: string; data: any }>;
  existingByEmail: Map<string, { uid: string; data: any }>;
}> {
  const usedUsernames = new Set<string>();
  const existingByCode = new Map<string, { uid: string; data: any }>();
  const existingByEmail = new Map<string, { uid: string; data: any }>();

  try {
    const usersRef = collection(db, "users");
    if (!items || items.length === 0) {
      return { usedUsernames, existingByCode, existingByEmail };
    }

    const baseNames = Array.from(
      new Set(items.map((it) => generateBaseUsernameFromName(it.name || "")).filter(Boolean))
    );
    await Promise.all(
      baseNames.map(async (base) => {
        const snap = await getDocs(
          query(usersRef, where("username", ">=", base), where("username", "<=", `${base}\uf8ff`))
        );
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.username) {
            usedUsernames.add(String(data.username).trim().toLowerCase());
          }
        });
      })
    );

    const codes = Array.from(
      new Set(items.map((it) => it.studentCode?.trim().toUpperCase()).filter((v): v is string => Boolean(v)))
    );
    for (let i = 0; i < codes.length; i += 30) {
      const chunk = codes.slice(i, i + 30);
      const snap = await getDocs(query(usersRef, where("studentCode", "in", chunk)));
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

    const emails = Array.from(
      new Set(items.map((it) => it.email?.trim().toLowerCase()).filter((v): v is string => Boolean(v)))
    );
    for (let i = 0; i < emails.length; i += 30) {
      const chunk = emails.slice(i, i + 30);
      const snap = await getDocs(query(usersRef, where("email", "in", chunk)));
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
  } catch (err) {
    console.warn("Lỗi nạp danh sách username hiện có:", err);
  }

  return { usedUsernames, existingByCode, existingByEmail };
}

/**
 * Tự động sinh tên đăng nhập từ tên học sinh, mật khẩu từ ngày sinh và email nội bộ
 */
export function generateStudentCredentials(
  name: string,
  _studentCode?: string,
  dob?: string,
  usedUsernames?: Set<string>
): { username: string; password: string; email: string } {
  const username = generateStudentUsername(name, usedUsernames);
  const password = formatDobToPassword(dob);
  const email = `${username}@lms.local`;
  return { username, password, email };
}

/**
 * Tạo mới hoặc cập nhật một tài khoản học sinh vào Firestore & Firebase Auth
 */
export async function createStudentUser(
  studentData: {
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
  },
  teacherId?: string,
  sharedIndex?: {
    usedUsernames: Set<string>;
    existingByCode: Map<string, { uid: string; data: any }>;
    existingByEmail: Map<string, { uid: string; data: any }>;
  }
): Promise<UserProfile> {
  const index =
    sharedIndex ||
    (await loadExistingStudentIndex([
      {
        name: studentData.name,
        studentCode: studentData.studentCode || "",
        email: studentData.email,
        username: studentData.username,
      },
    ]));
  const trimmedName = studentData.name.trim();
  const rawCode = studentData.studentCode?.trim().toUpperCase() || "";
  const explicitEmail = studentData.email?.trim().toLowerCase() || "";
  const finalPassword = studentData.password?.trim() || formatDobToPassword(studentData.dob);

  // Kiểm tra xem học sinh đã tồn tại (trùng mã HS và trùng tên, hoặc trùng email truyền vào)
  const matchedByCode = rawCode ? index.existingByCode.get(rawCode) : undefined;
  const matchedByEmail = explicitEmail ? index.existingByEmail.get(explicitEmail) : undefined;
  const existingRecord =
    matchedByCode && matchedByCode.data?.name?.trim().toLowerCase() === trimmedName.toLowerCase()
      ? matchedByCode
      : matchedByEmail;

  let uid = existingRecord ? existingRecord.uid : "";
  let prevClassIds: string[] = existingRecord
    ? Array.isArray(existingRecord.data?.classIds)
      ? existingRecord.data.classIds
      : []
    : [];

  let finalUsername = "";
  let finalEmail = "";

  if (existingRecord) {
    finalUsername =
      existingRecord.data?.username || generateBaseUsernameFromName(trimmedName);
    finalEmail = explicitEmail || existingRecord.data?.email || `${finalUsername}@lms.local`;
  } else {
    const baseUsername = studentData.username?.trim()
      ? studentData.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") ||
        generateBaseUsernameFromName(trimmedName)
      : generateBaseUsernameFromName(trimmedName);

    finalUsername = index.usedUsernames.has(baseUsername)
      ? appendRandomDigitsToUsername(baseUsername, index.usedUsernames)
      : baseUsername;

    // Tạo tài khoản trên Firebase Auth, tự động thêm số random nếu email@lms.local đã tồn tại trong Auth
    for (let attempt = 0; attempt < 8; attempt++) {
      finalEmail = explicitEmail || `${finalUsername}@lms.local`;
      const authRes = await createAuthStudentAccount(finalEmail, finalPassword);
      if (authRes.uid) {
        uid = authRes.uid;
        break;
      }
      if (authRes.emailInUse && !explicitEmail) {
        index.usedUsernames.add(finalUsername);
        finalUsername = appendRandomDigitsToUsername(baseUsername, index.usedUsernames);
      } else {
        break;
      }
    }

    if (!uid) {
      uid = `stu_${finalUsername}_${Date.now()}`;
    }
  }

  if (!uid) {
    uid = `stu_${finalUsername}_${Date.now()}`;
  }

  index.usedUsernames.add(finalUsername);
  const code = rawCode || `HS${Math.floor(1000 + Math.random() * 9000)}`;

  // Lớp hành chính cố định của học sinh trong CSDL chung (ví dụ: 10A1, 10A2)
  const administrativeClassName = studentData.className?.trim() || "";
  const targetClassId = studentData.classId;

  const classIds = Array.from(
    new Set([...prevClassIds, ...(targetClassId ? [targetClassId] : [])])
  );

  const profile: UserProfile = {
    uid,
    name: trimmedName,
    email: finalEmail,
    role: "student",
    studentCode: code,
    username: finalUsername,
    dob: studentData.dob?.trim() || "",
    initialPassword: finalPassword,
    isBlocked: false,
    gender: studentData.gender?.trim() || "",
    phone: studentData.phone?.trim() || "",
    className: administrativeClassName,
    classIds,
    createdAt: existingRecord?.data?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(doc(db, "users", uid), profile, { merge: true });

  // Cập nhật index cho các dòng kế tiếp trong batch
  index.existingByEmail.set(finalEmail, { uid, data: profile });
  if (code) {
    index.existingByCode.set(code, { uid, data: profile });
  }

  // Ghi danh học sinh vào lớp học
  if (targetClassId) {
    await addStudentToClass(targetClassId, {
      studentId: uid,
      studentName: profile.name,
      studentEmail: profile.email,
      studentCode: profile.studentCode,
    }).catch((e) => console.warn("Lỗi addStudentToClass:", e));
  }

  return profile;
}

/**
 * Nhập danh sách học sinh từ file CSV hoặc Excel và tự động gán vào lớp học (targetClassId):
 * - Dùng tên học sinh để tạo username (tự động thêm số random nếu trùng)
 * - Dùng ngày sinh (ddMMyyyy) làm mật khẩu
 * - Lưu người dùng vào Firebase Authentication & Firestore users với key lớp (classIds)
 * - 1 user có thể được gán vào nhiều lớp khác nhau
 */
export async function importStudentsFromCsvOrExcel(
  items: StudentImportItem[],
  teacherId: string,
  targetClassId?: string
): Promise<{
  total: number;
  created: number;
  updated: number;
  classCount: number;
  classesCreated: string[];
  errors: string[];
  students: UserProfile[];
}> {
  const result = {
    total: items.length,
    created: 0,
    updated: 0,
    classCount: 0,
    classesCreated: [] as string[],
    errors: [] as string[],
    students: [] as UserProfile[],
  };

  if (!items || items.length === 0) return result;

  // 1. Thử gọi API tạo tài khoản hàng loạt bằng Admin SDK phía Serverless / Backend
  try {
    const { auth } = await import("./firebase");
    const idToken = await auth.currentUser?.getIdToken();

    const res = await fetch("/api/admin/create-student-accounts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        students: items,
        teacherId,
        classId: targetClassId,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        return {
          total: data.total || items.length,
          created: data.created || 0,
          updated: data.updated || 0,
          classCount: data.classCount || 0,
          classesCreated: data.classesCreated || [],
          errors: data.errors || [],
          students: (data.students || []) as UserProfile[],
        };
      }
    }
  } catch (apiErr) {
    console.warn("API tạo tài khoản Admin SDK không khả dụng, sử dụng fallback client:", apiErr);
  }

  // 2. Fallback client: Thu thập danh sách các lớp sinh hoạt hành chính từ file nhập để thống kê
  const distinctClassNames = new Set<string>();
  for (const item of items) {
    if (item.className?.trim()) {
      distinctClassNames.add(item.className.trim());
    }
  }
  result.classCount = distinctClassNames.size;
  result.classesCreated = Array.from(distinctClassNames);

  // Nạp sẵn index username liên quan để kiểm tra trùng lặp chính xác qua từng dòng CSV
  const sharedIndex = await loadExistingStudentIndex(items);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    try {
      if (!item.name || !item.name.trim()) {
        result.errors.push(`Dòng ${i + 1}: Thiếu họ tên học sinh, đã bỏ qua.`);
        continue;
      }

      const rawCode = item.studentCode?.trim().toUpperCase() || "";
      const existedBefore = Boolean(
        (rawCode &&
          sharedIndex.existingByCode.get(rawCode)?.data?.name?.trim().toLowerCase() ===
            item.name.trim().toLowerCase()) ||
          (item.email?.trim() && sharedIndex.existingByEmail.has(item.email.trim().toLowerCase()))
      );

      const profile = await createStudentUser(
        {
          name: item.name,
          studentCode: item.studentCode,
          dob: item.dob,
          className: item.className?.trim() || "",
          classId: targetClassId || item.classId,
          username: item.username,
          password: item.password,
          email: item.email,
          gender: item.gender,
          phone: item.phone,
        },
        teacherId,
        sharedIndex
      );

      if (existedBefore) {
        result.updated++;
      } else {
        result.created++;
      }
      result.students.push(profile);
    } catch (err: any) {
      result.errors.push(`Dòng ${i + 1} (${item.name}): ${err?.message || "Lỗi xử lý"}`);
    }
  }

  return result;
}

/**
 * Lấy danh sách toàn bộ học sinh có hỗ trợ bộ lọc và tìm kiếm
 */
export async function getAllStudents(options?: {
  teacherId?: string;
  classId?: string;
  className?: string;
  isBlocked?: boolean;
  search?: string;
}): Promise<UserProfile[]> {
  try {
    const usersRef = collection(db, "users");
    let snap;
    try {
      const q = query(usersRef, where("role", "==", "student"));
      snap = await getDocs(q);
    } catch {
      snap = await getDocs(usersRef);
    }

    let list = snap.docs
      .map((d) => ({ uid: d.id, ...d.data() } as UserProfile))
      .filter((u) => u.role === "student");

    if (options?.classId) {
      list = list.filter((u) => u.classIds && u.classIds.includes(options.classId!));
    }

    if (options?.className) {
      const targetCn = options.className.trim().toLowerCase();
      list = list.filter((u) => u.className && u.className.trim().toLowerCase() === targetCn);
    }

    if (options?.isBlocked !== undefined) {
      list = list.filter((u) => Boolean(u.isBlocked) === options.isBlocked);
    }

    if (options?.search) {
      const s = options.search.trim().toLowerCase();
      list = list.filter((u) =>
        (u.name && u.name.toLowerCase().includes(s)) ||
        (u.studentCode && u.studentCode.toLowerCase().includes(s)) ||
        (u.username && u.username.toLowerCase().includes(s)) ||
        (u.email && u.email.toLowerCase().includes(s)) ||
        (u.className && u.className.toLowerCase().includes(s))
      );
    }

    return list.sort((a, b) => (a.name || "").localeCompare(b.name || "", "vi"));
  } catch (err) {
    console.error("Lỗi lấy danh sách học sinh:", err);
    return [];
  }
}

/**
 * Lấy thông tin chi tiết một học sinh (hồ sơ, các lớp học, lịch sử làm bài thi)
 */
export async function getStudentDetail(studentId: string): Promise<{
  profile: UserProfile | null;
  classes: ClassRoom[];
  attempts: Attempt[];
  stats: {
    totalAttempts: number;
    averageScore: number | null;
    completedExams: number;
  };
}> {
  try {
    const profileSnap = await getDoc(doc(db, "users", studentId));
    if (!profileSnap.exists()) {
      return {
        profile: null,
        classes: [],
        attempts: [],
        stats: { totalAttempts: 0, averageScore: null, completedExams: 0 },
      };
    }

    const profile = { uid: profileSnap.id, ...profileSnap.data() } as UserProfile;

    // Lấy danh sách lớp học mà học sinh thuộc về
    const classes: ClassRoom[] = [];
    if (profile.classIds && profile.classIds.length > 0) {
      for (const cid of profile.classIds) {
        try {
          const c = await getClassById(cid);
          if (c) classes.push(c);
        } catch {}
      }
    }

    // Lấy lịch sử làm bài thi của học sinh
    let attempts: Attempt[] = [];
    try {
      const attQ = query(collection(db, "attempts"), where("studentId", "==", studentId));
      const attSnap = await getDocs(attQ);
      attempts = attSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Attempt));
    } catch {
      try {
        const attSnap = await getDocs(collection(db, "attempts"));
        attempts = attSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Attempt))
          .filter((a) => a.studentId === studentId);
      } catch {}
    }

    attempts.sort((a, b) => {
      const timeA = new Date(a.submittedAt || a.startedAt || 0).getTime();
      const timeB = new Date(b.submittedAt || b.startedAt || 0).getTime();
      return timeB - timeA;
    });

    const submittedAttempts = attempts.filter(
      (a) => a.status === "submitted" && a.score !== null && a.score !== undefined
    );
    const totalScore = submittedAttempts.reduce((acc, a) => acc + (a.score || 0), 0);
    const averageScore =
      submittedAttempts.length > 0
        ? parseFloat((totalScore / submittedAttempts.length).toFixed(2))
        : null;

    return {
      profile,
      classes,
      attempts,
      stats: {
        totalAttempts: attempts.length,
        averageScore,
        completedExams: submittedAttempts.length,
      },
    };
  } catch (err) {
    console.error("Lỗi lấy chi tiết học sinh:", err);
    return {
      profile: null,
      classes: [],
      attempts: [],
      stats: { totalAttempts: 0, averageScore: null, completedExams: 0 },
    };
  }
}

/**
 * Khóa hoặc mở khóa quyền truy cập của học sinh
 */
export async function toggleBlockStudent(studentId: string, isBlocked: boolean): Promise<void> {
  await updateDoc(doc(db, "users", studentId), {
    isBlocked,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Đặt lại mật khẩu cho tài khoản học sinh
 */
export async function resetStudentPassword(studentId: string, newPassword?: string): Promise<string> {
  const userDoc = await getDoc(doc(db, "users", studentId));
  if (!userDoc.exists()) throw new Error("Không tìm thấy học sinh.");

  const data = userDoc.data() as UserProfile;
  const pass = newPassword?.trim() || formatDobToPassword(data.dob) || "123456";

  await updateDoc(doc(db, "users", studentId), {
    initialPassword: pass,
    updatedAt: new Date().toISOString(),
  });

  return pass;
}

/**
 * Cập nhật thông tin chi tiết của học sinh (họ tên, mã HS, ngày sinh, đổi lớp...)
 */
export async function updateStudentProfile(
  studentId: string,
  updates: Partial<UserProfile>,
  newClassId?: string,
  oldClassId?: string
): Promise<void> {
  const userRef = doc(db, "users", studentId);
  const userDoc = await getDoc(userRef);
  if (!userDoc.exists()) throw new Error("Không tìm thấy tài khoản học sinh");

  const prev = userDoc.data() as UserProfile;
  let classIds = [...(prev.classIds || [])];

  if (oldClassId && oldClassId !== newClassId) {
    await removeStudentFromClass(oldClassId, studentId).catch(() => {});
    classIds = classIds.filter((cid) => cid !== oldClassId);
  }

  // Lớp hành chính cố định của học sinh được bảo toàn, chỉ đổi khi updates.className được truyền cụ thể
  let finalClassName = updates.className !== undefined ? updates.className : (prev.className || "");
  if (newClassId && newClassId !== oldClassId) {
    if (!classIds.includes(newClassId)) {
      classIds.push(newClassId);
    }
    const cls = await getClassById(newClassId);
    if (cls) {
      await addStudentToClass(newClassId, {
        studentId,
        studentName: updates.name || prev.name,
        studentCode: updates.studentCode || prev.studentCode,
        studentEmail: updates.email || prev.email,
        className: finalClassName,
      }).catch(() => {});
    }
  }

  await updateDoc(userRef, {
    ...updates,
    className: finalClassName,
    classIds,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Xóa tài khoản học sinh và loại khỏi tất cả các lớp học liên quan
 */
export async function deleteStudentUser(studentId: string): Promise<void> {
  const userDoc = await getDoc(doc(db, "users", studentId));
  if (userDoc.exists()) {
    const data = userDoc.data() as UserProfile;
    if (data.classIds && data.classIds.length > 0) {
      for (const cid of data.classIds) {
        await removeStudentFromClass(cid, studentId).catch(() => {});
      }
    }
  }
  await deleteDoc(doc(db, "users", studentId));
}

/**
 * Xóa toàn bộ học sinh hoặc danh sách học sinh được chỉ định:
 * - Gỡ học sinh khỏi tất cả các lớp học bộ môn đang tham gia
 * - Xóa hồ sơ học sinh khỏi collection users
 * - Hỗ trợ callback onProgress để hiển thị tiến trình trên giao diện
 */
export async function deleteAllStudents(
  studentIds?: string[],
  onProgress?: (current: number, total: number) => void
): Promise<{ deleted: number; errors: string[] }> {
  let idsToDelete = studentIds;
  if (!idsToDelete || idsToDelete.length === 0) {
    const allStudents = await getAllStudents();
    idsToDelete = allStudents.map((s) => s.uid);
  }

  const result = { deleted: 0, errors: [] as string[] };
  const total = idsToDelete.length;

  for (let i = 0; i < total; i++) {
    const sid = idsToDelete[i];
    try {
      await deleteStudentUser(sid);
      result.deleted++;
    } catch (err: any) {
      result.errors.push(`Lỗi khi xóa học sinh ${sid}: ${err?.message}`);
    }
    if (onProgress) {
      onProgress(i + 1, total);
    }
  }

  return result;
}

/**
 * Phân nhóm học sinh vào lớp học bộ môn:
 * - Kiểm tra quyền phụ trách của giáo viên
 * - Bỏ qua các học sinh đã là thành viên trong lớp (chống trùng lặp)
 * - Thêm thành viên mới vào subcollection classes/{classId}/students
 * - Thêm classId vào users/{studentId}.classIds
 * - TUYỆT ĐỐI BẢO TOÀN TRƯỜNG className (lớp hành chính dùng chung của học sinh)
 * - Cập nhật chính xác sĩ số lớp học
 */
export async function assignStudentsToClass(
  studentIds: string[],
  classId: string,
  teacherId?: string
): Promise<{
  count: number;
  addedCount: number;
  skippedCount: number;
  className: string;
  totalEnrolled: number;
}> {
  const cls = await getClassById(classId);
  if (!cls) throw new Error("Không tìm thấy lớp học bộ môn.");

  // Xác thực quyền của giáo viên đối với lớp học bộ môn
  if (teacherId) {
    const isOwner = cls.teacherId === teacherId;
    const isAssigned = Array.isArray(cls.teacherIds) && cls.teacherIds.includes(teacherId);
    if (!isOwner && !isAssigned) {
      throw new Error("Bạn không có quyền quản lý lớp học bộ môn này.");
    }
  }

  // Lấy danh sách thành viên hiện tại của lớp để lọc trùng
  const existingMembers = await getClassStudents(classId);
  const existingSet = new Set(existingMembers.map((s) => s.studentId));

  let addedCount = 0;
  let skippedCount = 0;

  for (const stuId of studentIds) {
    if (!stuId) continue;

    // Bỏ qua nếu học sinh đã là thành viên của lớp bộ môn
    if (existingSet.has(stuId)) {
      skippedCount++;
      continue;
    }

    try {
      const userRef = doc(db, "users", stuId);
      const userDoc = await getDoc(userRef);
      if (userDoc.exists()) {
        const udata = userDoc.data() as UserProfile;

        // Cập nhật quan hệ thành viên trong users/{stuId}
        // GIỮ NGUYÊN HOÀN TOÀN TRƯỜNG className (lớp hành chính của học sinh)
        await updateDoc(userRef, {
          classIds: arrayUnion(classId),
          updatedAt: new Date().toISOString(),
        });

        // Ghi nhận bản ghi thành viên vào subcollection classes/{classId}/students/{stuId}
        const memberRecord: ClassStudent = {
          studentId: stuId,
          studentName: udata.name || "Học sinh",
          studentEmail: udata.email || "",
          studentCode: udata.studentCode || "",
          className: udata.className || "", // Lớp hành chính gốc cố định từ CSDL chung
          joinedAt: new Date().toISOString(),
        };

        try {
          await setDoc(doc(db, "classes", classId, "students", stuId), memberRecord, { merge: true });
        } catch (subErr) {
          console.warn("Lỗi ghi subcollection classes/students:", subErr);
        }

        existingSet.add(stuId);
        addedCount++;
      }
    } catch (e) {
      console.warn("Lỗi phân nhóm học sinh:", stuId, e);
    }
  }

  // Cập nhật lại chính xác sĩ số lớp
  try {
    await updateDoc(doc(db, "classes", classId), {
      studentCount: existingSet.size,
    });
  } catch (err) {
    console.warn("Lỗi cập nhật sĩ số lớp:", err);
  }

  return {
    count: addedCount,
    addedCount,
    skippedCount,
    className: cls.name,
    totalEnrolled: existingSet.size,
  };
}

/**
 * Lấy tiến độ & danh sách học sinh của một lớp cụ thể đối với một đề thi
 */
export async function getClassExamProgress(
  examId: string,
  classId: string
): Promise<{
  students: ClassStudentSubmission[];
  stats: {
    total: number;
    submitted: number;
    inProgress: number;
    notStarted: number;
    avgScore: string;
    maxScore: number;
    minScore: number;
  };
}> {
  try {
    const [students, pendingStudents, attempts] = await Promise.all([
      getClassStudents(classId),
      getPendingClassRequests(classId).catch(() => []),
      getAttemptsByExamId(examId),
    ]);

    // Hợp nhất danh sách học sinh: gồm học sinh chính thức và học sinh đã gửi yêu cầu vào lớp
    const allRosterStudents: ClassStudent[] = [...students];
    const existingIds = new Set(students.map((s) => s.studentId));
    pendingStudents.forEach((p) => {
      if (!existingIds.has(p.studentId)) {
        allRosterStudents.push(p);
        existingIds.add(p.studentId);
      }
    });

    const studentMap = new Map<string, ClassStudentSubmission>();
    const emailToStudentMap = new Map<string, ClassStudentSubmission>();
    const codeToStudentMap = new Map<string, ClassStudentSubmission>();

    // Khởi tạo danh sách tất cả học sinh trong lớp với trạng thái chưa làm bài
    allRosterStudents.forEach((st) => {
      const item: ClassStudentSubmission = {
        student: st,
        status: "not_started",
        attempt: undefined,
        score: null,
        maxScore: null,
        submittedAt: null,
        attemptCount: 0,
      };
      studentMap.set(st.studentId, item);
      if (st.studentEmail) {
        emailToStudentMap.set(st.studentEmail.toLowerCase().trim(), item);
      }
      if (st.studentCode) {
        codeToStudentMap.set(st.studentCode.toUpperCase().trim(), item);
      }
    });

    // Lọc các lượt làm bài liên quan đến lớp hoặc học sinh trong lớp
    for (const att of attempts) {
      let item = studentMap.get(att.studentId);

      // Thử tìm theo email nếu att.studentId không khớp trực tiếp (ví dụ tài khoản Google vs tạo thủ công)
      if (!item && att.studentEmail) {
        item = emailToStudentMap.get(att.studentEmail.toLowerCase().trim());
      }

      // Thử tìm theo mã học sinh
      if (!item && att.studentCode) {
        item = codeToStudentMap.get(att.studentCode.toUpperCase().trim());
      }

      // Nếu vẫn chưa khớp, thử tra cứu hồ sơ người dùng trong Firestore để đối chiếu email/mã
      if (!item && att.studentId) {
        try {
          const uDoc = await getDoc(doc(db, "users", att.studentId));
          if (uDoc.exists()) {
            const uData = uDoc.data();
            if (uData.email) {
              item = emailToStudentMap.get(String(uData.email).toLowerCase().trim());
            }
            if (!item && uData.studentCode) {
              item = codeToStudentMap.get(String(uData.studentCode).toUpperCase().trim());
            }
          }
        } catch {}
      }

      if (!item) {
        // Nếu học sinh từng làm bài theo classId này hoặc đề thi này mà chưa có trong danh sách
        if (att.classId === classId || !att.classId) {
          item = {
            student: {
              studentId: att.studentId,
              studentName: att.studentName || "Học sinh",
              studentEmail: att.studentEmail || "",
              studentCode: att.studentCode || "",
            },
            status: "not_started",
            attemptCount: 0,
          };
          studentMap.set(att.studentId, item);
          if (att.studentEmail) {
            emailToStudentMap.set(att.studentEmail.toLowerCase().trim(), item);
          }
          if (att.studentCode) {
            codeToStudentMap.set(att.studentCode.toUpperCase().trim(), item);
          }
        } else {
          continue;
        }
      }

      // Cập nhật thông tin chi tiết của học sinh nếu item trước đó còn thiếu
      if (att.studentName && (!item.student.studentName || item.student.studentName === "Học sinh")) {
        item.student.studentName = att.studentName;
      }
      if (att.studentEmail && !item.student.studentEmail) {
        item.student.studentEmail = att.studentEmail;
      }
      if (att.studentCode && !item.student.studentCode) {
        item.student.studentCode = att.studentCode;
      }

      item.attemptCount = (item.attemptCount || 0) + 1;

      if (att.status === "submitted") {
        if (item.status !== "submitted" || (att.score || 0) >= (item.score || 0)) {
          item.status = "submitted";
          item.attempt = att;
          item.score = att.score;
          item.maxScore = att.maxScore;
          item.submittedAt = att.submittedAt;
        }
      } else if (att.status === "in_progress" && item.status !== "submitted") {
        item.status = "in_progress";
        item.attempt = att;
      }
    }

    const list = Array.from(studentMap.values());
    list.sort((a, b) => (a.student.studentName || "").localeCompare(b.student.studentName || "", "vi"));

    const submitted = list.filter((i) => i.status === "submitted");
    const inProgress = list.filter((i) => i.status === "in_progress");
    const notStarted = list.filter((i) => i.status === "not_started");

    const total = list.length;
    const avgScore =
      submitted.length > 0
        ? (submitted.reduce((acc, i) => acc + (i.score || 0), 0) / submitted.length).toFixed(2)
        : "0";
    const maxScore =
      submitted.length > 0 ? Math.max(...submitted.map((i) => i.score || 0)) : 0;
    const minScore =
      submitted.length > 0 ? Math.min(...submitted.map((i) => i.score || 0)) : 0;

    return {
      students: list,
      stats: {
        total,
        submitted: submitted.length,
        inProgress: inProgress.length,
        notStarted: notStarted.length,
        avgScore,
        maxScore,
        minScore,
      },
    };
  } catch (err) {
    console.error("Lỗi lấy tiến độ đề thi theo lớp:", err);
    return {
      students: [],
      stats: {
        total: 0,
        submitted: 0,
        inProgress: 0,
        notStarted: 0,
        avgScore: "0",
        maxScore: 0,
        minScore: 0,
      },
    };
  }
}

/**
 * Học sinh gửi yêu cầu tham gia lớp học bằng mã code (6 ký tự)
 * - Tạo trạng thái 'pending' chờ giáo viên phê duyệt
 */
export async function joinClassByCode(
  joinCode: string,
  studentId: string,
  studentName: string,
  studentEmail: string = ""
): Promise<{ class: ClassRoom; status: "pending" | "approved" }> {
  const cleanCode = joinCode.trim().toUpperCase();
  const classesRef = collection(db, "classes");
  const q = query(classesRef, where("joinCode", "==", cleanCode));
  const snap = await getDocs(q);

  if (snap.empty) {
    throw new Error("Không tìm thấy lớp học nào với mã này. Vui lòng kiểm tra lại với thầy/cô.");
  }

  const classDoc = snap.docs[0];
  const classData = { id: classDoc.id, ...classDoc.data() } as ClassRoom;

  // 1. Không cho phép Giáo viên phụ trách tự gửi yêu cầu vào lớp của chính mình
  if (classData.teacherId === studentId || (classData.teacherIds || []).includes(studentId)) {
    throw new Error("Bạn là giáo viên phụ trách lớp học này, không cần gửi yêu cầu tham gia.");
  }

  // 2. Kiểm tra xem học sinh đã có yêu cầu hoặc đã là thành viên trong lớp chưa
  const studentMembershipRef = doc(db, "classes", classData.id, "students", studentId);
  const membershipSnap = await getDoc(studentMembershipRef);

  if (membershipSnap.exists()) {
    const existing = membershipSnap.data();
    if (existing.status === "approved" || (!existing.status && existing.joinedAt)) {
      throw new Error(`Bạn đã là thành viên chính thức của lớp "${classData.name}" rồi.`);
    }
    if (existing.status === "pending") {
      throw new Error(`Yêu cầu tham gia lớp "${classData.name}" của bạn đang chờ giáo viên phê duyệt. Vui lòng đợi thầy/cô xác nhận.`);
    }
    // Nếu trước đó bị 'rejected' -> Cho phép gửi lại yêu cầu mới
  }

  // 3. Tạo yêu cầu với trạng thái 'pending'
  await setDoc(
    studentMembershipRef,
    {
      studentId,
      studentName: studentName || "Học sinh",
      studentEmail: studentEmail || "",
      status: "pending",
      requestedAt: new Date().toISOString(),
      reviewedAt: null,
      reviewedBy: null,
      rejectionReason: null,
    },
    { merge: true }
  );

  return {
    class: classData,
    status: "pending",
  };
}

/**
 * Lấy danh sách học sinh đang chờ duyệt vào lớp (Dành cho Giáo viên)
 */
export async function getPendingClassRequests(classId: string): Promise<ClassStudent[]> {
  const list: ClassStudent[] = [];
  try {
    const studentsRef = collection(db, "classes", classId, "students");
    const q = query(studentsRef, where("status", "==", "pending"));
    const snap = await getDocs(q);

    for (const d of snap.docs) {
      const sdata = d.data();
      let name = sdata.studentName;
      let email = sdata.studentEmail;
      let studentCode = sdata.studentCode;
      let className = sdata.className;

      // Tra cứu thông tin hồ sơ mới nhất từ users nếu thiếu
      if (!name || !email) {
        try {
          const uDoc = await getDoc(doc(db, "users", d.id));
          if (uDoc.exists()) {
            const u = uDoc.data();
            name = name || u.name;
            email = email || u.email;
            studentCode = studentCode || u.studentCode;
            className = className || u.className;
          }
        } catch {}
      }

      list.push({
        studentId: d.id,
        studentName: name || "Học sinh",
        studentEmail: email || "",
        studentCode: studentCode || "",
        className: className || "",
        status: "pending",
        requestedAt: sdata.requestedAt || new Date().toISOString(),
      });
    }

    list.sort(
      (a, b) =>
        new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime()
    );
  } catch (err) {
    console.error("Lỗi lấy danh sách học sinh chờ duyệt:", err);
  }
  return list;
}

export interface TeacherPendingRequestItem extends ClassStudent {
  classId: string;
  className: string;
}

/**
 * Lấy toàn bộ yêu cầu xin vào lớp đang chờ duyệt thuộc các lớp giáo viên phụ trách
 */
export async function getPendingRequestsForTeacher(
  classes: ClassRoom[]
): Promise<TeacherPendingRequestItem[]> {
  if (!classes || classes.length === 0) return [];
  try {
    const perClass = await Promise.all(
      classes.map(async (cls) => {
        const reqs = await getPendingClassRequests(cls.id);
        return reqs.map((r) => ({
          ...r,
          classId: cls.id,
          className: cls.name || "Lớp học phần",
        }));
      })
    );
    return perClass
      .flat()
      .sort(
        (a, b) =>
          new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime()
      );
  } catch (err) {
    console.warn("Lỗi lấy yêu cầu xin vào lớp cho giáo viên:", err);
    return [];
  }
}

/**
 * Giáo viên phê duyệt (Approve) hoặc từ chối (Reject) yêu cầu tham gia lớp
 */
export async function reviewClassStudentRequest(
  classId: string,
  studentId: string,
  reviewerId: string,
  decision: "approved" | "rejected",
  rejectionReason: string = ""
): Promise<void> {
  const studentMembershipRef = doc(db, "classes", classId, "students", studentId);
  const classRef = doc(db, "classes", classId);
  const userRef = doc(db, "users", studentId);

  const memSnap = await getDoc(studentMembershipRef);
  const wasApproved = memSnap.exists() && memSnap.data().status === "approved";

  // 1. Cập nhật trạng thái trong classes/{classId}/students/{studentId}
  await setDoc(
    studentMembershipRef,
    {
      studentId,
      status: decision,
      reviewedAt: new Date().toISOString(),
      reviewedBy: reviewerId,
      rejectionReason: decision === "rejected" ? rejectionReason : null,
      ...(decision === "approved" ? { joinedAt: new Date().toISOString() } : {}),
    },
    { merge: true }
  );

  // 2. Nếu APPROVED:
  if (decision === "approved" && !wasApproved) {
    try {
      await updateDoc(userRef, {
        classIds: arrayUnion(classId),
        updatedAt: new Date().toISOString(),
      });
    } catch {
      await setDoc(
        userRef,
        {
          classIds: arrayUnion(classId),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    try {
      await updateDoc(classRef, {
        studentCount: increment(1),
        updatedAt: new Date().toISOString(),
      });
    } catch {}
  }

  // 3. Nếu REJECTED và trước đó đã approved:
  if (decision === "rejected" && wasApproved) {
    try {
      const { arrayRemove } = await import("firebase/firestore");
      await updateDoc(userRef, {
        classIds: arrayRemove(classId),
        updatedAt: new Date().toISOString(),
      });
    } catch {}

    try {
      await updateDoc(classRef, {
        studentCount: increment(-1),
        updatedAt: new Date().toISOString(),
      });
    } catch {}
  }
}

/**
 * Học sinh tự hủy yêu cầu tham gia lớp khi đang chờ duyệt
 */
export async function cancelPendingJoinRequest(
  classId: string,
  studentId: string
): Promise<void> {
  const studentMembershipRef = doc(db, "classes", classId, "students", studentId);
  const snap = await getDoc(studentMembershipRef);
  if (snap.exists() && snap.data().status === "pending") {
    const { deleteDoc } = await import("firebase/firestore");
    await deleteDoc(studentMembershipRef);
  }
}

export interface StudentJoinRequestItem {
  classId: string;
  className: string;
  joinCode?: string;
  subject?: string;
  teacherName: string;
  status: MemberStatus;
  requestedAt: any;
  reviewedAt?: any;
  rejectionReason?: string | null;
}

/**
 * Lấy danh sách các lớp mà học sinh đã gửi yêu cầu tham gia kèm trạng thái (pending/approved/rejected)
 */
export async function getStudentJoinRequests(
  studentId: string
): Promise<StudentJoinRequestItem[]> {
  try {
    const classesSnap = await getDocs(collection(db, "classes"));
    const items = await Promise.all(
      classesSnap.docs.map(async (cDoc): Promise<StudentJoinRequestItem | null> => {
        try {
          const memDoc = await getDoc(doc(db, "classes", cDoc.id, "students", studentId));
          if (!memDoc.exists()) return null;
          const mData = memDoc.data();
          const st = mData.status as MemberStatus | undefined;
          // Chỉ lấy những lớp có quy trình gửi yêu cầu (pending, rejected, hoặc approved có requestedAt)
          if (st !== "pending" && st !== "rejected" && !(st === "approved" && mData.requestedAt)) {
            return null;
          }
          const cData = cDoc.data();
          return {
            classId: cDoc.id,
            className: cData.name || "Lớp học phần",
            joinCode: cData.joinCode || "",
            subject: cData.subject || "",
            teacherName: cData.teacherName || "Giáo viên",
            status: st,
            requestedAt: mData.requestedAt || null,
            reviewedAt: mData.reviewedAt || null,
            rejectionReason: mData.rejectionReason || null,
          };
        } catch {
          return null;
        }
      })
    );

    return items
      .filter((x): x is StudentJoinRequestItem => x !== null)
      .sort(
        (a, b) =>
          new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime()
      );
  } catch (err) {
    console.warn("Lỗi lấy danh sách yêu cầu tham gia lớp của học sinh:", err);
    return [];
  }
}

/**
 * Lấy danh sách các lớp mà học sinh đang gửi yêu cầu và đang chờ duyệt
 */
export async function getStudentPendingClasses(
  studentId: string
): Promise<{ classId: string; className: string; teacherName: string; requestedAt: any }[]> {
  const pendingClasses: { classId: string; className: string; teacherName: string; requestedAt: any }[] = [];
  try {
    const classesSnap = await getDocs(collection(db, "classes"));
    for (const cDoc of classesSnap.docs) {
      const cData = cDoc.data();
      const memDoc = await getDoc(doc(db, "classes", cDoc.id, "students", studentId));
      if (memDoc.exists() && memDoc.data().status === "pending") {
        pendingClasses.push({
          classId: cDoc.id,
          className: cData.name || "Lớp học phần",
          teacherName: cData.teacherName || "Giáo viên",
          requestedAt: memDoc.data().requestedAt || null,
        });
      }
    }
  } catch (err) {
    console.warn("Lỗi kiểm tra danh sách lớp chờ duyệt của học sinh:", err);
  }
  return pendingClasses;
}

// ==================== 2. ĐỀ THI (EXAMS) ====================

/**
 * Lấy danh sách đề thi từ Firestore
 */
export async function getExams(filter?: {
  ownerId?: string;
  classIds?: string[];
  status?: ExamStatus;
}): Promise<Exam[]> {
  try {
    const examsRef = collection(db, "exams");
    let snap = await getDocs(examsRef);

    let list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Exam));

    if (filter?.ownerId) {
      list = list.filter((e) => e.ownerId === filter.ownerId);
    }
    if (filter?.status) {
      list = list.filter((e) => e.status === filter.status);
    }
    if (filter?.classIds && filter.classIds.length > 0) {
      list = list.filter((e) =>
        e.classIds && e.classIds.some((cid) => filter.classIds!.includes(cid))
      );
    }

    // Sắp xếp đề thi mới nhất lên đầu
    list.sort((a, b) => {
      const timeA = new Date(a.createdAt || 0).getTime();
      const timeB = new Date(b.createdAt || 0).getTime();
      return timeB - timeA;
    });

    return list;
  } catch (err: any) {
    console.error("Lỗi lấy danh sách đề thi từ Firestore:", err);
    return [];
  }
}

/**
 * Lấy chi tiết đề thi theo ID
 */
export async function getExamById(id: string): Promise<Exam | null> {
  try {
    const docSnap = await getDoc(doc(db, "exams", id));
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as Exam;
    }
    return null;
  } catch (err) {
    console.error("Lỗi đọc đề thi từ Firestore:", err);
    return null;
  }
}

/**
 * Tạo mới hoặc cập nhật đề thi trên Firestore
 */
export async function saveExam(exam: Partial<Exam>): Promise<Exam> {
  const isNew = !exam.id;
  const examRef = isNew ? doc(collection(db, "exams")) : doc(db, "exams", exam.id!);
  const examId = examRef.id;

  const fullExam: Exam = {
    id: examId,
    title: exam.title?.trim() || "Đề thi mới",
    description: exam.description?.trim() || "",
    ownerId: exam.ownerId || "",
    classIds: exam.classIds || [],
    status: exam.status || "draft",
    durationMin: exam.durationMin !== undefined ? exam.durationMin : 15,
    openAt: exam.openAt || null,
    closeAt: exam.closeAt || null,
    maxAttempts: exam.maxAttempts || 1,
    shuffleQuestions: Boolean(exam.shuffleQuestions),
    shuffleOptions: Boolean(exam.shuffleOptions),
    showAnswers: exam.showAnswers || "afterSubmit",
    questionCount: exam.questionCount || 0,
    totalPoints: exam.totalPoints || 0,
    files: exam.files || [],
    createdAt: exam.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await setDoc(examRef, fullExam, { merge: true });
  return fullExam;
}

/**
 * Xóa đề thi và tất cả câu hỏi, đáp án trong Firestore
 */
export async function deleteExam(examId: string): Promise<void> {
  try {
    // Xóa subcollection questions và answerKeys
    const [qSnap, kSnap] = await Promise.all([
      getDocs(collection(db, "exams", examId, "questions")),
      getDocs(collection(db, "exams", examId, "answerKeys")),
    ]);

    const batch = writeBatch(db);
    qSnap.docs.forEach((d) => batch.delete(d.ref));
    kSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, "exams", examId));

    await batch.commit();
  } catch (err) {
    console.error("Lỗi xóa đề thi:", err);
    await deleteDoc(doc(db, "exams", examId));
  }
}

// ==================== 3. CÂU HỎI & ĐÁP ÁN (QUESTIONS & ANSWER KEYS) ====================

/**
 * Lấy danh sách câu hỏi của một đề thi từ Firestore
 */
export async function getQuestionsByExamId(examId: string): Promise<Question[]> {
  try {
    const snap = await getDocs(collection(db, "exams", examId, "questions"));
    const questions = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Question));
    questions.sort((a, b) => (a.order || 0) - (b.order || 0));
    return questions;
  } catch (err) {
    console.error("Lỗi lấy danh sách câu hỏi:", err);
    return [];
  }
}

/**
 * Lấy bộ đáp án đúng của một đề thi từ Firestore
 */
export async function getAnswerKeysByExamId(examId: string): Promise<Record<string, AnswerKey>> {
  try {
    const snap = await getDocs(collection(db, "exams", examId, "answerKeys"));
    const res: Record<string, AnswerKey> = {};
    snap.docs.forEach((d) => {
      res[d.id] = { id: d.id, ...d.data() } as AnswerKey;
    });
    return res;
  } catch (err) {
    console.error("Lỗi lấy đáp án câu hỏi:", err);
    return {};
  }
}

/**
 * Lưu hoặc cập nhật một câu hỏi và đáp án vào Firestore
 */
export async function saveQuestionItem(
  examId: string,
  question: Partial<Question>,
  correctAnswer: any,
  explanation: string = ""
): Promise<Question> {
  const currentQuestions = await getQuestionsByExamId(examId);
  const qId = question.id || `q-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const order = question.order || currentQuestions.length + 1;

  const fullQ: Question = {
    id: qId,
    order,
    type: question.type || "single",
    text: question.text?.trim() || "",
    imageUrl: question.imageUrl || null,
    options: question.options || [],
    points: question.points || 1,
  };

  const keyDoc: AnswerKey = {
    id: qId,
    type: fullQ.type,
    correct: correctAnswer,
    explanation: explanation.trim(),
  };

  // Lưu song song câu hỏi và đáp án vào subcollection
  await Promise.all([
    setDoc(doc(db, "exams", examId, "questions", qId), fullQ),
    setDoc(doc(db, "exams", examId, "answerKeys", qId), keyDoc),
  ]);

  // Cập nhật lại tổng số câu hỏi & tổng điểm trên đề thi trong Firestore
  const updatedQuestions = await getQuestionsByExamId(examId);
  const totalPoints = updatedQuestions.reduce((acc, q) => acc + (q.points || 1), 0);
  await updateDoc(doc(db, "exams", examId), {
    questionCount: updatedQuestions.length,
    totalPoints,
    updatedAt: new Date().toISOString(),
  });

  return fullQ;
}

/**
 * Xóa một câu hỏi và đáp án tương ứng khỏi Firestore
 */
export async function deleteQuestionItem(examId: string, qId: string): Promise<void> {
  await Promise.all([
    deleteDoc(doc(db, "exams", examId, "questions", qId)),
    deleteDoc(doc(db, "exams", examId, "answerKeys", qId)),
  ]);

  // Cập nhật lại thống kê trên đề thi
  const remaining = await getQuestionsByExamId(examId);
  const totalPoints = remaining.reduce((acc, q) => acc + (q.points || 1), 0);
  await updateDoc(doc(db, "exams", examId), {
    questionCount: remaining.length,
    totalPoints,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Cập nhật lại thứ tự (order) cho toàn bộ câu hỏi trong đề sau khi kéo thả
 */
export async function reorderExamQuestions(
  examId: string,
  orderedQuestionIds: string[]
): Promise<void> {
  if (!orderedQuestionIds || orderedQuestionIds.length === 0) return;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < orderedQuestionIds.length; i += CHUNK_SIZE) {
    const chunk = orderedQuestionIds.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((qId, idx) => {
      batch.update(doc(db, "exams", examId, "questions", qId), {
        order: i + idx + 1,
      });
    });
    await batch.commit();
  }
  await updateDoc(doc(db, "exams", examId), {
    updatedAt: new Date().toISOString(),
  }).catch(() => {});
}

/**
 * Lưu đồng bộ toàn bộ thứ tự, tổng số câu và tổng điểm của bộ câu hỏi vào đề thi
 */
export async function saveExamQuestionSet(
  examId: string,
  questions: Question[]
): Promise<void> {
  if (questions.length > 0) {
    await reorderExamQuestions(
      examId,
      questions.map((q) => q.id)
    );
  }
  const totalPoints =
    Math.round(questions.reduce((acc, q) => acc + (q.points || 1), 0) * 100) / 100;
  await updateDoc(doc(db, "exams", examId), {
    questionCount: questions.length,
    totalPoints,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Cài đặt tổng điểm cho toàn bộ bộ câu hỏi của đề thi và chia đều cho từng câu
 * (Ví dụ: Thang 10 điểm cho 20 câu -> mỗi câu 0.5 điểm; cho 40 câu -> mỗi câu 0.25 điểm)
 */
export async function distributeExamPoints(
  examId: string,
  totalScore: number
): Promise<{ updatedCount: number; pointsPerQuestion: number; totalPoints: number }> {
  const questions = await getQuestionsByExamId(examId);
  const count = questions.length;
  if (count === 0) {
    await updateDoc(doc(db, "exams", examId), {
      totalPoints: totalScore,
      updatedAt: new Date().toISOString(),
    });
    return { updatedCount: 0, pointsPerQuestion: 0, totalPoints: totalScore };
  }

  // Điểm cơ bản cho mỗi câu: làm tròn 2 chữ số thập phân
  const roundedPoints = Math.round((totalScore / count) * 100) / 100;

  // Đảm bảo tổng điểm của tất cả các câu cộng lại khớp hoàn hảo với totalScore
  const pointsList: number[] = new Array(count).fill(roundedPoints);
  const currentSum = Math.round(pointsList.reduce((a, b) => a + b, 0) * 100) / 100;
  const diff = Math.round((totalScore - currentSum) * 100) / 100;
  if (Math.abs(diff) > 0 && Math.abs(diff) < 1) {
    // Điều chỉnh phần dư (ví dụ 0.01) vào câu đầu tiên để tổng đúng chuẩn
    pointsList[0] = Math.round((pointsList[0] + diff) * 100) / 100;
  }

  const batch = writeBatch(db);
  questions.forEach((q, idx) => {
    const qPoints = pointsList[idx];
    batch.update(doc(db, "exams", examId, "questions", q.id), {
      points: qPoints,
    });
  });

  batch.update(doc(db, "exams", examId), {
    totalPoints: totalScore,
    questionCount: count,
    updatedAt: new Date().toISOString(),
  });

  await batch.commit();

  return {
    updatedCount: count,
    pointsPerQuestion: roundedPoints,
    totalPoints: totalScore,
  };
}

/**
 * Import hàng loạt câu hỏi từ file Excel/JSON vào Firestore bằng Batch Write
 */
export async function batchImportQuestions(
  examId: string,
  importItems: QuestionImportItem[],
  mode: "append" | "replace" = "append"
): Promise<void> {
  const letters = ["a", "b", "c", "d", "e", "f"];

  if (mode === "replace") {
    // Xóa toàn bộ câu hỏi và đáp án cũ có phân mẻ (tối đa 400 thao tác / batch)
    const [qSnap, kSnap] = await Promise.all([
      getDocs(collection(db, "exams", examId, "questions")),
      getDocs(collection(db, "exams", examId, "answerKeys")),
    ]);
    const allDocsToDelete = [...qSnap.docs, ...kSnap.docs];
    for (let i = 0; i < allDocsToDelete.length; i += 400) {
      const chunk = allDocsToDelete.slice(i, i + 400);
      const deleteBatch = writeBatch(db);
      chunk.forEach((d) => deleteBatch.delete(d.ref));
      await deleteBatch.commit();
    }
  }

  const existingQuestions = mode === "append" ? await getQuestionsByExamId(examId) : [];
  let currentOrder = existingQuestions.length;

  // Phân mẻ (Chunking) tối đa 150 câu hỏi / mẻ (tương ứng 300 write ops), chống vượt ngưỡng 500 ops của Firestore
  const CHUNK_SIZE = 150;
  for (let i = 0; i < importItems.length; i += CHUNK_SIZE) {
    const chunk = importItems.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const item of chunk) {
      currentOrder++;
      const qId = `q-${Date.now()}-${currentOrder}-${Math.random().toString(36).substring(2, 6)}`;

      let options: any[] = [];
      if (["single", "multiple"].includes(item.type) && item.options) {
        options = item.options.map((t, idx) => ({ id: letters[idx], text: t }));
      } else if (item.type === "truefalse") {
        options = letters.slice(0, 4).map((l, idx) => ({
          id: l,
          text: item.options?.[idx] || `Ý ${l}`,
        }));
      }

      let correct = item.answer;
      if (item.type === "short") {
        correct = {
          accepted: Array.isArray(item.answer) ? item.answer : [String(item.answer)],
          numeric: item.numeric,
          tolerance: item.tolerance,
        };
      } else if (item.type === "truefalse" && Array.isArray(item.answer)) {
        correct = {
          a: Boolean(item.answer[0]),
          b: Boolean(item.answer[1]),
          c: Boolean(item.answer[2]),
          d: Boolean(item.answer[3]),
        };
      }

      const questionDoc: Question = {
        id: qId,
        order: currentOrder,
        type: item.type,
        text: item.text,
        imageUrl: item.imageUrl || null,
        options,
        points: item.points || 1,
      };

      const keyDoc: AnswerKey = {
        id: qId,
        type: item.type,
        correct,
        explanation: item.explanation || "",
      };

      batch.set(doc(db, "exams", examId, "questions", qId), questionDoc);
      batch.set(doc(db, "exams", examId, "answerKeys", qId), keyDoc);
    }

    await batch.commit();
  }

  // Cập nhật lại số câu và điểm cho đề thi
  const allQ = await getQuestionsByExamId(examId);
  const totalPoints = allQ.reduce((acc, q) => acc + (q.points || 1), 0);
  await updateDoc(doc(db, "exams", examId), {
    questionCount: allQ.length,
    totalPoints,
    updatedAt: new Date().toISOString(),
  });
}

// ==================== 4. LƯỢT LÀM BÀI (ATTEMPTS) ====================

/**
 * Lấy tất cả lượt làm bài của một đề thi từ Firestore
 * Tối ưu hóa: Loại bỏ quét cạn toàn bộ collection attempts khi đề thi có 0 lượt nộp
 */
export async function getAttemptsByExamId(examId: string): Promise<Attempt[]> {
  try {
    const q = query(collection(db, "attempts"), where("examId", "==", examId));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Attempt));

    list.sort((a, b) => {
      const timeA = new Date(a.submittedAt || a.startedAt || 0).getTime();
      const timeB = new Date(b.submittedAt || b.startedAt || 0).getTime();
      return timeB - timeA;
    });
    return list;
  } catch (err) {
    console.error("Lỗi query attempts theo examId:", err);
    return [];
  }
}

/**
 * Lấy lịch sử làm bài của một học sinh
 */
export async function getAttemptsByStudentId(studentId: string, examId?: string): Promise<Attempt[]> {
  try {
    const q = examId
      ? query(
          collection(db, "attempts"),
          where("studentId", "==", studentId),
          where("examId", "==", examId)
        )
      : query(collection(db, "attempts"), where("studentId", "==", studentId));

    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Attempt));
  } catch (err) {
    console.error("Lỗi lấy bài thi của học sinh:", err);
    return [];
  }
}

/**
 * Lấy chi tiết một lượt làm bài theo ID
 */
export async function getAttemptById(attemptId: string): Promise<Attempt | null> {
  try {
    const docSnap = await getDoc(doc(db, "attempts", attemptId));
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as Attempt;
    }
    return null;
  } catch (err) {
    console.error("Lỗi đọc lượt làm bài từ Firestore:", err);
    return null;
  }
}

/**
 * Loại bỏ các trường có giá trị undefined (đệ quy) trước khi ghi vào Firestore
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const cleaned: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        cleaned[k] = stripUndefined(v);
      }
    }
    return cleaned as T;
  }
  return value;
}

/**
 * Lưu tiến trình hoặc kết quả làm bài vào Firestore
 */
export async function saveAttempt(attempt: Attempt): Promise<void> {
  await setDoc(doc(db, "attempts", attempt.id), stripUndefined(attempt), { merge: true });
}

/**
 * Lưu nháp đáp án trong lúc học sinh đang làm bài:
 * Chỉ cập nhật trường answers bằng transaction và tuyệt đối bỏ qua nếu bài đã nộp (submitted),
 * tránh race-condition ghi đè status/score/submittedAt về trạng thái in_progress.
 */
export async function saveAttemptDraftAnswers(
  attemptId: string,
  answers: Record<string, any>
): Promise<void> {
  const attRef = doc(db, "attempts", attemptId);
  const cleanAnswers = stripUndefined(answers || {});
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(attRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data?.status === "submitted") return;
    tx.update(attRef, { answers: cleanAnswers });
  });
}

/**
 * Nộp bài thi an toàn:
 * Ưu tiên gọi Endpoint máy chủ (/api/submit-attempt) để chấm điểm khép kín
 * và ghi nhận kết quả điểm số vào Firestore. Có fallback đảm bảo học sinh không bị gián đoạn.
 */
export async function submitExamAttemptSecurely(
  attemptId: string,
  answers: Record<string, any>,
  studentInfo?: { name?: string; email?: string; studentCode?: string }
): Promise<Attempt> {
  const cleanAnswers = stripUndefined(answers || {});

  // 1. Thử gửi lên máy chủ chấm điểm bảo mật
  try {
    const res = await fetch("/api/submit-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attemptId, answers: cleanAnswers, studentInfo }),
    });

    if (res.ok) {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = await res.json();
        if (data.success && data.attempt && data.attempt.status === "submitted") {
          return data.attempt as Attempt;
        }
        if (data.error) {
          throw new Error(data.error);
        }
      }
    }
  } catch (apiErr: any) {
    console.warn("Chấm điểm server không phản hồi hoặc gặp lỗi, sử dụng fallback an toàn:", apiErr);
  }

  // 2. Fallback an toàn (khi không kết nối được API server / chạy SPA tĩnh)
  const att = await getAttemptById(attemptId);
  if (!att) throw new Error("Không tìm thấy lượt làm bài để nộp.");

  if (att.status === "submitted") {
    return att;
  }

  const [exam, questions, answerKeys] = await Promise.all([
    getExamById(att.examId),
    getQuestionsByExamId(att.examId),
    getAnswerKeysByExamId(att.examId),
  ]);

  const { evaluateAttempt } = await import("./grading");
  const shouldReveal = exam?.showAnswers === "afterSubmit";
  const evalRes = evaluateAttempt(questions, answerKeys, cleanAnswers, shouldReveal);

  const updatedAttempt: Attempt = stripUndefined({
    ...att,
    status: "submitted",
    submittedAt: new Date().toISOString(),
    studentName: att.studentName || studentInfo?.name || "Học sinh",
    studentEmail: att.studentEmail || studentInfo?.email || "",
    studentCode: att.studentCode || studentInfo?.studentCode || "",
    answers: cleanAnswers,
    score: evalRes.score,
    maxScore: evalRes.maxScore,
    detail: evalRes.detail,
  });

  await saveAttempt(updatedAttempt);
  return updatedAttempt;
}

// ==================== 5. QUẢN LÝ FILE ĐÍNH KÈM ====================

/**
 * Upload file đính kèm cho đề thi và lưu thông tin vào Firestore
 */
export async function uploadExamFile(examId: string, file: File): Promise<ExamFile> {
  let downloadUrl: string = "";
  const path = `exams/${examId}/files/${Date.now()}_${file.name}`;

  try {
    const storage = await getFirebaseStorage();
    if (storage) {
      const { ref, uploadBytes, getDownloadURL } = await import("firebase/storage");
      const fileRef = ref(storage, path);
      const snap = await uploadBytes(fileRef, file);
      downloadUrl = await getDownloadURL(snap.ref);
    }
  } catch (storageErr) {
    console.warn("Storage upload không khả dụng, sử dụng object data URL:", storageErr);
  }

  // Fallback nếu storage không khả dụng
  if (!downloadUrl) {
    if (file.size < 1024 * 1024) {
      // Đọc Base64 nếu file nhỏ < 1MB
      downloadUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });
    } else {
      downloadUrl = URL.createObjectURL(file);
    }
  }

  const newFile: ExamFile = {
    id: `f-${Date.now()}`,
    name: file.name,
    path,
    size: file.size,
    contentType: file.type || "application/octet-stream",
    uploadedAt: new Date().toISOString(),
    downloadUrl,
  };

  // Cập nhật mảng files trong document đề thi
  const examRef = doc(db, "exams", examId);
  await updateDoc(examRef, {
    files: arrayUnion(newFile),
    updatedAt: new Date().toISOString(),
  });

  return newFile;
}

/**
 * Xóa file đính kèm khỏi đề thi
 */
export async function deleteExamFile(examId: string, fileToDelete: ExamFile): Promise<void> {
  try {
    const storage = await getFirebaseStorage();
    if (storage && fileToDelete.path) {
      const { ref, deleteObject } = await import("firebase/storage");
      const fileRef = ref(storage, fileToDelete.path);
      await deleteObject(fileRef).catch(() => {});
    }
  } catch {}

  const examRef = doc(db, "exams", examId);
  await updateDoc(examRef, {
    files: arrayRemove(fileToDelete),
    updatedAt: new Date().toISOString(),
  });
}
