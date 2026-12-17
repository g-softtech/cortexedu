import {
  Controller,
  Put,
  Get,
  Req,
  Res,
  Query,
  Inject,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { IStorageProvider } from "../interfaces/storage.provider.interface.js";
import { LocalStorageProvider } from "../providers/local-storage.provider.js";
import {
  STORAGE_PROVIDER_TOKEN,
  MAX_DOCUMENT_SIZE_BYTES,
} from "../constants/website.constants.js";

@Controller("api/v1/website/media")
export class WebsiteLocalMediaController {
  constructor(
    @Inject(STORAGE_PROVIDER_TOKEN)
    private readonly storageProvider: IStorageProvider
  ) {}

  @Put("local-upload")
  @HttpCode(HttpStatus.OK)
  async handleLocalUpload(
    @Req() req: Request & { rawBody?: Buffer },
    @Query("key") key?: string,
    @Query("expires") expiresStr?: string,
    @Query("mime") mime?: string,
    @Query("size") sizeStr?: string,
    @Query("token") token?: string
  ) {
    if (!(this.storageProvider instanceof LocalStorageProvider)) {
      throw new NotFoundException("Local upload endpoint is not enabled.");
    }

    if (!key || !expiresStr || !mime || !sizeStr || !token) {
      throw new BadRequestException("Missing signed upload parameters.");
    }

    const expiresAt = Number(expiresStr);
    const fileSizeBytes = Number(sizeStr);
    if (!Number.isInteger(expiresAt) || !Number.isInteger(fileSizeBytes)) {
      throw new BadRequestException("Invalid signed upload numeric parameters.");
    }

    const buffer = await this.readRawBuffer(req, MAX_DOCUMENT_SIZE_BYTES);

    try {
      await this.storageProvider.verifyAndWriteSignedUpload({
        storageKey: key,
        mimeType: mime,
        fileSizeBytes,
        expiresAt,
        token,
        buffer,
      });
    } catch (err: any) {
      const msg = err?.message || "Signed upload rejected.";
      if (/signature|expired|security violation/i.test(msg)) {
        throw new ForbiddenException(msg);
      }
      throw new BadRequestException(msg);
    }

    return { ok: true, storageKey: key };
  }

  @Get("local-file")
  async serveLocalFile(@Query("key") key: string, @Res() res: Response) {
    if (!(this.storageProvider instanceof LocalStorageProvider)) {
      throw new NotFoundException("Local media serving is not enabled.");
    }

    if (!key) {
      throw new BadRequestException("Missing media key.");
    }

    try {
      const { buffer, mimeType } = await this.storageProvider.readPublicObject(key);
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Length", buffer.length.toString());
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.send(buffer);
    } catch (err: any) {
      if (err?.message?.includes("Security violation")) {
        throw new ForbiddenException(err.message);
      }
      throw new NotFoundException("Media asset not found.");
    }
  }

  private readRawBuffer(
    req: Request & { rawBody?: Buffer },
    maxBytes: number
  ): Promise<Buffer> {
    if (req.rawBody && Buffer.isBuffer(req.rawBody)) {
      if (req.rawBody.length > maxBytes) {
        return Promise.reject(new BadRequestException("Payload exceeds maximum allowed size."));
      }
      return Promise.resolve(req.rawBody);
    }

    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;
      req.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxBytes) {
          req.destroy();
          reject(new BadRequestException("Payload exceeds maximum allowed size."));
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", (err) => reject(err));
    });
  }
}
