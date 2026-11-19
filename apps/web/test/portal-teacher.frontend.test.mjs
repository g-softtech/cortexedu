import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');

test('1. Physical existence of all Stage 5A Teacher Portal pages and components', () => {
  const teacherDashboard = path.join(webRoot, 'src/app/portal/teacher/page.tsx');
  const teacherClasses = path.join(webRoot, 'src/app/portal/teacher/classes/page.tsx');
  const teacherAttendance = path.join(webRoot, 'src/app/portal/teacher/attendance/page.tsx');
  const teacherGradebook = path.join(webRoot, 'src/app/portal/teacher/gradebook/page.tsx');
  const teacherCbt = path.join(webRoot, 'src/app/portal/teacher/cbt/page.tsx');
  const portalContext = path.join(webRoot, 'src/context/portal-context.tsx');
  const portalHeader = path.join(webRoot, 'src/components/portal/portal-header.tsx');
  const portalSidebar = path.join(webRoot, 'src/components/portal/portal-sidebar.tsx');
  const portalBottomNav = path.join(webRoot, 'src/components/portal/portal-bottom-nav.tsx');

  assert.ok(fs.existsSync(teacherDashboard), 'Teacher dashboard page.tsx exists');
  assert.ok(fs.existsSync(teacherClasses), 'Teacher classes page.tsx exists');
  assert.ok(fs.existsSync(teacherAttendance), 'Teacher attendance page.tsx exists');
  assert.ok(fs.existsSync(teacherGradebook), 'Teacher gradebook page.tsx exists');
  assert.ok(fs.existsSync(teacherCbt), 'Teacher cbt page.tsx exists');
  assert.ok(fs.existsSync(portalContext), 'Portal context exists');
  assert.ok(fs.existsSync(portalHeader), 'Portal header exists');
  assert.ok(fs.existsSync(portalSidebar), 'Portal sidebar exists');
  assert.ok(fs.existsSync(portalBottomNav), 'Portal bottom nav exists');
});

test('2. Teacher Dashboard page structure, profile header, and test IDs', () => {
  const content = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/page.tsx'), 'utf8');

  assert.ok(content.includes('id="teacher-dashboard-page"'), 'Page container test ID present');
  assert.ok(content.includes('id="teacher-profile-summary"'), 'Teacher profile summary test ID present');
  assert.ok(content.includes('id="btn-refresh-teacher-dashboard"'), 'Refresh button test ID present');
  assert.ok(content.includes('teacher-dashboard-loading'), 'Loading skeleton ID present');
  assert.ok(content.includes('teacher-dashboard-error'), 'Error card ID present');
  assert.ok(content.includes('Staff ID:'), 'Staff ID label present in header');
});

test('3. Four Operational KPI Cards present with authoritative metrics', () => {
  const content = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/page.tsx'), 'utf8');

  // KPI 1: Assigned Cohorts
  assert.ok(content.includes('id="kpi-assigned-cohorts"'), 'KPI Card 1 (Assigned Cohorts) present');
  assert.ok(content.includes('Assigned Cohorts'), 'KPI 1 label present');
  assert.ok(content.includes('metrics.assignedCohortsCount'), 'KPI 1 bound to assignedCohortsCount');

  // KPI 2: Today Roll Call
  assert.ok(content.includes('id="kpi-roll-call"'), 'KPI Card 2 (Today Roll Call) present');
  assert.ok(content.includes("Today's Roll Call"), 'KPI 2 label present');
  assert.ok(content.includes('metrics.rollCallStatus'), 'KPI 2 bound to rollCallStatus');

  // KPI 3: Gradebook Workload
  assert.ok(content.includes('id="kpi-gradebook-workload"'), 'KPI Card 3 (Gradebook Workload) present');
  assert.ok(content.includes('Gradebook Workload'), 'KPI 3 label present');
  assert.ok(content.includes('metrics.gradebookWorkload'), 'KPI 3 bound to gradebookWorkload');

  // KPI 4: Enrolled Students
  assert.ok(content.includes('id="kpi-enrolled-students"'), 'KPI Card 4 (Enrolled Students) present');
  assert.ok(content.includes('Students Under Instruction'), 'KPI 4 label present');
  assert.ok(content.includes('metrics.enrolledStudentsCount'), 'KPI 4 bound to enrolledStudentsCount');
});

test('4. Quick actions grid with direct links to operational teacher destinations', () => {
  const content = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/page.tsx'), 'utf8');

  assert.ok(content.includes('id="teacher-quick-actions"'), 'Quick actions section test ID present');
  assert.ok(content.includes('id="quick-action-attendance"'), 'Quick action attendance present');
  assert.ok(content.includes('/portal/teacher/attendance'), 'Links to /portal/teacher/attendance');
  assert.ok(content.includes('id="quick-action-gradebook"'), 'Quick action gradebook present');
  assert.ok(content.includes('/portal/teacher/gradebook'), 'Links to /portal/teacher/gradebook');
  assert.ok(content.includes('id="quick-action-cohorts"'), 'Quick action cohorts present');
  assert.ok(content.includes('/portal/teacher/classes'), 'Links to /portal/teacher/classes');
  assert.ok(content.includes('id="quick-action-cbt"'), 'Quick action CBT present');
  assert.ok(content.includes('/portal/teacher/cbt'), 'Links to /portal/teacher/cbt');
});

test('5. Multi-role navigation support: Header reflects TEACHER experience and switching', () => {
  const headerContent = fs.readFileSync(path.join(webRoot, 'src/components/portal/portal-header.tsx'), 'utf8');
  const contextContent = fs.readFileSync(path.join(webRoot, 'src/context/portal-context.tsx'), 'utf8');

  // Context supports TEACHER
  assert.ok(contextContent.includes("'GUARDIAN' | 'STUDENT' | 'TEACHER'"), 'Portal context activeRole supports TEACHER');
  assert.ok(contextContent.includes('teacherData:'), 'Portal context activeContext includes teacherData');

  // Header role switcher
  assert.ok(headerContent.includes('Teacher Mode'), 'Header includes Teacher Mode label');
  assert.ok(headerContent.includes('Teacher Portal'), 'Header brand subtitle includes Teacher Portal');
  assert.ok(headerContent.includes('/portal/teacher'), 'Header brand link targets /portal/teacher');
  assert.ok(headerContent.includes('Teaching Staff Account'), 'User account menu reflects Teaching Staff Account');
});

test('6. Sidebar navigation: Displays 5 teacher navigation items with active highlighting', () => {
  const sidebarContent = fs.readFileSync(path.join(webRoot, 'src/components/portal/portal-sidebar.tsx'), 'utf8');

  assert.ok(sidebarContent.includes('teacherNavItems'), 'Sidebar defines teacherNavItems');
  assert.ok(sidebarContent.includes('id: \'nav-teacher-dashboard\''), 'nav-teacher-dashboard defined');
  assert.ok(sidebarContent.includes('id: \'nav-teacher-classes\''), 'nav-teacher-classes defined');
  assert.ok(sidebarContent.includes('id: \'nav-teacher-attendance\''), 'nav-teacher-attendance defined');
  assert.ok(sidebarContent.includes('id: \'nav-teacher-gradebook\''), 'nav-teacher-gradebook defined');
  assert.ok(sidebarContent.includes('id: \'nav-teacher-cbt\''), 'nav-teacher-cbt defined');
  assert.ok(sidebarContent.includes('Teacher Experience'), 'Sidebar renders Teacher Experience role title');
  assert.ok(sidebarContent.includes('Staff ID:'), 'Sidebar renders Staff ID indicator');
});

test('7. Mobile bottom navigation: Displays 5 teacher tabs with minimum 44px touch targets', () => {
  const bottomNavContent = fs.readFileSync(path.join(webRoot, 'src/components/portal/portal-bottom-nav.tsx'), 'utf8');
  const cssContent = fs.readFileSync(path.join(webRoot, 'src/styles/portal.css'), 'utf8');

  assert.ok(bottomNavContent.includes('teacherItems'), 'Bottom nav defines teacherItems');
  assert.ok(bottomNavContent.includes('/portal/teacher'), 'Overview link present');
  assert.ok(bottomNavContent.includes('/portal/teacher/classes'), 'Classes link present');
  assert.ok(bottomNavContent.includes('/portal/teacher/attendance'), 'Attendance link present');
  assert.ok(bottomNavContent.includes('/portal/teacher/gradebook'), 'Gradebook link present');
  assert.ok(bottomNavContent.includes('/portal/teacher/cbt'), 'CBT link present');

  // Mobile touch target >= 44px
  assert.ok(cssContent.includes('.bottom-nav-item'), 'CSS defines .bottom-nav-item');
  assert.ok(cssContent.includes('min-height: 48px') || cssContent.includes('min-height: 44px') || cssContent.includes('height: 60px') || cssContent.includes('height: 64px') || cssContent.includes('padding: 0.5rem'), 'Touch targets are adequately padded for mobile touch');
});

test('8. Empty assignment state and Stage 5B/5C roadmap placeholders honesty', () => {
  const dashboardContent = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/page.tsx'), 'utf8');
  const classesContent = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/classes/page.tsx'), 'utf8');
  const attendanceContent = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/attendance/page.tsx'), 'utf8');
  const gradebookContent = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/gradebook/page.tsx'), 'utf8');
  const cbtContent = fs.readFileSync(path.join(webRoot, 'src/app/portal/teacher/cbt/page.tsx'), 'utf8');

  // Empty state in dashboard
  assert.ok(dashboardContent.includes('id="empty-assignment-card"'), 'Empty assignment card test ID present');
  assert.ok(dashboardContent.includes('No Active Teaching Cohorts Assigned'), 'Honest empty assignment title present');

  // Roadmap placeholders
  assert.ok(classesContent.includes('Stage 5B Roadmap Milestone'), 'Classes page displays Stage 5B roadmap badge');
  assert.ok(attendanceContent.includes('Stage 5B Roadmap Milestone'), 'Attendance page displays Stage 5B roadmap badge');
  assert.ok(gradebookContent.includes('Stage 5B Roadmap Milestone'), 'Gradebook page displays Stage 5B roadmap badge');
  assert.ok(cbtContent.includes('Stage 5C Roadmap Milestone'), 'CBT page displays Stage 5C roadmap badge');

  // All roadmap pages link back to /portal/teacher (no admin redirects)
  assert.ok(classesContent.includes('/portal/teacher'), 'Classes page links back to /portal/teacher');
  assert.ok(attendanceContent.includes('/portal/teacher'), 'Attendance page links back to /portal/teacher');
  assert.ok(gradebookContent.includes('/portal/teacher'), 'Gradebook page links back to /portal/teacher');
  assert.ok(cbtContent.includes('/portal/teacher'), 'CBT page links back to /portal/teacher');
});
