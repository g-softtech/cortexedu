import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { GradebookConfigController } from "./controllers/gradebook-config.controller.js";
import { GradebookConfigRepository } from "./repositories/gradebook-config.repository.js";
import { GradingScaleValidationService } from "./services/grading-scale-validation.service.js";
import { GradebookAuthService } from "./services/gradebook-auth.service.js";
import { GradingScaleService } from "./services/grading-scale.service.js";
import { AssessmentTypeService } from "./services/assessment-type.service.js";
import { AssessmentComponentService } from "./services/assessment-component.service.js";
import { ResultsEngineService } from "./services/results-engine.service.js";
import { SchoolBrandingService } from "./services/school-branding.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [GradebookConfigController],
  providers: [
    GradebookConfigRepository,
    GradingScaleValidationService,
    GradebookAuthService,
    GradingScaleService,
    AssessmentTypeService,
    AssessmentComponentService,
    ResultsEngineService,
    SchoolBrandingService,
  ],
  exports: [
    GradebookConfigRepository,
    GradingScaleValidationService,
    GradebookAuthService,
    GradingScaleService,
    AssessmentTypeService,
    AssessmentComponentService,
    ResultsEngineService,
    SchoolBrandingService,
  ],
})
export class GradebookConfigModule {}
