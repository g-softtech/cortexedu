import { Module } from "@nestjs/common";
import { IdentityModule } from "./modules/identity/identity.module.js";
import { AcademicsModule } from "./modules/academics/academics.module.js";
import { StudentsModule } from "./modules/students/students.module.js";
import { AdmissionsModule } from "./modules/admissions/admissions.module.js";
import { StaffModule } from "./modules/staff/staff.module.js";
import { DepartmentModule } from "./modules/departments/department.module.js";
import { SubjectModule } from "./modules/subjects/subject.module.js";
import { TeacherAssignmentModule } from "./modules/teacher-assignments/teacher-assignment.module.js";
import { ClassCurriculumModule } from "./modules/class-curriculum/class-curriculum.module.js";
import { GradebookConfigModule } from "./modules/gradebook-config/gradebook-config.module.js";
import { TeacherGradebookModule } from "./modules/teacher-gradebook/teacher-gradebook.module.js";
import { GradebookWorkflowModule } from "./modules/gradebook-workflow/gradebook-workflow.module.js";
import { CBTModule } from "./modules/cbt/cbt.module.js";
import { AttendanceModule } from "./modules/attendance/attendance.module.js";
import { FinanceModule } from "./modules/finance/finance.module.js";
import { PortalModule } from "./modules/portal/portal.module.js";
import { HomeworkModule } from "./modules/homework/homework.module.js";
import { TimetableModule } from "./modules/timetable/timetable.module.js";
import { MarketplaceModule } from "./modules/marketplace/marketplace.module.js";
import { WebsiteModule } from "./modules/website/website.module.js";
import { PlatformSchoolsModule } from "./modules/platform-schools/platform-schools.module.js";
import { SupportAccessModule } from "./modules/common/auth/support-access.module.js";
import { SchoolSetupModule } from "./modules/school-setup/school-setup.module.js";
import { HealthController } from "./health.controller.js";
import { InternalCronController } from "./modules/common/cron/internal-cron.controller.js";

@Module({
  imports: [
    IdentityModule,
    AcademicsModule,
    StudentsModule,
    AdmissionsModule,
    StaffModule,
    DepartmentModule,
    SubjectModule,
    TeacherAssignmentModule,
    ClassCurriculumModule,
    GradebookConfigModule,
    TeacherGradebookModule,
    GradebookWorkflowModule,
    CBTModule,
    AttendanceModule,
    FinanceModule,
    PortalModule,
    HomeworkModule,
    TimetableModule,
    MarketplaceModule,
    WebsiteModule,
    PlatformSchoolsModule,
    SupportAccessModule,
    SchoolSetupModule,
  ],
  controllers: [HealthController, InternalCronController],
})
export class AppModule {}
