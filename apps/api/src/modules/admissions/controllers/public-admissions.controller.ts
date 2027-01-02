import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { createHmac, timingSafeEqual } from "crypto";
import * as fs from "fs";
import * as path from "path";
import { AdmissionsService } from "../services/admissions.service.js";
import { AdmissionsDocumentsService } from "../services/admissions-documents.service.js";
import {
  ConfirmDocumentUploadDto,
  CreateDocumentUploadIntentDto,
  SubmitPublicApplicationDto,
} from "../dto/admissions.dto.js";

@Controller("api/v1/public/admissions")
export class PublicAdmissionsController {
  constructor(
    private readonly service: AdmissionsService,
    private readonly documentsService: AdmissionsDocumentsService
  ) {}

  @Get("forms/:publicToken")
  async getPublicForm(@Param("publicToken") publicToken: string) {
    const data = await this.service.getPublicForm(publicToken);
    return { success: true, data };
  }

  @Post("applications/:publicToken")
  async submitApplication(
    @Param("publicToken") publicToken: string,
    @Body() dto: SubmitPublicApplicationDto
  ) {
    const data = await this.service.submitPublicApplication(publicToken, dto);
    return { success: true, data };
  }

  @Get("tracking/:trackingToken")
  async trackApplication(@Param("trackingToken") trackingToken: string) {
    const data = await this.service.trackByToken(trackingToken);
    return { success: true, data };
  }

  @Post("tracking/:trackingToken/documents/presign")
  async presignDocumentUpload(
    @Param("trackingToken") trackingToken: string,
    @Body() dto: CreateDocumentUploadIntentDto
  ) {
    const data = await this.documentsService.createUploadIntent(trackingToken, dto);
    return { success: true, data };
  }

  @Post("tracking/:trackingToken/documents/confirm")
  async confirmDocumentUpload(
    @Param("trackingToken") trackingToken: string,
    @Body() dto: ConfirmDocumentUploadDto
  ) {
    const data = await this.documentsService.confirmUpload(trackingToken, dto);
    return { success: true, data };
  }

  @Get("tracking/:trackingToken/documents")
  async listDocuments(@Param("trackingToken") trackingToken: string) {
    const data = await this.documentsService.listDocumentsByTrackingToken(trackingToken);
    return { success: true, data };
  }

  @Get("tracking/:trackingToken/documents/:documentId/download-url")
  async getDocumentDownloadUrl(
    @Param("trackingToken") trackingToken: string,
    @Param("documentId") documentId: string
  ) {
    const data = await this.documentsService.getPublicDownloadUrl(trackingToken, documentId);
    return { success: true, data };
  }

  @Get("local-download")
  async localDownload(@Query("token") token: string, @Res() res: any) {
    if ((process.env.NODE_ENV || "development").toLowerCase() !== "development") {
      throw new NotFoundException("Not found.");
    }
    const parts = String(token || "").split(".");
    if (parts.length !== 2) {
      throw new BadRequestException("Invalid download token.");
    }
    const [payloadB64, sig] = parts;
    const secret = process.env.JWT_SECRET || "local-dev-storage-secret";
    const expectedSig = createHmac("sha256", secret).update(payloadB64).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new BadRequestException("Invalid download token signature.");
    }
    let parsed: { key?: string; filename?: string; exp?: number };
    try {
      parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    } catch {
      throw new BadRequestException("Malformed download token.");
    }
    if (!parsed?.key || !parsed?.exp || Date.now() > parsed.exp) {
      throw new BadRequestException("Download token expired.");
    }
    if (parsed.key.includes("..") || path.isAbsolute(parsed.key)) {
      throw new BadRequestException("Invalid storage key.");
    }
    const baseDir = path.resolve(process.cwd(), "uploads", "website_media");
    const filePath = path.resolve(baseDir, parsed.key);
    if (!filePath.startsWith(baseDir + path.sep) || !fs.existsSync(filePath)) {
      throw new NotFoundException("File not found.");
    }
    const safeName = (parsed.filename || "document").replace(/["\r\n]/g, "_");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    return res.sendFile(filePath);
  }
}
