import * as dotenv from "dotenv";
import * as path from "path";

// Auto-load .env or .env.development prior to server creation
dotenv.config({ path: path.resolve(process.cwd(), ".env.development") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env.development") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module.js";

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

  // Configure CORS for web frontend (Port 3002)
  app.enableCors({
    origin: ["http://localhost:3002", "http://127.0.0.1:3002"],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-tenant-id", "x-school-id"],
  });

  const port = process.env.PORT || 3005;
  await app.listen(port);
  console.log(`[SchoolOS v2 API] Listening on http://localhost:${port}`);
}

bootstrap();
