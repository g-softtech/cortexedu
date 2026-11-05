const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("../apps/api/node_modules/@schoolos/database");

const ids = JSON.parse(fs.readFileSync(path.join(__dirname, "fixture-ids.json"), "utf8"));
const prisma = new PrismaClient({
  datasources: {
    db: { url: "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_disposable_e2e" },
  },
});

async function main() {
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[VERIFY DB] Database: ${dbIdentity.db}`);
  if (dbIdentity.db !== "schoolos_v2_disposable_e2e") {
    throw new Error("Aborted: not connected to disposable clone!");
  }

  const scores = await prisma.assessmentScore.findMany({
    where: { tenantId: ids.tenantId },
    include: {
      subjectResult: {
        include: {
          enrollment: {
            include: {
              student: true,
            },
          },
        },
      },
      auditLogs: true,
    },
    orderBy: { createdAt: "asc" },
  });

  console.log("\n=== ASSESSMENT SCORES FOR FIXTURE TENANT ===");
  for (const s of scores) {
    const student = s.subjectResult.enrollment.student;
    console.log({
      studentNumber: student.studentNumber,
      studentName: `${student.firstName} ${student.lastName}`,
      score: Number(s.score),
      maxScore: Number(s.maxScore),
      provenance: s.provenance,
      subjectResultTotal: Number(s.subjectResult.totalScore),
      subjectResultGrade: s.subjectResult.letterGrade,
      auditLogCount: s.auditLogs.length,
    });
  }

  const allStudents = await prisma.student.findMany({
    where: { tenantId: ids.tenantId },
    include: {
      enrollments: {
        include: {
          subjectResults: {
            include: {
              scores: true,
            },
          },
        },
      },
    },
    orderBy: { studentNumber: "asc" },
  });

  console.log("\n=== ALL COHORT STUDENTS ===");
  for (const stu of allStudents) {
    const scoreCount = stu.enrollments.reduce(
      (acc, enr) => acc + enr.subjectResults.reduce((sAcc, sr) => sAcc + sr.scores.length, 0),
      0
    );
    console.log(`- ${stu.studentNumber} (${stu.firstName} ${stu.lastName}): ${scoreCount} score record(s)`);
  }

  const auditLogs = await prisma.scoreAuditLog.findMany({
    where: { tenantId: ids.tenantId },
    include: { student: true },
  });

  console.log(`\n=== SCORE AUDIT LOGS (${auditLogs.length}) ===`);
  for (const a of auditLogs) {
    console.log({
      student: `${a.student.firstName} ${a.student.lastName}`,
      actorRole: a.actorRole,
      previousScore: a.previousScore !== null ? Number(a.previousScore) : null,
      newScore: a.newScore !== null ? Number(a.newScore) : null,
      reason: a.reason,
    });
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
