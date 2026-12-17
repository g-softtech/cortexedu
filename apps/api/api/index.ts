import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "../src/app.module.js";
import { isCorsOriginAllowed, resolveCorsOrigins } from "../src/modules/common/cors.helper.js";

let cachedHandler: ((req: any, res: any) => void) | null = null;
let initPromise: Promise<(req: any, res: any) => void> | null = null;

async function getServerlessHandler(): Promise<(req: any, res: any) => void> {
  if (cachedHandler) {
    return cachedHandler;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const app = await NestFactory.create(AppModule, { rawBody: true });
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      const allowedCorsOrigins = resolveCorsOrigins();
      app.enableCors({
        origin: (origin, callback) => {
          if (isCorsOriginAllowed(origin, allowedCorsOrigins)) {
            callback(null, true);
            return;
          }
          callback(new Error(`Origin ${origin} not allowed by CORS`), false);
        },
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "x-tenant-id", "x-school-id"],
      });
      await app.init();
      const expressInstance = app.getHttpAdapter().getInstance();
      cachedHandler = expressInstance;
      return expressInstance;
    })();
  }
  return initPromise;
}

export default async function handler(req: any, res: any) {
  const expressHandler = await getServerlessHandler();
  return expressHandler(req, res);
}
