import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { HealthFormController } from './health-form/health-form.controller.ts';
import { HealthFormService } from './health-form/services/health-form.service.ts';
import { AdminHealthRecordController } from './health-record/admin-health-record.controller.ts';
import { GuardianHealthRecordController } from './health-record/guardian-health-record.controller.ts';
import { SendHealthRecordReopenedHandler } from './health-record/health-record-reopened.handler.ts';
import { AdminHealthRecordService } from './health-record/services/admin-health-record.service.ts';
import { GuardianHealthRecordService } from './health-record/services/guardian-health-record.service.ts';

@Module({
  imports: [CampsModule],
  controllers: [HealthFormController, GuardianHealthRecordController, AdminHealthRecordController],
  providers: [
    HealthFormService,
    GuardianHealthRecordService,
    AdminHealthRecordService,
    SendHealthRecordReopenedHandler,
  ],
  exports: [HealthFormService, GuardianHealthRecordService, AdminHealthRecordService],
})
export class CampHealthModule {}
