import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { OrganisationsModule } from '../organisations/organisations.module.ts';
import { HealthFormController } from './health-form/health-form.controller.ts';
import { HealthFormService } from './health-form/services/health-form.service.ts';
import { AdminHealthRecordController } from './health-record/admin-health-record.controller.ts';
import { GuardianHealthRecordController } from './health-record/guardian-health-record.controller.ts';
import { SendHealthRecordReopenedHandler } from './health-record/health-record-reopened.handler.ts';
import { AdminHealthRecordService } from './health-record/services/admin-health-record.service.ts';
import { GuardianHealthRecordService } from './health-record/services/guardian-health-record.service.ts';
import { AdminHealthLogController } from './log/admin-health-log.controller.ts';
import { GuardianHealthLogController } from './log/guardian-health-log.controller.ts';
import { SendHealthIncidentSharedHandler } from './log/health-incident-shared.handler.ts';
import { AdminHealthLogService } from './log/services/admin-health-log.service.ts';
import { GuardianHealthLogService } from './log/services/guardian-health-log.service.ts';

@Module({
  imports: [CampsModule, OrganisationsModule],
  controllers: [
    HealthFormController,
    GuardianHealthRecordController,
    AdminHealthRecordController,
    AdminHealthLogController,
    GuardianHealthLogController,
  ],
  providers: [
    HealthFormService,
    GuardianHealthRecordService,
    AdminHealthRecordService,
    SendHealthRecordReopenedHandler,
    AdminHealthLogService,
    GuardianHealthLogService,
    SendHealthIncidentSharedHandler,
  ],
  exports: [
    HealthFormService,
    GuardianHealthRecordService,
    AdminHealthRecordService,
    AdminHealthLogService,
    GuardianHealthLogService,
  ],
})
export class CampHealthModule {}
