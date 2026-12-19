import React, { useState } from "react";
import { parseQuestionsJson, type ParseResult } from "../lib/parseJson";
import { parseQuestionsExcel } from "../lib/parseExcel";
import { downloadQuestionTemplateExcel } from "../lib/exportExcel";
import type { QuestionImportItem } from "../lib/types";
import { QuestionRenderer } from "./QuestionRenderer";

interface ImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (questions: QuestionImportItem[], mode: "append" | "replace") => Promise<void>;
  currentQuestionCount: number;
}

export const ImportDialog: React.FC<ImportDialogProps> = ({
  isOpen,
  onClose,
  onImport,
  currentQuestionCount,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fileName, setFileName] = useState<string>("");
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [importMode, setImportMode] = useState<"append" | "replace">("append");
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleDownloadExcelTemplate = async () => {
    const sampleData = [
      {
        Loai: "single",
        CauHoi: "Ngôn ngữ nào sau đây là ngôn ngữ biên dịch?",
        A: "Python",
        B: "C++",
        C: "HTML",
        D: "SQL",
        E: "",
        F: "",
        DapAn: "B",
        Diem: 1,
        GiaiThich: "C++ được biên dịch trước khi chạy.",
        Anh: "",
      },
      {
        Loai: "multiple",
        CauHoi: "Chọn các kiểu dữ liệu số nguyên trong C++:",
        A: "int",
        B: "float",
        C: "long long",
        D: "double",
        E: "",
        F: "",
        DapAn: "A,C",
        Diem: 1,
        GiaiThich: "int và long long là số nguyên.",
        Anh: "",
      },
      {
        Loai: "truefalse",
        CauHoi: "Xét đoạn chương trình tính diện tích $S = \\pi r^2$. Đúng hay sai?",
        A: "Bán kính r phải dương",
        B: "Số pi xấp xỉ 3.14",
        C: "Diện tích S có thể âm",
        D: "r=1 thì S xấp xỉ 3.14",
        E: "",
        F: "",
        DapAn: "D,D,S,D",
        Diem: 2,
        GiaiThich: "S không thể âm.",
        Anh: "",
      },
      {
        Loai: "short",
        CauHoi: "Kết quả của biểu thức 7 / 2 trong C++ là?",
        A: "",
        B: "",
        C: "",
        D: "",
        E: "",
        F: "",
        DapAn: "3;3.0",
        Diem: 1,
        GiaiThich: "Phép chia nguyên cho kết quả 3.",
        Anh: "",
      },
    ];

    await downloadQuestionTemplateExcel(sampleData);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const extension = file.name.split(".").pop()?.toLowerCase();

    if (extension === "json") {
      const text = await file.text();
      const res = parseQuestionsJson(text);
      setParseResult(res);
      setStep(2);
    } else if (extension === "xlsx" || extension === "xls") {
      const buffer = await file.arrayBuffer();
      const res = await parseQuestionsExcel(buffer);
      setParseResult(res);
      setStep(2);
    } else {
      alert("Chỉ hỗ trợ file .json hoặc .xlsx / .xls");
    }
  };

  const handleConfirmImport = async () => {
    if (!parseResult || !parseResult.valid || parseResult.questions.length === 0) return;

    setSubmitting(true);
    try {
      await onImport(parseResult.questions, importMode);
      onClose();
      setStep(1);
      setParseResult(null);
      setFileName("");
    } catch (err: any) {
      alert("Lỗi khi import: " + (err.message || "Không xác định"));
    } finally {
      setSubmitting(false);
    }
  };

  const totalPoints =
    parseResult?.questions.reduce((acc, q) => acc + (q.points || 1), 0) || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-slate-900/40">
      <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden rounded-none">
        <div className="flex items-center justify-between px-gutter-lg py-gutter-md border-b border-light-outline-variant bg-light-surface">
          <div className="flex items-center gap-gutter-sm">
            <div className="w-9 h-9 bg-light-primary text-light-on-primary flex items-center justify-center rounded-none">
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                upload_file
              </span>
            </div>
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Import câu hỏi từ file
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Bước {step}/3: {step === 1 ? "Chọn file" : step === 2 ? "Kiểm tra & Xem trước" : "Xác nhận lưu"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 hover:bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center rounded-none cursor-pointer"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="p-gutter-lg overflow-y-auto flex-1">
          {step === 1 && (
            <div className="flex flex-col gap-gutter-md">
              <label className="border border-dashed border-light-outline bg-light-surface hover:bg-light-surface-container-low p-gutter-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors duration-state-change rounded-none">
                <input
                  type="file"
                  accept=".json,.xlsx,.xls"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <span className="material-symbols-outlined text-headline-lg text-action-add mb-gutter-xs" aria-hidden="true">
                  upload_file
                </span>
                <span className="font-label text-label-lg text-light-on-surface mb-gutter-xs">
                  Chọn hoặc kéo thả file câu hỏi
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Hỗ trợ .json, .xlsx, .xls
                </span>
              </label>

              <div className="bg-light-surface border border-light-outline-variant p-gutter-md rounded-none flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-light-on-surface">
                  File mẫu
                </span>
                <div className="flex flex-wrap gap-gutter-xs">
                  <button
                    type="button"
                    onClick={handleDownloadExcelTemplate}
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs bg-light-surface-container-lowest border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-md text-light-on-surface rounded-none cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      download
                    </span>
                    <span>Mẫu Excel (.xlsx)</span>
                  </button>
                  <a
                    href="/templates/mau_cauhoi.json"
                    download="mau_cauhoi.json"
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs bg-light-surface-container-lowest border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-md text-light-on-surface rounded-none"
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      download
                    </span>
                    <span>Mẫu JSON (.json)</span>
                  </a>
                </div>
              </div>
            </div>
          )}

          {step === 2 && parseResult && (
            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between pb-gutter-sm border-b border-light-outline-variant">
                <span className="font-label text-label-md text-light-on-surface">{fileName}</span>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-gutter-xs font-label text-label-md text-action-add hover:underline cursor-pointer"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    refresh
                  </span>
                  <span>Chọn file khác</span>
                </button>
              </div>

              {!parseResult.valid ? (
                <div className="p-gutter-md bg-light-error-container text-light-on-error-container rounded-none">
                  <div className="flex items-center gap-gutter-xs mb-gutter-xs font-label text-label-lg">
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      error
                    </span>
                    <span>Phát hiện {parseResult.errors.length} lỗi</span>
                  </div>
                  <ul className="space-y-1 font-body text-body-sm list-disc list-inside max-h-48 overflow-y-auto">
                    {parseResult.errors.map((err, i) => (
                      <li key={i}>{err.message}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  <div className="p-gutter-md bg-light-success-container text-light-on-success-container flex items-center gap-gutter-sm rounded-none">
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      check_circle
                    </span>
                    <span className="font-label text-label-md tabular-nums">
                      Hợp lệ: {parseResult.questions.length} câu hỏi • Tổng {totalPoints} điểm
                    </span>
                  </div>

                  <div className="flex flex-col gap-gutter-sm max-h-80 overflow-y-auto">
                    {parseResult.questions.map((q, idx) => (
                      <QuestionRenderer
                        key={idx}
                        index={idx}
                        mode="preview"
                        question={{
                          id: `preview-${idx}`,
                          order: idx + 1,
                          type: q.type,
                          text: q.text,
                          imageUrl: q.imageUrl,
                          points: q.points || 1,
                          options: (q.options || []).map((t, oIdx) => ({
                            id: ["a", "b", "c", "d", "e", "f"][oIdx] || `opt_${oIdx}`,
                            text: t,
                          })),
                        }}
                        correctAnswer={q.answer}
                        explanation={q.explanation}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 3 && parseResult && (
            <div className="flex flex-col gap-gutter-md">
              <div>
                <h4 className="font-headline text-headline-sm text-light-on-surface">
                  Chế độ Import
                </h4>
                <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {currentQuestionCount} câu hiện có • {parseResult.questions.length} câu mới
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label
                  onClick={() => setImportMode("append")}
                  className={`p-gutter-md border cursor-pointer rounded-none transition-colors duration-state-change ${
                    importMode === "append"
                      ? "border-light-primary bg-light-primary-container"
                      : "border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low"
                  }`}
                >
                  <div className="flex items-center gap-gutter-sm">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === "append"}
                      onChange={() => setImportMode("append")}
                      className="text-light-primary rounded-none focus:ring-0"
                    />
                    <div>
                      <span className="font-label text-label-lg text-light-on-surface block">
                        Thêm vào cuối
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Giữ câu cũ, nối thêm câu mới
                      </span>
                    </div>
                  </div>
                </label>

                <label
                  onClick={() => setImportMode("replace")}
                  className={`p-gutter-md border cursor-pointer rounded-none transition-colors duration-state-change ${
                    importMode === "replace"
                      ? "border-light-error bg-light-error-container"
                      : "border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low"
                  }`}
                >
                  <div className="flex items-center gap-gutter-sm">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === "replace"}
                      onChange={() => setImportMode("replace")}
                      className="text-light-error rounded-none focus:ring-0"
                    />
                    <div>
                      <span className="font-label text-label-lg text-light-on-surface block">
                        Ghi đè toàn bộ
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Thay thế câu hỏi cũ
                      </span>
                    </div>
                  </div>
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-gutter-xs border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface rounded-none cursor-pointer"
          >
            Hủy bỏ
          </button>

          <div className="flex items-center gap-gutter-sm">
            {step === 2 && parseResult?.valid && (
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary font-label text-label-md rounded-none cursor-pointer"
              >
                <span>Tiếp tục</span>
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            )}

            {step === 3 && (
              <>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-gutter-md py-gutter-sm border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface rounded-none cursor-pointer"
                >
                  Quay lại
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmImport}
                  className="px-gutter-lg py-gutter-sm bg-light-success text-light-on-success font-label text-label-md rounded-none disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Đang xử lý..." : "Xác nhận Import"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
