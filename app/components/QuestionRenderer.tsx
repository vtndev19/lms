import React from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import type { Question, QuestionResultDetail } from "../lib/types";

interface QuestionRendererProps {
  question: Question;
  index: number;
  mode?: "answering" | "review" | "preview";
  value?: any;
  onChange?: (val: any) => void;
  resultDetail?: QuestionResultDetail;
  correctAnswer?: any;
  explanation?: string;
  isFlagged?: boolean;
  onToggleFlag?: () => void;
}

export const FormattedMathText: React.FC<{ text: string; className?: string }> = ({
  text,
  className = "",
}) => {
  if (!text) return null;

  const parts = text.split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g);

  return (
    <span className={className}>
      {parts.map((part, i) => {
        if (part.startsWith("$$") && part.endsWith("$$")) {
          const math = part.slice(2, -2);
          try {
            const html = katex.renderToString(math, { displayMode: true, throwOnError: false });
            return (
              <span
                key={i}
                dangerouslySetInnerHTML={{ __html: html }}
                className="my-2 block overflow-x-auto"
              />
            );
          } catch {
            return (
              <code key={i} className="font-mono text-light-primary bg-light-surface-container-low px-1 py-0.5">
                {part}
              </code>
            );
          }
        } else if (part.startsWith("$") && part.endsWith("$")) {
          const math = part.slice(1, -1);
          try {
            const html = katex.renderToString(math, { displayMode: false, throwOnError: false });
            return <span key={i} dangerouslySetInnerHTML={{ __html: html }} />;
          } catch {
            return (
              <code key={i} className="font-mono text-light-primary bg-light-surface-container-low px-1 py-0.5">
                {part}
              </code>
            );
          }
        }
        return <span key={i}>{part}</span>;
      })}
    </span>
  );
};

export const QuestionRenderer: React.FC<QuestionRendererProps> = ({
  question,
  index,
  mode = "answering",
  value,
  onChange,
  resultDetail,
  correctAnswer,
  explanation,
  isFlagged,
  onToggleFlag,
}) => {
  const isAnswering = mode === "answering";
  const isReview = mode === "review";

  const handleSingleSelect = (optionId: string) => {
    if (!isAnswering || !onChange) return;
    onChange(optionId);
  };

  const handleMultipleSelect = (optionId: string) => {
    if (!isAnswering || !onChange) return;
    const current: string[] = Array.isArray(value) ? [...value] : [];
    const exists = current.includes(optionId);
    const updated = exists ? current.filter((id) => id !== optionId) : [...current, optionId];
    onChange(updated);
  };

  const handleTrueFalseToggle = (letter: string, boolVal: boolean) => {
    if (!isAnswering || !onChange) return;
    const current = { ...(value || {}) };
    current[letter] = boolVal;
    onChange(current);
  };

  const handleShortChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAnswering || !onChange) return;
    onChange(e.target.value);
  };

  return (
    <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg flex flex-col gap-gutter-lg">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span className="px-gutter-md py-gutter-xs bg-light-primary text-light-on-primary font-label text-label-lg rounded-none tabular-nums">
            Câu {index + 1}
          </span>
          <span className="px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm rounded-none">
            {question.type === "single" && "Chọn 1 đáp án"}
            {question.type === "multiple" && "Chọn nhiều đáp án"}
            {question.type === "truefalse" && `Đúng / Sai (${question.options.length || 4} ý)`}
            {question.type === "short" && "Trả lời ngắn"}
          </span>
          {!isReview && (
            <span className="px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface font-label text-label-sm rounded-none tabular-nums">
              {question.points} điểm
            </span>
          )}
        </div>

        <div className="flex items-center gap-gutter-sm">
          {isReview && resultDetail && (
            <span
              className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs font-label text-label-sm rounded-none tabular-nums ${
                resultDetail.earned > 0
                  ? resultDetail.earned === question.points
                    ? "bg-light-success-container text-light-on-success-container"
                    : "bg-light-warning-container text-light-on-warning-container"
                  : "bg-light-error-container text-light-on-error-container"
              }`}
            >
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                {resultDetail.earned > 0 ? "check_circle" : "cancel"}
              </span>
              {resultDetail.earned}/{question.points} điểm
            </span>
          )}

          {isAnswering && onToggleFlag && (
            <button
              type="button"
              onClick={onToggleFlag}
              className={`px-gutter-md py-gutter-xs border font-label text-label-md inline-flex items-center gap-gutter-xs rounded-none transition-colors duration-state-change cursor-pointer ${
                isFlagged
                  ? "bg-light-warning-container text-light-on-warning-container border-light-warning"
                  : "bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:bg-light-warning-container hover:text-light-on-warning-container"
              }`}
            >
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                flag
              </span>
              <span>{isFlagged ? "Bỏ đánh dấu" : "Đánh dấu xem lại"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Stem */}
      <div className="font-body text-body-lg text-light-on-surface">
        <FormattedMathText text={question.text} />
      </div>

      {/* Image */}
      {question.imageUrl && (
        <div className="max-w-lg overflow-hidden border border-light-outline-variant rounded-none">
          <img
            src={question.imageUrl}
            alt="Minh họa"
            loading="lazy"
            decoding="async"
            className="w-full h-auto object-cover"
          />
        </div>
      )}

      {/* DẠNG 1: SINGLE */}
      {question.type === "single" && (
        <div className="flex flex-col gap-gutter-sm">
          {question.options.map((opt, optIdx) => {
            const isSelected = value === opt.id;
            const hasCorrectInfo = isReview
              ? resultDetail?.correct !== undefined
              : correctAnswer !== undefined;
            const correctOpt = isReview ? resultDetail?.correct : correctAnswer;
            const isCorrect = hasCorrectInfo && correctOpt === opt.id;
            const displayLabel = String.fromCharCode(65 + optIdx);

            let rowClass =
              "bg-light-surface border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low";
            if (isAnswering && isSelected) {
              rowClass =
                "bg-light-primary-container border-light-primary text-light-on-primary-container";
            } else if (isReview) {
              if (hasCorrectInfo) {
                if (isCorrect) {
                  rowClass =
                    "bg-light-success-container border-light-success text-light-on-success-container";
                } else if (isSelected && !isCorrect) {
                  rowClass =
                    "bg-light-error-container border-light-error text-light-on-error-container";
                }
              } else if (isSelected) {
                rowClass =
                  "bg-light-primary-container border-light-primary text-light-on-primary-container";
              }
            } else if (mode === "preview" && hasCorrectInfo && isCorrect) {
              rowClass =
                "bg-light-success-container border-light-success text-light-on-success-container";
            }

            return (
              <label
                key={opt.id}
                onClick={() => handleSingleSelect(opt.id)}
                className={`flex items-center justify-between gap-gutter-md p-gutter-md border rounded-none transition-colors duration-state-change ${
                  isAnswering ? "cursor-pointer" : ""
                } ${rowClass}`}
              >
                <div className="flex items-center gap-gutter-md flex-1 min-w-0">
                  <input
                    type="radio"
                    name={`q-${question.id}`}
                    checked={isSelected}
                    readOnly
                    className="w-4 h-4 text-light-primary border-light-outline rounded-none focus:ring-0 shrink-0"
                  />
                  <div className="font-body text-body-md flex-1">
                    <span className="font-label text-label-lg mr-2 uppercase">{displayLabel}.</span>
                    <FormattedMathText text={opt.text} />
                  </div>
                </div>

                {hasCorrectInfo && isCorrect && (
                  <span className="px-gutter-sm py-gutter-xs bg-light-success text-light-on-success font-label text-label-sm rounded-none shrink-0">
                    Đúng
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}

      {/* DẠNG 2: MULTIPLE */}
      {question.type === "multiple" && (
        <div className="flex flex-col gap-gutter-sm">
          {question.options.map((opt, optIdx) => {
            const selectedList = Array.isArray(value) ? value : [];
            const isSelected = selectedList.includes(opt.id);
            const hasCorrectInfo = isReview
              ? resultDetail?.correct !== undefined
              : correctAnswer !== undefined;
            const correctList: string[] = isReview
              ? Array.isArray(resultDetail?.correct)
                ? resultDetail.correct
                : []
              : Array.isArray(correctAnswer)
              ? correctAnswer
              : [];
            const isCorrect = hasCorrectInfo && correctList.includes(opt.id);
            const displayLabel = String.fromCharCode(65 + optIdx);

            let rowClass =
              "bg-light-surface border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low";
            if (isAnswering && isSelected) {
              rowClass =
                "bg-light-primary-container border-light-primary text-light-on-primary-container";
            } else if (isReview) {
              if (hasCorrectInfo) {
                if (isCorrect) {
                  rowClass =
                    "bg-light-success-container border-light-success text-light-on-success-container";
                } else if (isSelected && !isCorrect) {
                  rowClass =
                    "bg-light-error-container border-light-error text-light-on-error-container";
                }
              } else if (isSelected) {
                rowClass =
                  "bg-light-primary-container border-light-primary text-light-on-primary-container";
              }
            } else if (mode === "preview" && hasCorrectInfo && isCorrect) {
              rowClass =
                "bg-light-success-container border-light-success text-light-on-success-container";
            }

            return (
              <label
                key={opt.id}
                onClick={() => handleMultipleSelect(opt.id)}
                className={`flex items-center justify-between gap-gutter-md p-gutter-md border rounded-none transition-colors duration-state-change ${
                  isAnswering ? "cursor-pointer" : ""
                } ${rowClass}`}
              >
                <div className="flex items-center gap-gutter-md flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    readOnly
                    className="w-4 h-4 text-light-primary border-light-outline rounded-none focus:ring-0 shrink-0"
                  />
                  <div className="font-body text-body-md flex-1">
                    <span className="font-label text-label-lg mr-2 uppercase">{displayLabel}.</span>
                    <FormattedMathText text={opt.text} />
                  </div>
                </div>

                {isReview && hasCorrectInfo && (
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    {isCorrect && isSelected && (
                      <span className="px-gutter-sm py-gutter-xs bg-light-success text-light-on-success font-label text-label-sm rounded-none">
                        Đúng
                      </span>
                    )}
                    {isCorrect && !isSelected && (
                      <span className="px-gutter-sm py-gutter-xs bg-light-warning-container text-light-on-warning-container font-label text-label-sm rounded-none">
                        Bỏ sót
                      </span>
                    )}
                    {!isCorrect && isSelected && (
                      <span className="px-gutter-sm py-gutter-xs bg-light-error text-light-on-error font-label text-label-sm rounded-none">
                        Chọn sai
                      </span>
                    )}
                  </div>
                )}
              </label>
            );
          })}
        </div>
      )}

      {/* DẠNG 3: TRUE / FALSE */}
      {question.type === "truefalse" && (
        <div className="flex flex-col gap-gutter-sm">
          {question.options.map((opt) => {
            const letter = opt.id;
            const currentVal = value ? value[letter] : null;
            const correctMap = isReview ? resultDetail?.correct : correctAnswer;
            const expectedVal = correctMap ? correctMap[letter] : null;

            return (
              <div
                key={letter}
                className="p-gutter-md border border-light-outline-variant bg-light-surface flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm rounded-none"
              >
                <div className="font-body text-body-md text-light-on-surface flex-1">
                  <span className="font-label text-label-lg mr-2 uppercase">{letter})</span>
                  <FormattedMathText text={opt.text} />
                </div>

                <div className="flex items-center gap-gutter-xs shrink-0">
                  <button
                    type="button"
                    disabled={!isAnswering}
                    onClick={() => handleTrueFalseToggle(letter, true)}
                    className={`px-gutter-md py-gutter-xs border rounded-none font-label text-label-md transition-colors duration-state-change ${
                      currentVal === true
                        ? "bg-light-secondary text-light-on-secondary border-light-secondary"
                        : "bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface"
                    }`}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    disabled={!isAnswering}
                    onClick={() => handleTrueFalseToggle(letter, false)}
                    className={`px-gutter-md py-gutter-xs border rounded-none font-label text-label-md transition-colors duration-state-change ${
                      currentVal === false
                        ? "bg-light-error text-light-on-error border-light-error"
                        : "bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface"
                    }`}
                  >
                    Sai
                  </button>

                  {(isReview || mode === "preview") &&
                    expectedVal !== null &&
                    expectedVal !== undefined && (
                      <span
                        className={`px-gutter-sm py-gutter-xs font-label text-label-sm rounded-none ${
                          isReview
                            ? currentVal === expectedVal
                              ? "bg-light-success-container text-light-on-success-container"
                              : "bg-light-error-container text-light-on-error-container"
                            : "bg-light-surface-container-low text-light-on-surface"
                        }`}
                      >
                        Đáp án: {expectedVal ? "Đúng" : "Sai"}
                      </span>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* DẠNG 4: SHORT ANSWER */}
      {question.type === "short" && (
        <div className="flex flex-col gap-gutter-sm">
          <input
            type="text"
            disabled={!isAnswering}
            value={value || ""}
            onChange={handleShortChange}
            placeholder="Nhập đáp án ngắn"
            className="w-full max-w-md px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant text-light-on-surface font-mono text-mono-md rounded-none focus:border-light-primary focus:ring-0 disabled:opacity-75"
          />

          {(isReview || mode === "preview") && (resultDetail?.correct || correctAnswer) && (
            <div className="p-gutter-sm bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface rounded-none">
              <span className="font-label text-label-md">Đáp án: </span>
              <span className="font-mono text-mono-md">
                {Array.isArray(((isReview ? resultDetail?.correct : correctAnswer) as any)?.accepted)
                  ? ((isReview ? resultDetail?.correct : correctAnswer) as any).accepted.join("; ")
                  : String(isReview ? resultDetail?.correct : correctAnswer)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Lời giải */}
      {(isReview || mode === "preview") && (resultDetail?.explanation || explanation) && (
        <div className="p-gutter-md bg-light-primary-container border border-light-outline-variant font-body text-body-sm text-light-on-surface rounded-none flex items-start gap-gutter-sm">
          <span className="material-symbols-outlined text-headline-sm text-light-primary shrink-0" aria-hidden="true">
            lightbulb
          </span>
          <div>
            <span className="font-label text-label-md block">Lời giải:</span>
            <FormattedMathText text={resultDetail?.explanation || explanation || ""} />
          </div>
        </div>
      )}
    </article>
  );
};
