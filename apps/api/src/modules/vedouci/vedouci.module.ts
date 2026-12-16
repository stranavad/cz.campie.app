import { Module } from '@nestjs/common';

import { VedouciService } from './vedouci/services/vedouci.service.ts';
import { VedouciController } from './vedouci/vedouci.controller.ts';

@Module({
  controllers: [VedouciController],
  providers: [VedouciService],
  exports: [VedouciService],
})
export class VedouciModule {}
