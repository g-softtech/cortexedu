const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('../apps/api/node_modules/@schoolos/database');

const ids = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture-ids.json'), 'utf8'));

const prisma = new PrismaClient({
  datasources: {
    db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_disposable_e2e' },
  },
});

async function main() {
  const [db] = await prisma.$queryRaw`SELECT current_database() as db;`;
  if (db.db !== 'schoolos_v2_disposable_e2e') {
    throw new Error('Must run on disposable clone!');
  }

  // Delete all audit logs
  await prisma.scoreAuditLog.deleteMany({ where: { tenantId: ids.tenantId } });

  // Delete non-Marie Curie scores and results
  await prisma.assessmentScore.deleteMany({
    where: {
      tenantId: ids.tenantId,
      id: { not: ids.stu3ScoreId },
    },
  });

  await prisma.subjectResult.deleteMany({
    where: {
      tenantId: ids.tenantId,
      id: { not: ids.stu3SubjectResultId },
    },
  });

  // Ensure Marie Curie is set to 18.00 / CBT_MANUAL_OVERRIDE
  await prisma.assessmentScore.updateMany({
    where: { id: ids.stu3ScoreId },
    data: {
      score: 18.00,
      provenance: 'CBT_MANUAL_OVERRIDE',
    },
  });

  await prisma.subjectResult.updateMany({
    where: { id: ids.stu3SubjectResultId },
    data: {
      totalScore: 18.00,
      letterGrade: 'A',
    },
  });

  console.log('✓ Stage 6 fixture state reset to pristine!');
  await prisma.$disconnect();
}

main().catch(console.error);
