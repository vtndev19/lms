import admin from "firebase-admin";
import fs from "fs";
import path from "path";

async function main() {
  console.log("=================================================================");
  console.log("KỊCH BẢN XÓA TOÀN BỘ NGƯỜI DÙNG TRONG FIREBASE AUTHENTICATION");
  console.log("=================================================================\n");

  const candidatePaths = [
    path.resolve(process.cwd(), "serviceAccountKey.json"),
    path.resolve(process.cwd(), "..", "serviceAccountKey.json"),
    path.resolve(process.cwd(), "service-account.json"),
    path.resolve(process.cwd(), "..", "service-account.json"),
  ];

  let serviceAccount = null;
  let foundPath = "";

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        serviceAccount = JSON.parse(fs.readFileSync(p, "utf-8"));
        foundPath = p;
        break;
      } catch (e) {}
    }
  }

  if (!serviceAccount) {
    console.error(" LỖI: Không tìm thấy tệp serviceAccountKey.json!");
    console.error("Vui lòng tải tệp Private Key từ:");
    console.error("  Firebase Console -> Project Settings -> Service Accounts -> Generate new private key");
    console.error("Và đặt vào thư mục dự án: " + path.resolve(process.cwd(), "serviceAccountKey.json"));
    process.exit(1);
  }

  console.log(` Đã tải Service Account từ: ${foundPath}`);
  console.log(` Dự án: ${serviceAccount.project_id}\n`);

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });

  const auth = admin.auth();
  let totalDeleted = 0;
  let totalFailed = 0;
  let nextPageToken = undefined;

  console.log(">> Đang quét và xóa toàn bộ người dùng trong Firebase Authentication...");

  do {
    const listUsersResult = await auth.listUsers(1000, nextPageToken);
    const uids = listUsersResult.users.map((u) => u.uid);

    if (uids.length > 0) {
      console.log(`>> Đang xóa mẻ ${uids.length} người dùng...`);
      const deleteResult = await auth.deleteUsers(uids);
      totalDeleted += deleteResult.successCount;
      totalFailed += deleteResult.failureCount;
      console.log(`   Đã xóa thành công ${deleteResult.successCount} người dùng.`);
      if (deleteResult.failureCount > 0) {
        console.error(`   Xóa thất bại ${deleteResult.failureCount} người dùng.`);
      }
    }

    nextPageToken = listUsersResult.pageToken;
  } while (nextPageToken);

  console.log("\n=================================================================");
  console.log(`HOÀN TẤT! Đã xóa sạch ${totalDeleted} người dùng khỏi Firebase Authentication.`);
  if (totalFailed > 0) {
    console.log(`Số tài khoản xóa lỗi: ${totalFailed}`);
  }
  console.log("=================================================================");
}

main().catch(console.error);
