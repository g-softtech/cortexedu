import { BadRequestException } from "@nestjs/common";
import { Prisma, CBTQuestionType } from "@schoolos/database";

const Decimal = Prisma.Decimal;

export interface CBTGradingResult {
  totalScore: Prisma.Decimal;
  percentage: Prisma.Decimal;
  isPassed: boolean;
  questionScores: Array<{
    questionId: string;
    awardedScore: Prisma.Decimal;
    isCorrect: boolean;
  }>;
}

/**
 * Pure objective auto-grading engine.
 * Evaluates candidate saved answers against the authoritative publishedPayload snapshot.
 */
export function gradeCBTAttempt(attempt: any, examContext?: any): CBTGradingResult {
  const exam = examContext || attempt.exam;
  const published = exam?.publishedPayload as any;

  if (!published || !Array.isArray(published.questions)) {
    throw new BadRequestException({
      code: "PUBLISHED_PAYLOAD_CORRUPTED",
      message: "Authoritative published examination payload is missing or corrupted.",
    });
  }

  let runningTotal = new Decimal(0);
  const questionScores: Array<{
    questionId: string;
    awardedScore: Prisma.Decimal;
    isCorrect: boolean;
  }> = [];

  const answersMap = new Map<string, any>();
  for (const ans of attempt.answers || []) {
    answersMap.set(ans.questionId, ans.answerPayload);
  }

  for (const q of published.questions) {
    const payload = answersMap.get(q.id);
    const points = new Decimal(q.points || 0);
    let awarded = new Decimal(0);
    let isCorrect = false;

    if (payload) {
      if (
        q.questionType === CBTQuestionType.SINGLE_CHOICE ||
        q.questionType === CBTQuestionType.TRUE_FALSE
      ) {
        const selectedId = payload.selectedOptionId;
        const correctOpt = (q.options || []).find((o: any) => o.isCorrect === true);
        if (correctOpt && selectedId === correctOpt.id) {
          awarded = points;
          isCorrect = true;
        }
      } else if (q.questionType === CBTQuestionType.MULTIPLE_CHOICE) {
        // All-or-nothing matching
        const selectedIds = Array.isArray(payload.selectedOptionIds)
          ? [...new Set(payload.selectedOptionIds)].sort()
          : [];
        const correctIds = (q.options || [])
          .filter((o: any) => o.isCorrect === true)
          .map((o: any) => o.id)
          .sort();

        if (
          selectedIds.length === correctIds.length &&
          selectedIds.every((id, idx) => id === correctIds[idx])
        ) {
          awarded = points;
          isCorrect = true;
        }
      }
    }

    runningTotal = runningTotal.plus(awarded);
    questionScores.push({
      questionId: q.id,
      awardedScore: new Prisma.Decimal(awarded.toFixed(2)),
      isCorrect,
    });
  }

  // Percentage Calculation: (totalScore / totalMarks) * 100 with Decimal ROUND_HALF_UP (2 places)
  const totalMarks = new Decimal(exam.totalMarks);
  if (totalMarks.lessThanOrEqualTo(0)) {
    throw new BadRequestException({
      code: "INVALID_EXAM_TOTAL_MARKS",
      message: "Examination totalMarks must be strictly positive.",
    });
  }

  let percentage = runningTotal.dividedBy(totalMarks).times(100);
  percentage = percentage.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  // Clamp percentage to [0, 100]
  if (percentage.greaterThan(100)) percentage = new Decimal(100);
  if (percentage.lessThan(0)) percentage = new Decimal(0);

  // Pass Determination
  let isPassed = false;
  if (exam.passMarks !== null && exam.passMarks !== undefined) {
    isPassed = runningTotal.greaterThanOrEqualTo(new Decimal(exam.passMarks));
  } else {
    isPassed = percentage.greaterThanOrEqualTo(new Decimal(50.0));
  }

  return {
    totalScore: new Prisma.Decimal(runningTotal.toFixed(2)),
    percentage: new Prisma.Decimal(percentage.toFixed(2)),
    isPassed,
    questionScores,
  };
}
