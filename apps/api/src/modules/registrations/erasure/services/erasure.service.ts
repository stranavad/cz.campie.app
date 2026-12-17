import { ConflictException, Injectable } from '@nestjs/common';

import type { ErasureErrorCode } from '@repo/schema/registrations';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { ErasureRepository } from '../../../../repositories/registrations/erasure/erasure.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { OrganisationFullExportService } from '../../../organisations/full-export/services/organisation-full-export.service.ts';
import { WebhookDispatchService } from '../../../organisations/webhooks/services/webhook-dispatch.service.ts';

// Erasing a Registration to an anonymous accounting tombstone, at an Owner's request. Permission (Owners) is
// the route's.
@Injectable()
export class ErasureService {
  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly erasure: ErasureRepository,
    private readonly fullExports: OrganisationFullExportService,
    private readonly webhooks: WebhookDispatchService,
    private readonly files: FileService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /**
   * Erase a Registration: cancel its Registered children, freeing their places; delete every stored file
   * and all personal data; keep the Turnus, Variable symbol, price lines, Price adjustments and ledger;
   * scrub its audit entries; audited.
   * @param actor the Owner
   * @param registrationId Registration id
   * @throws {ConflictException} registration_erased when it was erased already
   */
  public async erase(actor: Actor, registrationId: string): Promise<void> {
    const registration = await this.registrations.lockByIdOrThrow(registrationId);

    if (registration.erasedAt !== null) {
      const code: ErasureErrorCode = 'registration_erased';

      throw new ConflictException({ code, message: 'The Registration was erased already' });
    }

    const participants = await this.registrations.listParticipants(registration.id);
    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const ids = participants.map(({ id }) => id);

    // Cancel any pending/retrying Webhook deliveries for this Registration and all its child entities FIRST
    // so erased PII can never be assembled or dispatched after erasure commits.
    await this.webhooks.cancelPendingForRegistration(registration.id);

    await this.registrations.cancelParticipants(
      participants.filter(({ status }) => status === 'registered').map(({ id }) => id),
    );
    // Gathered before the rows naming them go; PDF job and Camp letter photo file ids come back atomically
    // from the DELETEs so an in-flight worker or concurrent upload racing this erasure cannot leave an orphaned
    // file behind. Each file is removed through the file service, which deletes its stored object once this commits.
    const participantFileIds = await this.erasure.listFilesOf(ids);
    const deletedFileIds = await this.erasure.erase(registration.id, registration.turnusId, ids, this.clock.now());
    const fileIds = [...new Set([...participantFileIds, ...deletedFileIds])];

    for (const fileId of fileIds) {
      await this.files.remove(fileId);
    }

    // Expire any pending or ready full Organisation export so the erased family's data never stays downloadable.
    await this.fullExports.expireAll();

    await this.audit.record(actor, {
      action: 'registration.erase',
      target: { type: 'registration', id: registration.id },
      change: { before: null, after: { participants: participants.length, files: fileIds.length } },
    });

    await this.webhooks.dispatch({
      eventType: 'registration.erased',
      campId: turnus.campId,
      registrationId: registration.id,
      targetType: 'registration',
      targetId: registration.id,
      actor: { kind: 'admin' },
    });
  }
}
