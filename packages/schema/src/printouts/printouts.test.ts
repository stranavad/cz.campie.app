import { describe, expect, it } from 'vitest';

import { buildNastupniListina, MAX_NASTUPNI_CHECKLIST_COLUMNS } from './nastupni-listina/nastupni-listina.ts';
import { buildNesouhlasyOverview } from './nesouhlasy/nesouhlasy.ts';
import {
  buildKartaOddilu,
  buildOddilyOverview,
  chunkOddilyPages,
  MAX_TURNUS_GRID_DAYS,
  turnusDateColumns,
} from './oddily/oddily-printouts.ts';
import { OWN_BOARDING_PLACE_ID, UNSET_BOARDING_PLACE_ID } from './printout/printouts.contracts.ts';

describe('buildNastupniListina', () => {
  const baseColumns = [
    { key: 'payment', label: 'Platba' },
    { key: 'consent:c1', label: 'GDPR' },
    { key: 'consent:c2', label: 'Provozní' },
    { key: 'health_record', label: 'Zdravotní list' },
    { key: 'document:d1', label: 'Posudek' },
  ] as const;

  const sampleParticipants = [
    {
      id: 'p1',
      firstName: 'Žofie',
      lastName: 'Černá',
      oddilName: 'Lišky',
      guardianName: 'Eva Černá',
      guardianPhone: '+420 602 111 222',
      boardingPlaceId: 'brno',
      checklistDone: {
        payment: true,
        'consent:c1': true,
        'consent:c2': true,
        health_record: true,
        'document:d1': true,
      },
    },
    {
      id: 'p2',
      firstName: 'Adam',
      lastName: 'Bílý',
      oddilName: 'Vlci',
      guardianName: 'Jan Bílý',
      guardianPhone: '+420 603 333 444',
      boardingPlaceId: 'praha',
      checklistDone: {
        payment: true,
        'consent:c1': false,
        'consent:c2': true,
        health_record: false,
        'document:d1': true,
      },
    },
    {
      id: 'p3',
      firstName: 'Klára',
      lastName: 'Albrechtová',
      oddilName: null,
      guardianName: 'Petr Albrecht',
      guardianPhone: null,
      boardingPlaceId: OWN_BOARDING_PLACE_ID,
      checklistDone: {
        payment: false,
        'consent:c1': true,
        'consent:c2': true,
        health_record: true,
        'document:d1': false,
      },
    },
    {
      id: 'p4',
      firstName: 'Matěj',
      lastName: 'Dvořák',
      oddilName: 'Lišky',
      guardianName: 'Hana Dvořáková',
      guardianPhone: '+420 604 555 666',
      boardingPlaceId: null,
      checklistDone: {
        payment: true,
        'consent:c1': true,
        'consent:c2': true,
        health_record: true,
        'document:d1': true,
      },
    },
  ];

  it('groups by configured boarding places, own transport and unset, sorted in Czech order', () => {
    const model = buildNastupniListina({
      transportEnabled: true,
      configuredPlaces: [
        { id: 'praha', label: 'Praha, Florenc' },
        { id: 'brno', label: 'Brno, ÚAN Zvonařka' },
        { id: 'plzen', label: 'Plzeň' },
      ],
      boardingPlaceId: null,
      columns: baseColumns,
      participants: sampleParticipants,
    });

    expect(model.checklistMode).toBe('columns');
    expect(model.groups.map(({ id, label, total, completeCount }) => ({ id, label, total, completeCount }))).toEqual([
      { id: 'praha', label: 'Praha, Florenc', total: 1, completeCount: 0 },
      { id: 'brno', label: 'Brno, ÚAN Zvonařka', total: 1, completeCount: 1 },
      { id: OWN_BOARDING_PLACE_ID, label: 'Vlastní doprava', total: 1, completeCount: 0 },
      { id: UNSET_BOARDING_PLACE_ID, label: 'Neuvedeno', total: 1, completeCount: 1 },
    ]);
    expect(model.groups[0]?.participants[0]?.missingLabels).toEqual(['GDPR', 'Zdravotní list']);
  });

  it('filters to a single boarding place (even when empty) and keeps one alphabetical group when transport is off', () => {
    const single = buildNastupniListina({
      transportEnabled: true,
      configuredPlaces: [
        { id: 'praha', label: 'Praha, Florenc' },
        { id: 'plzen', label: 'Plzeň' },
      ],
      boardingPlaceId: 'plzen',
      columns: baseColumns,
      participants: sampleParticipants,
    });

    expect(single.groups).toEqual([{ id: 'plzen', label: 'Plzeň', total: 0, completeCount: 0, participants: [] }]);

    const noTransport = buildNastupniListina({
      transportEnabled: false,
      configuredPlaces: [],
      boardingPlaceId: null,
      columns: baseColumns,
      participants: sampleParticipants,
    });

    expect(noTransport.groups).toHaveLength(1);
    expect(noTransport.groups[0]?.label).toBeNull();
    expect(noTransport.groups[0]?.participants.map(({ lastName }) => lastName)).toEqual([
      'Albrechtová',
      'Bílý',
      'Černá',
      'Dvořák',
    ]);
  });

  it('switches automatically to compact Chybí mode when dynamic checklist items exceed 5', () => {
    const sixColumns = [...baseColumns, { key: 'document:d2', label: 'Plavecký průkaz' }];

    expect(baseColumns.length).toBe(MAX_NASTUPNI_CHECKLIST_COLUMNS);
    expect(sixColumns.length).toBe(MAX_NASTUPNI_CHECKLIST_COLUMNS + 1);

    const model = buildNastupniListina({
      transportEnabled: false,
      configuredPlaces: [],
      boardingPlaceId: null,
      columns: sixColumns,
      participants: sampleParticipants.slice(1, 2),
    });

    expect(model.checklistMode).toBe('compact');
    expect(model.groups[0]?.participants[0]?.missingLabels).toEqual(['GDPR', 'Zdravotní list', 'Plavecký průkaz']);
  });
});

describe('buildNesouhlasyOverview', () => {
  it('separates withdrawn, unsigned and declined yes_no items sorted most-declined first with Oddíl names', () => {
    const model = buildNesouhlasyOverview({
      consents: [
        {
          id: 'c-gdpr',
          title: 'GDPR souhlas',
          itemOrder: ['i-photo', 'i-diploma'],
          itemLabels: {
            'i-photo': 'Použití fotografií k propagaci\nDetailní popis...',
            'i-diploma': 'Uvedení jména na diplomech',
          },
        },
      ],
      participants: [
        { id: 'p1', firstName: 'Ema', lastName: 'Nováková', oddilName: 'Lišky' },
        { id: 'p2', firstName: 'Jan', lastName: 'Svoboda', oddilName: 'Vlci' },
        { id: 'p3', firstName: 'Tereza', lastName: 'Malá', oddilName: null },
        { id: 'p4', firstName: 'Lukáš', lastName: 'Král', oddilName: 'Vlci' },
      ],
      states: [
        {
          participantId: 'p1',
          consentId: 'c-gdpr',
          state: 'withdrawn',
          withdrawnAt: '2027-06-05T10:00:00.000Z',
          declinedItems: [],
        },
        {
          participantId: 'p2',
          consentId: 'c-gdpr',
          state: 'unsigned',
          withdrawnAt: null,
          declinedItems: [],
        },
        {
          participantId: 'p3',
          consentId: 'c-gdpr',
          state: 'signed',
          withdrawnAt: null,
          declinedItems: [
            { itemId: 'i-photo', text: 'Použití fotografií k propagaci' },
            { itemId: 'i-diploma', text: 'Uvedení jména na diplomech' },
          ],
        },
        {
          participantId: 'p4',
          consentId: 'c-gdpr',
          state: 'signed',
          withdrawnAt: null,
          declinedItems: [{ itemId: 'i-diploma', text: 'Uvedení jména na diplomech' }],
        },
      ],
    });

    expect(model.isEmpty).toBe(false);
    expect(model.withdrawn[0]?.entries.map(({ lastName, oddilName }) => ({ lastName, oddilName }))).toEqual([
      { lastName: 'Nováková', oddilName: 'Lišky' },
    ]);
    expect(model.unsigned[0]?.entries.map(({ lastName, oddilName }) => ({ lastName, oddilName }))).toEqual([
      { lastName: 'Svoboda', oddilName: 'Vlci' },
    ]);
    // i-diploma has 2 decliners, i-photo has 1 -> i-diploma appears first; photo item flagged isPhoto: true.
    expect(
      model.declinedByConsent[0]?.items.map(({ itemId, title, isPhoto, decliners }) => ({
        itemId,
        title,
        isPhoto,
        names: decliners.map(({ lastName }) => lastName),
      })),
    ).toEqual([
      { itemId: 'i-diploma', title: 'Uvedení jména na diplomech', isPhoto: false, names: ['Král', 'Malá'] },
      { itemId: 'i-photo', title: 'Použití fotografií k propagaci', isPhoto: true, names: ['Malá'] },
    ]);
  });
});

describe('oddily printouts helpers', () => {
  it('wraps >6 Oddíly cleanly across multi-row pages and computes stats with assigned Vedoucí', () => {
    const sevenOddily = Array.from({ length: 7 }, (_, index) => ({
      id: `o-${index + 1}`,
      name: `Oddíl ${index + 1}`,
      vedouciNames: index === 0 ? ['Jan Vedoucí'] : [],
    }));

    expect(chunkOddilyPages(sevenOddily).map((page) => page.length)).toEqual([6, 1]);

    const overview = buildOddilyOverview(sevenOddily, [
      { id: 'p1', firstName: 'Ema', lastName: 'Žáková', gender: 'girl', ageOnStart: 10, oddilId: 'o-1' },
      { id: 'p2', firstName: 'Adam', lastName: 'Novák', gender: 'boy', ageOnStart: 12, oddilId: 'o-1' },
      { id: 'p3', firstName: 'Petr', lastName: 'Volný', gender: 'boy', ageOnStart: 11, oddilId: null },
    ]);

    expect(overview.pages).toHaveLength(2);
    expect(overview.pages[0]?.[0]?.vedouciNames).toEqual(['Jan Vedoucí']);
    expect(overview.pages[0]?.[0]?.stats).toMatchObject({
      total: 2,
      boys: 1,
      girls: 1,
      minAge: 10,
      maxAge: 12,
      averageAge: 11,
    });
    expect(overview.pages[0]?.[0]?.participants.map(({ lastName }) => lastName)).toEqual(['Novák', 'Žáková']);
    expect(overview.unassigned.map(({ lastName }) => lastName)).toEqual(['Volný']);
  });

  it('builds inclusive Turnus date columns capped safely and strips Guardian phones when disallowed on Karta oddílu', () => {
    const days = turnusDateColumns('2027-07-04', '2027-07-06');

    expect(days).toEqual([
      { date: '2027-07-04', shortDate: '4. 7.', weekday: 'Ne' },
      { date: '2027-07-05', shortDate: '5. 7.', weekday: 'Po' },
      { date: '2027-07-06', shortDate: '6. 7.', weekday: 'Út' },
    ]);
    expect(turnusDateColumns('2027-07-01', '2027-08-31')).toHaveLength(MAX_TURNUS_GRID_DAYS);

    const oddily = [{ id: 'o-1', name: 'Lišky', vedouciNames: ['Petra Malá'] }];
    const participants = [
      {
        id: 'p1',
        firstName: 'Ema',
        lastName: 'Nováková',
        ageOnStart: 10,
        oddilId: 'o-1',
        nefotit: true,
        guardianPhone: '+420 777 111 222',
      },
    ];

    const withoutPhones = buildKartaOddilu({
      oddily,
      participants,
      startDate: '2027-07-04',
      endDate: '2027-07-06',
      includeGuardianPhones: false,
    });
    const withPhones = buildKartaOddilu({
      oddily,
      participants,
      startDate: '2027-07-04',
      endDate: '2027-07-06',
      includeGuardianPhones: true,
    });

    expect(withoutPhones.includeGuardianPhones).toBe(false);
    expect(withoutPhones.sheets[0]?.participants[0]?.guardianPhone).toBeNull();
    expect(withoutPhones.sheets[0]?.participants[0]?.nefotit).toBe(true);
    expect(withPhones.includeGuardianPhones).toBe(true);
    expect(withPhones.sheets[0]?.participants[0]?.guardianPhone).toBe('+420 777 111 222');
  });
});
