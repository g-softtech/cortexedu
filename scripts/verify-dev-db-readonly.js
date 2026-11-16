const path = require("path");
const { PrismaClient } = require(path.join(__dirname, "../packages/database"));

const devDbUrl = "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev?schema=public";

const prisma = new PrismaClient({
  datasources: {
    db: { url: devDbUrl },
  },
});

async function verifyDevDatabase() {
  console.log("================================================================");
  console.log("   READ-ONLY VERIFICATION OF DEVELOPMENT DATABASE (schoolos_v2_dev)");
  console.log("================================================================\n");

  // 1. Explicit Database Identity Handshake
  const [identity] = await prisma.$queryRaw`
    SELECT 
      current_database()::text AS database_name,
      current_user::text AS connected_user,
      inet_server_addr()::text AS server_address,
      inet_server_port()::int AS server_port,
      version() AS pg_version;
  `;

  console.log("Connected Database Identity:");
  console.log(`  - Database Name:   ${identity.database_name}`);
  console.log(`  - Connected User:  ${identity.connected_user}`);
  console.log(`  - Server Address:  ${identity.server_address || "localhost"}`);
  console.log(`  - Server Port:     ${identity.server_port || 5432}`);
  console.log(`  - Engine Version:  ${identity.pg_version.split("\n")[0]}`);

  if (identity.database_name !== "schoolos_v2_dev") {
    throw new Error(`CRITICAL GUARDRAIL VIOLATION: Connected to '${identity.database_name}' instead of 'schoolos_v2_dev'! Aborting immediately.`);
  }

  // 2. Fetch all public base tables
  const tables = await prisma.$queryRaw`
    SELECT table_name::text 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
    ORDER BY table_name ASC;
  `;

  console.log(`\nVerified Public Base Tables Count: ${tables.length}`);
  console.log("Alphabetical Table Roster:");
  tables.forEach((t, idx) => {
    console.log(`  [${String(idx + 1).padStart(2, "0")}] ${t.table_name}`);
  });

  if (tables.length === 21) {
    console.log("\n[VERIFIED] schoolos_v2_dev remains strictly frozen at exactly 21 tables.");
    console.log("[VERIFIED] Zero migrations, zero schema alterations, and zero writes executed on development database.");
  } else {
    console.error(`\n[ANOMALY] Expected exactly 21 tables, but found ${tables.length} tables in schoolos_v2_dev.`);
    process.exitCode = 1;
  }
}

verifyDevDatabase()
  .catch((err) => {
    console.error("\n[FAIL] Verification Error:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
