import { Module } from '@nestjs/common';

import { HealthFormController } from './health-form/health-form.controller.ts';
import { HealthFormService } from './health-form/services/health-form.service.ts';
import { GuardianHealthRecordController } from './health-record/guardian-health-record.controller.ts';
import { GuardianHealthRecordService } from './health-record/services/guardian-health-record.service.ts';

@Module({
  controllers: [HealthFormController, GuardianHealthRecordController],
  providers: [HealthFormService, GuardianHealthRecordService],
  exports: [HealthFormService, GuardianHealthRecordService],
})
export class CampHealthModule {}
