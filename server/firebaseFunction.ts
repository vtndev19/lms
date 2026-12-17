/**
 * Firebase Cloud Functions Entrypoint (Serverless)
 * Bạn có thể export hàm này trong functions/index.ts hoặc deploy trực tiếp
 * để chạy toàn bộ API quản trị và chấm điểm phi máy chủ (Serverless).
 */
import { handleApiRequest } from "./serverHandler";

export async function firebaseHttpApiHandler(req: any, res: any) {
  const handled = await handleApiRequest(req, res);
  if (!handled) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Endpoint không tồn tại" }));
  }
}
