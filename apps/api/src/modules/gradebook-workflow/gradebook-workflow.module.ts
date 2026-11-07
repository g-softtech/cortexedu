import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { GradebookConfigModule } from "../gradebook-config/gradebook-config.module.js";
import {
  GradebookWorkflowController,
  StudentResultsVisibilityController,
} from "./controllers/gradebook-workflow.controller.js";
import { ReportCardController } from "./controllers/report-card.controller.js";
import { GradebookWorkflowService } from "./services/gradebook-workflow.service.js";
import { ReportCardService } from "./services/report-card.service.js";

@Module({
  imports: [IdentityModule, GradebookConfigModule],
  controllers: [
    GradebookWorkflowController,
    StudentResultsVisibilityController,
    ReportCardController,
  ],
  providers: [GradebookWorkflowService, ReportCardService],
  exports: [GradebookWorkflowService, ReportCardService],
})
export class GradebookWorkflowModule {}
