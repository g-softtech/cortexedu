import { Module } from "@nestjs/common";
import { IdentityModule } from "./modules/identity/identity.module.js";
import { AcademicsModule } from "./modules/academics/academics.module.js";

@Module({
  imports: [IdentityModule, AcademicsModule],
})
export class AppModule {}
