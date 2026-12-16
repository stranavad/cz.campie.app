import { describe, expect, it } from 'vitest';

import { consoleOrganisationSchema, organisationUsageSchema } from './console-organisation.resource.ts';

const VALID_UUID = '0195f100-0000-7000-8000-000000000001';
const CAMP_UUID = '0195f100-0000-7000-8000-000000000002';
const TURNUS_UUID = '0195f100-0000-7000-8000-000000000003';

describe('consoleOrganisationSchema usage contract', () => {
  it('accepts usage summary with per-Turnus breakdown and strips undeclared personal fields', () => {
    const parsed = consoleOrganisationSchema.parse({
      id: VALID_UUID,
      subdomain: 'pokusny-tabor',
      status: 'approved',
      displayName: 'Tábor Pokusník',
      legalName: 'Testovací spolek z. s.',
      ico: '12345678',
      vatId: null,
      address: 'Smyšlená 1, 123 45 Testov',
      statutoryRepresentative: 'Jana Testovací',
      contactEmail: 'kontakt@example.com',
      contactPhone: '+420 123 456 789',
      createdAt: '2027-02-01T10:00:00.000Z',
      mail: {
        total: { sent: 12, bounced: 0, complained: 0 },
        lastSevenDays: { sent: 4, bounced: 0, complained: 0 },
      },
      usage: {
        registeredParticipants: 24,
        cancelledParticipants: 2,
        activeModules: ['consents', 'healthRecord'],
        storedFileBytes: 5_242_880,
        updatedAt: '2027-06-01T12:00:00.000Z',
        participantNames: ['Jan Pokusný'],
        turnusy: [
          {
            campId: CAMP_UUID,
            campName: 'Letní tábor',
            campModules: ['consents', 'healthRecord'],
            turnusId: TURNUS_UUID,
            turnusName: '1. turnus',
            turnusStartDate: '2027-07-04',
            turnusEndDate: '2027-07-17',
            registeredParticipants: 24,
            cancelledParticipants: 2,
            guardianEmail: 'rodic@example.com',
          },
        ],
      },
    });

    expect(parsed.usage).toEqual({
      registeredParticipants: 24,
      cancelledParticipants: 2,
      activeModules: ['consents', 'healthRecord'],
      storedFileBytes: 5_242_880,
      updatedAt: '2027-06-01T12:00:00.000Z',
      turnusy: [
        {
          campId: CAMP_UUID,
          campName: 'Letní tábor',
          campModules: ['consents', 'healthRecord'],
          turnusId: TURNUS_UUID,
          turnusName: '1. turnus',
          turnusStartDate: '2027-07-04',
          turnusEndDate: '2027-07-17',
          registeredParticipants: 24,
          cancelledParticipants: 2,
        },
      ],
    });
  });

  it('rejects negative participant counts or negative stored file bytes', () => {
    const base = {
      registeredParticipants: 0,
      cancelledParticipants: 0,
      activeModules: [],
      storedFileBytes: 0,
      updatedAt: null,
      turnusy: [],
    };

    expect(organisationUsageSchema.safeParse({ ...base, registeredParticipants: -1 }).success).toBe(false);
    expect(organisationUsageSchema.safeParse({ ...base, cancelledParticipants: -1 }).success).toBe(false);
    expect(organisationUsageSchema.safeParse({ ...base, storedFileBytes: -10 }).success).toBe(false);
  });
});
