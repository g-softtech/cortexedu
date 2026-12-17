import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

// Auto-load staging environment if present
const stagingEnvCandidates = [
  path.resolve(process.cwd(), ".env.staging"),
  path.resolve(process.cwd(), "apps/api/.env.staging"),
  path.resolve(__dirname, "../.env.staging"),
  path.resolve(__dirname, "../../apps/api/.env.staging"),
];
for (const cand of stagingEnvCandidates) {
  if (fs.existsSync(cand)) {
    dotenv.config({ path: cand });
    break;
  }
}

// Auto-load .env or .env.development prior to server creation
dotenv.config({ path: path.resolve(process.cwd(), ".env.development") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env.development") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module.js";
import { isCorsOriginAllowed, resolveCorsOrigins } from "./modules/common/cors.helper.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Enable class-validator
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Configure environment-driven CORS for web frontend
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

  const port = process.env.PORT || 3005;
  await app.listen(port);
  const dbTarget = (process.env.DATABASE_URL || '').split('/').pop()?.split('?')[0] || 'unknown';
  console.log(`[SchoolOS v2 API] Listening on http://localhost:${port} (Database: ${dbTarget})`);
}

bootstrap();
