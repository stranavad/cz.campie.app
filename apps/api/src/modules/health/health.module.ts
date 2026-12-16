import { Module } from '@nestjs/common';

import { HealthFormController } from './health-form/health-form.controller.ts';
import { HealthFormService } from './health-form/services/health-form.service.ts';

@Module({
  controllers: [HealthFormController],
  providers: [HealthFormService],
  exports: [HealthFormService],
})
export class CampHealthModule {}
