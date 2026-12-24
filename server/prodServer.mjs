import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "./serverHandler.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.resolve(__dirname, "..", "build", "client");
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

const server = http.createServer(async (req, res) => {
  try {
    // Cho phép Google OAuth popup giao tiếp với cửa sổ chính trên môi trường production
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

    // 0. Reverse proxy /__/auth/* & /__/firebase/* để hỗ trợ signInWithRedirect cùng origin trên custom domain
    const rawUrl = req.url || "/";
    if (rawUrl.startsWith("/__/auth/") || rawUrl.startsWith("/__/firebase/")) {
      const targetUrl = `https://vj-lms.firebaseapp.com${rawUrl}`;
      const upstream = await fetch(targetUrl, {
        method: req.method || "GET",
        redirect: "manual",
      });
      res.statusCode = upstream.status;
      upstream.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (lower !== "transfer-encoding" && lower !== "content-encoding") {
          res.setHeader(key, value);
        }
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.end(buf);
      return;
    }

    // 1. Kiểm tra và phục vụ các route API nếu có
    const handled = await handleApiRequest(req, res);
    if (handled) return;

    // 2. Phục vụ tài nguyên tĩnh (SPA Mode)
    let reqPath = req.url?.split("?")[0] || "/";
    let filePath = path.join(CLIENT_DIR, reqPath);

    // Chuẩn hóa bảo mật tránh directory traversal
    if (!filePath.startsWith(CLIENT_DIR)) {
      res.statusCode = 403;
      res.end("Forbidden");
      return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.statusCode = 200;
      res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // 3. Fallback về index.html cho các tuyến đường client-side SPA
    const indexPath = path.join(CLIENT_DIR, "index.html");
    if (fs.existsSync(indexPath)) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      fs.createReadStream(indexPath).pipe(res);
      return;
    }

    res.statusCode = 404;
    res.end("Not Found");
  } catch (err) {
    console.error("Server error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Internal Server Error" }));
  }
});

server.listen(PORT, () => {
  console.log(`LMS Server is running on http://localhost:${PORT}`);
});
