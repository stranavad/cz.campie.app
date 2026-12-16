import { Injectable } from '@nestjs/common';

import type { CampModule } from '@repo/schema/camps';
import type { GetSetupProgressResponse } from '@repo/schema/organisations';

import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { InvitationRepository } from '../../../../repositories/admins/invitation/invitation.repository.ts';
import { MembershipRepository } from '../../../../repositories/admins/membership/membership.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { ConsentRepository } from '../../../../repositories/consents/consent/consent.repository.ts';
import { DocumentTypeRepository } from '../../../../repositories/documents/document-type/document-type.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';

interface CampProgress {
  readonly campId: string;
  readonly campDetails: boolean;
  readonly turnus: boolean;
  readonly registrationForm: boolean;
  readonly wizardCompletedAt: string | null;
  readonly modules: readonly CampModule[];
}

const campStepsDone = ({ campDetails, turnus, registrationForm }: CampProgress) =>
  Number(campDetails) + Number(turnus) + Number(registrationForm);

// What the current Organisation still lacks before its first Registration, read from what exists.
@Injectable()
export class SetupProgressService {
  constructor(
    private readonly organisations: OrganisationRepository,
    private readonly camps: CampRepository,
    private readonly turnusy: TurnusRepository,
    private readonly forms: RegistrationFormRepository,
    private readonly consents: ConsentRepository,
    private readonly documentTypes: DocumentTypeRepository,
    private readonly memberships: MembershipRepository,
    private readonly invitations: InvitationRepository,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * Tell which setup steps the current Organisation has done, the Camp's steps for its Camp closest to
   * taking Registrations, plus seasonal preparation signals once registration is set up.
   */
  public async get(): Promise<GetSetupProgressResponse> {
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const withTurnus = new Set((await this.turnusy.list()).map(({ campId }) => campId));
    const camps: CampProgress[] = [];

    // One Camp after another: the unit of work's transaction runs one query at a time anyway.
    for (const camp of await this.camps.list()) {
      camps.push({
        campId: camp.id,
        campDetails:
          (camp.description !== null && camp.description.trim() !== '') ||
          camp.photoFileId !== null ||
          camp.notificationEmails.length > 0,
        turnus: withTurnus.has(camp.id),
        registrationForm: (await this.forms.getLatestVersion(camp.id)) !== null,
        wizardCompletedAt: camp.wizardCompletedAt?.toISOString() ?? null,
        modules: camp.modules,
      });
    }

    // Completed Camps stay selected first so Wave 1 does not nag again once finished; among open Camps
    // the one with the most steps done wins, and UUIDv7 ordering picks the oldest on a tie.
    const [closest] = camps.toSorted(
      (a, b) =>
        Number(b.wizardCompletedAt !== null) - Number(a.wizardCompletedAt !== null) ||
        campStepsDone(b) - campStepsDone(a) ||
        (a.campId < b.campId ? -1 : 1),
    );

    const now = this.clock.now();
    const consentsReady =
      closest !== undefined &&
      closest.modules.includes('consents') &&
      (await this.consents.hasAnyForCamp(closest.campId));
    const documentsReady =
      closest !== undefined &&
      closest.modules.includes('documents') &&
      (await this.documentTypes.hasAnyForCamp(closest.campId));
    const membersReady = (await this.memberships.hasMoreThanOneMember()) || (await this.invitations.hasActive(now));

    return {
      bankAccount: organisation.bankAccount !== null,
      campId: closest?.campId ?? null,
      campDetails: closest?.campDetails ?? false,
      turnus: closest?.turnus ?? false,
      registrationForm: closest?.registrationForm ?? false,
      wizardCompletedAt: closest?.wizardCompletedAt ?? null,
      seasonal: {
        consents: consentsReady,
        documents: documentsReady,
        members: membersReady,
      },
    };
  }
}
