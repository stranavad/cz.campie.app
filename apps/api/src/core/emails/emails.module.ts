import { Global, Module } from '@nestjs/common';

import { BulkMailThrottle } from './bulk-mail-throttle.ts';
import { EmailService } from './email.service.ts';

@Global()
@Module({
  providers: [EmailService, BulkMailThrottle],
  exports: [EmailService, BulkMailThrottle],
})
export class EmailsModule {}
