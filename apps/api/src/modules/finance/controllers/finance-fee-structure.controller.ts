import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../identity/guards/jwt-auth.guard.js";
import { FeeStructureService } from "../services/fee-structure.service.js";
import {
  CreateFeeStructureDto,
  UpdateFeeStructureDto,
  CloneFeeStructuresDto,
  QueryFeeStructuresDto,
} from "../dto/finance.dto.js";

@Controller("api/v1/finance/fee-structures")
@UseGuards(JwtAuthGuard)
export class FinanceFeeStructureController {
  constructor(private readonly feeService: FeeStructureService) {}

  @Get()
  async getFeeStructures(@Req() req: any, @Query() query: QueryFeeStructuresDto) {
    const data = await this.feeService.getFeeStructures(req.user.sub, query);
    return { success: true, data };
  }

  @Get(":id")
  async getFeeStructureById(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string
  ) {
    const data = await this.feeService.getFeeStructureById(req.user.sub, schoolId, id);
    return { success: true, data };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createFeeStructure(@Req() req: any, @Body() dto: CreateFeeStructureDto) {
    const data = await this.feeService.createFeeStructure(req.user.sub, dto);
    return { success: true, data };
  }

  @Put(":id")
  @HttpCode(HttpStatus.OK)
  async updateFeeStructure(
    @Req() req: any,
    @Param("id") id: string,
    @Query("schoolId") schoolId: string,
    @Body() dto: UpdateFeeStructureDto
  ) {
    const data = await this.feeService.updateFeeStructure(req.user.sub, schoolId, id, dto);
    return { success: true, data };
  }

  @Post("clone")
  @HttpCode(HttpStatus.OK)
  async cloneFeeStructures(@Req() req: any, @Body() dto: CloneFeeStructuresDto) {
    const data = await this.feeService.cloneFeeStructures(req.user.sub, dto);
    return { success: true, data };
  }
}

