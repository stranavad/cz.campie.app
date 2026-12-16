import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import type { GuardianHealthIncident, HealthLogErrorCode } from '@repo/schema/health';

import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { openHealthIncidentPayload } from '../../../../repositories/health/health-log/health-log-payload.helper.ts';
import { HealthLogRepository } from '../../../../repositories/health/health-log/health-log.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';

// Shared Health incidents visible to legal guardians in the portal. Strictly exposes only non-cancelled
// incidents marked visibleToGuardians with their guardianDescription; never internal clinical text, prior
// revisions, cancelled rows or Ticks.
@Injectable()
export class GuardianHealthLogService {
  constructor(
    private readonly healthLog: HealthLogRepository,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly encryption: EncryptionService,
  ) {}

  /**
   * List shared, non-cancelled Health incidents for a legal guardian's Registration, newest first.
   * @param email signed-in guardian's email
   * @param registrationId Registration id
   * @throws {ForbiddenException} health_log_guardian_only when the email is only an access email
   * @throws {NotFoundException} when the Registration does not exist, belongs to another family or is erased
   */
  public async listSharedIncidents(email: string, registrationId: string): Promise<GuardianHealthIncident[]> {
    const registration = await this.registrations.getByGuardian(email, registrationId, false);

    if (registration === null) {
      const viaAccess = await this.registrations.getByGuardian(email, registrationId, true);

      if (viaAccess !== null) {
        const code: HealthLogErrorCode = 'health_log_guardian_only';

        throw new ForbiddenException({ code, message: 'Only legal guardians may view shared Health incidents' });
      }

      throw new NotFoundException();
    }

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('campHealthLog')) {
      return [];
    }

    const participants = await this.registrations.listParticipants(registration.id);
    const incidents = await this.healthLog.listSharedIncidentsByParticipants(participants.map(({ id }) => id));

    if (incidents.length === 0) {
      return [];
    }

    const latestRevisions = await this.healthLog.listLatestRevisionsOf(incidents.map(({ id }) => id));
    const cipher = await this.encryption.cipher();
    const shared: GuardianHealthIncident[] = [];

    for (const incident of incidents) {
      const revisionInfo = latestRevisions.get(incident.id);

      if (revisionInfo === undefined) {
        continue;
      }

      const payload = openHealthIncidentPayload(cipher, revisionInfo.latest.encryptedPayload);

      if (payload.guardianDescription === null || payload.guardianDescription === '') {
        continue;
      }

      shared.push({
        id: incident.id,
        participantId: incident.participantId,
        occurredAt: incident.occurredAt.toISOString(),
        guardianDescription: payload.guardianDescription,
      });
    }

    return shared;
  }
}
