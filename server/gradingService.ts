import { findServiceAccountKey, getFirebaseAdminApp } from "./adminAuthService.ts";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { evaluateAttempt } from "../app/lib/grading.ts";
import type { Attempt, Exam, Question, AnswerKey } from "../app/lib/types.ts";

export interface GradeAttemptPayload {
  attemptId: string;
  answers: Record<string, any>;
  studentInfo?: {
    name?: string;
    email?: string;
    studentCode?: string;
  };
}

export async function gradeAttemptSecurely(payload: GradeAttemptPayload): Promise<{
  success: boolean;
  attempt?: Attempt;
  error?: string;
}> {
  const { attemptId, answers, studentInfo } = payload;
  if (!attemptId) {
    throw new Error("attemptId là bắt buộc");
  }

  const foundKey = findServiceAccountKey();
  let db: any;

  if (foundKey.exists) {
    const adminApp = getFirebaseAdminApp();
    db = getAdminFirestore(adminApp);
  } else {
    // Nếu chưa có file serviceAccountKey.json, dùng instance Firestore client phía server
    const { db: clientDb } = await import("../app/lib/firebase");
    db = clientDb;
  }

  // 1. Đọc document lượt làm bài
  let attemptData: Attempt;
  if (foundKey.exists) {
    const attSnap = await db.collection("attempts").doc(attemptId).get();
    if (!attSnap.exists) {
      throw new Error(`Không tìm thấy lượt làm bài ${attemptId}`);
    }
    attemptData = { id: attSnap.id, ...attSnap.data() } as Attempt;
  } else {
    const { doc, getDoc } = await import("firebase/firestore");
    const attSnap = await getDoc(doc(db, "attempts", attemptId));
    if (!attSnap.exists()) {
      throw new Error(`Không tìm thấy lượt làm bài ${attemptId}`);
    }
    attemptData = { id: attSnap.id, ...attSnap.data() } as Attempt;
  }

  // Nếu bài đã nộp trước đó, trả về kết quả hiện tại tránh nộp đè
  if (attemptData.status === "submitted") {
    return { success: true, attempt: attemptData };
  }

  const examId = attemptData.examId;
  if (!examId) {
    throw new Error("Lượt làm bài không có examId hợp lệ");
  }

  // 2. Đọc thông tin đề thi, danh sách câu hỏi và đáp án an toàn trên server
  let exam: Exam | null = null;
  let questions: Question[] = [];
  const answerKeys: Record<string, AnswerKey> = {};

  if (foundKey.exists) {
    const eSnap = await db.collection("exams").doc(examId).get();
    if (!eSnap.exists) {
      throw new Error("Không tìm thấy đề thi tương ứng");
    }
    exam = { id: eSnap.id, ...eSnap.data() } as Exam;

    const qSnap = await db.collection("exams").doc(examId).collection("questions").get();
    questions = qSnap.docs.map((d: any) => ({ id: d.id, ...d.data() } as Question));

    const kSnap = await db.collection("exams").doc(examId).collection("answerKeys").get();
    kSnap.docs.forEach((d: any) => {
      answerKeys[d.id] = { id: d.id, ...d.data() } as AnswerKey;
    });
  } else {
    const { doc, getDoc, collection, getDocs } = await import("firebase/firestore");
    const eSnap = await getDoc(doc(db, "exams", examId));
    if (!eSnap.exists()) {
      throw new Error("Không tìm thấy đề thi tương ứng");
    }
    exam = { id: eSnap.id, ...eSnap.data() } as Exam;

    const qSnap = await getDocs(collection(db, "exams", examId, "questions"));
    questions = qSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Question));

    const kSnap = await getDocs(collection(db, "exams", examId, "answerKeys"));
    kSnap.docs.forEach((d) => {
      answerKeys[d.id] = { id: d.id, ...d.data() } as AnswerKey;
    });
  }

  // Sắp xếp câu hỏi theo thứ tự order
  questions.sort((a, b) => (a.order || 0) - (b.order || 0));

  // 3. Thực hiện chấm điểm trên server
  // Chỉ mở chi tiết đáp án & lời giải nếu cấu hình showAnswers là afterSubmit
  const shouldRevealDetails = exam?.showAnswers === "afterSubmit";
  const evalRes = evaluateAttempt(questions, answerKeys, answers, shouldRevealDetails);

  const updatedAttempt: Attempt = {
    ...attemptData,
    status: "submitted",
    submittedAt: new Date().toISOString(),
    studentName: attemptData.studentName || studentInfo?.name || "Học sinh",
    studentEmail: attemptData.studentEmail || studentInfo?.email || "",
    studentCode: attemptData.studentCode || studentInfo?.studentCode || "",
    answers,
    score: evalRes.score,
    maxScore: evalRes.maxScore,
    detail: evalRes.detail,
  };

  // 4. Ghi kết quả điểm số vào Firestore từ server
  if (foundKey.exists) {
    await db.collection("attempts").doc(attemptId).set(updatedAttempt, { merge: true });
  } else {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(db, "attempts", attemptId), updatedAttempt, { merge: true });
  }

  return {
    success: true,
    attempt: updatedAttempt,
  };
}
