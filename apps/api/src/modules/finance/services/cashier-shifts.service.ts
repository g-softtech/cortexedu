import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import { db, FinCashierShiftStatus } from "@schoolos/database";
import { CashierShiftsRepository } from "../repositories/cashier-shifts.repository.js";
import { GeneralLedgerService } from "./general-ledger.service.js";
import { SequenceService } from "./sequence.service.js";
import {
  OpenCashierShiftDto,
  CloseCashierShiftDto,
  ReconcileCashierShiftDto,
  QueryCashierShiftsDto,
} from "../dto/cashier-shift.dto.js";

@Injectable()
export class CashierShiftsService {
  constructor(
    private readonly shiftsRepo: CashierShiftsRepository,
    private readonly glService: GeneralLedgerService,
    private readonly sequenceService: SequenceService
  ) {}

  /**
   * Open a new cashier shift with an optional opening float.
   * Enforces that a cashier cannot have more than one OPEN shift concurrently in the school.
   */
  async openShift(userId: string, dto: OpenCashierShiftDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const effectiveCampusId = auth.isCampusRestricted
      ? auth.authorizedCampusId
      : dto.campusId || null;

    if (auth.isCampusRestricted && dto.campusId && dto.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to open a cashier shift for another campus."
      );
    }

    // Check if cashier already has an active OPEN shift
    const existing = await this.shiftsRepo.findOpenShiftForCashier(auth.schoolId, auth.userId);
    if (existing) {
      throw new ConflictException(
        `Cashier already has an active open shift (${existing.shiftNumber}). Please close the active shift before opening a new one.`
      );
    }

    const currentYear = new Date().getFullYear();
    const shiftNumber = await this.sequenceService.nextSequenceNumber(
      auth.tenantId,
      auth.schoolId,
      "SFT",
      currentYear
    );

    const shift = await this.shiftsRepo.createShift({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      campusId: effectiveCampusId,
      shiftNumber,
      cashierId: auth.userId,
      status: FinCashierShiftStatus.OPEN,
      openingFloat: dto.openingFloat || 0,
      expectedCash: dto.openingFloat || 0,
      notes: dto.notes || null,
    });

    return {
      ...shift,
      runningTotals: {
        paymentCount: 0,
        totalCollected: 0,
        cashTotal: 0,
        bankTransferTotal: 0,
        posTotal: 0,
        walletTotal: 0,
        otherTotal: 0,
      },
    };
  }

  /**
   * Get the current active open shift for the requesting cashier.
   */
  async getCurrentShift(userId: string, schoolId: string, campusId?: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const shift = await this.shiftsRepo.findOpenShiftForCashier(auth.schoolId, auth.userId);
    if (!shift) {
      return null;
    }

    const runningTotals = await this.shiftsRepo.calculateShiftRunningTotals(auth.schoolId, shift.id);

    return {
      ...shift,
      runningTotals,
    };
  }

  /**
   * Get full details of a specific cashier shift.
   */
  async getShift(userId: string, schoolId: string, shiftId: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const shift = await this.shiftsRepo.findShiftById(auth.schoolId, shiftId);
    if (!shift) {
      throw new NotFoundException("Cashier shift not found.");
    }

    if (auth.isCampusRestricted && shift.campusId && shift.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to view cashier shifts for another campus."
      );
    }

    const runningTotals = await this.shiftsRepo.calculateShiftRunningTotals(auth.schoolId, shift.id);

    return {
      ...shift,
      runningTotals,
    };
  }

  /**
   * Close an active cashier shift and reconcile cash till.
   * Compares closingCashActual against expectedCash (openingFloat + cash receipts).
   * Records cashDifference (over/short discrepancy) and till handover notes.
   */
  async closeShift(userId: string, shiftId: string, dto: CloseCashierShiftDto) {
    const shift = await db.finCashierShift.findUnique({
      where: { id: shiftId },
    });
    if (!shift) {
      throw new NotFoundException("Cashier shift not found.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, shift.schoolId);

    if (auth.isCampusRestricted && shift.campusId && shift.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to close cashier shifts for another campus."
      );
    }

    if (shift.status !== FinCashierShiftStatus.OPEN) {
      throw new BadRequestException(
        `Cannot close shift ${shift.shiftNumber} because it is already ${shift.status}.`
      );
    }

    const runningTotals = await this.shiftsRepo.calculateShiftRunningTotals(auth.schoolId, shift.id);
    const expectedCash = Number(shift.openingFloat) + runningTotals.cashTotal;
    const closingCashActual = Number(dto.closingCashActual);
    const cashDifference = closingCashActual - expectedCash;

    const updated = await this.shiftsRepo.updateShift(shift.id, {
      status: FinCashierShiftStatus.CLOSED,
      closedAt: new Date(),
      closingCashActual,
      expectedCash,
      cashDifference,
      notes: dto.notes ? (shift.notes ? `${shift.notes}\n${dto.notes}` : dto.notes) : shift.notes,
      handoverToUserId: dto.handoverToUserId || null,
      handoverNotes: dto.handoverNotes || null,
    });

    return {
      ...updated,
      runningTotals,
    };
  }

  /**
   * Supervisor/Bursar reconciliation of a closed shift.
   */
  async reconcileShift(userId: string, shiftId: string, dto?: ReconcileCashierShiftDto) {
    const shift = await db.finCashierShift.findUnique({
      where: { id: shiftId },
    });
    if (!shift) {
      throw new NotFoundException("Cashier shift not found.");
    }

    const auth = await this.glService.authorizeFinanceAccess(userId, shift.schoolId);

    if (auth.isCampusRestricted && shift.campusId && shift.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to reconcile cashier shifts for another campus."
      );
    }

    if (shift.status !== FinCashierShiftStatus.CLOSED) {
      throw new BadRequestException(
        `Cannot reconcile shift with status ${shift.status}. Only CLOSED shifts can be reconciled.`
      );
    }

    const updated = await this.shiftsRepo.updateShift(shift.id, {
      status: FinCashierShiftStatus.RECONCILED,
      reconciledById: auth.userId,
      reconciledAt: new Date(),
      notes: dto?.notes ? (shift.notes ? `${shift.notes}\n${dto.notes}` : dto.notes) : shift.notes,
    });

    const runningTotals = await this.shiftsRepo.calculateShiftRunningTotals(auth.schoolId, shift.id);

    return {
      ...updated,
      runningTotals,
    };
  }

  /**
   * List cashier shifts with filtering and pagination.
   */
  async listShifts(userId: string, dto: QueryCashierShiftsDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    const effectiveCampusId = auth.isCampusRestricted
      ? auth.authorizedCampusId
      : dto.campusId || null;

    return this.shiftsRepo.findShifts({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      campusId: effectiveCampusId,
      cashierId: dto.cashierId,
      status: dto.status,
      fromDate: dto.fromDate,
      toDate: dto.toDate,
      page: dto.page,
      limit: dto.limit,
    });
  }
}

