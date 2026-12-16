import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { Transform, type Readable, type TransformCallback } from 'node:stream';
import { Injectable, Logger } from '@nestjs/common';
import archiver, { type Archiver } from 'archiver';
import { asc, eq, inArray } from 'drizzle-orm';
import ExcelJS from 'exceljs';

import { ageOnStart, REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import { MAX_FULL_EXPORT_BYTES, ZIP_CONTENT_TYPE } from '@repo/schema/files';
import {
  chosenOption,
  columnCatalogue,
  formFields,
  withOptionLabels,
  type Answers,
  type AnswerValue,
  type CustomField,
  type FormColumn,
  type FormDefinition,
  type FormField,
} from '@repo/schema/form-engine';
import {
  HEALTH_FIELD_CATALOGUE,
  type HealthFormDefinition,
  type HealthMedication,
  type HealthRecordRowStatus,
  type HealthRecordSource,
  type TickRemovalStatus,
  type TickSide,
} from '@repo/schema/health';
import { allocateUniqueFilePath, allocateUniqueFolder, sanitizeExportSegment } from '@repo/schema/organisations';
import { balanceOf, type PaymentStatus } from '@repo/schema/pricing';
import { invoiceStateOf } from '@repo/schema/registrations';
import { czechDate, czechDateTime, pragueDateOf, type Person } from '@repo/schema/shared';
import { vypisComplianceState, type VypisStatus } from '@repo/schema/vedouci';

import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import type { OrganisationCipher } from '../../../../core/encryption/cipher.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import {
  campLetters,
  consentSignatures,
  documentUploads,
  healthIncidentRevisions,
  healthIncidents,
  healthRecordAttachments,
  internalDocuments,
  invoiceFiles,
  invoiceRequests,
  participantTicks,
  payments,
  registrations,
  vedouciDocuments,
} from '../../../../db/schema.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { AuditEntryRepository } from '../../../../repositories/audit/audit-entry/audit-entry.repository.ts';
import type { CampEntity } from '../../../../repositories/camps/camp/camp.entity.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { HealthFormRepository } from '../../../../repositories/health/health-form/health-form.repository.ts';
import { openHealthIncidentPayload } from '../../../../repositories/health/health-log/health-log-payload.helper.ts';
import { openHealthPayload } from '../../../../repositories/health/health-record/health-record-payload.helper.ts';
import { HealthRecordRepository } from '../../../../repositories/health/health-record/health-record.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import { OrganisationFullExportRepository } from '../../../../repositories/organisations/organisation-full-export/organisation-full-export.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { InvoiceRequestRepository } from '../../../../repositories/registrations/invoice-request/invoice-request.repository.ts';
import { PaymentRepository } from '../../../../repositories/registrations/payment/payment.repository.ts';
import { PriceAdjustmentRepository } from '../../../../repositories/registrations/price-adjustment/price-adjustment.repository.ts';
import {
  RegistrationRepository,
  type GuardianFields,
} from '../../../../repositories/registrations/registration/registration.repository.ts';
import { VedouciRepository } from '../../../../repositories/vedouci/vedouci/vedouci.repository.ts';
import { openCampLetterPayload } from '../../../camp-letters/camp-letter-crypto.ts';
import { openAnswers } from '../../../registrations/answers/sealed-answers.helper.ts';
import {
  healthStandardAnswerText,
  healthStandardLabel,
  standardAnswerText,
  standardLabel,
} from '../../../registrations/answers/standard-field-texts.ts';
import { FULL_EXPORT_TTL_MS } from './organisation-full-export.service.ts';

type Cell = string | number | null;

const AUDIT_BATCH_SIZE = 500;

const PARTICIPANT_STATUS_LABELS = { registered: 'Přihlášen', cancelled: 'Zrušen' } as const;
const PAYMENT_STATUS_LABELS: Readonly<Record<PaymentStatus, string>> = {
  unpaid: 'Nezaplaceno',
  partly_paid: 'Částečně zaplaceno',
  deposit_paid: 'Záloha zaplacena',
  paid: 'Zaplaceno',
  overpaid: 'Přeplaceno',
};
const PAYMENT_SOURCE_LABELS = { manual: 'Platba', gateway: 'Platba kartou', correction: 'Oprava' } as const;
const PAYER_LABELS = { guardian: 'Rodič', company: 'Firma' } as const;
const INVOICE_STATE_LABELS = { to_invoice: 'K vyfakturování', invoiced: 'Vyfakturováno' } as const;
const HEALTH_SOURCE_LABELS: Readonly<Record<HealthRecordSource, string>> = {
  digital: 'Elektronicky',
  paper: 'Papírově',
};
const TICK_SIDE_LABELS: Readonly<Record<TickSide, string>> = { front: 'Přední strana', back: 'Zadní strana' };
const TICK_REMOVAL_LABELS: Readonly<Record<TickRemovalStatus, string>> = {
  removed_whole: 'Vytaženo celé',
  head_left: 'Zůstala hlavička',
  to_doctor: 'K lékaři',
};
const CAMP_LETTER_STATUS_LABELS = {
  pending: 'Čeká na tisk',
  printed: 'Vytištěno',
  declined: 'Zamítnuto',
} as const;
const CAMP_LETTER_WRITER_LABELS = {
  guardian: 'Zákonný zástupce',
  access_email: 'E-mail s přístupem',
  share_link: 'Sdílený odkaz',
} as const;

interface PlannedFileEntry {
  readonly zipPath: string;
  readonly fileId: string;
}

interface PlannedTextEntry {
  readonly zipPath: string;
  readonly content: string;
}

interface DynamicColumn {
  readonly key: string;
  readonly header: string;
}

interface ParticipantSheetRow {
  readonly fixedBeforeForm: Cell[];
  readonly formValues: ReadonlyMap<string, Cell>;
  readonly fixedAfterForm: Cell[];
  readonly healthStatus: string | null;
  readonly healthMedications: string | null;
  readonly healthValues: ReadonlyMap<string, Cell>;
}

interface HealthRecordSheetRow {
  readonly fixed: Cell[];
  readonly healthValues: ReadonlyMap<string, Cell>;
}

function personLabel(person: Person | undefined): string | null {
  if (person === undefined) {
    return null;
  }

  const name = [person.firstName, person.lastName]
    .filter((part): part is string => part !== null && part.trim() !== '')
    .join(' ');

  return name === '' ? person.email : name;
}

function guardianName(guardian: GuardianFields | undefined): string | null {
  return guardian === undefined ? null : `${guardian.firstName} ${guardian.lastName}`;
}

function cellOf(value: AnswerValue | undefined): Cell {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === 'boolean') {
    return value ? 'Ano' : 'Ne';
  }

  if (Array.isArray(value)) {
    return value.join(', ');
  }

  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? czechDate(value) : value;
}

function formatMedications(medications: readonly HealthMedication[]): string | null {
  if (medications.length === 0) {
    return null;
  }

  return medications
    .map((medication) => {
      const details = [medication.purpose, medication.selfAdminister ? 'podává si samo' : null].filter(
        (part): part is string => part !== null && part !== '',
      );

      return `${medication.name} - ${medication.dosage}${details.length > 0 ? ` (${details.join(', ')})` : ''}`;
    })
    .join('; ');
}

function formatHealthStatus(status: HealthRecordRowStatus | 'not_done', source: HealthRecordSource | null): string {
  if (status === 'filled') {
    return source === 'paper' ? 'Vyplněno (na papíře)' : 'Vyplněno';
  }

  if (status === 'in_progress') {
    return 'Rozpracováno';
  }

  return 'Nevyplněno';
}

function formatVypisStatus(status: VypisStatus, issueDate: string | null, turnusStartDate: string): string {
  if (status === 'exempt_pedagogical') {
    return 'Výjimka - pedagogický pracovník';
  }

  if (status === 'exempt_health') {
    return 'Výjimka - zdravotnický pracovník';
  }

  const compliance = vypisComplianceState({ status, issueDate }, turnusStartDate);

  if (compliance === 'ok') {
    return 'Ověřeno';
  }

  if (compliance === 'expired_for_turnus') {
    return 'Neplatný pro turnus';
  }

  return 'Chybí';
}

function addWorksheet(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: readonly string[],
  rows: readonly Cell[][],
): void {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });

  sheet.addRow([...headers]).font = { bold: true };

  for (const row of rows) {
    sheet.addRow([...row]);
  }

  sheet.columns.forEach((column, index) => {
    column.width = Math.min(Math.max((headers[index] ?? '').length + 4, 12), 45);
  });

  if (headers.length > 0) {
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  }
}

async function singleSheetBuffer(name: string, headers: readonly string[], rows: readonly Cell[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();

  addWorksheet(workbook, name, headers, rows);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function collectHealthFormColumns(definitions: readonly HealthFormDefinition[]): {
  readonly columns: DynamicColumn[];
  readonly customFields: Map<string, CustomField>;
} {
  const columns: DynamicColumn[] = [];
  const seen = new Set<string>();
  const customFields = new Map<string, CustomField>();

  for (const definition of definitions) {
    for (const standard of definition.standard) {
      if (standard.state === 'off' || seen.has(standard.key)) {
        continue;
      }

      if (Object.hasOwn(HEALTH_FIELD_CATALOGUE, standard.key)) {
        seen.add(standard.key);
        columns.push({ key: standard.key, header: healthStandardLabel(standard.key) });
      }
    }

    for (const field of definition.custom) {
      customFields.set(field.id, field);

      if (!seen.has(field.id)) {
        seen.add(field.id);
        columns.push({ key: field.id, header: field.label });
      }
    }
  }

  return { columns, customFields };
}

// Builds the Owner's full Organisation encrypted ZIP archive using short batched RLS-scoped units of work
// so Neon / PostgreSQL never holds a long-lived transaction during multi-minute archiving and streaming.
@Injectable()
export class OrganisationFullExportBuilderService {
  private readonly logger = new Logger(OrganisationFullExportBuilderService.name);

  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly exports: OrganisationFullExportRepository,
    private readonly organisations: OrganisationRepository,
    private readonly camps: CampRepository,
    private readonly turnusy: TurnusRepository,
    private readonly registrationForms: RegistrationFormRepository,
    private readonly healthForms: HealthFormRepository,
    private readonly registrations: RegistrationRepository,
    private readonly payments: PaymentRepository,
    private readonly adjustments: PriceAdjustmentRepository,
    private readonly invoiceRequests: InvoiceRequestRepository,
    private readonly oddily: OddilRepository,
    private readonly healthRecords: HealthRecordRepository,
    private readonly vedouci: VedouciRepository,
    private readonly auditEntries: AuditEntryRepository,
    private readonly admins: AdminRepository,
    private readonly encryption: EncryptionService,
    private readonly files: FileService,
    private readonly clock: Clock,
  ) {}

  /**
   * Build the full Organisation archive in short batched transactions, stream-encrypt it to storage, and
   * mark the export record ready with a 1-hour expiry.
   * @param organisationId Organisation id from the job envelope
   * @param exportId full export id
   */
  public async build(organisationId: string, exportId: string): Promise<void> {
    const initial = await this.unitOfWork.run(organisationId, async () => {
      const found = await this.exports.getByIdForUpdate(exportId);

      if (found === null || found.status !== 'pending') {
        return null;
      }

      const organisation = await this.organisations.getByIdOrThrow(organisationId);
      const cipher = await this.encryption.cipher();
      const allCamps = (await this.camps.list()).toSorted((a, b) => a.slug.localeCompare(b.slug));
      const campTurnusy = new Map<string, TurnusEntity[]>();

      for (const camp of allCamps) {
        const list = (await this.turnusy.listByCamp(camp.id)).toSorted(
          (a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name, 'cs'),
        );

        campTurnusy.set(camp.id, list);
      }

      return { organisation, cipher, camps: allCamps, campTurnusy };
    });

    if (initial === null) {
      return;
    }

    const tempZipPath = join(tmpdir(), `campie-full-export-${exportId}-${randomUUID()}.zip`);
    let uploadedFileId: string | null = null;

    try {
      await this.assembleZip(organisationId, initial, tempZipPath);

      // Recheck in a short UoW before uploading in case erasure or housekeeping expired the export mid-build.
      const stillPending = await this.unitOfWork.run(organisationId, async () => {
        const current = await this.exports.getById(exportId);

        return current !== null && current.status === 'pending';
      });

      if (!stillPending) {
        return;
      }

      const fileName = `export-${sanitizeExportSegment(initial.organisation.subdomain, 'organizace')}-${pragueDateOf(this.clock.now())}.zip`;
      // Encrypt and upload outside any DB transaction without buffering in RAM or writing a second temp file.
      const stored = await this.files.storeFromFile(
        organisationId,
        initial.cipher,
        { name: fileName, contentType: ZIP_CONTENT_TYPE, path: tempZipPath },
        { allow: [ZIP_CONTENT_TYPE], maxBytes: MAX_FULL_EXPORT_BYTES },
      );
      uploadedFileId = stored.id;

      await this.unitOfWork.run(organisationId, async () => {
        const current = await this.exports.getByIdForUpdate(exportId);

        if (current === null || current.status !== 'pending') {
          await this.files.remove(stored.id);

          return;
        }

        const completedAt = this.clock.now();
        const expiresAt = new Date(completedAt.getTime() + FULL_EXPORT_TTL_MS);

        await this.exports.markReady(exportId, {
          fileId: stored.id,
          sizeBytes: stored.size,
          completedAt,
          expiresAt,
        });
      });
      uploadedFileId = null;
    } catch (error) {
      if (uploadedFileId !== null) {
        await this.removeFileBestEffort(organisationId, uploadedFileId);
      }

      await this.markFailedBestEffort(organisationId, exportId);
      throw error;
    } finally {
      await rm(tempZipPath, { force: true });
    }
  }

  /**
   * Run batched reads per Camp/Turnus, payments, Vedoucí and audit log and stream everything into a
   * temp-file-backed ZIP archive without holding a DB transaction open during file decryption or compression.
   * @param organisationId Organisation id
   * @param initial preloaded organisation, cipher, camps and turnusy
   * @param tempZipPath destination temporary zip path
   */
  private async assembleZip(
    organisationId: string,
    initial: {
      readonly cipher: OrganisationCipher;
      readonly camps: readonly CampEntity[];
      readonly campTurnusy: ReadonlyMap<string, readonly TurnusEntity[]>;
    },
    tempZipPath: string,
  ): Promise<void> {
    const zipOutput = createWriteStream(tempZipPath);
    const archive = archiver('zip', { zlib: { level: 6 } });
    let writtenZipBytes = 0;

    // Abort immediately if the archive outgrows the 2 GiB cap instead of filling disk first.
    const sizeGuard = new Transform({
      transform(chunk: Buffer, _encoding, done: TransformCallback) {
        writtenZipBytes += chunk.length;

        if (!Number.isSafeInteger(writtenZipBytes) || writtenZipBytes > MAX_FULL_EXPORT_BYTES) {
          done(new Error(`Full Organisation export exceeded maximum size of ${MAX_FULL_EXPORT_BYTES} bytes`));

          return;
        }

        done(null, chunk);
      },
    });

    archive.on('warning', (warning) => {
      this.logger.warn(`Full export archiver warning: ${warning.message}`);
    });

    let archiveError: Error | null = null;
    const failureListeners = new Set<(error: Error) => void>();
    const failArchive = (error: Error) => {
      if (archiveError !== null) {
        return;
      }

      archiveError = error;

      for (const listener of failureListeners) {
        listener(error);
      }

      failureListeners.clear();
    };

    const finished = new Promise<void>((resolve, reject) => {
      zipOutput.on('close', () => {
        if (archiveError !== null) {
          reject(archiveError);

          return;
        }

        resolve();
      });

      const onFatal = (error: Error) => {
        failArchive(error);
        reject(error);
      };

      zipOutput.on('error', onFatal);
      sizeGuard.on('error', onFatal);
      archive.on('error', onFatal);
    });

    // Attach a rejection handler right away so a mid-build stream error never triggers unhandledRejection.
    finished.catch(() => undefined);

    const watchFailure = {
      currentError: () => archiveError,
      subscribe: (listener: (error: Error) => void) => {
        failureListeners.add(listener);

        return () => {
          failureListeners.delete(listener);
        };
      },
      fail: failArchive,
    };

    archive.pipe(sizeGuard).pipe(zipOutput);

    try {
      const usedFolders = new Map<string, number>();
      const usedPaths = new Set<string>();
      const missingFiles: string[] = [];

      const formColumnMap = new Map<string, DynamicColumn>();
      const healthColumnMap = new Map<string, DynamicColumn>();
      const participantRows: ParticipantSheetRow[] = [];
      const healthRecordRows: HealthRecordSheetRow[] = [];
      const incidentRows: Cell[][] = [];
      const tickRows: Cell[][] = [];
      const vedouciRows: Cell[][] = [];

      for (const camp of initial.camps) {
        const campTurnusList = initial.campTurnusy.get(camp.id) ?? [];
        const campFolderSegment = sanitizeExportSegment(camp.slug, 'tabor');

        // Short UoW: load Camp form versions once for this Camp.
        const campForms = await this.unitOfWork.run(organisationId, async () => {
          const regVersions = await this.registrationForms.listPublished(camp.id);
          const healthVersions = await this.healthForms.listPublished(camp.id);

          return {
            regDefinitions: regVersions.map(({ definition }) => definition),
            healthDefinitions: healthVersions.map(({ definition }) => definition),
          };
        });

        const regCatalogue: readonly FormColumn[] = columnCatalogue(
          campForms.regDefinitions,
          REGISTRATION_FIELD_CATALOGUE,
        );
        const regCustomFields = new Map<string, CustomField>(
          campForms.regDefinitions.flatMap(({ custom }: FormDefinition) =>
            custom.map((field) => [field.id, field] as const),
          ),
        );
        const regStandardFields: FormField[] = campForms.regDefinitions
          .toReversed()
          .flatMap((definition) =>
            (['registration', 'participant'] as const).flatMap((scope) =>
              formFields(definition, REGISTRATION_FIELD_CATALOGUE, scope).filter(({ tier }) => tier === 'standard'),
            ),
          );

        for (const column of regCatalogue) {
          if (!formColumnMap.has(column.key)) {
            const baseHeader = column.tier === 'standard' ? standardLabel(column.key) : (column.label ?? column.key);
            const header = column.removed ? `${baseHeader} (odebráno)` : baseHeader;

            formColumnMap.set(column.key, { key: column.key, header });
          }
        }

        const { columns: campHealthColumns, customFields: campHealthCustomFields } = collectHealthFormColumns(
          campForms.healthDefinitions,
        );

        for (const column of campHealthColumns) {
          if (!healthColumnMap.has(column.key)) {
            healthColumnMap.set(column.key, column);
          }
        }

        for (const turnus of campTurnusList) {
          const turnusFolder = allocateUniqueFolder(usedFolders, `tabory/${campFolderSegment}`, turnus.name, 'turnus');

          const turnusBatch = await this.readTurnusBatch(
            organisationId,
            camp,
            turnus,
            turnusFolder,
            initial.cipher,
            regCatalogue,
            regCustomFields,
            regStandardFields,
            campHealthColumns,
            campHealthCustomFields,
            usedFolders,
            usedPaths,
          );

          participantRows.push(...turnusBatch.participantRows);
          healthRecordRows.push(...turnusBatch.healthRecordRows);
          incidentRows.push(...turnusBatch.incidentRows);
          tickRows.push(...turnusBatch.tickRows);

          // Stream decrypted files and letter texts into the ZIP outside any DB transaction.
          for (const textEntry of turnusBatch.textEntries) {
            await this.appendBuffer(archive, Buffer.from(textEntry.content, 'utf8'), textEntry.zipPath, watchFailure);
          }

          for (const fileEntry of turnusBatch.fileEntries) {
            await this.appendStoredFile(
              archive,
              organisationId,
              fileEntry.fileId,
              fileEntry.zipPath,
              initial.cipher,
              missingFiles,
              watchFailure,
            );
          }
        }

        // Short UoW: load Camp Vedoucí + Leader documents + výpis scans.
        const vedouciBatch = await this.readCampVedouciBatch(
          organisationId,
          camp,
          campTurnusList,
          `vedouci/${campFolderSegment}`,
          initial.cipher,
          usedFolders,
          usedPaths,
        );

        vedouciRows.push(...vedouciBatch.rows);

        for (const fileEntry of vedouciBatch.fileEntries) {
          await this.appendStoredFile(
            archive,
            organisationId,
            fileEntry.fileId,
            fileEntry.zipPath,
            initial.cipher,
            missingFiles,
            watchFailure,
          );
        }
      }

      // Short UoW: full payments ledger + all Invoice requests across the Organisation.
      const financeBatch = await this.readFinanceBatch(organisationId);

      // Paginated short UoWs: Organisation audit log.
      const auditRows = await this.readAuditLogBatches(organisationId);

      // Write top-level Excel workbooks, omitting empty/unused modules.
      if (participantRows.length > 0) {
        const workbookBuffer = await this.buildParticipantsWorkbook(
          [...formColumnMap.values()],
          [...healthColumnMap.values()],
          participantRows,
        );

        await this.appendBuffer(archive, workbookBuffer, 'ucastnici.xlsx', watchFailure);
      }

      if (financeBatch.paymentRows.length > 0 || financeBatch.invoiceRows.length > 0) {
        const workbookBuffer = await this.buildPaymentsWorkbook(financeBatch.paymentRows, financeBatch.invoiceRows);

        await this.appendBuffer(archive, workbookBuffer, 'platby.xlsx', watchFailure);
      }

      if (healthRecordRows.length > 0) {
        const workbookBuffer = await this.buildHealthRecordsWorkbook([...healthColumnMap.values()], healthRecordRows);

        await this.appendBuffer(archive, workbookBuffer, 'zdravotni-listy.xlsx', watchFailure);
      }

      if (incidentRows.length > 0 || tickRows.length > 0) {
        const workbookBuffer = await this.buildHealthLogWorkbook(incidentRows, tickRows);

        await this.appendBuffer(archive, workbookBuffer, 'zdravotni-denik.xlsx', watchFailure);
      }

      if (vedouciRows.length > 0) {
        const workbookBuffer = await this.buildVedouciWorkbook(vedouciRows);

        await this.appendBuffer(archive, workbookBuffer, 'vedouci.xlsx', watchFailure);
      }

      if (auditRows.length > 0) {
        const workbookBuffer = await this.buildAuditLogWorkbook(auditRows);

        await this.appendBuffer(archive, workbookBuffer, 'audit-log.xlsx', watchFailure);
      }

      if (missingFiles.length > 0) {
        const manifest = [
          'Následující soubory v úložišti nebyly nalezeny během vytváření exportu a nejsou součástí archivu:',
          '',
          ...missingFiles,
          '',
        ].join('\n');

        await this.appendBuffer(archive, Buffer.from(manifest, 'utf8'), 'chybejici-soubory.txt', watchFailure);
      }

      await archive.finalize();
      await finished;
    } catch (error) {
      failArchive(error instanceof Error ? error : new Error(String(error)));
      archive.abort();
      sizeGuard.destroy();
      zipOutput.destroy();
      await finished.catch(() => undefined);
      throw error;
    }
  }

  /**
   * Read one Turnus's Participants, Health records, Health log, Ticks, Consents, Documents, Invoices and
   * Camp letters inside a single short RLS-scoped unit of work.
   */
  private async readTurnusBatch(
    organisationId: string,
    camp: CampEntity,
    turnus: TurnusEntity,
    turnusFolder: string,
    cipher: OrganisationCipher,
    regCatalogue: readonly FormColumn[],
    regCustomFields: ReadonlyMap<string, CustomField>,
    regStandardFields: readonly FormField[],
    campHealthColumns: readonly DynamicColumn[],
    campHealthCustomFields: ReadonlyMap<string, CustomField>,
    usedFolders: Map<string, number>,
    usedPaths: Set<string>,
  ): Promise<{
    readonly participantRows: ParticipantSheetRow[];
    readonly healthRecordRows: HealthRecordSheetRow[];
    readonly incidentRows: Cell[][];
    readonly tickRows: Cell[][];
    readonly fileEntries: PlannedFileEntry[];
    readonly textEntries: PlannedTextEntry[];
  }> {
    return this.unitOfWork.run(organisationId, async () => {
      const turnusRegistrations = await this.registrations.listByTurnus(turnus.id);
      const regIds = turnusRegistrations.map(({ id }) => id);
      const regById = new Map(turnusRegistrations.map((reg) => [reg.id, reg]));

      const turnusParticipants = await this.registrations.listParticipantsOf(regIds);
      const guardiansByReg = await this.registrations.listGuardiansOf(regIds);
      const priceSums = await this.registrations.sumPriceLinesOf(regIds);
      const paymentSums = await this.payments.sumOf(regIds);
      const adjustmentSums = await this.adjustments.sumOf(regIds);
      const invoicesByReg = await this.invoiceRequests.listByRegistrations(regIds);
      const turnusOddily = await this.oddily.listByTurnusIds([turnus.id]);

      const sortedParticipants = turnusParticipants.toSorted(
        (a, b) =>
          a.lastName.localeCompare(b.lastName, 'cs') ||
          a.firstName.localeCompare(b.firstName, 'cs') ||
          a.id.localeCompare(b.id),
      );
      const participantIds = sortedParticipants.map(({ id }) => id);
      const participantById = new Map(sortedParticipants.map((p) => [p.id, p]));
      const oddilNameById = new Map(turnusOddily.map((o) => [o.id, o.name]));
      const oddilAssignments =
        participantIds.length === 0 ? new Map<string, string>() : await this.oddily.listAssignmentsOf(participantIds);
      const oddilByParticipant = new Map<string, string>();

      for (const [participantId, oddilId] of oddilAssignments) {
        const name = oddilNameById.get(oddilId);

        if (name !== undefined) {
          oddilByParticipant.set(participantId, name);
        }
      }

      const today = pragueDateOf(this.clock.now());
      const balances = new Map(
        turnusRegistrations.map((reg) => [
          reg.id,
          balanceOf(
            {
              lines: [{ amount: priceSums.get(reg.id) ?? 0 }],
              adjustments: [{ amount: adjustmentSums.get(reg.id) ?? 0 }],
              payments: paymentSums.get(reg.id) ?? [],
              invoiced: invoicesByReg.get(reg.id)?.amount ?? null,
              depositTotal: reg.depositTotal,
              depositDueDate: reg.depositDueDate,
              balanceDueDate: reg.balanceDueDate,
            },
            today,
          ),
        ]),
      );

      const healthRecordEntities =
        participantIds.length === 0 ? [] : await this.healthRecords.listByParticipants(participantIds);
      const healthRecordByParticipant = new Map(healthRecordEntities.map((rec) => [rec.participantId, rec]));
      const healthRecordIds = healthRecordEntities.map(({ id }) => id);

      const signatures =
        participantIds.length === 0
          ? []
          : await this.unitOfWork.db
              .select()
              .from(consentSignatures)
              .where(inArray(consentSignatures.participantId, participantIds))
              .orderBy(asc(consentSignatures.signedAt), asc(consentSignatures.id));
      const uploads =
        participantIds.length === 0
          ? []
          : await this.unitOfWork.db
              .select()
              .from(documentUploads)
              .where(inArray(documentUploads.participantId, participantIds))
              .orderBy(asc(documentUploads.uploadedAt), asc(documentUploads.id));
      const internals =
        participantIds.length === 0
          ? []
          : await this.unitOfWork.db
              .select()
              .from(internalDocuments)
              .where(inArray(internalDocuments.participantId, participantIds))
              .orderBy(asc(internalDocuments.uploadedAt), asc(internalDocuments.id));
      const healthAttachments =
        healthRecordIds.length === 0
          ? []
          : await this.unitOfWork.db
              .select()
              .from(healthRecordAttachments)
              .where(inArray(healthRecordAttachments.healthRecordId, healthRecordIds))
              .orderBy(asc(healthRecordAttachments.uploadedAt), asc(healthRecordAttachments.id));
      const invoiceFileRows =
        invoicesByReg.size === 0
          ? []
          : await this.unitOfWork.db
              .select()
              .from(invoiceFiles)
              .where(
                inArray(
                  invoiceFiles.invoiceRequestId,
                  [...invoicesByReg.values()].map(({ id }) => id),
                ),
              )
              .orderBy(asc(invoiceFiles.uploadedAt), asc(invoiceFiles.id));
      const letters =
        participantIds.length === 0
          ? []
          : await this.unitOfWork.db
              .select()
              .from(campLetters)
              .where(inArray(campLetters.participantId, participantIds))
              .orderBy(asc(campLetters.targetDeliveryDate), asc(campLetters.createdAt), asc(campLetters.id));
      const incidents = await this.unitOfWork.db
        .select()
        .from(healthIncidents)
        .where(eq(healthIncidents.turnusId, turnus.id))
        .orderBy(asc(healthIncidents.occurredAt), asc(healthIncidents.id));
      const ticks = await this.unitOfWork.db
        .select()
        .from(participantTicks)
        .where(eq(participantTicks.turnusId, turnus.id))
        .orderBy(asc(participantTicks.foundAt), asc(participantTicks.sequenceNumber), asc(participantTicks.id));

      const incidentIds = incidents.map(({ id }) => id);
      const revisions =
        incidentIds.length === 0
          ? []
          : await this.unitOfWork.db
              .select()
              .from(healthIncidentRevisions)
              .where(inArray(healthIncidentRevisions.incidentId, incidentIds))
              .orderBy(asc(healthIncidentRevisions.revisionNumber));

      // Resolve all admin names referenced by incidents/revisions/ticks.
      const adminIds = [
        ...new Set([
          ...incidents.map(({ createdByAdminId }) => createdByAdminId),
          ...incidents.flatMap(({ cancelledByAdminId }) => (cancelledByAdminId === null ? [] : [cancelledByAdminId])),
          ...revisions.map(({ createdByAdminId }) => createdByAdminId),
          ...ticks.map(({ foundByAdminId }) => foundByAdminId),
          ...ticks.flatMap(({ cancelledByAdminId }) => (cancelledByAdminId === null ? [] : [cancelledByAdminId])),
        ]),
      ];
      const adminsById = await this.admins.listPeopleByIds(adminIds);

      // Collect all file ids in this Turnus to decrypt their names in one query.
      const allFileIds: string[] = [];

      for (const participant of sortedParticipants) {
        if (participant.prihlaskaFileId !== null) {
          allFileIds.push(participant.prihlaskaFileId);
        }
      }

      for (const sig of signatures) {
        if (sig.fileId !== null) {
          allFileIds.push(sig.fileId);
        }
      }

      for (const upload of uploads) {
        if (upload.fileId !== null) {
          allFileIds.push(upload.fileId);
        }
      }

      for (const doc of internals) {
        allFileIds.push(doc.fileId);
      }

      for (const att of healthAttachments) {
        allFileIds.push(att.fileId);
      }

      for (const invFile of invoiceFileRows) {
        allFileIds.push(invFile.fileId);
      }

      for (const letter of letters) {
        if (letter.photoFileId !== null) {
          allFileIds.push(letter.photoFileId);
        }
      }

      const fileNames = await this.files.names(allFileIds);

      // Group child files by participant id.
      const signaturesByParticipant = groupBy(signatures, (row) => row.participantId);
      const uploadsByParticipant = groupBy(uploads, (row) => row.participantId);
      const internalsByParticipant = groupBy(internals, (row) => row.participantId);
      const attachmentsByRecord = groupBy(healthAttachments, (row) => row.healthRecordId);
      const lettersByParticipant = groupBy(letters, (row) => row.participantId);
      const invoiceFilesByRequest = groupBy(invoiceFileRows, (row) => row.invoiceRequestId);
      const revisionsByIncident = groupBy(revisions, (row) => row.incidentId);

      // Decrypt registration-level answers once per registration.
      const regAnswersById = new Map<string, Answers>(
        turnusRegistrations.map((reg) => [reg.id, openAnswers(cipher, reg)]),
      );

      const participantRows: ParticipantSheetRow[] = [];
      const healthRecordRows: HealthRecordSheetRow[] = [];
      const fileEntries: PlannedFileEntry[] = [];
      const textEntries: PlannedTextEntry[] = [];
      const firstParticipantFolderByReg = new Map<string, string>();

      for (const participant of sortedParticipants) {
        const registration = regById.get(participant.registrationId);
        const balance = registration === undefined ? undefined : balances.get(registration.id);

        if (registration === undefined || balance === undefined) {
          continue;
        }

        const [first, second] = guardiansByReg.get(registration.id) ?? [];
        const invoice = invoicesByReg.get(registration.id) ?? null;
        const regAnswers = regAnswersById.get(registration.id) ?? {};
        const partAnswers = openAnswers(cipher, participant);
        const formValues = new Map<string, Cell>();

        for (const column of regCatalogue) {
          const raw = column.scope === 'registration' ? regAnswers[column.key] : partAnswers[column.key];

          if (raw === undefined || raw === null) {
            continue;
          }

          const customField = regCustomFields.get(column.key);

          if (customField !== undefined) {
            formValues.set(column.key, cellOf(withOptionLabels(customField, raw)));
            continue;
          }

          const asked = regStandardFields.find(
            (standard) => standard.key === column.key && chosenOption(standard, raw) !== null,
          );

          formValues.set(column.key, cellOf(asked === undefined ? raw : standardAnswerText(asked, raw)));
        }

        const healthRecord = healthRecordByParticipant.get(participant.id) ?? null;
        const healthValues = new Map<string, Cell>();
        let healthStatusText: string | null = null;
        let healthMedicationsText: string | null = null;

        if (healthRecord !== null) {
          const payload = openHealthPayload(cipher, healthRecord);

          healthStatusText = formatHealthStatus(healthRecord.status, healthRecord.source);
          healthMedicationsText = formatMedications(payload.medications);

          for (const column of campHealthColumns) {
            const raw = payload.answers[column.key];

            if (raw === undefined || raw === null) {
              continue;
            }

            const customField = campHealthCustomFields.get(column.key);

            healthValues.set(
              column.key,
              customField !== undefined
                ? cellOf(withOptionLabels(customField, raw))
                : cellOf(healthStandardAnswerText(column.key, raw)),
            );
          }

          const reopenNote =
            healthRecord.encryptedReopenNote === null ? null : cipher.decrypt(healthRecord.encryptedReopenNote);

          healthRecordRows.push({
            fixed: [
              camp.name,
              turnus.name,
              participant.lastName,
              participant.firstName,
              participant.birthDate === null ? null : czechDate(participant.birthDate),
              healthStatusText,
              HEALTH_SOURCE_LABELS[healthRecord.source],
              healthRecord.completedAt === null ? null : czechDateTime(healthRecord.completedAt.toISOString()),
              czechDateTime(healthRecord.updatedAt.toISOString()),
              reopenNote,
              healthMedicationsText,
            ],
            healthValues,
          });
        }

        participantRows.push({
          fixedBeforeForm: [
            camp.name,
            turnus.name,
            oddilByParticipant.get(participant.id) ?? null,
            participant.lastName,
            participant.firstName,
            participant.birthDate === null ? null : czechDate(participant.birthDate),
            participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
            PARTICIPANT_STATUS_LABELS[participant.status],
            registration.variableSymbol,
            czechDateTime(registration.submittedAt),
            guardianName(first),
            first?.email ?? null,
            first?.phone ?? null,
            guardianName(second),
            second?.email ?? null,
            second?.phone ?? null,
          ],
          formValues,
          fixedAfterForm: [
            balance.total,
            balance.paid,
            balance.balance,
            PAYMENT_STATUS_LABELS[balance.status],
            balance.amountDue.amount,
            balance.amountDue.dueDate === null ? null : czechDate(balance.amountDue.dueDate),
            balance.overdue ? 'Ano' : 'Ne',
            invoice?.companyName ?? null,
            invoice?.ico ?? null,
            invoice?.dic ?? null,
            invoice?.street ?? null,
            invoice?.city ?? null,
            invoice?.postcode ?? null,
            invoice?.email ?? null,
            invoice?.note ?? null,
            invoice?.amount ?? null,
            invoice === null ? null : INVOICE_STATE_LABELS[invoiceStateOf(invoice)],
            invoice?.invoicedOn === null || invoice === null ? null : czechDate(invoice.invoicedOn),
            invoice?.invoiceNumber ?? null,
          ],
          healthStatus: healthStatusText,
          healthMedications: healthMedicationsText,
          healthValues,
        });

        // Plan participant files inside tabory/{camp-slug}/{turnus-name}/{Prijmeni_Jmeno}/
        const folder = allocateUniqueFolder(
          usedFolders,
          turnusFolder,
          `${participant.lastName}_${participant.firstName}`,
          'ucastnik',
        );

        if (!firstParticipantFolderByReg.has(registration.id)) {
          firstParticipantFolderByReg.set(registration.id, folder);
        }

        const planFile = (fileId: string, fallbackName: string) => {
          const rawName = fileNames.get(fileId) ?? fallbackName;

          fileEntries.push({
            fileId,
            zipPath: allocateUniqueFilePath(usedPaths, folder, rawName),
          });
        };

        if (participant.prihlaskaFileId !== null) {
          planFile(participant.prihlaskaFileId, 'prihlaska.pdf');
        }

        for (const sig of signaturesByParticipant.get(participant.id) ?? []) {
          if (sig.fileId !== null) {
            planFile(sig.fileId, 'souhlas.pdf');
          }
        }

        for (const upload of uploadsByParticipant.get(participant.id) ?? []) {
          if (upload.fileId !== null) {
            planFile(upload.fileId, 'dokument.pdf');
          }
        }

        for (const doc of internalsByParticipant.get(participant.id) ?? []) {
          planFile(doc.fileId, 'interni-dokument.pdf');
        }

        if (healthRecord !== null) {
          for (const att of attachmentsByRecord.get(healthRecord.id) ?? []) {
            planFile(att.fileId, 'zdravotni-priloha.pdf');
          }
        }

        for (const letter of lettersByParticipant.get(participant.id) ?? []) {
          const payload = openCampLetterPayload(cipher, letter.encryptedPayload);
          const declineReason =
            letter.encryptedDeclineReason === null ? null : cipher.decrypt(letter.encryptedDeclineReason);
          const lines = [
            `Komu: ${payload.recipientTitle}`,
            `Od: ${payload.senderName}`,
            `E-mail odesílatele: ${letter.writerEmail} (${CAMP_LETTER_WRITER_LABELS[letter.writerKind]})`,
            `Datum doručení: ${czechDate(letter.targetDeliveryDate)}`,
            `Stav: ${CAMP_LETTER_STATUS_LABELS[letter.status]}`,
            `Vytvořeno: ${czechDateTime(letter.createdAt.toISOString())}`,
            ...(letter.printedAt === null ? [] : [`Vytištěno: ${czechDateTime(letter.printedAt.toISOString())}`]),
            ...(letter.declinedAt === null
              ? []
              : [
                  `Zamítnuto: ${czechDateTime(letter.declinedAt.toISOString())}${declineReason === null ? '' : ` (${declineReason})`}`,
                ]),
            '',
            payload.body,
            '',
          ];

          textEntries.push({
            zipPath: allocateUniqueFilePath(usedPaths, folder, `dopis-${letter.targetDeliveryDate}.txt`, 'dopis'),
            content: lines.join('\n'),
          });

          if (letter.photoFileId !== null) {
            const rawPhotoName = fileNames.get(letter.photoFileId) ?? `dopis-${letter.targetDeliveryDate}-foto.jpg`;
            const photoExt = extname(rawPhotoName) || '.jpg';

            fileEntries.push({
              fileId: letter.photoFileId,
              zipPath: allocateUniqueFilePath(
                usedPaths,
                folder,
                `dopis-${letter.targetDeliveryDate}-foto${photoExt}`,
                'dopis-foto',
              ),
            });
          }
        }
      }

      // Attach invoice files to the Registration's first Participant folder (or fallback folder if none).
      for (const [registrationId, invoice] of invoicesByReg) {
        const filesForInvoice = invoiceFilesByRequest.get(invoice.id) ?? [];

        if (filesForInvoice.length === 0) {
          continue;
        }

        const registration = regById.get(registrationId);
        const targetFolder =
          firstParticipantFolderByReg.get(registrationId) ??
          allocateUniqueFolder(
            usedFolders,
            turnusFolder,
            `registrace_${registration?.variableSymbol ?? registrationId}`,
            'registrace',
          );

        for (const invFile of filesForInvoice) {
          const rawName = fileNames.get(invFile.fileId) ?? 'faktura.pdf';

          fileEntries.push({
            fileId: invFile.fileId,
            zipPath: allocateUniqueFilePath(usedPaths, targetFolder, rawName, 'faktura'),
          });
        }
      }

      // Health log: incidents & revisions
      const incidentRows: Cell[][] = [];

      for (const incident of incidents) {
        const participant = participantById.get(incident.participantId);
        const cancelReason =
          incident.encryptedCancelReason === null ? null : cipher.decrypt(incident.encryptedCancelReason);
        const incidentRevisions = revisionsByIncident.get(incident.id) ?? [];

        for (const revision of incidentRevisions) {
          const payload = openHealthIncidentPayload(cipher, revision.encryptedPayload);

          incidentRows.push([
            camp.name,
            turnus.name,
            incident.id,
            revision.revisionNumber,
            participant?.lastName ?? null,
            participant?.firstName ?? null,
            czechDateTime(payload.occurredAt),
            payload.description,
            payload.procedure,
            payload.signature,
            payload.guardianDescription,
            incident.visibleToGuardians ? 'Ano' : 'Ne',
            incident.notifiedGuardiansAt === null ? null : czechDateTime(incident.notifiedGuardiansAt.toISOString()),
            incident.cancelledAt === null ? null : czechDateTime(incident.cancelledAt.toISOString()),
            cancelReason,
            personLabel(adminsById.get(revision.createdByAdminId)),
            czechDateTime(revision.createdAt.toISOString()),
          ]);
        }
      }

      // Health log: ticks
      const tickRows: Cell[][] = ticks.map((tick) => {
        const participant = participantById.get(tick.participantId);
        const note = tick.encryptedNote === null ? null : cipher.decrypt(tick.encryptedNote);
        const cancelReason = tick.encryptedCancelReason === null ? null : cipher.decrypt(tick.encryptedCancelReason);

        return [
          camp.name,
          turnus.name,
          participant?.lastName ?? null,
          participant?.firstName ?? null,
          tick.sequenceNumber,
          czechDateTime(tick.foundAt.toISOString()),
          TICK_SIDE_LABELS[tick.side],
          Number(tick.xPct.toFixed(1)),
          Number(tick.yPct.toFixed(1)),
          TICK_REMOVAL_LABELS[tick.removalStatus],
          note,
          personLabel(adminsById.get(tick.foundByAdminId)),
          tick.cancelledAt === null ? null : czechDateTime(tick.cancelledAt.toISOString()),
          cancelReason,
          czechDateTime(tick.createdAt.toISOString()),
        ];
      });

      return { participantRows, healthRecordRows, incidentRows, tickRows, fileEntries, textEntries };
    });
  }

  /**
   * Read one Camp's Vedoucí, Turnus assignments, výpis checks, Leader documents and výpis scans in a short UoW.
   */
  private async readCampVedouciBatch(
    organisationId: string,
    camp: CampEntity,
    campTurnusList: readonly TurnusEntity[],
    vedouciCampFolder: string,
    cipher: OrganisationCipher,
    usedFolders: Map<string, number>,
    usedPaths: Set<string>,
  ): Promise<{ readonly rows: Cell[][]; readonly fileEntries: PlannedFileEntry[] }> {
    return this.unitOfWork.run(organisationId, async () => {
      const people = (await this.vedouci.listByCamp(camp.id)).toSorted(
        (a, b) =>
          a.lastName.localeCompare(b.lastName, 'cs') ||
          a.firstName.localeCompare(b.firstName, 'cs') ||
          a.id.localeCompare(b.id),
      );

      if (people.length === 0) {
        return { rows: [], fileEntries: [] };
      }

      const vedouciIds = people.map(({ id }) => id);
      const turnusById = new Map(campTurnusList.map((t) => [t.id, t]));
      const turnusIds = campTurnusList.map(({ id }) => id);

      const assignments = await this.vedouci.listAssignmentsOf(vedouciIds);
      const docs = await this.unitOfWork.db
        .select()
        .from(vedouciDocuments)
        .where(inArray(vedouciDocuments.vedouciId, vedouciIds))
        .orderBy(asc(vedouciDocuments.createdAt), asc(vedouciDocuments.id));
      const turnusOddily = turnusIds.length === 0 ? [] : await this.oddily.listByTurnusIds(turnusIds);

      const oddilNameById = new Map(turnusOddily.map((o) => [o.id, o.name]));
      const oddilByVedouciTurnus = new Map<string, string>();

      for (const turnusId of turnusIds) {
        const oddilAssignments = await this.vedouci.listOddilAssignmentsByTurnus(turnusId);

        for (const item of oddilAssignments) {
          const oddilName = oddilNameById.get(item.oddilId);

          if (oddilName !== undefined) {
            oddilByVedouciTurnus.set(`${item.vedouciId}:${turnusId}`, oddilName);
          }
        }
      }

      const checkerIds = [
        ...new Set(
          assignments.flatMap(({ vypisCheckedByAdminId }) =>
            vypisCheckedByAdminId === null ? [] : [vypisCheckedByAdminId],
          ),
        ),
      ];
      const checkers = await this.admins.listPeopleByIds(checkerIds);
      const fileIds = [
        ...docs.map(({ fileId }) => fileId),
        ...assignments.flatMap(({ vypisFileId }) => (vypisFileId === null ? [] : [vypisFileId])),
      ];
      const fileNames = await this.files.names(fileIds);
      const assignmentsByVedouci = groupBy(assignments, (row) => row.vedouciId);
      const docsByVedouci = groupBy(docs, (row) => row.vedouciId);

      const rows: Cell[][] = [];
      const fileEntries: PlannedFileEntry[] = [];

      for (const person of people) {
        const birthNumber = person.encryptedBirthNumber === null ? null : cipher.decrypt(person.encryptedBirthNumber);
        const personAssignments = (assignmentsByVedouci.get(person.id) ?? []).toSorted((a, b) => {
          const tA = turnusById.get(a.turnusId);
          const tB = turnusById.get(b.turnusId);

          return (tA?.startDate ?? '').localeCompare(tB?.startDate ?? '');
        });

        if (personAssignments.length === 0) {
          rows.push([
            camp.name,
            person.firstName,
            person.lastName,
            person.role,
            person.birthDate === null ? null : czechDate(person.birthDate),
            birthNumber,
            person.address,
            person.email,
            person.phone,
            person.bankAccount,
            null,
            null,
            null,
            null,
            null,
            null,
          ]);
        } else {
          for (const assignment of personAssignments) {
            const turnus = turnusById.get(assignment.turnusId);

            rows.push([
              camp.name,
              person.firstName,
              person.lastName,
              person.role,
              person.birthDate === null ? null : czechDate(person.birthDate),
              birthNumber,
              person.address,
              person.email,
              person.phone,
              person.bankAccount,
              turnus?.name ?? null,
              oddilByVedouciTurnus.get(`${person.id}:${assignment.turnusId}`) ?? null,
              turnus === undefined
                ? null
                : formatVypisStatus(assignment.vypisStatus, assignment.vypisIssueDate, turnus.startDate),
              assignment.vypisIssueDate === null ? null : czechDate(assignment.vypisIssueDate),
              assignment.vypisCheckedByAdminId === null
                ? null
                : personLabel(checkers.get(assignment.vypisCheckedByAdminId)),
              assignment.vypisCheckedAt === null ? null : czechDateTime(assignment.vypisCheckedAt.toISOString()),
            ]);
          }
        }

        const personDocs = docsByVedouci.get(person.id) ?? [];
        const vypisScans = personAssignments.filter(({ vypisFileId }) => vypisFileId !== null);

        if (personDocs.length === 0 && vypisScans.length === 0) {
          continue;
        }

        const folder = allocateUniqueFolder(
          usedFolders,
          vedouciCampFolder,
          `${person.lastName}_${person.firstName}`,
          'vedouci',
        );

        for (const doc of personDocs) {
          const storedName = fileNames.get(doc.fileId) ?? 'dokument.pdf';
          const ext = extname(storedName);
          const desiredName = ext === '' ? doc.name : `${doc.name}${ext}`;

          fileEntries.push({
            fileId: doc.fileId,
            zipPath: allocateUniqueFilePath(usedPaths, folder, desiredName, 'dokument'),
          });
        }

        for (const scan of vypisScans) {
          if (scan.vypisFileId === null) {
            continue;
          }

          const storedName = fileNames.get(scan.vypisFileId) ?? 'vypis.pdf';
          const ext = extname(storedName) || '.pdf';
          const turnus = turnusById.get(scan.turnusId);
          const desiredName = turnus === undefined ? `vypis${ext}` : `vypis-${turnus.name}${ext}`;

          fileEntries.push({
            fileId: scan.vypisFileId,
            zipPath: allocateUniqueFilePath(usedPaths, folder, desiredName, 'vypis'),
          });
        }
      }

      return { rows, fileEntries };
    });
  }

  /**
   * Read the full payment ledger and all Invoice requests of the Organisation in one short UoW.
   */
  private async readFinanceBatch(organisationId: string): Promise<{
    readonly paymentRows: Cell[][];
    readonly invoiceRows: Cell[][];
  }> {
    return this.unitOfWork.run(organisationId, async () => {
      const paymentEntries = await this.unitOfWork.db
        .select({
          variableSymbol: registrations.variableSymbol,
          paidOn: payments.paidOn,
          amount: payments.amount,
          source: payments.source,
          payer: payments.payer,
          note: payments.note,
          gatewayTransactionId: payments.gatewayTransactionId,
          recordedAt: payments.recordedAt,
        })
        .from(payments)
        .innerJoin(registrations, eq(registrations.id, payments.registrationId))
        .orderBy(asc(payments.paidOn), asc(payments.recordedAt), asc(payments.id));
      const invoiceEntries = await this.unitOfWork.db
        .select({
          variableSymbol: registrations.variableSymbol,
          companyName: invoiceRequests.companyName,
          ico: invoiceRequests.ico,
          dic: invoiceRequests.dic,
          street: invoiceRequests.street,
          city: invoiceRequests.city,
          postcode: invoiceRequests.postcode,
          email: invoiceRequests.email,
          note: invoiceRequests.note,
          amount: invoiceRequests.amount,
          invoicedOn: invoiceRequests.invoicedOn,
          invoiceNumber: invoiceRequests.invoiceNumber,
        })
        .from(invoiceRequests)
        .innerJoin(registrations, eq(registrations.id, invoiceRequests.registrationId))
        .orderBy(asc(invoiceRequests.id));

      return {
        paymentRows: paymentEntries.map((entry) => [
          entry.variableSymbol,
          czechDate(entry.paidOn),
          entry.amount,
          PAYMENT_SOURCE_LABELS[entry.source],
          PAYER_LABELS[entry.payer],
          entry.note,
          entry.gatewayTransactionId,
          czechDateTime(entry.recordedAt.toISOString()),
        ]),
        invoiceRows: invoiceEntries.map((entry) => [
          entry.variableSymbol,
          entry.companyName,
          entry.ico,
          entry.dic,
          entry.street,
          entry.city,
          entry.postcode,
          entry.email,
          entry.note,
          entry.amount,
          INVOICE_STATE_LABELS[invoiceStateOf({ invoicedOn: entry.invoicedOn })],
          entry.invoicedOn === null ? null : czechDate(entry.invoicedOn),
          entry.invoiceNumber,
        ]),
      };
    });
  }

  /**
   * Read the Organisation's audit log in paginated short UoW batches.
   */
  private async readAuditLogBatches(organisationId: string): Promise<Cell[][]> {
    const rows: Cell[][] = [];
    let after: string | undefined;

    for (;;) {
      const batch = await this.unitOfWork.run(organisationId, async () => {
        const page = await this.auditEntries.page(after === undefined ? {} : { after }, AUDIT_BATCH_SIZE);
        const adminIds = [
          ...new Set(
            page.flatMap((entry) =>
              (entry.actorKind === 'admin' || entry.actorKind === 'operator') && entry.actorIdentity !== null
                ? [entry.actorIdentity]
                : [],
            ),
          ),
        ];
        const people = await this.admins.listPeopleByIds(adminIds);

        return { page, people };
      });

      for (const entry of batch.page) {
        const actorDisplay =
          entry.actorIdentity === null
            ? null
            : entry.actorKind === 'admin' || entry.actorKind === 'operator'
              ? (personLabel(batch.people.get(entry.actorIdentity)) ?? entry.actorIdentity)
              : entry.actorIdentity;

        rows.push([
          czechDateTime(entry.occurredAt.toISOString()),
          entry.actorKind,
          actorDisplay,
          entry.ipAddress,
          entry.action,
          entry.targetType,
          entry.targetId,
          entry.changes === null ? null : JSON.stringify(entry.changes),
          entry.encryptedFields.length === 0 ? null : entry.encryptedFields.join(', '),
        ]);
      }

      if (batch.page.length < AUDIT_BATCH_SIZE) {
        break;
      }

      after = batch.page.at(-1)?.id;

      if (after === undefined) {
        break;
      }
    }

    return rows;
  }

  private buildParticipantsWorkbook(
    formColumns: readonly DynamicColumn[],
    healthColumns: readonly DynamicColumn[],
    rows: readonly ParticipantSheetRow[],
  ): Promise<Buffer> {
    const hasHealthData = rows.some((row) => row.healthStatus !== null);
    const headers = [
      'Tábor',
      'Turnus',
      'Oddíl',
      'Příjmení',
      'Jméno',
      'Datum narození',
      'Věk v den začátku',
      'Stav',
      'Variabilní symbol',
      'Odesláno',
      'Zákonný zástupce',
      'E-mail',
      'Telefon',
      'Druhý zákonný zástupce',
      'E-mail druhého zástupce',
      'Telefon druhého zástupce',
      ...formColumns.map(({ header }) => header),
      'Celkem',
      'Zaplaceno',
      'Zbývá',
      'Stav platby',
      'K úhradě nyní',
      'Splatnost',
      'Po splatnosti',
      'Firma k fakturaci',
      'IČO firmy',
      'DIČ firmy',
      'Ulice firmy',
      'Město firmy',
      'PSČ firmy',
      'Fakturační e-mail',
      'Poznámka k faktuře',
      'Částka k fakturaci',
      'Stav faktury',
      'Vyfakturováno',
      'Číslo faktury',
      ...(hasHealthData
        ? [
            'Zdravotní list - stav',
            'Zdravotní list - léky',
            ...healthColumns.map(({ header }) => `Zdravotní list: ${header}`),
          ]
        : []),
    ];

    const sheetRows: Cell[][] = rows.map((row) => [
      ...row.fixedBeforeForm,
      ...formColumns.map(({ key }) => row.formValues.get(key) ?? null),
      ...row.fixedAfterForm,
      ...(hasHealthData
        ? [
            row.healthStatus,
            row.healthMedications,
            ...healthColumns.map(({ key }) => row.healthValues.get(key) ?? null),
          ]
        : []),
    ]);

    return singleSheetBuffer('Účastníci', headers, sheetRows);
  }

  private async buildPaymentsWorkbook(paymentRows: readonly Cell[][], invoiceRows: readonly Cell[][]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();

    if (paymentRows.length > 0) {
      addWorksheet(
        workbook,
        'Platby',
        ['Variabilní symbol', 'Datum', 'Částka', 'Druh', 'Plátce', 'Poznámka', 'Transakce platební brány', 'Zapsáno'],
        paymentRows,
      );
    }

    if (invoiceRows.length > 0) {
      addWorksheet(
        workbook,
        'Žádosti o fakturu',
        [
          'Variabilní symbol',
          'Firma',
          'IČO',
          'DIČ',
          'Ulice',
          'Město',
          'PSČ',
          'Fakturační e-mail',
          'Poznámka',
          'Částka',
          'Stav',
          'Vyfakturováno',
          'Číslo faktury',
        ],
        invoiceRows,
      );
    }

    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  private buildHealthRecordsWorkbook(
    healthColumns: readonly DynamicColumn[],
    rows: readonly HealthRecordSheetRow[],
  ): Promise<Buffer> {
    const headers = [
      'Tábor',
      'Turnus',
      'Příjmení',
      'Jméno',
      'Datum narození',
      'Stav',
      'Způsob odevzdání',
      'Dokončeno',
      'Aktualizováno',
      'Poznámka ke znovuotevření',
      'Léky',
      ...healthColumns.map(({ header }) => header),
    ];

    const sheetRows: Cell[][] = rows.map((row) => [
      ...row.fixed,
      ...healthColumns.map(({ key }) => row.healthValues.get(key) ?? null),
    ]);

    return singleSheetBuffer('Zdravotní listy', headers, sheetRows);
  }

  private async buildHealthLogWorkbook(incidentRows: readonly Cell[][], tickRows: readonly Cell[][]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();

    if (incidentRows.length > 0) {
      addWorksheet(
        workbook,
        'Události a revize',
        [
          'Tábor',
          'Turnus',
          'ID události',
          'Revize',
          'Příjmení',
          'Jméno',
          'Čas události',
          'Popis události',
          'Provedený zákrok',
          'Podpis zdravotníka',
          'Znění pro rodiče',
          'Viditelné pro rodiče',
          'Upozorněno rodičům',
          'Stornováno',
          'Důvod stornování',
          'Zapsal',
          'Zapsáno',
        ],
        incidentRows,
      );
    }

    if (tickRows.length > 0) {
      addWorksheet(
        workbook,
        'Klíšťata',
        [
          'Tábor',
          'Turnus',
          'Příjmení',
          'Jméno',
          'Pořadové číslo',
          'Čas nálezu',
          'Strana těla',
          'Pozice X (%)',
          'Pozice Y (%)',
          'Stav vytažení',
          'Poznámka',
          'Našel',
          'Stornováno',
          'Důvod stornování',
          'Zapsáno',
        ],
        tickRows,
      );
    }

    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  private buildVedouciWorkbook(rows: readonly Cell[][]): Promise<Buffer> {
    return singleSheetBuffer(
      'Vedoucí',
      [
        'Tábor',
        'Jméno',
        'Příjmení',
        'Funkce',
        'Datum narození',
        'Rodné číslo',
        'Adresa',
        'E-mail',
        'Telefon',
        'Číslo účtu',
        'Turnus',
        'Oddíl',
        'Výpis - stav',
        'Datum vydání výpisu',
        'Zkontroloval',
        'Datum kontroly',
      ],
      rows,
    );
  }

  private buildAuditLogWorkbook(rows: readonly Cell[][]): Promise<Buffer> {
    return singleSheetBuffer(
      'Historie změn',
      ['Čas', 'Druh aktéra', 'Aktér', 'IP adresa', 'Akce', 'Typ záznamu', 'ID záznamu', 'Změny', 'Šifrovaná pole'],
      rows,
    );
  }

  /**
   * Append an in-memory buffer entry to the ZIP archive and wait for archiver to finish writing it,
   * rejecting promptly if the archive or output stream fails.
   */
  private appendBuffer(
    archive: Archiver,
    content: Buffer,
    name: string,
    watchFailure: {
      readonly currentError: () => Error | null;
      readonly subscribe: (listener: (error: Error) => void) => () => void;
    },
  ): Promise<void> {
    const existing = watchFailure.currentError();

    if (existing !== null) {
      return Promise.reject(existing);
    }

    return new Promise<void>((resolve, reject) => {
      const unsubscribe = watchFailure.subscribe((error) => {
        cleanup();
        reject(error);
      });
      const cleanup = () => {
        archive.off('entry', onEntry);
        archive.off('error', onError);
        unsubscribe();
      };
      const onEntry = (entry: { name?: string }) => {
        if (entry.name === name) {
          cleanup();
          resolve();
        }
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };

      archive.on('entry', onEntry);
      archive.on('error', onError);
      archive.append(content, { name });
    });
  }

  /**
   * Stream-decrypt one stored file outside any DB transaction and append it to the ZIP archive sequentially.
   * Missing stored objects are recorded in missingFiles for the archive manifest; decryption or stream I/O
   * errors are fatal so a corrupted or truncated archive is never marked ready.
   */
  private async appendStoredFile(
    archive: Archiver,
    organisationId: string,
    fileId: string,
    zipPath: string,
    cipher: OrganisationCipher,
    missingFiles: string[],
    watchFailure: {
      readonly currentError: () => Error | null;
      readonly subscribe: (listener: (error: Error) => void) => () => void;
      readonly fail: (error: Error) => void;
    },
  ): Promise<void> {
    const existing = watchFailure.currentError();

    if (existing !== null) {
      throw existing;
    }

    if (!(await this.files.objectExists(organisationId, fileId))) {
      this.logger.warn(`Full export skipped missing stored object for file ${fileId}`);
      missingFiles.push(zipPath);

      return;
    }

    const stream: Readable = await this.files.openDecryptedStream(organisationId, fileId, cipher);

    await new Promise<void>((resolve, reject) => {
      const unsubscribe = watchFailure.subscribe((error) => {
        cleanup();
        stream.destroy();
        reject(error);
      });
      const cleanup = () => {
        archive.off('entry', onEntry);
        archive.off('error', onError);
        stream.off('error', onStreamError);
        unsubscribe();
      };
      const onEntry = (entry: { name?: string }) => {
        if (entry.name === zipPath) {
          cleanup();
          resolve();
        }
      };
      const onError = (error: Error) => {
        cleanup();
        stream.destroy();
        reject(error);
      };
      const onStreamError = (error: Error) => {
        watchFailure.fail(error);
        cleanup();
        reject(error);
      };

      archive.on('entry', onEntry);
      archive.on('error', onError);
      stream.on('error', onStreamError);
      archive.append(stream, { name: zipPath });
    });
  }

  /**
   * Remove an uploaded file in a short UoW if the final markReady transaction failed; best effort so the
   * original error rethrows.
   */
  private async removeFileBestEffort(organisationId: string, fileId: string): Promise<void> {
    try {
      await this.unitOfWork.run(organisationId, () => this.files.remove(fileId));
    } catch (error) {
      this.logger.error(
        `Could not remove orphaned full export file ${fileId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Mark an export failed in a short UoW after an unhandled build error; best effort so the original error rethrows.
   */
  private async markFailedBestEffort(organisationId: string, exportId: string): Promise<void> {
    try {
      await this.unitOfWork.run(organisationId, () => this.exports.markFailed(exportId));
    } catch (error) {
      this.logger.error(
        `Could not mark full export ${exportId} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();

  for (const item of items) {
    const key = keyOf(item);
    const bucket = map.get(key);

    if (bucket === undefined) {
      map.set(key, [item]);
    } else {
      bucket.push(item);
    }
  }

  return map;
}
