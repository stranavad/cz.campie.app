import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { ConsentsModule } from '../consents/consents.module.ts';
import { OddilyController } from './oddil/oddily.controller.ts';
import { OddilyService } from './oddil/services/oddily.service.ts';

@Module({
  imports: [CampsModule, ConsentsModule],
  controllers: [OddilyController],
  providers: [OddilyService],
  exports: [OddilyService],
})
export class OddilyModule {}
