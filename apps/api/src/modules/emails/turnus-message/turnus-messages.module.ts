import { Module } from '@nestjs/common';

import { CampsModule } from '../../camps/camps.module.ts';
import { RegistrationsModule } from '../../registrations/registrations.module.ts';
import { SendTestTurnusMessageHandler } from './send-test-turnus-message.handler.ts';
import { SendTurnusMessageHandler } from './send-turnus-message.handler.ts';
import { TurnusMessageService } from './services/turnus-message.service.ts';
import { TurnusMessageController } from './turnus-message.controller.ts';

@Module({
  imports: [CampsModule, RegistrationsModule],
  controllers: [TurnusMessageController],
  providers: [TurnusMessageService, SendTurnusMessageHandler, SendTestTurnusMessageHandler],
  exports: [TurnusMessageService],
})
export class TurnusMessagesModule {}
