import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { GradebookConfigModule } from "../gradebook-config/gradebook-config.module.js";
import { AttendanceModule } from "../attendance/attendance.module.js";
import {
  GradebookWorkflowController,
  StudentResultsVisibilityController,
} from "./controllers/gradebook-workflow.controller.js";
import { ReportCardController } from "./controllers/report-card.controller.js";
import { ReportCardCommentController } from "./controllers/report-card-comment.controller.js";
import { GradebookWorkflowService } from "./services/gradebook-workflow.service.js";
import { ReportCardService } from "./services/report-card.service.js";
import { IndividualizedCommentsService } from "./services/individualized-comments.service.js";

@Module({
  imports: [IdentityModule, GradebookConfigModule, AttendanceModule],
  controllers: [
    GradebookWorkflowController,
    StudentResultsVisibilityController,
    ReportCardController,
    ReportCardCommentController,
  ],
  providers: [
    GradebookWorkflowService,
    ReportCardService,
    IndividualizedCommentsService,
  ],
  exports: [
    GradebookWorkflowService,
    ReportCardService,
    IndividualizedCommentsService,
  ],
})
export class GradebookWorkflowModule {}
