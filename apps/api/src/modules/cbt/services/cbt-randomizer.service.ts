import { Injectable } from "@nestjs/common";
import * as crypto from "crypto";

export interface PresentationOption {
  id: string;
  content: string;
}

export interface PresentationQuestion {
  id: string;
  questionType: string;
  questionText: string;
  points: number;
  options: PresentationOption[];
}

@Injectable()
export class CBTRandomizerService {
  /**
   * Deterministically shuffles an array using Fisher-Yates driven by Mulberry32 PRNG.
   * Hex seed is derived via HMAC-SHA256.
   */
  deterministicShuffle<T>(items: T[], hexSeed: string): T[] {
    if (!items || items.length <= 1) return [...(items || [])];

    const arr = [...items];
    let s = parseInt(hexSeed.slice(0, 8), 16) >>> 0;

    // Mulberry32 32-bit PRNG
    const rand = () => {
      s |= 0;
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }

    return arr;
  }

  /**
   * Derives question permutation seed: HMAC_SHA256(attemptId, studentId)
   */
  deriveQuestionSeed(attemptId: string, studentId: string): string {
    return crypto.createHmac("sha256", attemptId).update(studentId).digest("hex");
  }

  /**
   * Derives option permutation seed: HMAC_SHA256(attemptId, questionId)
   */
  deriveOptionSeed(attemptId: string, questionId: string): string {
    return crypto.createHmac("sha256", attemptId).update(questionId).digest("hex");
  }

  /**
   * Compiles and shuffles presentation questions and options for a student attempt.
   * Completely strips correct answers, explanations, internal scores, and answer keys.
   */
  randomizePresentationQuestions(
    rawQuestions: any[],
    attemptId: string,
    studentId: string,
    optionsConfig: { randomizeQuestions: boolean; randomizeOptions: boolean }
  ): PresentationQuestion[] {
    const questionSeed = this.deriveQuestionSeed(attemptId, studentId);

    // 1. Map questions and sanitize options
    const sanitizedQuestions = rawQuestions.map((q) => {
      const optSeed = this.deriveOptionSeed(attemptId, q.id);
      const cleanOptions: PresentationOption[] = (q.options || []).map((opt: any) => ({
        id: opt.id,
        content: opt.content,
      }));

      const finalOptions = optionsConfig.randomizeOptions
        ? this.deterministicShuffle(cleanOptions, optSeed)
        : cleanOptions;

      return {
        id: q.id,
        questionType: q.questionType,
        questionText: q.questionText,
        points: Number(q.points),
        options: finalOptions,
      };
    });

    // 2. Shuffle questions if configured
    return optionsConfig.randomizeQuestions
      ? this.deterministicShuffle(sanitizedQuestions, questionSeed)
      : sanitizedQuestions;
  }
}
