import React, { useState, useRef } from "react";
import type { Question, QuestionType } from "../lib/types";
import { QuestionRenderer } from "./QuestionRenderer";

interface QuestionEditorProps {
  initialQuestion?: Partial<Question> & { answer?: any; explanation?: string };
  onSave: (
    question: Partial<Question>,
    answer: any,
    explanation: string,
    options?: { addAnother?: boolean }
  ) => Promise<boolean | void> | boolean | void;
  onCancel: () => void;
}

export const QuestionEditor: React.FC<QuestionEditorProps> = ({
  initialQuestion,
  onSave,
  onCancel,
}) => {
  const [type, setType] = useState<QuestionType>(initialQuestion?.type || "single");
  const [text, setText] = useState<string>(initialQuestion?.text || "");
  const [points, setPoints] = useState<number>(initialQuestion?.points || 1);
  const [explanation, setExplanation] = useState<string>(initialQuestion?.explanation || "");
  const [showPreview, setShowPreview] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  // Drag & drop state for options
  const [dragReadyOptIdx, setDragReadyOptIdx] = useState<number | null>(null);
  const [draggingOptIdx, setDraggingOptIdx] = useState<number | null>(null);
  const [dragOverOptIdx, setDragOverOptIdx] = useState<number | null>(null);

  const [options, setOptions] = useState<string[]>(() => {
    if (initialQuestion?.options && initialQuestion.options.length > 0) {
      return initialQuestion.options.map((o) => o.text);
    }
    return ["", "", "", ""];
  });

  const [singleAnswer, setSingleAnswer] = useState<string>(() => {
    return typeof initialQuestion?.answer === "string" ? initialQuestion.answer : "a";
  });

  const [multipleAnswers, setMultipleAnswers] = useState<string[]>(() => {
    return Array.isArray(initialQuestion?.answer) ? initialQuestion.answer : ["a"];
  });

  const [trueFalseAnswers, setTrueFalseAnswers] = useState<Record<string, boolean>>(() => {
    if (initialQuestion?.answer && typeof initialQuestion.answer === "object") {
      return initialQuestion.answer;
    }
    return { a: true, b: false, c: true, d: true };
  });

  const [shortAnswersStr, setShortAnswersStr] = useState<string>(() => {
    if (initialQuestion?.answer?.accepted) {
      return initialQuestion.answer.accepted.join("; ");
    }
    return "";
  });
  const [shortIsNumeric, setShortIsNumeric] = useState<boolean>(() => {
    return Boolean(initialQuestion?.answer?.numeric);
  });
  const [shortTolerance, setShortTolerance] = useState<number>(() => {
    return Number(initialQuestion?.answer?.tolerance) || 0;
  });

  const letters = ["a", "b", "c", "d", "e", "f"];

  const handleAddOption = () => {
    if (options.length < 6) {
      setOptions([...options, ""]);
    }
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    const remainingIndices = options.map((_, i) => i).filter((i) => i !== idx);
    setOptions(remainingIndices.map((i) => options[i]));

    if (type === "single") {
      const oldIdx = letters.indexOf(singleAnswer);
      const newIdx = remainingIndices.indexOf(oldIdx);
      setSingleAnswer(letters[newIdx >= 0 ? newIdx : 0]);
    } else if (type === "multiple") {
      const mapped = multipleAnswers
        .map((l) => remainingIndices.indexOf(letters.indexOf(l)))
        .filter((ni) => ni >= 0)
        .map((ni) => letters[ni]);
      setMultipleAnswers(mapped.length > 0 ? mapped : ["a"]);
    }
  };

  const handleOptionChange = (idx: number, val: string) => {
    const updated = [...options];
    updated[idx] = val;
    setOptions(updated);
  };

  const handleMoveOption = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= options.length || toIdx >= options.length) {
      return;
    }
    const order = options.map((_, i) => i);
    const [moved] = order.splice(fromIdx, 1);
    order.splice(toIdx, 0, moved);

    setOptions(order.map((oldIdx) => options[oldIdx]));

    if (type === "single") {
      const oldCorrectIdx = letters.indexOf(singleAnswer);
      const newCorrectIdx = order.indexOf(oldCorrectIdx);
      if (newCorrectIdx >= 0) {
        setSingleAnswer(letters[newCorrectIdx]);
      }
    } else if (type === "multiple") {
      const mapped = multipleAnswers
        .map((l) => order.indexOf(letters.indexOf(l)))
        .filter((ni) => ni >= 0)
        .map((ni) => letters[ni]);
      setMultipleAnswers(mapped);
    } else if (type === "truefalse") {
      const nextTf: Record<string, boolean> = {};
      ["a", "b", "c", "d"].forEach((newLetter, newIdx) => {
        const oldLetter = letters[order[newIdx]] || newLetter;
        nextTf[newLetter] = Boolean(trueFalseAnswers[oldLetter]);
      });
      setTrueFalseAnswers(nextTf);
    }
  };

  const resetForNextQuestion = () => {
    setText("");
    setExplanation("");
    setOptions(["", "", "", ""]);
    setSingleAnswer("a");
    setMultipleAnswers(["a"]);
    setTrueFalseAnswers({ a: true, b: false, c: true, d: true });
    setShortAnswersStr("");
    setShowPreview(false);
    setTimeout(() => {
      textAreaRef.current?.focus();
    }, 50);
  };

  const saveQuestion = async (addAnother: boolean) => {
    if (saving) return;
    if (!text.trim()) {
      alert("Vui lòng nhập nội dung câu hỏi!");
      return;
    }

    let finalAnswer: any;
    let finalOptions: any[] = [];

    if (type === "single") {
      finalOptions = options.map((opt, idx) => ({
        id: letters[idx],
        text: opt,
      }));
      finalAnswer = singleAnswer;
    } else if (type === "multiple") {
      finalOptions = options.map((opt, idx) => ({
        id: letters[idx],
        text: opt,
      }));
      finalAnswer = multipleAnswers;
    } else if (type === "truefalse") {
      finalOptions = ["a", "b", "c", "d"].map((letter, idx) => ({
        id: letter,
        text: options[idx] || `Ý ${letter}`,
      }));
      finalAnswer = trueFalseAnswers;
    } else if (type === "short") {
      const accepted = shortAnswersStr
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      if (accepted.length === 0) {
        alert("Vui lòng nhập ít nhất 1 đáp án chấp nhận cho câu hỏi ngắn!");
        return;
      }
      finalAnswer = {
        accepted,
        numeric: shortIsNumeric,
        tolerance: shortTolerance,
      };
    }

    setSaving(true);
    try {
      const ok = await onSave(
        {
          type,
          text,
          points: Number(points) > 0 ? Number(points) : 1,
          options: finalOptions,
        },
        finalAnswer,
        explanation,
        { addAnother }
      );
      if (addAnother && ok !== false) {
        resetForNextQuestion();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void saveQuestion(false);
  };

  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg mb-gutter-lg">
      <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-md mb-gutter-md">
        <h3 className="font-headline text-headline-sm text-light-on-surface">
          {initialQuestion?.id ? "Chỉnh sửa câu hỏi" : "Thêm câu hỏi mới"}
        </h3>
        <button
          type="button"
          onClick={() => setShowPreview(!showPreview)}
          className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs font-label text-label-md border rounded-none transition-colors duration-state-change cursor-pointer ${
            showPreview
              ? "bg-light-primary-container border-light-primary text-light-on-primary-container"
              : "bg-light-surface border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
          }`}
        >
          <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
            {showPreview ? "visibility_off" : "visibility"}
          </span>
          <span>{showPreview ? "Ẩn xem trước" : "Xem trước"}</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          <div className="sm:col-span-2">
            <label className="block font-label text-label-md text-light-on-surface mb-gutter-xs">
              Dạng câu hỏi
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs">
              {[
                { id: "single", label: "1 Đáp án" },
                { id: "multiple", label: "Nhiều đáp án" },
                { id: "truefalse", label: "Đúng / Sai" },
                { id: "short", label: "Điền từ/số" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setType(t.id as QuestionType)}
                  className={`py-gutter-sm px-gutter-sm font-label text-label-md border rounded-none transition-colors duration-state-change cursor-pointer ${
                    type === t.id
                      ? "bg-light-primary text-light-on-primary border-light-primary"
                      : "bg-light-surface text-light-on-surface-variant border-light-outline-variant hover:bg-light-surface-container-low"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-label text-label-md text-light-on-surface mb-gutter-xs">
              Điểm số
            </label>
            <input
              type="number"
              step="0.25"
              min="0.25"
              value={points}
              onChange={(e) => setPoints(parseFloat(e.target.value) || 1)}
              className="w-full px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant font-mono text-mono-md text-light-on-surface rounded-none focus:border-light-primary focus:ring-0"
            />
          </div>
        </div>

        <div>
          <label className="block font-label text-label-md text-light-on-surface mb-gutter-xs">
            Nội dung câu hỏi
          </label>
          <textarea
            ref={textAreaRef}
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Nhập nội dung câu hỏi..."
            className="w-full px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant font-body text-body-md text-light-on-surface rounded-none focus:border-light-primary focus:ring-0"
          />
        </div>

        {["single", "multiple"].includes(type) && (
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <label className="font-label text-label-md text-light-on-surface">
                Phương án &amp; Đáp án đúng
              </label>
              {options.length < 6 && (
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="inline-flex items-center gap-gutter-xs font-label text-label-md text-action-add hover:underline cursor-pointer"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    add
                  </span>
                  <span>Thêm phương án</span>
                </button>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              {options.map((optText, idx) => {
                const letter = letters[idx];
                const isSelected =
                  type === "single" ? singleAnswer === letter : multipleAnswers.includes(letter);
                const isDragging = draggingOptIdx === idx;
                const isDragOver = dragOverOptIdx === idx && draggingOptIdx !== idx;

                return (
                  <div
                    key={idx}
                    draggable={dragReadyOptIdx === idx}
                    onDragStart={(e) => {
                      setDraggingOptIdx(idx);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverOptIdx !== idx) setDragOverOptIdx(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggingOptIdx !== null && draggingOptIdx !== idx) {
                        handleMoveOption(draggingOptIdx, idx);
                      }
                      setDraggingOptIdx(null);
                      setDragOverOptIdx(null);
                      setDragReadyOptIdx(null);
                    }}
                    onDragEnd={() => {
                      setDraggingOptIdx(null);
                      setDragOverOptIdx(null);
                      setDragReadyOptIdx(null);
                    }}
                    className={`flex items-center gap-gutter-xs p-1 border transition-colors ${
                      isDragging
                        ? "opacity-50 border-action-add bg-action-add-container/30"
                        : isDragOver
                        ? "border-action-add bg-action-add-container/40"
                        : "border-transparent"
                    }`}
                  >
                    <button
                      type="button"
                      onMouseDown={() => setDragReadyOptIdx(idx)}
                      onMouseUp={() => setDragReadyOptIdx(null)}
                      title="Kéo thả để đổi thứ tự đáp án"
                      aria-label={`Kéo thả đáp án ${letter.toUpperCase()}`}
                      className="w-7 h-9 flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        drag_indicator
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (type === "single") {
                          setSingleAnswer(letter);
                        } else {
                          const updated = isSelected
                            ? multipleAnswers.filter((a) => a !== letter)
                            : [...multipleAnswers, letter];
                          setMultipleAnswers(updated);
                        }
                      }}
                      className={`w-9 h-9 border flex items-center justify-center font-label text-label-md uppercase shrink-0 rounded-none transition-colors duration-state-change cursor-pointer ${
                        isSelected
                          ? "bg-light-success text-light-on-success border-light-success"
                          : "bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-success"
                      }`}
                      title="Đáp án đúng"
                    >
                      {letter}
                    </button>
                    <input
                      type="text"
                      value={optText}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                      placeholder={`Phương án ${letter.toUpperCase()}`}
                      className="flex-1 px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant font-body text-body-md text-light-on-surface rounded-none focus:border-light-primary focus:ring-0"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(idx)}
                        className="w-9 h-9 border border-light-outline-variant bg-light-surface-container-lowest text-light-error hover:bg-light-error-container flex items-center justify-center rounded-none cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {type === "truefalse" && (
          <div className="flex flex-col gap-gutter-sm">
            <label className="font-label text-label-md text-light-on-surface">
              4 Ý phát biểu (a, b, c, d)
            </label>
            {["a", "b", "c", "d"].map((letter, idx) => {
              const isDragging = draggingOptIdx === idx;
              const isDragOver = dragOverOptIdx === idx && draggingOptIdx !== idx;
              return (
              <div
                key={letter}
                draggable={dragReadyOptIdx === idx}
                onDragStart={(e) => {
                  setDraggingOptIdx(idx);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(idx));
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverOptIdx !== idx) setDragOverOptIdx(idx);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggingOptIdx !== null && draggingOptIdx !== idx) {
                    handleMoveOption(draggingOptIdx, idx);
                  }
                  setDraggingOptIdx(null);
                  setDragOverOptIdx(null);
                  setDragReadyOptIdx(null);
                }}
                onDragEnd={() => {
                  setDraggingOptIdx(null);
                  setDragOverOptIdx(null);
                  setDragReadyOptIdx(null);
                }}
                className={`flex items-center gap-gutter-sm p-gutter-sm border rounded-none transition-colors ${
                  isDragging
                    ? "opacity-50 border-action-add bg-action-add-container/30"
                    : isDragOver
                    ? "border-action-add bg-action-add-container/40"
                    : "bg-light-surface border-light-outline-variant"
                }`}
              >
                <button
                  type="button"
                  onMouseDown={() => setDragReadyOptIdx(idx)}
                  onMouseUp={() => setDragReadyOptIdx(null)}
                  title="Kéo thả để đổi thứ tự phát biểu"
                  aria-label={`Kéo thả ý ${letter.toUpperCase()}`}
                  className="w-6 h-8 flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface cursor-grab active:cursor-grabbing shrink-0"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    drag_indicator
                  </span>
                </button>
                <span className="font-label text-label-lg text-light-on-surface uppercase w-6">
                  {letter})
                </span>
                <input
                  type="text"
                  value={options[idx] || ""}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  placeholder={`Phát biểu ${letter}`}
                  className="flex-1 px-gutter-sm py-gutter-xs bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md rounded-none focus:border-light-primary focus:ring-0"
                />
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setTrueFalseAnswers({ ...trueFalseAnswers, [letter]: true })}
                    className={`px-gutter-md py-gutter-xs font-label text-label-md border rounded-none cursor-pointer ${
                      trueFalseAnswers[letter] === true
                        ? "bg-light-success text-light-on-success border-light-success"
                        : "bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant"
                    }`}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrueFalseAnswers({ ...trueFalseAnswers, [letter]: false })}
                    className={`px-gutter-md py-gutter-xs font-label text-label-md border rounded-none cursor-pointer ${
                      trueFalseAnswers[letter] === false
                        ? "bg-light-error text-light-on-error border-light-error"
                        : "bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant"
                    }`}
                  >
                    Sai
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}

        {type === "short" && (
          <div className="flex flex-col gap-gutter-sm">
            <div>
              <label className="block font-label text-label-md text-light-on-surface mb-gutter-xs">
                Đáp án chấp nhận (cách nhau bởi ;)
              </label>
              <input
                type="text"
                value={shortAnswersStr}
                onChange={(e) => setShortAnswersStr(e.target.value)}
                placeholder="12; 12.0; mười hai"
                className="w-full px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant font-mono text-mono-md rounded-none focus:border-light-primary focus:ring-0"
              />
            </div>
            <div className="flex items-center gap-gutter-md">
              <label className="flex items-center gap-gutter-xs font-label text-label-md text-light-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={shortIsNumeric}
                  onChange={(e) => setShortIsNumeric(e.target.checked)}
                  className="text-light-primary border-light-outline rounded-none focus:ring-0"
                />
                <span>So sánh dạng số học</span>
              </label>
              {shortIsNumeric && (
                <div className="flex items-center gap-gutter-xs">
                  <span className="font-body text-body-sm text-light-on-surface-variant">Sai số:</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={shortTolerance}
                    onChange={(e) => setShortTolerance(parseFloat(e.target.value) || 0)}
                    className="w-20 px-gutter-sm py-gutter-xs border border-light-outline-variant font-mono text-mono-md text-center rounded-none"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <label className="block font-label text-label-md text-light-on-surface mb-gutter-xs">
            Lời giải
          </label>
          <input
            type="text"
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Nhập lời giải..."
            className="w-full px-gutter-md py-gutter-sm bg-light-surface border border-light-outline-variant font-body text-body-md rounded-none focus:border-light-primary focus:ring-0"
          />
        </div>

        {showPreview && (
          <div className="p-gutter-md bg-light-surface border border-light-outline-variant flex flex-col gap-gutter-sm rounded-none">
            <span className="font-label text-label-sm text-light-on-surface-variant">Xem trước</span>
            <QuestionRenderer
              index={0}
              mode="preview"
              question={{
                id: "preview",
                order: 1,
                type,
                text: text || "(Chưa có nội dung)",
                points,
                options: options.map((t, i) => ({ id: letters[i], text: t })),
              }}
              correctAnswer={
                type === "single"
                  ? singleAnswer
                  : type === "multiple"
                  ? multipleAnswers
                  : type === "truefalse"
                  ? trueFalseAnswers
                  : shortAnswersStr
              }
              explanation={explanation}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-gutter-sm pt-gutter-md border-t border-light-outline-variant">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="h-9 px-gutter-md border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low rounded-none cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveQuestion(true)}
            className="inline-flex items-center gap-gutter-xs h-9 px-gutter-md bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-label-md rounded-none cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              add
            </span>
            <span>{saving ? "Đang lưu..." : "Lưu & Thêm câu tiếp theo"}</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-gutter-xs h-9 px-gutter-lg bg-light-primary text-light-on-primary font-label text-label-md rounded-none hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              check
            </span>
            <span>{saving ? "Đang lưu..." : "Lưu câu hỏi"}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
