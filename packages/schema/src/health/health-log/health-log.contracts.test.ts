import { describe, expect, it } from 'vitest';

import {
  correctHealthIncidentBodySchema,
  createHealthIncidentBodySchema,
  createParticipantTickBodySchema,
  listTurnusHealthLogQuerySchema,
} from './health-log.contracts.ts';
import { guardianHealthIncidentSchema } from './health-log.resource.ts';

const PARTICIPANT_ID = '0190a2b4-0000-7000-8000-000000000001';
const INCIDENT_ID = '0190a2b4-0000-7000-8000-000000000002';

describe('health log contracts', () => {
  it('defaults visibility and notification switches to false and trims blank guardianDescription to null', () => {
    const parsed = createHealthIncidentBodySchema.parse({
      participantId: PARTICIPANT_ID,
      occurredAt: '2027-07-05T14:30:00Z',
      description: '  Odřené koleno na hřišti  ',
      procedure: 'Vyčištěno, přelepeno',
      signature: 'MUDr. Jana Nováková',
      guardianDescription: '   ',
    });

    expect(parsed).toEqual({
      participantId: PARTICIPANT_ID,
      occurredAt: '2027-07-05T14:30:00Z',
      description: 'Odřené koleno na hřišti',
      procedure: 'Vyčištěno, přelepeno',
      signature: 'MUDr. Jana Nováková',
      guardianDescription: null,
      visibleToGuardians: false,
      notifyGuardians: false,
    });
  });

  it('rejects notifyGuardians when visibleToGuardians is false', () => {
    const createResult = createHealthIncidentBodySchema.safeParse({
      participantId: PARTICIPANT_ID,
      occurredAt: '2027-07-05T14:30:00Z',
      description: 'Bolest hlavy',
      procedure: 'Klidový režim',
      signature: 'Zdravotník',
      guardianDescription: 'Krátká bolest hlavy, nyní v pořádku.',
      visibleToGuardians: false,
      notifyGuardians: true,
    });

    expect(createResult.success).toBe(false);
    expect(createResult.error?.issues[0]?.message).toBe('health_incident_not_visible_to_guardians');

    const correctResult = correctHealthIncidentBodySchema.safeParse({
      occurredAt: '2027-07-05T14:30:00Z',
      description: 'Bolest hlavy',
      procedure: 'Klidový režim',
      signature: 'Zdravotník',
      guardianDescription: 'Krátká bolest hlavy, nyní v pořádku.',
      visibleToGuardians: false,
      notifyGuardians: true,
    });

    expect(correctResult.success).toBe(false);
    expect(correctResult.error?.issues[0]?.message).toBe('health_incident_not_visible_to_guardians');
  });

  it('rejects visibleToGuardians when guardianDescription is missing or blank', () => {
    const result = createHealthIncidentBodySchema.safeParse({
      participantId: PARTICIPANT_ID,
      occurredAt: '2027-07-05T14:30:00Z',
      description: 'Interní popis',
      procedure: 'Interní zákrok',
      signature: 'Zdravotník',
      guardianDescription: '   ',
      visibleToGuardians: true,
      notifyGuardians: false,
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('health_incident_guardian_description_required');
  });

  it('enforces 0..100 coordinates and valid enums on Tick creation', () => {
    const valid = createParticipantTickBodySchema.parse({
      participantId: PARTICIPANT_ID,
      side: 'back',
      xPct: 42.5,
      yPct: 73.2,
      removalStatus: 'removed_whole',
      foundAt: '2027-07-06T18:15:00Z',
      note: '  Zarudnutí minimální  ',
    });

    expect(valid.note).toBe('Zarudnutí minimální');

    expect(
      createParticipantTickBodySchema.safeParse({
        participantId: PARTICIPANT_ID,
        side: 'front',
        xPct: 101,
        yPct: 50,
        removalStatus: 'head_left',
        foundAt: '2027-07-06T18:15:00Z',
      }).success,
    ).toBe(false);

    expect(
      createParticipantTickBodySchema.safeParse({
        participantId: PARTICIPANT_ID,
        side: 'left',
        xPct: 10,
        yPct: 10,
        removalStatus: 'to_doctor',
        foundAt: '2027-07-06T18:15:00Z',
      }).success,
    ).toBe(false);
  });

  it('parses includeCancelled boolean query flags cleanly', () => {
    expect(listTurnusHealthLogQuerySchema.parse({})).toEqual({});
    expect(listTurnusHealthLogQuerySchema.parse({ includeCancelled: 'true' })).toEqual({ includeCancelled: true });
    expect(listTurnusHealthLogQuerySchema.parse({ includeCancelled: 'false' })).toEqual({ includeCancelled: false });
  });

  it('strips internal fields from guardianHealthIncidentSchema', () => {
    const parsed = guardianHealthIncidentSchema.parse({
      id: INCIDENT_ID,
      participantId: PARTICIPANT_ID,
      occurredAt: '2027-07-05T14:30:00Z',
      guardianDescription: 'Dítě si odřelo koleno, ošetřeno a vše je v pořádku.',
      description: 'INTERNAL SHOULD BE STRIPPED',
      procedure: 'INTERNAL PROCEDURE',
      signature: 'INTERNAL SIGNER',
      cancelledAt: null,
    });

    expect(Object.keys(parsed).sort()).toEqual(['guardianDescription', 'id', 'occurredAt', 'participantId']);
  });
});
