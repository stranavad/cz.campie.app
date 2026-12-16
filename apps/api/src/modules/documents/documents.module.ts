import { Module } from '@nestjs/common';

import { CampsModule } from '../camps/camps.module.ts';
import { DocumentTypeController } from './document-type/document-type.controller.ts';
import { DocumentTypeService } from './document-type/services/document-type.service.ts';
import { AdminGeneratedDocumentsController } from './generated/admin-generated-documents.controller.ts';
import { GuardianGeneratedDocumentsController } from './generated/guardian-generated-documents.controller.ts';
import { GeneratedDocumentService } from './generated/services/generated-document.service.ts';
import { AdminPdfJobsController } from './pdf-jobs/admin-pdf-jobs.controller.ts';
import { GeneratePdfHandler } from './pdf-jobs/generate-pdf.handler.ts';
import { GuardianPdfJobsController } from './pdf-jobs/guardian-pdf-jobs.controller.ts';
import { GeneratedPdfJobService } from './pdf-jobs/services/generated-pdf-job.service.ts';
import { SendDocumentReturnedHandler } from './review/document-returned.handler.ts';
import { DocumentReviewController } from './review/document-review.controller.ts';
import { DocumentReviewService } from './review/services/document-review.service.ts';
import { GuardianDocumentsController } from './upload/guardian-documents.controller.ts';
import { GuardianDocumentService } from './upload/services/guardian-document.service.ts';

@Module({
  imports: [CampsModule],
  controllers: [
    DocumentTypeController,
    GuardianDocumentsController,
    DocumentReviewController,
    AdminPdfJobsController,
    GuardianPdfJobsController,
    AdminGeneratedDocumentsController,
    GuardianGeneratedDocumentsController,
  ],
  providers: [
    DocumentTypeService,
    GuardianDocumentService,
    DocumentReviewService,
    SendDocumentReturnedHandler,
    GeneratedPdfJobService,
    GeneratePdfHandler,
    GeneratedDocumentService,
  ],
  exports: [DocumentTypeService, GeneratedPdfJobService],
})
// Named apart from the core DocumentsModule, which renders generated documents.
export class CampDocumentsModule {}
