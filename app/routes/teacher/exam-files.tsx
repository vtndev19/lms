import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { FileUploader } from "../../components/FileUploader";
import { FileList } from "../../components/FileList";
import { getExamById, uploadExamFile, deleteExamFile } from "../../lib/db";
import type { Exam, ExamFile } from "../../lib/types";
import { ArrowLeft, Paperclip, AlertCircle } from "lucide-react";

export default function TeacherExamFilesPage() {
  const { id } = useParams<{ id: string }>();
  const [exam, setExam] = useState<Exam | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) loadExam(id);
  }, [id]);

  async function loadExam(examId: string) {
    setLoading(true);
    try {
      const e = await getExamById(examId);
      setExam(e);
    } finally {
      setLoading(false);
    }
  }

  const handleUpload = async (file: File) => {
    if (!exam || !id) return;
    try {
      await uploadExamFile(id, file);
      await loadExam(id);
    } catch (err: any) {
      alert("Lỗi upload file: " + err.message);
    }
  };

  const handleDeleteFile = async (fileToDelete: ExamFile) => {
    if (!exam || !id || !confirm(`Xác nhận xóa file "${fileToDelete.name}"?`)) return;
    try {
      await deleteExamFile(id, fileToDelete);
      await loadExam(id);
    } catch (err: any) {
      alert("Lỗi xóa file: " + err.message);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg">
          <Link
            to="/t/exams"
            className="inline-flex items-center gap-1.5 text-label-lg font-bold text-light-primary hover:underline mb-4"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            Quay lại danh sách đề
          </Link>

          <div className="flex items-center justify-between pb-gutter-md mb-gutter-md border-b border-light-outline-variant">
            <div>
              <span className="inline-block text-xs font-bold uppercase tracking-wider text-light-on-surface-variant mb-1">
                GIÁO VIÊN • TÀI LIỆU ĐÍNH KÈM
              </span>
              <h1 className="font-headline text-display-lg font-bold text-light-on-surface tracking-tight flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[24px] text-action-add">attach_file</span>
                File đính kèm: {exam?.title}
              </h1>
              <p className="text-body-sm text-light-on-surface-variant mt-1">
                Tài liệu đề bài
              </p>
            </div>
          </div>

          <div className="space-y-gutter-md">
            {/* Uploader Box */}
            <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md">
              <h3 className="font-headline text-headline-sm font-bold text-light-on-surface mb-3">
                Tải lên tài liệu mới
              </h3>
              <FileUploader onUpload={handleUpload} maxSizeMB={20} />
            </div>

            {/* Files List */}
            <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant">
                <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                  Danh sách file đã đính kèm (<span className="font-mono tabular-nums">{exam?.files?.length || 0}</span>)
                </h3>
              </div>

              <FileList
                files={exam?.files || []}
                canDelete={true}
                onDeleteFile={handleDeleteFile}
              />
            </div>
          </div>
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
