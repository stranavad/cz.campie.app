import { Module } from '@nestjs/common';

import { ExportVedouciHandler } from './export/export-vedouci.handler.ts';
import { VedouciExportService } from './export/services/vedouci-export.service.ts';
import { VedouciExportController } from './export/vedouci-export.controller.ts';
import { VedouciService } from './vedouci/services/vedouci.service.ts';
import { VedouciController } from './vedouci/vedouci.controller.ts';

@Module({
  controllers: [VedouciController, VedouciExportController],
  providers: [VedouciService, VedouciExportService, ExportVedouciHandler],
  exports: [VedouciService, VedouciExportService],
})
export class VedouciModule {}
