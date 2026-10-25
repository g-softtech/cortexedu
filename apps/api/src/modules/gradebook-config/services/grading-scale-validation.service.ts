import { Injectable, BadRequestException } from "@nestjs/common";
import { Prisma } from "@schoolos/database";
import { CreateGradeBoundaryDto } from "../dto/grading-scale.dto.js";

export interface ValidatedBoundary {
  minScore: number;
  maxScore: number;
  letterGrade: string;
  gradePoint: number;
  remark: string;
  sequenceOrder: number;
}

@Injectable()
export class GradingScaleValidationService {
  private readonly EPSILON = 0.001;

  /**
   * Validates that the provided boundaries partition the complete interval [0.00, 100.00]
   * without gaps or overlaps, respecting the half-open interval convention:
   * - Top boundary: [minScore, 100.00] (both inclusive)
   * - Lower boundaries: [minScore, maxScore) (minScore inclusive, maxScore exclusive)
   *
   * @param boundaries Array of boundary inputs
   * @returns Array of validated boundaries sorted descending by minScore with computed sequenceOrder
   */
  validateBoundaries(boundaries: CreateGradeBoundaryDto[]): ValidatedBoundary[] {
    if (!boundaries || boundaries.length === 0) {
      throw new BadRequestException({
        code: "BOUNDARY_EMPTY_SET",
        message: "Grading scale must contain at least one grade boundary covering [0, 100].",
      });
    }

    // Check letter grade uniqueness
    const seenLetters = new Set<string>();
    for (const b of boundaries) {
      const letter = b.letterGrade.trim().toUpperCase();
      if (!letter) {
        throw new BadRequestException({
          code: "BOUNDARY_INVALID_LETTER",
          message: "Letter grade cannot be empty.",
        });
      }
      if (seenLetters.has(letter)) {
        throw new BadRequestException({
          code: "BOUNDARY_DUPLICATE_LETTER",
          message: `Duplicate letter grade '${letter}' detected in grading scale.`,
        });
      }
      seenLetters.add(letter);

      // Validate individual ranges
      if (typeof b.minScore !== "number" || typeof b.maxScore !== "number") {
        throw new BadRequestException({
          code: "BOUNDARY_INVALID_NUMBER",
          message: `Boundary '${letter}' contains non-numeric score bounds.`,
        });
      }

      if (b.minScore < 0 || b.maxScore > 100) {
        throw new BadRequestException({
          code: "BOUNDARY_OUT_OF_RANGE",
          message: `Boundary '${letter}' bounds [${b.minScore}, ${b.maxScore}] must be within [0, 100].`,
        });
      }

      if (b.minScore >= b.maxScore) {
        throw new BadRequestException({
          code: "BOUNDARY_REVERSED_INTERVAL",
          message: `Boundary '${letter}' minScore (${b.minScore}) must be strictly less than maxScore (${b.maxScore}).`,
        });
      }
    }

    // Sort descending by minScore
    const sorted = [...boundaries].sort((a, b) => b.minScore - a.minScore);

    // 1. Highest boundary must end at 100.00
    const top = sorted[0];
    if (Math.abs(top.maxScore - 100) > this.EPSILON) {
      throw new BadRequestException({
        code: "BOUNDARY_COVERAGE_TOP_GAP",
        message: `Highest boundary '${top.letterGrade}' must have maxScore equal to 100.00 (received ${top.maxScore}).`,
      });
    }

    // 2. Lowest boundary must start at 0.00
    const bottom = sorted[sorted.length - 1];
    if (Math.abs(bottom.minScore - 0) > this.EPSILON) {
      throw new BadRequestException({
        code: "BOUNDARY_COVERAGE_BOTTOM_GAP",
        message: `Lowest boundary '${bottom.letterGrade}' must have minScore equal to 0.00 (received ${bottom.minScore}).`,
      });
    }

    // 3. Adjacent boundaries must be contiguous without gaps or overlaps
    for (let i = 0; i < sorted.length - 1; i++) {
      const current = sorted[i];
      const next = sorted[i + 1];

      const diff = current.minScore - next.maxScore;

      if (diff > this.EPSILON) {
        throw new BadRequestException({
          code: "BOUNDARY_GAP_DETECTED",
          message: `Gap detected between boundary '${next.letterGrade}' (max: ${next.maxScore}) and '${current.letterGrade}' (min: ${current.minScore}). Interval [${next.maxScore}, ${current.minScore}] is unassigned.`,
        });
      }

      if (diff < -this.EPSILON) {
        throw new BadRequestException({
          code: "BOUNDARY_OVERLAP_DETECTED",
          message: `Overlap detected between boundary '${next.letterGrade}' (max: ${next.maxScore}) and '${current.letterGrade}' (min: ${current.minScore}).`,
        });
      }
    }

    return sorted.map((b, idx) => ({
      minScore: Number(b.minScore.toFixed(2)),
      maxScore: Number(b.maxScore.toFixed(2)),
      letterGrade: b.letterGrade.trim().toUpperCase(),
      gradePoint: Number(b.gradePoint ?? 0),
      remark: b.remark.trim(),
      sequenceOrder: b.sequenceOrder ?? idx + 1,
    }));
  }

  /**
   * Deterministically classifies a numerical score against a set of sorted boundaries.
   * - If score == 100.00, matches the top boundary [minScore, 100.00].
   * - Otherwise, matches the boundary where minScore <= score < maxScore.
   */
  classifyScore(
    boundaries: Array<{ minScore: number | any; maxScore: number | any; letterGrade: string; gradePoint: number | any; remark: string }>,
    score: number
  ) {
    if (score < 0 || score > 100) {
      throw new BadRequestException({
        code: "SCORE_OUT_OF_RANGE",
        message: `Score ${score} is outside allowable range [0, 100].`,
      });
    }

    const scoreDec = new Prisma.Decimal(score.toString()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const oneHundred = new Prisma.Decimal("100.00");
    const zero = new Prisma.Decimal("0.00");

    for (let i = 0; i < boundaries.length; i++) {
      const b = boundaries[i];
      const min = new Prisma.Decimal(b.minScore.toString());
      const max = new Prisma.Decimal(b.maxScore.toString());

      if (scoreDec.equals(oneHundred)) {
        if (scoreDec.gte(min) && scoreDec.lte(max)) {
          return b;
        }
      } else {
        if (scoreDec.gte(min) && scoreDec.lt(max)) {
          return b;
        }
      }
    }

    if (scoreDec.equals(zero)) {
      return boundaries[boundaries.length - 1];
    }

    throw new BadRequestException({
      code: "BOUNDARY_MATCH_NOT_FOUND",
      message: `Score ${score} could not be matched to any boundary.`,
    });
  }
}
