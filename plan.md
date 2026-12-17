Analyzed SKILL.md:L1-100
Analyzed adminAuthService.ts:L1-118
Analyzing index.ts
Analyzed tsconfig.json:L1-26

Dưới đây là **Kế hoạch triển khai xử lý triệt để (Comprehensive Action Plan)** toàn bộ các vấn đề đã nêu từ đợt Code Review. Kế hoạch được phân bổ theo 5 giai đoạn tuần tự từ tầng nền tảng kiến trúc, bảo mật dữ liệu, logic nghiệp vụ, đến tối ưu hiệu năng và quy tắc bảo vệ hệ thống.

---

# KẾ HOẠCH XỬ LÝ TRIỆT ĐỂ CODEBASE & DEBUG HỆ THỐNG LMS

```mermaid
flowchart TD
    G1["Giai đoạn 1: Bảo mật Đề thi & Chấm điểm Server-side"] --> G2["Giai đoạn 2: Chuẩn hóa API Quản trị & Tạo tài khoản Admin SDK"]
    G2 --> G3["Giai đoạn 3: Fix Bug Logic Thi cử, Xáo trộn & Import Batch"]
    G3 --> G4["Giai đoạn 4: Tối ưu Truy vấn Firestore & Chống cạn Quota"]
    G4 --> G5["Giai đoạn 5: Bộ quy tắc Firestore Rules & Unit Tests Chấm điểm"]
```

---

## Giai đoạn 1: Bảo mật Đề thi & Chấm điểm Server-side (Ưu tiên Cao nhất)

> **Mục tiêu:** Chấm dứt hoàn toàn việc lộ `answerKeys` cho học sinh trước khi nộp bài; chuyển toàn bộ luồng tính điểm và ghi nhận kết quả về phía máy chủ (Server-side Grading); khắc phục lỗi lộ đáp án khi cấu hình `"afterClose"`.

### Task 1.1: Tách biệt hoàn toàn `answerKeys` khỏi giao diện làm bài của Học sinh
- **Mô tả:** Loại bỏ lệnh nạp `getAnswerKeysByExamId` trong màn hình thi của học sinh. Học sinh khi bắt đầu làm bài chỉ nhận duy nhất nội dung câu hỏi (`Question[]`), không nhận đáp án đúng, cấu hình chấm hay lời giải.
- **Files thay đổi:**
  - `app/routes/student/take-exam.tsx`
  - `app/lib/db.ts`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Khi học sinh mở trang `/s/attempts/:id`, Network Tab và React State không chứa bất kỳ dữ liệu nào từ collection `answerKeys`.
  - [x] State `answerKeys` bị gỡ bỏ hoàn toàn khỏi `take-exam.tsx`.
- **Phương thức kiểm chứng:** Mở DevTools Network Tab & React Developer Tools kiểm tra các đối tượng state của `TakeExamPage`, xác nhận không tồn tại đáp án đúng.

### Task 1.2: Triển khai Endpoint / Service Chấm điểm an toàn (Secure Grading Endpoint)
- **Mô tả:** Viết hàm xử lý nộp bài an toàn. Client chỉ gửi lên payload gồm: `{ attemptId, answers }`. Service phía server đọc `answerKeys` nội bộ, chạy thuật toán `evaluateAttempt`, ghi `score`, `maxScore`, `detail`, và `submittedAt: serverTimestamp()` vào Firestore.
- **Files thay đổi:**
  - `server/gradingService.ts` (mới tạo)
  - `vite.config.ts` (thêm endpoint `/api/submit-attempt`)
  - `app/lib/grading.ts`
  - `app/lib/db.ts` (thêm hàm `submitExamAttemptSecurely`)
  - `app/routes/student/take-exam.tsx` (gọi hàm nộp bài mới)
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Học sinh không thể tự gửi giá trị `score` lên Firestore từ client.
  - [x] Điểm số và lời giải chỉ được ghi nhận sau khi thuật toán kiểm tra đối chiếu với `answerKeys` trên server.
- **Phương thức kiểm chứng:** Giả lập gửi request sửa điểm trực tiếp từ Console trình duyệt; xác nhận Firestore từ chối hoặc bị ghi đè bởi điểm chấm thật từ hệ thống.

### Task 1.3: Sửa logic hiển thị đáp án tại trang Kết quả thi (`exam-result.tsx`)
- **Mô tả:** Khắc phục lỗi hiển thị đáp án khi đề thi cài đặt `"afterClose"`. Đảm bảo học sinh chỉ xem được đáp án đúng khi giáo viên cho phép (`afterSubmit` hoặc `afterClose` sau khi đề đã chính thức đóng).
- **Files thay đổi:**
  - `app/routes/student/exam-result.tsx`
  - `app/components/QuestionRenderer.tsx`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Với `showAnswers === "never"`: Ẩn 100% đáp án đúng và lời giải; không gọi API lấy `answerKeys`.
  - [x] Với `showAnswers === "afterClose"`: Chỉ hiển thị đáp án khi `exam.status === "closed"` hoặc thời điểm hiện tại đã vượt quá `exam.closeAt`.
  - [x] Với `showAnswers === "afterSubmit"`: Hiển thị ngay sau khi nộp bài.
- **Phương thức kiểm chứng:** Tạo 3 đề thi thử nghiệm với 3 chính sách khác nhau; đăng nhập tài khoản học sinh nộp bài và đối chiếu giao diện hiển thị.

---

## Giai đoạn 2: Chuẩn hóa API Quản trị & Tạo tài khoản Admin SDK

> **Mục tiêu:** Đưa các API quản trị (`check-service-account`, `delete-all-auth-users`, `create-student-accounts`) thành các endpoint hoạt động bền vững cả trên môi trường Development lẫn Production; khắc phục triệt để lỗi rate-limit tạo tài khoản "ma".

### Task 2.1: Chuyển đổi API Quản trị thoát khỏi Vite Dev Server Middleware
- **Mô tả:** Chuyển các logic từ `adminAuthApiPlugin()` trong `vite.config.ts` sang Resource Routes chuẩn của React Router Framework hoặc Express/Node server handler độc lập, hỗ trợ cả `npm run dev` lẫn `npm run start` (production).
- **Files thay đổi:**
  - `server/serverHandler.ts` (mới tạo, hợp nhất xử lý API cho Dev, Prod và Firebase Cloud Functions)
  - `server/prodServer.mjs` (mới tạo, chạy server production hỗ trợ API + static SPA)
  - `server/firebaseFunction.ts` (mới tạo, entrypoint serverless cho Firebase Cloud Functions)
  - `vite.config.ts` (sử dụng `handleApiRequest` dùng chung)
  - `server/adminAuthService.ts`
  - `package.json` (cập nhật script `npm run start`)
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Lệnh `npm run build` và `npm run start` chạy trên production không còn bị lỗi `404 Not Found` khi gọi các API admin.
  - [x] Bổ sung Auth Guard: Yêu cầu Header `Authorization: Bearer <token>`, giải mã qua `admin.auth().verifyIdToken()` và chỉ cho phép người dùng có `role === "teacher"` thực thi.
- **Phương thức kiểm chứng:** Dùng Postman/curl gửi request không có token -> nhận mã lỗi `401 Unauthorized`; gửi với token Giáo viên -> thực thi thành công.

### Task 2.2: Tái cấu trúc cơ chế tạo tài khoản học sinh hàng loạt bằng Firebase Admin SDK
- **Mô tả:** Thay thế hàm `createAuthStudentAccount` ở client (vốn dùng instance phụ dễ bị rate-limit) bằng API phía server sử dụng `admin.auth().importUsers` hoặc `admin.auth().createUser`.
- **Files thay đổi:**
  - `server/adminAuthService.ts` (`createStudentAccountsBatch`)
  - `app/lib/db.ts` (`importStudentsFromCsvOrExcel` gọi API Admin SDK kèm fallback)
  - `app/routes/teacher/students.tsx`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Import danh sách 50–100 học sinh từ file Excel/CSV diễn ra trong vài giây mà không bị lỗi `auth/too-many-requests`.
  - [x] 100% học sinh được tạo thành công cả trong Firebase Authentication lẫn Firestore `users`.
  - [x] Học sinh đăng nhập ngay lập tức bằng mã học sinh và ngày sinh mà không gặp lỗi "Tài khoản không tồn tại".
- **Phương thức kiểm chứng:** Nhập thử file Excel mẫu gồm 30 học sinh; lấy thông tin 1 học sinh bất kỳ đăng nhập thử nghiệm thành công.

---

## Giai đoạn 3: Fix Bug Logic Thi cử, Xáo trộn & Import Batch

> **Mục tiêu:** Xử lý triệt để lỗi giao diện xáo trộn phương án, phân mẻ batch write chống crash Firestore và đồng bộ thời gian đếm ngược chính xác.

### Task 3.1: Sửa lỗi xáo trộn phương án (`shuffleOptions`) làm đảo lộn ký tự A, B, C, D
- **Mô tả:** Đảm bảo khi bật xáo trộn phương án, các chữ cái nhãn hiển thị bên trái luôn cố định theo thứ tự bảng chữ cái: `A.`, `B.`, `C.`, `D.`. Chỉ xáo trộn nội dung text và map chính xác id phương án đã chọn.
- **Files thay đổi:**
  - `app/routes/student/take-exam.tsx`
  - `app/routes/student/exam-result.tsx`
  - `app/components/QuestionRenderer.tsx`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Khi làm bài có bật `shuffleOptions`, các phương án luôn hiển thị thứ tự chuẩn A, B, C, D từ trên xuống dưới.
  - [x] Học sinh tick chọn phương án nào thì hệ thống lưu đúng `id` của phương án đó, kết quả chấm điểm khớp 100%.
- **Phương thức kiểm chứng:** Tạo câu hỏi trắc nghiệm 1 đáp án, bật `shuffleOptions`, làm bài và kiểm tra kết quả chấm điểm.

### Task 3.2: Phân mẻ (Chunking) Firestore Batch Write cho `batchImportQuestions`
- **Mô tả:** Chia danh sách câu hỏi import thành các mẻ tối đa 150 câu hỏi (tương ứng 300 thao tác ghi vào `questions` và `answerKeys`) để không bao giờ vượt qua ngưỡng giới hạn 500 operations của Firestore.
- **Files thay đổi:**
  - `app/lib/db.ts` (hàm `batchImportQuestions`)
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Import file Excel có từ 300 đến 500 câu hỏi diễn ra tuần tự trơn tru, không bị ném ngoại lệ `InvalidArgumentError`.
  - [x] Có cập nhật số câu và tổng điểm chính xác trên document `exams/:id`.
- **Phương thức kiểm chứng:** Chuẩn bị file import kiểm thử 300 câu hỏi; thực hiện import và kiểm tra số lượng câu trong CSDL.

### Task 3.3: Nâng cấp Timer & Chống gian lận đồng hồ máy tính
- **Mô tả:** 
  - Thay thế native `alert()` khi hết giờ bằng Modal thông báo tự động nộp bài (tránh treo thread JavaScript).
  - Khi học sinh tải lại trang (`loadData`), nếu `now > deadline`, tự động kích hoạt nộp bài ngay lập tức, không cho phép tiếp tục thao tác.
- **Files thay đổi:**
  - `app/components/Timer.tsx`
  - `app/routes/student/take-exam.tsx`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Khi hết giờ, hệ thống hiển thị modal đếm ngược 3 giây và tự động nộp bài mượt mà.
  - [x] Nếu học sinh đóng tab và mở lại sau khi đã quá hạn `deadline`, bài thi tự động chuyển sang trang kết quả hoặc nộp ngay.
- **Phương thức kiểm chứng:** Chỉnh thời lượng đề thi 1 phút, kiểm tra hành vi khi hết giờ và khi tải lại trang sau khi hết giờ.

---

## Giai đoạn 4: Tối ưu Truy vấn Firestore & Chống cạn Quota

> **Mục tiêu:** Loại bỏ các truy vấn quét cạn toàn bộ CSDL (Full Collection Scan), giảm thiểu tối đa chi phí đọc Firestore và tăng tốc độ tải trang.

### Task 4.1: Xóa bỏ quét cạn users trong `getClasses()`
- **Mô tả:** Loại bỏ đoạn code `getDocs(query(collection(db, "users"), where("role", "==", "student")))` trong hàm `getClasses()`. Sử dụng trực tiếp trường `studentCount` đã được cập nhật nguyên tử bằng `increment(1)` / `increment(-1)` mỗi khi học sinh vào/ra lớp.
- **Files thay đổi:**
  - `app/lib/db.ts` (hàm `getClasses`)
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Hàm `getClasses()` chỉ đọc đúng danh sách document trong collection `classes`, không đọc thêm collection `users`.
  - [x] Sĩ số học sinh vẫn hiển thị chuẩn xác trên từng card lớp học.
- **Phương thức kiểm chứng:** Kiểm tra số lượng Firestore Read Request trong tab Network/Firebase Dashboard khi mở trang Dashboard giáo viên.

### Task 4.2: Tối ưu hoá `getAttemptsByExamId()` và `searchRegisteredStudents()`
- **Mô tả:**
  - Xóa bỏ đoạn code fallback quét toàn bộ collection `attempts` khi một đề thi chưa có lượt nộp bài nào.
  - Thêm giới hạn `limit(20)` và debounce (300ms) cho chức năng tìm kiếm học sinh trong `searchRegisteredStudents()`.
- **Files thay đổi:**
  - `app/lib/db.ts`
  - `app/routes/teacher/classes.tsx`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [x] Đề thi mới tạo (0 lượt nộp) không gây ra bất kỳ thao tác đọc dư thừa nào trên toàn bộ bảng `attempts`.
  - [x] Tìm kiếm học sinh chỉ gửi truy vấn sau khi ngừng gõ 300ms và chỉ trả về tối đa 20 kết quả phù hợp nhất.
- **Phương thức kiểm chứng:** Test gõ tìm kiếm trên giao diện phân nhóm học sinh và quan sát số lượng read requests.

---

## Giai đoạn 5: Bộ quy tắc Firestore Security Rules & Unit Tests Chấm điểm

> **Mục tiêu:** Thiết lập "lá chắn" an ninh cuối cùng ở tầng CSDL để ngăn chặn triệt để mọi hành vi bypass client, và viết bộ test tự động kiểm thử logic tính điểm 4 dạng câu hỏi.

### Task 5.1: Xây dựng file cấu hình `firestore.rules` và `storage.rules`
- **Mô tả:** Viết file quy tắc bảo mật chuẩn đưa vào repository:
  - Subcollection `exams/{examId}/answerKeys`: Chỉ tài khoản Giáo viên (`role == 'teacher'`) mới có quyền `read` và `write`. Học sinh bị **CHẶN HOÀN TOÀN** ở tầng CSDL Firestore.
  - Collection `attempts`: Học sinh chỉ được phép đọc/ghi lượt làm bài của chính mình (`request.auth.uid == resource.data.studentId`).
  - Collection `classes`: Chỉ giáo viên phụ trách mới có quyền chỉnh sửa/xóa lớp.
- **Files tạo mới:**
  - `firestore.rules`
  - `storage.rules`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [ ] File `firestore.rules` được tạo tại thư mục gốc dự án.
  - [ ] Dùng Firebase Rules Simulator kiểm tra: Tài khoản học sinh đọc thử `answerKeys` -> kết quả `PERMISSION_DENIED`.
- **Phương thức kiểm chứng:** Chạy thử nghiệm truy vấn trực tiếp từ console với quyền student tới collection `answerKeys`.

### Task 5.2: Viết Unit Test Suite cho bộ máy chấm điểm (`grading.test.ts`)
- **Mô tả:** Viết test tự động kiểm thử toàn diện 4 dạng câu hỏi trắc nghiệm:
  1. Trắc nghiệm 1 đáp án (đúng nhận trọn điểm, sai nhận 0).
  2. Chọn nhiều đáp án (chia đều điểm ý đúng, trừ điểm khi chọn sai, không âm điểm).
  3. Đúng / Sai 4 ý (chia đều 0.25 điểm mỗi ý đúng).
  4. Trả lời ngắn (so sánh chuỗi chính xác & so sánh số học kèm sai số tolerance).
- **Files tạo mới:**
  - `app/lib/grading.test.ts`
- **Tiêu chí nghiệm thu (Acceptance Criteria):**
  - [ ] Toàn bộ các ca kiểm thử biên (null, undefined, mảng rỗng, sai số float) đều vượt qua 100%.
- **Phương thức kiểm chứng:** Chạy kiểm thử tự động và kiểm tra kết quả pass.

---

## Bảng Phân Công & Trình Tự Triển Khai (Execution Matrix)

| Giai đoạn | Nhiệm vụ chính | Mức độ ưu tiên | Rủi ro tiềm ẩn | Biện pháp giảm thiểu |
| :--- | :--- | :---: | :--- | :--- |
| **P1** | Bảo mật đề thi & Chấm điểm Server | 🔴 **Critical** | Học sinh không thể nộp bài nếu API chấm lỗi | Giữ cơ chế lưu nháp `answers` liên tục trên Firestore |
| **P2** | Chuẩn hóa Admin API & Service Account | 🔴 **Critical** | Thiếu file `serviceAccountKey.json` | Cung cấp thông báo hướng dẫn tải file Private Key rõ ràng |
| **P3** | Fix lỗi xáo trộn A-B-C-D & Batch write | 🟡 **Important** | Lệch map đáp án của học sinh | Viết hàm map index 2 chiều giữa id gốc và label hiển thị |
| **P4** | Tối ưu hóa truy vấn Firestore | 🟡 **Important** | Sai lệch sĩ số lớp nếu không đồng bộ | Dùng hàm đếm một lần khi cần đối soát lại |
| **P5** | Firestore Security Rules & Unit Tests | 🟢 **Standard** | Rules chặn nhầm các tính năng hợp lệ | Test kỹ trên Firebase Local Emulator Suite trước khi deploy |

---

Bạn có đồng ý với lộ trình 5 giai đoạn trên không? Nếu bạn đồng ý, chúng ta sẽ bắt đầu ngay từ **Giai đoạn 1: Triển khai luồng Chấm điểm an toàn & Tách biệt hoàn toàn Đáp án khỏi Client**!