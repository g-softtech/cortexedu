# SchoolOS v2.0 — Greenfield Rebuild

Enterprise multi-tenant operating system for schools and education networks.

## Workspace Layout

- `apps/api`: NestJS modular backend service (Port 3005).
- `apps/web`: Next.js frontend application with bespoke design system (Port 3002).
- `packages/database`: Prisma schema, migrations, and tenant-scoped query extensions.
- `docs`: Architectural specifications, schema designs, and audit logs.

## Safeguards & Isolation

- **Isolated Development Database:** Dedicated local PostgreSQL database `schoolos_v2_dev`.
- **Port Separation:**
  - API: `http://localhost:3005`
  - Frontend: `http://localhost:3002`
  - Port 3000 is reserved for legacy processes.
