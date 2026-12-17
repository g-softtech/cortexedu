-- Additive-only migration: add ROLE_PROVISIONED to AuditAction enum
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ROLE_PROVISIONED';
