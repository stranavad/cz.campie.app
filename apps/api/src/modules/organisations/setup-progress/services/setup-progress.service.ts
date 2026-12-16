import { Injectable } from '@nestjs/common';

import type { GetSetupProgressResponse } from '@repo/schema/organisations';

import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';

interface CampProgress {
  readonly campId: string;
  readonly campDetails: boolean;
  readonly turnus: boolean;
  readonly registrationForm: boolean;
  readonly wizardCompletedAt: string | null;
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
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * Tell which setup steps the current Organisation has done, the Camp's steps for its Camp closest to
   * taking Registrations.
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

    return {
      bankAccount: organisation.bankAccount !== null,
      ...(closest ?? {
        campId: null,
        campDetails: false,
        turnus: false,
        registrationForm: false,
        wizardCompletedAt: null,
      }),
    };
  }
}
