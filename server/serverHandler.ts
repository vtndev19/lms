import type { IncomingMessage, ServerResponse } from "node:http";
import {
  findServiceAccountKey,
  deleteAllAuthUsers,
  verifyTeacherAuth,
  createStudentAccountsBatch,
} from "./adminAuthService.ts";
import { gradeAttemptSecurely } from "./gradingService.ts";
import {
  hasFirebaseAdminCredentials,
  validateOmrConfig,
  generateOmrPdf,
  processOmrScan,
} from "./omrService.ts";

export async function handleApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = req.url?.split("?")[0];
  const method = req.method?.toUpperCase();

  if (!url || !url.startsWith("/api/")) {
    return false;
  }

  const sendJson = (statusCode: number, data: any) => {
    res.statusCode = statusCode;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.end(JSON.stringify(data));
  };

  if (method === "OPTIONS") {
    sendJson(204, {});
    return true;
  }

  const readJsonBody = async (): Promise<any> => {
    return new Promise((resolve, reject) => {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        try {
          resolve(body ? JSON.parse(body) : {});
        } catch (e) {
          resolve({});
        }
      });
      req.on("error", reject);
    });
  };

  // 1. Chấm điểm bài thi an toàn
  if (url === "/api/submit-attempt" && method === "POST") {
    try {
      const parsed = await readJsonBody();
      const result = await gradeAttemptSecurely({
        attemptId: parsed.attemptId,
        answers: parsed.answers || {},
        studentInfo: parsed.studentInfo,
      });
      sendJson(200, result);
    } catch (err: any) {
      sendJson(500, { success: false, error: err?.message || "Lỗi khi chấm điểm bài thi" });
    }
    return true;
  }

  // 2. Kiểm tra tệp Service Account
  if (url === "/api/admin/check-service-account" && method === "GET") {
    try {
      const found = findServiceAccountKey();
      sendJson(200, {
        exists: found.exists,
        path: found.path,
        projectId: found.data?.project_id,
      });
    } catch (err: any) {
      sendJson(500, { error: err?.message });
    }
    return true;
  }

  // 3. Xóa người dùng Firebase Auth (Có Auth Guard cho Giáo viên)
  if (url === "/api/admin/delete-all-auth-users" && method === "POST") {
    try {
      const authHeader = req.headers.authorization;
      const parsed = await readJsonBody();

      // Auth Guard: Chỉ giáo viên được xác thực mới có quyền xóa
      await verifyTeacherAuth(authHeader, parsed.serviceAccountInput);

      const result = await deleteAllAuthUsers({
        serviceAccountInput: parsed.serviceAccountInput,
        preserveUid: parsed.preserveUid,
        deleteFirestoreUsers: parsed.deleteFirestoreUsers !== false,
      });
      sendJson(200, result);
    } catch (err: any) {
      const msg = err?.message || "";
      const isAuthError =
        msg.includes("Authorization") ||
        msg.includes("Xác thực") ||
        msg.includes("Từ chối truy cập");
      sendJson(isAuthError ? 401 : 500, {
        success: false,
        error: msg || "Lỗi khi xóa người dùng khỏi Authentication",
      });
    }
    return true;
  }

  // 4. Tạo tài khoản học sinh hàng loạt bằng Admin SDK (Có Auth Guard cho Giáo viên)
  if (url === "/api/admin/create-student-accounts" && method === "POST") {
    try {
      const authHeader = req.headers.authorization;
      const parsed = await readJsonBody();

      // Auth Guard: Chỉ giáo viên được xác thực mới có quyền tạo
      await verifyTeacherAuth(authHeader, parsed.serviceAccountInput);

      const result = await createStudentAccountsBatch({
        students: parsed.students || [],
        serviceAccountInput: parsed.serviceAccountInput,
        teacherId: parsed.teacherId,
        classId: parsed.classId,
      });
      sendJson(200, result);
    } catch (err: any) {
      const msg = err?.message || "";
      const isAuthError =
        msg.includes("Authorization") ||
        msg.includes("Xác thực") ||
        msg.includes("Từ chối truy cập");
      sendJson(isAuthError ? 401 : 500, {
        success: false,
        error: msg || "Lỗi khi tạo tài khoản học sinh hàng loạt",
      });
    }
    return true;
  }

  // 5. Kiểm tra cấu hình thang điểm OMR (tổng điểm bắt buộc = 10)
  if (url === "/api/omr/validate-config" && method === "POST") {
    try {
      const parsed = await readJsonBody();
      const result = await validateOmrConfig(parsed.config || {});
      sendJson(result.ok ? 200 : 400, {
        success: result.ok,
        ...result,
      });
    } catch (err: any) {
      sendJson(500, { success: false, error: err?.message || "Lỗi kiểm tra cấu hình OMR" });
    }
    return true;
  }

  // 6. Sinh file PDF phiếu trắc nghiệm 2 mặt
  if (url === "/api/omr/generate-pdf" && method === "POST") {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        sendJson(401, { success: false, error: "Thiếu token xác thực." });
        return true;
      }
      if (hasFirebaseAdminCredentials()) {
        await verifyTeacherAuth(authHeader);
      }

      const parsed = await readJsonBody();
      const result = await generateOmrPdf(parsed.exam || {}, parsed.candidates || []);
      sendJson(200, {
        success: true,
        ...result,
      });
    } catch (err: any) {
      const msg = err?.message || "";
      const isAuthError =
        msg.includes("Authorization") ||
        msg.includes("Xác thực") ||
        msg.includes("Từ chối truy cập");
      sendJson(isAuthError ? 401 : 500, {
        success: false,
        error: msg || "Lỗi sinh phiếu PDF OMR",
      });
    }
    return true;
  }

  // 7. Xử lý ảnh chụp phiếu trắc nghiệm bằng OpenCV OMR Engine
  if (url === "/api/omr/process-scan" && method === "POST") {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        sendJson(401, { success: false, error: "Thiếu token xác thực." });
        return true;
      }
      let verifiedUid: string | undefined;
      if (hasFirebaseAdminCredentials()) {
        const verified = await verifyTeacherAuth(authHeader);
        verifiedUid = verified.uid;
      }

      const parsed = await readJsonBody();
      if (!parsed.examId || !parsed.imageBase64) {
        sendJson(400, { success: false, error: "Thiếu examId hoặc imageBase64." });
        return true;
      }

      const result = await processOmrScan({
        examId: String(parsed.examId),
        imageBase64: String(parsed.imageBase64),
        config: parsed.config,
        answerKeys: parsed.answerKeys,
        scanId: parsed.scanId,
        uploadedBy: verifiedUid || parsed.uploadedBy,
        persistIfAdmin: Boolean(parsed.persistIfAdmin),
      });
      sendJson(result.ok ? 200 : 422, {
        success: result.ok,
        ...result,
      });
    } catch (err: any) {
      const msg = err?.message || "";
      const isAuthError =
        msg.includes("Authorization") ||
        msg.includes("Xác thực") ||
        msg.includes("Từ chối truy cập");
      sendJson(isAuthError ? 401 : 500, {
        success: false,
        error: msg || "Lỗi xử lý ảnh phiếu OMR",
      });
    }
    return true;
  }

  return false;
}
