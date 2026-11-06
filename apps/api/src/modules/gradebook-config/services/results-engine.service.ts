import { Injectable, BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma, ResultStatus, WorkflowStatus } from "@schoolos/database";
import { GradebookConfigRepository } from "../repositories/gradebook-config.repository.js";

export interface CalculationComponent {
  id: string;
  assessmentTypeId: string;
  title: string;
  maxScore: Prisma.Decimal;
  weight: Prisma.Decimal;
  classArmId: string | null;
}

export interface CalculationScoreItem {
  assessmentComponentId: string;
  score: Prisma.Decimal | null;
  maxScore: Prisma.Decimal;
  weight: Prisma.Decimal;
  isAbsent: boolean;
  isExempt: boolean;
}

export interface CalculationBoundary {
  minScore: Prisma.Decimal;
  maxScore: Prisma.Decimal;
  letterGrade: string;
  gradePoint: Prisma.Decimal;
  remark: string;
}

export interface CalculationResult {
  totalScore: Prisma.Decimal | null;
  letterGrade: string | null;
  gradePoint: Prisma.Decimal | null;
  remark: string | null;
  isIncomplete: boolean;
  isAllExempt: boolean;
  breakdown: Array<{
    assessmentComponentId: string;
    rawScore: number | null;
    maxScore: number;
    configuredWeight: number;
    effectiveWeight: number;
    weightedContribution: number;
    isAbsent: boolean;
    isExempt: boolean;
  }>;
}

@Injectable()
export class ResultsEngineService {
  private readonly WEIGHT_TOLERANCE = 0.01;

  constructor(private readonly configRepo: GradebookConfigRepository) {}

  /**
   * Pure calculation function: computes weighted score total and assigns grade classification.
   * Uses Prisma.Decimal (Decimal.js) for authoritative arithmetic with ROUND_HALF_UP.
   */
  computeSubjectTotal(params: {
    components: CalculationComponent[];
    scores: CalculationScoreItem[];
    boundaries: CalculationBoundary[];
  }): CalculationResult {
    const { components, scores, boundaries } = params;

    const scoreMap = new Map<string, CalculationScoreItem>(
      scores.map((s) => [s.assessmentComponentId, s])
    );

    let isIncomplete = false;
    let nonExemptWeightSum = new Prisma.Decimal(0);
    const componentEvaluations: Array<{
      component: CalculationComponent;
      scoreItem: CalculationScoreItem | null;
      isAbsent: boolean;
      isExempt: boolean;
      hasNumericScore: boolean;
    }> = [];

    // 1. Evaluate completeness and determine non-exempt weight sum
    for (const comp of components) {
      const sc = scoreMap.get(comp.id) || null;
      const isAbsent = sc ? Boolean(sc.isAbsent) : false;
      const isExempt = sc ? Boolean(sc.isExempt) : false;
      const hasNumericScore = sc !== null && sc.score !== null && sc.score !== undefined;

      if (!isAbsent && !isExempt && !hasNumericScore) {
        isIncomplete = true;
      }

      if (!isExempt) {
        nonExemptWeightSum = nonExemptWeightSum.plus(comp.weight);
      }

      componentEvaluations.push({
        component: comp,
        scoreItem: sc,
        isAbsent,
        isExempt,
        hasNumericScore,
      });
    }

    // 2. Handle All-Exempt Edge Case
    if (components.length > 0 && nonExemptWeightSum.equals(0)) {
      return {
        totalScore: null,
        letterGrade: "EXM",
        gradePoint: new Prisma.Decimal(0),
        remark: "Fully Exempt",
        isIncomplete: false,
        isAllExempt: true,
        breakdown: componentEvaluations.map((e) => ({
          assessmentComponentId: e.component.id,
          rawScore: null,
          maxScore: Number(e.component.maxScore),
          configuredWeight: Number(e.component.weight),
          effectiveWeight: 0,
          weightedContribution: 0,
          isAbsent: false,
          isExempt: true,
        })),
      };
    }

    // 3. Compute weighted contributions with weight renormalization if exemptions exist
    let totalScore = new Prisma.Decimal(0);
    const hasAnyExemptions = componentEvaluations.some((e) => e.isExempt);
    const totalConfiguredWeight = components.reduce(
      (sum, c) => sum.plus(c.weight),
      new Prisma.Decimal(0)
    );
    const needsRenormalization = hasAnyExemptions && !nonExemptWeightSum.equals(0);
    const renormalizationFactor = needsRenormalization
      ? totalConfiguredWeight.dividedBy(nonExemptWeightSum)
      : new Prisma.Decimal(1);

    const breakdown: CalculationResult["breakdown"] = [];

    for (const e of componentEvaluations) {
      const comp = e.component;
      const sc = e.scoreItem;

      if (e.isExempt) {
        breakdown.push({
          assessmentComponentId: comp.id,
          rawScore: null,
          maxScore: Number(comp.maxScore),
          configuredWeight: Number(comp.weight),
          effectiveWeight: 0,
          weightedContribution: 0,
          isAbsent: false,
          isExempt: true,
        });
        continue;
      }

      // Effective weight after renormalization
      const effectiveWeight = needsRenormalization
        ? comp.weight.times(renormalizationFactor)
        : comp.weight;

      let contribution = new Prisma.Decimal(0);
      let rawScoreNum: number | null = null;

      if (e.isAbsent) {
        // Absent student contributes 0.00
        rawScoreNum = 0;
        contribution = new Prisma.Decimal(0);
      } else if (e.hasNumericScore && sc && sc.score !== null) {
        rawScoreNum = Number(sc.score);
        // Formula: (score / maxScore) * effectiveWeight
        contribution = sc.score.dividedBy(comp.maxScore).times(effectiveWeight);
        totalScore = totalScore.plus(contribution);
      }

      breakdown.push({
        assessmentComponentId: comp.id,
        rawScore: rawScoreNum,
        maxScore: Number(comp.maxScore),
        configuredWeight: Number(comp.weight),
        effectiveWeight: Number(effectiveWeight.toFixed(4)),
        weightedContribution: Number(contribution.toFixed(4)),
        isAbsent: e.isAbsent,
        isExempt: false,
      });
    }

    // Round total score half-up to 2 decimal places
    const roundedTotalScore = totalScore.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    // 4. Grade Boundary Mapping
    let letterGrade: string | null = null;
    let gradePoint: Prisma.Decimal | null = null;
    let remark: string | null = null;

    if (isIncomplete) {
      // Incomplete results do not receive a final letter grade
      letterGrade = "INC";
      remark = "Incomplete Assessment";
      gradePoint = null;
    } else if (boundaries.length > 0) {
      // Sort boundaries descending by minScore
      const sortedBoundaries = [...boundaries].sort((a, b) => {
        return Number(b.minScore) - Number(a.minScore);
      });

      // Find highest boundary where roundedTotalScore is within interval
      // Top boundary includes 100: [minScore, 100.00]
      // Lower boundaries use half-open interval: [minScore, maxScore)
      const numericTotal = Number(roundedTotalScore);
      const matched = sortedBoundaries.find((b) => {
        const min = Number(b.minScore);
        const max = Number(b.maxScore);
        if (max >= 100) {
          return numericTotal >= min && numericTotal <= 100;
        }
        return numericTotal >= min && numericTotal < max;
      });

      if (matched) {
        letterGrade = matched.letterGrade;
        gradePoint = matched.gradePoint;
        remark = matched.remark;
      } else if (numericTotal >= 0) {
        // Fallback to lowest boundary if score is valid
        const lowest = sortedBoundaries[sortedBoundaries.length - 1];
        if (lowest && numericTotal >= Number(lowest.minScore)) {
          letterGrade = lowest.letterGrade;
          gradePoint = lowest.gradePoint;
          remark = lowest.remark;
        }
      }
    }

    return {
      totalScore: roundedTotalScore,
      letterGrade,
      gradePoint,
      remark,
      isIncomplete,
      isAllExempt: false,
      breakdown,
    };
  }

  /**
   * Computes standard competition ranking (1, 2, 2, 4) for a list of scored items.
   * In Standard Competition Ranking, tied scores share the same rank, and the next rank
   * is incremented by the number of tied individuals (e.g., scores 95, 88, 88, 70 yield ranks 1, 2, 2, 4).
   * This is strictly distinguished from Dense Ranking (which would produce 1, 2, 2, 3).
   */
  computeCompetitionRanks<T extends { id: string; totalScore: Prisma.Decimal | number | null; isIncomplete?: boolean }>(
    items: T[]
  ): Map<string, number> {
    const eligible = items.filter(
      (item) => !item.isIncomplete && item.totalScore !== null && item.totalScore !== undefined
    );

    eligible.sort((a, b) => Number(b.totalScore) - Number(a.totalScore));

    const rankMap = new Map<string, number>();
    let currentRank = 1;

    for (let i = 0; i < eligible.length; i++) {
      if (i > 0 && Number(eligible[i].totalScore) < Number(eligible[i - 1].totalScore)) {
        currentRank = i + 1;
      }
      rankMap.set(eligible[i].id, currentRank);
    }

    return rankMap;
  }

  /**

   * Authoritative transaction-level calculation of SubjectResult.
   * Resolves term grading policy, applicable components, validates weight sum,
   * runs computeSubjectTotal, and updates SubjectResult within the provided transaction.
   */
  async recalculateSubjectResult(
    tx: any,
    params: {
      tenantId: string;
      schoolId: string;
      subjectResultId: string;
      allowHistoricalCorrection?: boolean;
    },
    options?: {
      requireGradingScale?: boolean;
      requireValidWeightSum?: boolean;
    }
  ): Promise<{
    subjectResult: any;
    calculation: CalculationResult;
  }> {
    const { tenantId, schoolId, subjectResultId, allowHistoricalCorrection } = params;

    // 1. Fetch SubjectResult with enrollment
    const subjectResult = await tx.subjectResult.findUnique({
      where: { tenantId_schoolId_id: { tenantId, schoolId, id: subjectResultId } },
      include: {
        enrollment: true,
      },
    });

    if (!subjectResult) {
      throw new NotFoundException({
        code: "SUBJECT_RESULT_NOT_FOUND",
        message: "SubjectResult not found for the given context.",
      });
    }

    // Historical lock guardrail: published results cannot be mutated without administrative reopening or authorized historical correction
    if (subjectResult.status === ResultStatus.PUBLISHED && !allowHistoricalCorrection) {
      throw new ConflictException({
        code: "PUBLISHED_RESULT_LOCKED",
        message: "Cannot recalculate a PUBLISHED subject result unless an authorized reopen has occurred.",
      });
    }

    // 2. Resolve Authoritative Grading Scale (Term-bound config -> school default fallback)
    const gradingConfig = await tx.academicGradingConfig.findUnique({
      where: {
        tenantId_schoolId_academicYearId_termId: {
          tenantId,
          schoolId,
          academicYearId: subjectResult.academicYearId,
          termId: subjectResult.termId,
        },
      },
      include: {
        gradingScale: {
          include: {
            boundaries: {
              orderBy: { minScore: "desc" },
            },
          },
        },
      },
    });

    let activeScale = gradingConfig?.gradingScale || null;

    if (!activeScale) {
      // Fallback to school-wide default scale
      activeScale = await tx.gradingScale.findFirst({
        where: {
          tenantId,
          schoolId,
          isDefault: true,
          status: "ACTIVE",
        },
        include: {
          boundaries: {
            orderBy: { minScore: "desc" },
          },
        },
      });
    }

    if ((!activeScale || !activeScale.boundaries || activeScale.boundaries.length === 0) && options?.requireGradingScale) {
      throw new BadRequestException({
        code: "GRADING_SCALE_NOT_CONFIGURED",
        message: "No authoritative grading configuration or default grading scale found for this academic context.",
      });
    }

    // 3. Resolve Applicable AssessmentComponents with Arm-over-Class Override
    const rawComponents = await tx.assessmentComponent.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId: subjectResult.academicYearId,
        termId: subjectResult.termId,
        classId: subjectResult.enrollment.classId,
        subjectId: subjectResult.subjectId,
        OR: [
          { classArmId: null },
          { classArmId: subjectResult.enrollment.classArmId || undefined },
        ],
      },
      orderBy: { sequenceOrder: "asc" },
    });

    // Arm-specific component overrides class-wide component of the same assessmentTypeId
    const effectiveComponentsMap = new Map<string, any>();
    for (const comp of rawComponents) {
      const existing = effectiveComponentsMap.get(comp.assessmentTypeId);
      if (!existing) {
        effectiveComponentsMap.set(comp.assessmentTypeId, comp);
      } else {
        if (comp.classArmId !== null) {
          // Arm-specific replaces class-wide
          effectiveComponentsMap.set(comp.assessmentTypeId, comp);
        }
      }
    }
    const effectiveComponents: CalculationComponent[] = Array.from(effectiveComponentsMap.values());

    if (effectiveComponents.length === 0) {
      throw new BadRequestException({
        code: "NO_ASSESSMENT_COMPONENTS_CONFIGURED",
        message: "No assessment components are configured for this subject and class cohort.",
      });
    }

    // Validate effective weight sum = 100.00% (+/- 0.01%)
    const totalConfiguredWeight = effectiveComponents.reduce(
      (sum, c) => sum.plus(c.weight),
      new Prisma.Decimal(0)
    );

    const diffFrom100 = Math.abs(Number(totalConfiguredWeight) - 100);
    if (diffFrom100 > this.WEIGHT_TOLERANCE && options?.requireValidWeightSum) {
      throw new BadRequestException({
        code: "INVALID_COMPONENT_WEIGHT_SUM",
        message: `Applicable assessment components must sum to 100.00%. Current sum: ${totalConfiguredWeight.toFixed(2)}%.`,
      });
    }

    // 4. Fetch Recorded Scores for this SubjectResult
    const recordedScores = await tx.assessmentScore.findMany({
      where: {
        tenantId,
        schoolId,
        subjectResultId: subjectResult.id,
      },
    });

    // 5. Compute Calculation
    const boundaries: CalculationBoundary[] = (activeScale && activeScale.boundaries)
      ? activeScale.boundaries.map((b: any) => ({
          minScore: b.minScore,
          maxScore: b.maxScore,
          letterGrade: b.letterGrade,
          gradePoint: b.gradePoint,
          remark: b.remark,
        }))
      : [];

    const calculation = this.computeSubjectTotal({
      components: effectiveComponents,
      scores: recordedScores,
      boundaries,
    });

    // 6. Persist calculated total and grade to SubjectResult
    const updatedResult = await tx.subjectResult.update({
      where: { id: subjectResult.id },
      data: {
        totalScore: calculation.totalScore,
        letterGrade: calculation.letterGrade,
        remark: calculation.remark,
        gradingScaleId: activeScale ? activeScale.id : null,
        isIncomplete: calculation.isIncomplete,
        version: { increment: 1 },
      },
    });

    return {
      subjectResult: updatedResult,
      calculation,
    };
  }
}
