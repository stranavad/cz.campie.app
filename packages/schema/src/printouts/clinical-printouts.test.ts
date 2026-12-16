import { describe, expect, it } from 'vitest';

import { buildHealthLogPrintout, buildTickDepartureSlip } from './clinical/health-log-printouts.ts';
import {
  buildMedicationSchedule,
  buildMedicHealthSummary,
  buildOddilHealthHandout,
  UNASSIGNED_ODDIL_LABEL,
  type MedicHealthParticipantInput,
} from './clinical/health-summaries.ts';
import { buildBezinfekcnostVedoucich } from './vedouci/bezinfekcnost-vedoucich.ts';

function medicParticipant(
  overrides: Partial<MedicHealthParticipantInput> & { id: string; firstName: string; lastName: string },
): MedicHealthParticipantInput {
  return {
    birthDate: '2016-04-10',
    ageOnStart: 11,
    oddilId: null,
    oddilName: null,
    birthNumber: '160410/1234',
    insurer: '111',
    gpName: 'MUDr. Eva Lékařová',
    gpPhone: '+420 222 333 444',
    guardians: [{ name: 'Jana Testová', phone: '+420 601 111 222' }],
    status: 'filled',
    source: 'digital',
    cave: null,
    hasEpipen: false,
    allergiesFood: null,
    allergiesInsect: null,
    allergiesMedication: null,
    allergiesOther: null,
    dietRestrictions: null,
    swimmer: 'yes',
    bedwetting: false,
    chronicConditions: null,
    psychologicalNotes: null,
    additionalInfo: null,
    medications: [],
    customAnswers: [],
    registrationHealthNote: null,
    registrationOtherHealthAnswers: [],
    ...overrides,
  };
}

describe('buildMedicHealthSummary', () => {
  it('highlights hasEpipen even when cave is empty, tracks completion counts, and ranks severity', () => {
    const model = buildMedicHealthSummary({
      oddilyEnabled: true,
      oddily: [
        { id: 'o1', name: 'Lišky' },
        { id: 'o2', name: 'Vlci' },
      ],
      groupBy: 'oddil',
      participants: [
        medicParticipant({
          id: 'p1',
          firstName: 'Adam',
          lastName: 'Novák',
          oddilId: 'o1',
          oddilName: 'Lišky',
          hasEpipen: true,
          cave: null,
        }),
        medicParticipant({
          id: 'p2',
          firstName: 'Bára',
          lastName: 'Černá',
          oddilId: 'o2',
          oddilName: 'Vlci',
          swimmer: 'no',
          status: 'filled',
          source: 'paper',
        }),
        medicParticipant({
          id: 'p3',
          firstName: 'Cyril',
          lastName: 'Dvořák',
          oddilId: 'o1',
          oddilName: 'Lišky',
          allergiesFood: 'Ořechy',
          dietRestrictions: 'Bez lepku',
          status: 'in_progress',
        }),
        medicParticipant({
          id: 'p4',
          firstName: 'Dana',
          lastName: 'Zelená',
          status: 'not_done',
          source: null,
        }),
      ],
    });

    expect(model.stats).toEqual({
      total: 4,
      filledDigital: 1,
      filledPaper: 1,
      inProgress: 1,
      notDone: 1,
    });

    // Critical table lists EpiPen (even without CAVE) first, then allergy/diet, then non-swimmer; excludes plain healthy child.
    expect(
      model.criticalRows.map(({ id, hasEpipen, hasCave, isNonSwimmer }) => ({ id, hasEpipen, hasCave, isNonSwimmer })),
    ).toEqual([
      { id: 'p1', hasEpipen: true, hasCave: false, isNonSwimmer: false },
      { id: 'p3', hasEpipen: false, hasCave: false, isNonSwimmer: false },
      { id: 'p2', hasEpipen: false, hasCave: false, isNonSwimmer: true },
    ]);

    expect(model.sections.map(({ title, participants }) => [title, participants.map(({ id }) => id)])).toEqual([
      ['Lišky', ['p3', 'p1']],
      ['Vlci', ['p2']],
      [UNASSIGNED_ODDIL_LABEL, ['p4']],
    ]);
  });

  it('falls back to alphabetical ordering when oddily module is off', () => {
    const model = buildMedicHealthSummary({
      oddilyEnabled: false,
      oddily: [{ id: 'o1', name: 'Lišky' }],
      groupBy: 'oddil',
      participants: [
        medicParticipant({ id: 'p1', firstName: 'Jan', lastName: 'Černý' }),
        medicParticipant({ id: 'p2', firstName: 'Eva', lastName: 'Bílá' }),
      ],
    });

    expect(model.groupBy).toBe('alphabetical');
    expect(model.sections).toHaveLength(1);
    expect(model.sections[0]?.title).toBeNull();
    expect(model.sections[0]?.participants.map(({ id }) => id)).toEqual(['p2', 'p1']);
  });
});

describe('buildOddilHealthHandout', () => {
  it('groups per Oddíl in board order and sorts children in Czech locale', () => {
    const model = buildOddilHealthHandout({
      oddily: [
        { id: 'o1', name: 'Lišky', vedouciNames: ['Petra Vedoucí'] },
        { id: 'o2', name: 'Vlci', vedouciNames: [] },
      ],
      participants: [
        {
          id: 'p1',
          firstName: 'Žofie',
          lastName: 'Černá',
          gender: 'girl',
          birthDate: '2016-06-01',
          ageOnStart: 11,
          oddilId: 'o1',
          status: 'filled',
          source: 'digital',
          cave: 'Astma',
          hasEpipen: true,
          allergiesFood: 'Arašídy',
          allergiesInsect: null,
          allergiesMedication: null,
          allergiesOther: null,
          dietRestrictions: 'Bez ořechů',
          swimmer: 'weak',
          bedwetting: true,
          medications: [{ name: 'Ventolin', dosage: '2 vstřiky', purpose: 'Astma', selfAdminister: true }],
          chronicConditions: 'Astma bronchiale',
          psychologicalNotes: 'Stýská se večer',
          additionalInfo: null,
          registrationHealthNote: 'Pozor na pyl',
        },
        {
          id: 'p2',
          firstName: 'Adam',
          lastName: 'Bílý',
          gender: 'boy',
          birthDate: '2017-01-12',
          ageOnStart: 10,
          oddilId: 'o1',
          status: 'not_done',
          source: null,
          cave: null,
          hasEpipen: false,
          allergiesFood: null,
          allergiesInsect: null,
          allergiesMedication: null,
          allergiesOther: null,
          dietRestrictions: null,
          swimmer: null,
          bedwetting: null,
          medications: [],
          chronicConditions: null,
          psychologicalNotes: null,
          additionalInfo: null,
          registrationHealthNote: null,
        },
        {
          id: 'p3',
          firstName: 'Karel',
          lastName: 'Novák',
          gender: 'boy',
          birthDate: '2015-05-05',
          ageOnStart: 12,
          oddilId: null,
          status: 'in_progress',
          source: 'digital',
          cave: null,
          hasEpipen: false,
          allergiesFood: null,
          allergiesInsect: null,
          allergiesMedication: null,
          allergiesOther: null,
          dietRestrictions: null,
          swimmer: 'yes',
          bedwetting: false,
          medications: [],
          chronicConditions: null,
          psychologicalNotes: null,
          additionalInfo: null,
          registrationHealthNote: null,
        },
      ],
    });

    expect(model.sheets.map(({ name, participants }) => [name, participants.map(({ id }) => id)])).toEqual([
      ['Lišky', ['p2', 'p1']],
      ['Vlci', []],
      [UNASSIGNED_ODDIL_LABEL, ['p3']],
    ]);
    expect(model.sheets[0]?.participants[1]?.allergies).toEqual([{ kind: 'food', value: 'Arašídy' }]);
  });
});

describe('buildMedicationSchedule', () => {
  it('keeps strictly selfAdminister: false medications and generates Turnus day columns', () => {
    const model = buildMedicationSchedule({
      oddilyEnabled: true,
      oddily: [
        { id: 'o1', name: 'Lišky' },
        { id: 'o2', name: 'Vlci' },
      ],
      groupBy: 'oddil',
      startDate: '2027-07-01',
      endDate: '2027-07-03',
      participants: [
        {
          id: 'p1',
          firstName: 'Anna',
          lastName: 'Nováková',
          oddilId: 'o1',
          oddilName: 'Lišky',
          medications: [
            { name: 'Zyrtec', dosage: '1 tbl večer', purpose: 'Alergie', selfAdminister: false },
            { name: 'Ventolin', dosage: 'Dle potřeby', purpose: 'Astma', selfAdminister: true },
          ],
        },
        {
          id: 'p2',
          firstName: 'Petr',
          lastName: 'Svoboda',
          oddilId: 'o2',
          oddilName: 'Vlci',
          medications: [{ name: 'Inhalátor', dosage: '1 vstřik', purpose: null, selfAdminister: true }],
        },
      ],
    });

    expect(model.days.map(({ date }) => date)).toEqual(['2027-07-01', '2027-07-02', '2027-07-03']);
    expect(model.participantCount).toBe(1);
    expect(model.medicationCount).toBe(1);
    expect(model.sections).toHaveLength(1);
    expect(model.sections[0]?.title).toBe('Lišky');
    expect(model.sections[0]?.rows.map(({ participantId, medication }) => [participantId, medication.name])).toEqual([
      ['p1', 'Zyrtec'],
    ]);
  });
});

describe('buildHealthLogPrintout', () => {
  it('sorts active entries chronologically oldest-first and isolates cancelled rows into the optional appendix', () => {
    const incident = {
      id: 'i1',
      participantId: 'p1',
      participantFirstName: 'Eva',
      participantLastName: 'Nová',
      oddilName: 'Lišky',
      occurredAt: '2027-07-02T14:00:00.000Z',
      description: 'Odřené koleno',
      procedure: 'Dezinfekce a náplast',
      signature: 'Zdravotník Jan',
      revisionCount: 2,
      visibleToGuardians: true,
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2027-07-02T14:05:00.000Z',
    };
    const cancelledIncident = {
      ...incident,
      id: 'i2',
      occurredAt: '2027-07-01T10:00:00.000Z',
      cancelledAt: '2027-07-01T10:15:00.000Z',
      cancelReason: 'Zapsáno k jinému dítěti',
    };
    const tick = {
      id: 't1',
      participantId: 'p1',
      participantFirstName: 'Eva',
      participantLastName: 'Nová',
      oddilName: 'Lišky',
      sequenceNumber: 1,
      side: 'front' as const,
      removalStatus: 'removed_whole' as const,
      foundAt: '2027-07-02T09:00:00.000Z',
      note: 'Malé klíště',
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2027-07-02T09:05:00.000Z',
    };

    const withAppendix = buildHealthLogPrintout({
      includeCancelled: true,
      incidents: [incident, cancelledIncident],
      ticks: [tick],
    });

    expect(withAppendix.summary).toEqual({
      activeIncidents: 1,
      activeTicks: 1,
      cancelledIncidents: 1,
      cancelledTicks: 0,
    });
    expect(withAppendix.activeEntries.map(({ id }) => id)).toEqual(['t1', 'i1']);
    expect(withAppendix.cancelledEntries.map(({ id }) => id)).toEqual(['i2']);

    const withoutAppendix = buildHealthLogPrintout({
      includeCancelled: false,
      incidents: [incident, cancelledIncident],
      ticks: [tick],
    });

    expect(withoutAppendix.cancelledEntries).toEqual([]);
  });
});

describe('buildTickDepartureSlip', () => {
  it('excludes cancelled ticks, preserves sequence numbering, and partitions front/back pins', () => {
    const model = buildTickDepartureSlip({
      participant: {
        id: 'p1',
        firstName: 'Lukáš',
        lastName: 'Dvořák',
        birthDate: '2016-05-01',
        oddilName: 'Vlci',
      },
      ticks: [
        {
          id: 't3',
          sequenceNumber: 3,
          side: 'back',
          xPct: 50,
          yPct: 40,
          removalStatus: 'head_left',
          foundAt: '2027-07-05T10:00:00.000Z',
          cancelledAt: null,
        },
        {
          id: 't2',
          sequenceNumber: 2,
          side: 'front',
          xPct: 40,
          yPct: 30,
          removalStatus: 'removed_whole',
          foundAt: '2027-07-04T10:00:00.000Z',
          cancelledAt: '2027-07-04T11:00:00.000Z',
        },
        {
          id: 't1',
          sequenceNumber: 1,
          side: 'front',
          xPct: 60,
          yPct: 70,
          removalStatus: 'removed_whole',
          foundAt: '2027-07-02T10:00:00.000Z',
          cancelledAt: null,
        },
      ],
    });

    expect(model.activeTicks.map(({ sequenceNumber, removalStatus }) => [sequenceNumber, removalStatus])).toEqual([
      [1, 'removed_whole'],
      [3, 'head_left'],
    ]);
    expect(model.frontTicks.map(({ sequenceNumber }) => sequenceNumber)).toEqual([1]);
    expect(model.backTicks.map(({ sequenceNumber }) => sequenceNumber)).toEqual([3]);
  });
});

describe('buildBezinfekcnostVedoucich', () => {
  it('sorts leaders in Czech locale by surname then first name and keeps optional birthDate', () => {
    const model = buildBezinfekcnostVedoucich([
      { id: 'v1', firstName: 'Jan', lastName: 'Dvořák', birthDate: '1999-03-14' },
      { id: 'v2', firstName: 'Eva', lastName: 'Černá', birthDate: null },
      { id: 'v3', firstName: 'Adam', lastName: 'Cibulka', birthDate: '2001-11-02' },
    ]);

    expect(model.leaders.map(({ lastName, birthDate }) => [lastName, birthDate])).toEqual([
      ['Cibulka', '2001-11-02'],
      ['Černá', null],
      ['Dvořák', '1999-03-14'],
    ]);
  });
});
