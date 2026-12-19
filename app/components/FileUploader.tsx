import React, { useState } from "react";
import { formatFileSize } from "../lib/utils";

interface FileUploaderProps {
  onUpload: (file: File) => Promise<void>;
  maxSizeMB?: number;
}

export const FileUploader: React.FC<FileUploaderProps> = ({ onUpload, maxSizeMB = 20 }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const allowedExtensions = [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".png", ".jpg", ".jpeg"];

  const validateAndUpload = async (file: File) => {
    setError(null);
    setSuccess(null);

    const maxSizeBytes = maxSizeMB * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      setError(`Dung lượng file (${formatFileSize(file.size)}) vượt quá ${maxSizeMB} MB`);
      return;
    }

    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      setError(`Định dạng không hỗ trợ: PDF, Word, Excel, PNG, JPG`);
      return;
    }

    setUploading(true);
    try {
      await onUpload(file);
      setSuccess(`Tải lên thành công: ${file.name}`);
    } catch (err: any) {
      setError("Lỗi tải lên: " + (err.message || "Không xác định"));
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      validateAndUpload(files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      validateAndUpload(files[0]);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-sm">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border border-dashed p-gutter-lg flex flex-col items-center justify-center text-center cursor-pointer rounded-none transition-colors duration-state-change ${
          isDragging
            ? "border-action-add bg-action-add-container"
            : "border-light-outline bg-light-surface hover:bg-light-surface-container-low"
        } ${uploading ? "opacity-50 pointer-events-none" : ""}`}
      >
        <input
          type="file"
          accept={allowedExtensions.join(",")}
          onChange={handleChange}
          disabled={uploading}
          className="hidden"
        />
        <span className="material-symbols-outlined text-headline-lg text-light-primary mb-gutter-xs" aria-hidden="true">
          upload_file
        </span>
        <span className="font-label text-label-lg text-light-on-surface">
          {uploading ? "Đang tải lên..." : "Chọn file hoặc kéo thả tài liệu"}
        </span>
        <span className="font-body text-body-sm text-light-on-surface-variant">
          PDF, Word, Excel, Ảnh (Tối đa {maxSizeMB} MB)
        </span>
      </label>

      {error && (
        <div className="p-gutter-sm bg-light-error-container text-light-on-error-container font-body text-body-sm flex items-center gap-gutter-xs rounded-none">
          <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
            error
          </span>
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-gutter-sm bg-light-success-container text-light-on-success-container font-body text-body-sm flex items-center gap-gutter-xs rounded-none">
          <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
            check_circle
          </span>
          <span>{success}</span>
        </div>
      )}
    </div>
  );
};
