import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import {
  GradebookWorkflowController,
  StudentResultsVisibilityController,
} from "./controllers/gradebook-workflow.controller.js";
import { GradebookWorkflowService } from "./services/gradebook-workflow.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    GradebookWorkflowController,
    StudentResultsVisibilityController,
  ],
  providers: [GradebookWorkflowService],
  exports: [GradebookWorkflowService],
})
export class GradebookWorkflowModule {}
