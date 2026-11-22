import { Module } from "@nestjs/common";
import { IdentityModule } from "./modules/identity/identity.module.js";
import { AcademicsModule } from "./modules/academics/academics.module.js";
import { StudentsModule } from "./modules/students/students.module.js";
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
import { HealthController } from "./health.controller.js";

@Module({
  imports: [
    IdentityModule,
    AcademicsModule,
    StudentsModule,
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
  ],
  controllers: [HealthController],
})
export class AppModule {}
