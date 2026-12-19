import React from "react";

interface QuestionNavProps {
  total: number;
  currentIndex: number;
  answers: Record<string, any>;
  questionIds: string[];
  flaggedIndices: Set<number>;
  onSelect: (index: number) => void;
  onToggleFlag?: (index: number) => void;
  hideHeader?: boolean;
}

export const QuestionNav: React.FC<QuestionNavProps> = ({
  total,
  currentIndex,
  answers,
  questionIds,
  flaggedIndices,
  onSelect,
  onToggleFlag,
  hideHeader = false,
}) => {
  const answeredCount = questionIds.filter((id) => {
    const val = answers[id];
    if (val === undefined || val === null || val === "") return false;
    if (Array.isArray(val) && val.length === 0) return false;
    if (typeof val === "object" && !Array.isArray(val)) {
      return Object.values(val).some((v) => v !== null && v !== undefined);
    }
    return true;
  }).length;

  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex flex-col gap-gutter-md">
      {!hideHeader && (
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
          <h2 className="font-headline text-headline-sm text-light-on-surface">Danh sách câu hỏi</h2>
          <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
            {answeredCount}/{total}
          </span>
        </div>
      )}

      {/* Grid 5 columns */}
      <div className="grid grid-cols-5 gap-gutter-xs max-h-[380px] overflow-y-auto">
        {Array.from({ length: total }).map((_, idx) => {
          const qId = questionIds[idx];
          const val = answers[qId];
          const hasAnswer =
            val !== undefined &&
            val !== null &&
            val !== "" &&
            (!Array.isArray(val) || val.length > 0) &&
            (typeof val !== "object" ||
              Array.isArray(val) ||
              Object.values(val).some((v) => v !== null && v !== undefined));

          const isCurrent = currentIndex === idx;
          const isFlagged = flaggedIndices.has(idx);

          let btnClass =
            "bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-low";

          if (isCurrent) {
            btnClass = "bg-action-add text-on-action-add border-action-add";
          } else if (isFlagged) {
            btnClass =
              "bg-action-add-container text-on-action-add-container border-action-add";
          } else if (hasAnswer) {
            btnClass = "bg-light-success text-light-on-success border-light-success";
          }

          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelect(idx)}
              className={`h-9 font-label text-label-md tabular-nums rounded-none border transition-colors duration-state-change cursor-pointer ${btnClass}`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      {/* 4-State Legend */}
      <div className="grid grid-cols-2 gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant">
        <div className="flex items-center gap-gutter-xs">
          <span className="w-3 h-3 bg-light-success inline-block rounded-none" />
          <span className="font-body text-body-sm text-light-on-surface-variant">Đã chọn</span>
        </div>
        <div className="flex items-center gap-gutter-xs">
          <span className="w-3 h-3 bg-light-surface-container-lowest border border-light-outline inline-block rounded-none" />
          <span className="font-body text-body-sm text-light-on-surface-variant">Chưa chọn</span>
        </div>
        <div className="flex items-center gap-gutter-xs">
          <span className="w-3 h-3 bg-action-add-container inline-block rounded-none" />
          <span className="font-body text-body-sm text-light-on-surface-variant">Xem lại</span>
        </div>
        <div className="flex items-center gap-gutter-xs">
          <span className="w-3 h-3 bg-action-add inline-block rounded-none" />
          <span className="font-body text-body-sm text-light-on-surface-variant">Đang xem</span>
        </div>
      </div>

      {onToggleFlag && (
        <button
          type="button"
          onClick={() => onToggleFlag(currentIndex)}
          className={`w-full py-gutter-sm border font-label text-label-md rounded-none transition-colors duration-state-change cursor-pointer ${
            flaggedIndices.has(currentIndex)
              ? "bg-light-warning-container text-light-on-warning-container border-light-warning"
              : "bg-light-surface text-light-on-surface border-light-outline-variant hover:bg-light-warning-container"
          }`}
        >
          {flaggedIndices.has(currentIndex) ? "Bỏ đánh dấu câu này" : "Đánh dấu xem lại câu này"}
        </button>
      )}
    </div>
  );
};
