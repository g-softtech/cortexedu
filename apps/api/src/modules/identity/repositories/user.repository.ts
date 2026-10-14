import { Injectable } from "@nestjs/common";
import { db, User, PlatformRole } from "@schoolos/database";

@Injectable()
export class UserRepository {
  async findByEmail(email: string): Promise<User | null> {
    return db.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
  }

  async findById(id: string): Promise<User | null> {
    return db.user.findUnique({
      where: { id },
    });
  }

  async updateLastLogin(id: string): Promise<void> {
    await db.user.update({
      where: { id },
      data: {
        lastLoginAt: new Date(),
        failedLoginAttempts: 0,
        lockoutUntil: null,
      },
    });
  }

  async recordFailedAttempt(id: string, lockoutDurationMinutes = 15): Promise<number> {
    const user = await db.user.findUnique({ where: { id }, select: { failedLoginAttempts: true } });
    const attempts = (user?.failedLoginAttempts || 0) + 1;
    const data: any = { failedLoginAttempts: attempts };
    if (attempts >= 5) {
      data.lockoutUntil = new Date(Date.now() + lockoutDurationMinutes * 60 * 1000);
    }
    await db.user.update({ where: { id }, data });
    return attempts;
  }
}
