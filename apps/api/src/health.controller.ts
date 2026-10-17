import { Controller, Get } from "@nestjs/common";
import { db } from "@schoolos/database";

@Controller("api/v1/health")
export class HealthController {
  @Get()
  async getHealth() {
    try {
      const result = await db.$queryRawUnsafe<Array<{ current_database: string }>>(
        "SELECT current_database();",
      );
      const database = result && result[0] ? result[0].current_database : null;
      return {
        status: "ok",
        database,
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      };
    } catch (err: any) {
      return {
        status: "error",
        error: err.message,
        timestamp: new Date().toISOString(),
      };
    }
  }
}
