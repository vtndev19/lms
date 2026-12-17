import type { Question, AnswerKey, QuestionResultDetail } from "./types";

export const TRUE_FALSE_DEFAULT_RATIOS: Record<number, number> = {
  0: 0,
  1: 0.1,
  2: 0.25,
  3: 0.5,
  4: 1.0,
};

export function normalizeShortAnswer(raw: any): string {
  if (raw === null || raw === undefined) return "";
  return String(raw).trim().toLowerCase().replace(/,/g, ".");
}

export function gradeSingleChoice(correct: string, studentAnswer: any, points: number): number {
  if (!studentAnswer) return 0;
  return String(studentAnswer).trim().toLowerCase() === String(correct).trim().toLowerCase() ? points : 0;
}

/**
 * Chấm điểm câu hỏi Chọn nhiều đáp án (Multiple Choice):
 * Điểm câu hỏi được chia đều cho từng đáp án đúng.
 * Mỗi ý chọn đúng được cộng điểm, chọn ý sai bị trừ để chống tick bừa (tối thiểu 0 điểm).
 */
export function gradeMultipleChoice(correct: string[], studentAnswer: any, points: number): number {
  if (!Array.isArray(studentAnswer) || studentAnswer.length === 0) return 0;
  if (!Array.isArray(correct) || correct.length === 0) return 0;

  const correctSet = new Set(correct.map((c) => String(c).trim().toLowerCase()));
  const studentSet = new Set(studentAnswer.map((a) => String(a).trim().toLowerCase()));

  // Điểm cho mỗi đáp án đúng: chia đều điểm câu hỏi cho số đáp án đúng
  const pointPerCorrectOption = points / correctSet.size;

  let correctHits = 0;
  let wrongHits = 0;

  studentSet.forEach((item) => {
    if (correctSet.has(item)) {
      correctHits++;
    } else {
      wrongHits++;
    }
  });

  // Số ý thực nhận (trừ đi ý chọn sai, tối thiểu 0)
  const netHits = Math.max(0, correctHits - wrongHits);
  const earned = netHits * pointPerCorrectOption;

  return Math.round(earned * 100) / 100;
}

/**
 * Chấm điểm câu hỏi Đúng / Sai (True / False):
 * Điểm câu hỏi được chia đều cho từng ý (thường là 4 ý: a, b, c, d).
 * Mỗi ý học sinh trả lời đúng sẽ nhận (points / tổng số ý) điểm.
 */
export function gradeTrueFalse(
  correct: Record<string, boolean>,
  studentAnswer: any,
  points: number,
  totalOptions: number = 4
): number {
  if (!studentAnswer || typeof studentAnswer !== "object") return 0;
  if (!correct || typeof correct !== "object") return 0;

  // Lấy danh sách các ý chuẩn trong đáp án (a, b, c, d...)
  const keys = Object.keys(correct).filter((k) => correct[k] !== undefined && correct[k] !== null);
  const count = keys.length > 0 ? keys.length : totalOptions || 4;

  let matchCount = 0;
  keys.forEach((k) => {
    const expected = correct[k];
    const actual = studentAnswer[k];
    if (actual !== undefined && actual !== null) {
      if (Boolean(actual) === Boolean(expected)) {
        matchCount++;
      }
    }
  });

  // Chia đều điểm cho từng ý
  const pointPerItem = points / count;
  const earned = matchCount * pointPerItem;

  return Math.round(earned * 100) / 100;
}

export function gradeShortAnswer(
  config: { accepted: string[]; numeric?: boolean; tolerance?: number },
  studentAnswer: any,
  points: number
): number {
  const normalized = normalizeShortAnswer(studentAnswer);
  if (!normalized) return 0;

  if (config.numeric) {
    const studentNum = parseFloat(normalized);
    if (isNaN(studentNum)) return 0;
    const tolerance = config.tolerance ?? 0;

    for (const acc of config.accepted) {
      const accNum = parseFloat(normalizeShortAnswer(acc));
      if (!isNaN(accNum)) {
        if (Math.abs(studentNum - accNum) <= tolerance) {
          return points;
        }
      }
    }
    return 0;
  }

  for (const acc of config.accepted) {
    if (normalizeShortAnswer(acc) === normalized) {
      return points;
    }
  }
  return 0;
}

export function evaluateAttempt(
  questions: Question[],
  answerKeys: Record<string, AnswerKey>,
  answers: Record<string, any>,
  showAnswers: boolean = true
): { score: number; maxScore: number; detail: Record<string, QuestionResultDetail> } {
  let totalScore = 0;
  let totalMaxScore = 0;
  const detail: Record<string, QuestionResultDetail> = {};

  questions.forEach((q) => {
    const key = answerKeys[q.id];
    const studentAns = answers[q.id];
    const points = q.points || 1;
    totalMaxScore += points;

    let earned = 0;
    if (key) {
      switch (q.type) {
        case "single":
          earned = gradeSingleChoice(key.correct as string, studentAns, points);
          break;
        case "multiple":
          earned = gradeMultipleChoice(key.correct as string[], studentAns, points);
          break;
        case "truefalse":
          earned = gradeTrueFalse(
            key.correct as Record<string, boolean>,
            studentAns,
            points,
            q.options?.length || 4
          );
          break;
        case "short":
          earned = gradeShortAnswer(key.correct as any, studentAns, points);
          break;
      }
    }

    totalScore += earned;

    detail[q.id] = {
      earned,
      ...(showAnswers && key
        ? {
            correct: key.correct,
            explanation: key.explanation || "",
          }
        : {}),
    };
  });

  return {
    score: Math.round(totalScore * 100) / 100,
    maxScore: Math.round(totalMaxScore * 100) / 100,
    detail,
  };
}
