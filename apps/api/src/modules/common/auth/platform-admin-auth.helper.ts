import { ForbiddenException } from "@nestjs/common";
import { db, PlatformRole } from "@schoolos/database";

export interface VerifiedDbPlatformUser {
  id: string;
  email: string;
  platformRole: PlatformRole;
  isActive: boolean;
  isSuspended: boolean;
}

/**
 * Fetches current user account status and platformRole directly from PostgreSQL.
 * Rejects missing, inactive, or suspended accounts even if an existing JWT is still unexpired.
 */
export async function getVerifiedActiveDbUser(
  userId: string | undefined | null
): Promise<VerifiedDbPlatformUser> {
  if (!userId || !userId.trim()) {
    throw new ForbiddenException("Authentication required.");
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      platformRole: true,
      isActive: true,
      isSuspended: true,
    },
  });

  if (!user || !user.isActive || user.isSuspended) {
    throw new ForbiddenException("Identity not authorized, inactive, or suspended.");
  }

  return user;
}

/**
 * Verifies the authenticated user currently holds one of the allowed platform roles
 * in PostgreSQL (never trusting stale JWT platformRole claims).
 */
export async function verifyDatabasePlatformRole(
  userId: string | undefined | null,
  allowedRoles: PlatformRole[] = [PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_OPERATOR],
  forbiddenMessage = "Platform administrator authorization is required."
): Promise<VerifiedDbPlatformUser> {
  const user = await getVerifiedActiveDbUser(userId);
  if (!allowedRoles.includes(user.platformRole)) {
    throw new ForbiddenException(forbiddenMessage);
  }
  return user;
}
