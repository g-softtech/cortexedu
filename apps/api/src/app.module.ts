import { Module } from "@nestjs/common";
import { IdentityModule } from "./modules/identity/identity.module.js";

@Module({
  imports: [IdentityModule],
})
export class AppModule {}
