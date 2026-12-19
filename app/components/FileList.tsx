import React, { useState } from "react";
import type { ExamFile } from "../lib/types";
import { formatFileSize, formatDate } from "../lib/utils";

interface FileListProps {
  files: ExamFile[];
  canDelete?: boolean;
  onDeleteFile?: (file: ExamFile) => void;
}

export const FileList: React.FC<FileListProps> = ({ files, canDelete = false, onDeleteFile }) => {
  const [previewFile, setPreviewFile] = useState<ExamFile | null>(null);

  if (!files || files.length === 0) {
    return (
      <div className="p-gutter-lg text-center bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant rounded-none">
        Chưa có file đính kèm nào
      </div>
    );
  }

  const getFileIconName = (contentType: string, name: string) => {
    if (contentType.includes("pdf") || name.endsWith(".pdf")) return "picture_as_pdf";
    if (contentType.includes("image") || /\.(png|jpg|jpeg|webp)$/i.test(name)) return "image";
    if (contentType.includes("spreadsheet") || /\.(xlsx|xls)$/i.test(name)) return "table_chart";
    return "description";
  };

  const isPreviewable = (f: ExamFile) => {
    return (
      f.contentType.includes("pdf") ||
      f.contentType.includes("image") ||
      /\.(pdf|png|jpg|jpeg|webp)$/i.test(f.name)
    );
  };

  return (
    <>
      <div className="divide-y divide-light-outline-variant border border-light-outline-variant bg-light-surface-container-lowest rounded-none">
        {files.map((file, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between p-gutter-md hover:bg-light-surface-container-low transition-colors duration-state-change"
          >
            <div className="flex items-center gap-gutter-sm min-w-0 pr-gutter-md">
              <div className="w-9 h-9 bg-light-surface-container-low flex items-center justify-center shrink-0 rounded-none">
                <span className="material-symbols-outlined text-headline-sm text-light-primary" aria-hidden="true">
                  {getFileIconName(file.contentType, file.name)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="font-label text-label-lg text-light-on-surface truncate block">
                  {file.name}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {formatFileSize(file.size)} • {formatDate(file.uploadedAt)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-gutter-xs shrink-0">
              {isPreviewable(file) && (
                <button
                  type="button"
                  onClick={() => setPreviewFile(file)}
                  className="w-8 h-8 border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-primary flex items-center justify-center rounded-none cursor-pointer"
                  title="Xem trực tiếp"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    visibility
                  </span>
                </button>
              )}

              {file.downloadUrl && (
                <a
                  href={file.downloadUrl}
                  download={file.name}
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-success flex items-center justify-center rounded-none"
                  title="Tải về"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    download
                  </span>
                </a>
              )}

              {canDelete && onDeleteFile && (
                <button
                  type="button"
                  onClick={() => onDeleteFile(file)}
                  className="w-8 h-8 border border-light-outline-variant bg-light-surface-container-lowest text-light-error hover:bg-light-error-container flex items-center justify-center rounded-none cursor-pointer"
                  title="Xóa"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    delete
                  </span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {previewFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-slate-900/40">
          <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden rounded-none">
            <div className="flex items-center justify-between px-gutter-md py-gutter-sm border-b border-light-outline-variant bg-light-surface">
              <span className="font-label text-label-lg text-light-on-surface truncate pr-4">
                {previewFile.name}
              </span>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="w-8 h-8 hover:bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center rounded-none cursor-pointer"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="flex-1 p-gutter-sm bg-light-surface overflow-auto flex items-center justify-center">
              {previewFile.contentType.includes("image") ||
              /\.(png|jpg|jpeg|webp)$/i.test(previewFile.name) ? (
                <img
                  src={previewFile.downloadUrl || previewFile.path}
                  alt={previewFile.name}
                  loading="lazy"
                  decoding="async"
                  className="max-h-full max-w-full object-contain border border-light-outline-variant"
                />
              ) : (
                <iframe
                  src={previewFile.downloadUrl || previewFile.path}
                  title={previewFile.name}
                  className="w-full h-full border border-light-outline-variant bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
