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
  const hasServerlessCreds = Boolean(
    process.env.K_SERVICE ||
      process.env.FIREBASE_CONFIG ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.GCLOUD_PROJECT
  );

  if (!foundKey.exists && !hasServerlessCreds) {
    throw new Error("Server Admin SDK chưa được cấu hình, sử dụng fallback client.");
  }

  const adminApp = getFirebaseAdminApp();
  const db = getAdminFirestore(adminApp);

  // 1. Đọc document lượt làm bài
  const attSnap = await db.collection("attempts").doc(attemptId).get();
  if (!attSnap.exists) {
    throw new Error(`Không tìm thấy lượt làm bài ${attemptId}`);
  }
  const attemptData = { id: attSnap.id, ...attSnap.data() } as Attempt;

  // Nếu bài đã nộp trước đó, trả về kết quả hiện tại tránh nộp đè
  if (attemptData.status === "submitted") {
    return { success: true, attempt: attemptData };
  }

  const examId = attemptData.examId;
  if (!examId) {
    throw new Error("Lượt làm bài không có examId hợp lệ");
  }

  // 2. Đọc thông tin đề thi, danh sách câu hỏi và đáp án an toàn trên server
  const eSnap = await db.collection("exams").doc(examId).get();
  if (!eSnap.exists) {
    throw new Error("Không tìm thấy đề thi tương ứng");
  }
  const exam = { id: eSnap.id, ...eSnap.data() } as Exam;

  const qSnap = await db.collection("exams").doc(examId).collection("questions").get();
  const questions = qSnap.docs.map((d: any) => ({ id: d.id, ...d.data() } as Question));

  const kSnap = await db.collection("exams").doc(examId).collection("answerKeys").get();
  const answerKeys: Record<string, AnswerKey> = {};
  kSnap.docs.forEach((d: any) => {
    answerKeys[d.id] = { id: d.id, ...d.data() } as AnswerKey;
  });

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
  await db.collection("attempts").doc(attemptId).set(updatedAttempt, { merge: true });

  return {
    success: true,
    attempt: updatedAttempt,
  };
}
