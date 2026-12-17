import { Global, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { SupportAccessService } from "./support-access.service";
import { SupportAccessReadOnlyInterceptor } from "./support-access-readonly.guard";

@Global()
@Module({
  providers: [
    SupportAccessService,
    {
      provide: APP_INTERCEPTOR,
      useClass: SupportAccessReadOnlyInterceptor,
    },
  ],
  exports: [SupportAccessService],
})
export class SupportAccessModule {}
