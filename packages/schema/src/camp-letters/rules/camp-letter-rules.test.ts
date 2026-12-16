import { describe, expect, it } from 'vitest';

import {
  CAMP_LETTER_BODY_MAX_CHARS,
  CAMP_LETTER_BODY_MAX_LINE_BREAKS,
  CAMP_LETTER_RECIPIENT_TITLE_MAX,
  CAMP_LETTER_SENDER_NAME_MAX,
  campLetterBodySchema,
  campLetterRecipientTitleSchema,
  campLetterRequiredSenderNameSchema,
  countCampLetterLineBreaks,
} from '../camp-letter/camp-letter.resource.ts';
import {
  campLetterWindowOf,
  campLetterWindowStateOf,
  isAfterSameDayPrintCutoff,
  isTargetDeliveryDateAllowed,
  turnusDeliveryDatesOf,
} from './camp-letter-rules.ts';

const TURNUS = { startDate: '2027-07-04', endDate: '2027-07-17' };

describe('camp-letter rules', () => {
  it('opens strictly 14 days before Turnus startDate and closes after endDate in Europe/Prague', () => {
    expect(campLetterWindowOf(TURNUS)).toEqual({ opensOn: '2027-06-20', closesOn: '2027-07-17' });

    // In July/June CEST is UTC+2: 2027-06-19T21:59:59Z is 23:59:59 Prague on June 19 (before).
    expect(campLetterWindowStateOf(TURNUS, new Date('2027-06-19T21:59:59Z'))).toBe('before');
    // 2027-06-19T22:00:00Z is 00:00:00 Prague on June 20 (open).
    expect(campLetterWindowStateOf(TURNUS, new Date('2027-06-19T22:00:00Z'))).toBe('open');
    // 2027-07-17T21:59:59Z is 23:59:59 Prague on July 17 (still open).
    expect(campLetterWindowStateOf(TURNUS, new Date('2027-07-17T21:59:59Z'))).toBe('open');
    // 2027-07-17T22:00:00Z is 00:00:00 Prague on July 18 (closed).
    expect(campLetterWindowStateOf(TURNUS, new Date('2027-07-17T22:00:00Z'))).toBe('closed');
  });

  it('allows targetDeliveryDate only within startDate..endDate and not before today in Prague', () => {
    // Before Turnus starts (June 25 Prague): every Turnus day is allowed, outside days rejected.
    const beforeCamp = new Date('2027-06-25T10:00:00Z');
    expect(isTargetDeliveryDateAllowed('2027-07-03', TURNUS, beforeCamp)).toBe(false);
    expect(isTargetDeliveryDateAllowed('2027-07-04', TURNUS, beforeCamp)).toBe(true);
    expect(isTargetDeliveryDateAllowed('2027-07-17', TURNUS, beforeCamp)).toBe(true);
    expect(isTargetDeliveryDateAllowed('2027-07-18', TURNUS, beforeCamp)).toBe(false);

    // Mid-Turnus (July 10 Prague): July 9 is in the past, July 10 and later are allowed.
    const midCamp = new Date('2027-07-10T08:00:00Z');
    expect(isTargetDeliveryDateAllowed('2027-07-09', TURNUS, midCamp)).toBe(false);
    expect(isTargetDeliveryDateAllowed('2027-07-10', TURNUS, midCamp)).toBe(true);
    expect(isTargetDeliveryDateAllowed('2027-07-17', TURNUS, midCamp)).toBe(true);
  });

  it('lists every calendar day of the Turnus inclusive', () => {
    expect(turnusDeliveryDatesOf({ startDate: '2027-07-04', endDate: '2027-07-06' })).toEqual([
      '2027-07-04',
      '2027-07-05',
      '2027-07-06',
    ]);
  });

  it('detects the 12:00 Europe/Prague same-day soft cutoff accurately', () => {
    // 2027-07-10T09:59:00Z is 11:59 Prague (before cutoff).
    expect(isAfterSameDayPrintCutoff('2027-07-10', new Date('2027-07-10T09:59:00Z'))).toBe(false);
    // 2027-07-10T10:00:00Z is 12:00 Prague (at/after cutoff).
    expect(isAfterSameDayPrintCutoff('2027-07-10', new Date('2027-07-10T10:00:00Z'))).toBe(true);
    // Tomorrow never triggers the same-day cutoff.
    expect(isAfterSameDayPrintCutoff('2027-07-11', new Date('2027-07-10T15:00:00Z'))).toBe(false);
  });

  it('enforces A5 character and line-break limits on letter content', () => {
    expect(campLetterRecipientTitleSchema.safeParse('A'.repeat(CAMP_LETTER_RECIPIENT_TITLE_MAX)).success).toBe(true);
    expect(campLetterRecipientTitleSchema.safeParse('A'.repeat(CAMP_LETTER_RECIPIENT_TITLE_MAX + 1)).success).toBe(
      false,
    );

    expect(campLetterRequiredSenderNameSchema.safeParse('B'.repeat(CAMP_LETTER_SENDER_NAME_MAX)).success).toBe(true);
    expect(campLetterRequiredSenderNameSchema.safeParse('B'.repeat(CAMP_LETTER_SENDER_NAME_MAX + 1)).success).toBe(
      false,
    );

    expect(campLetterBodySchema.safeParse('C'.repeat(CAMP_LETTER_BODY_MAX_CHARS)).success).toBe(true);
    expect(campLetterBodySchema.safeParse('C'.repeat(CAMP_LETTER_BODY_MAX_CHARS + 1)).success).toBe(false);

    const exactLines = Array.from({ length: CAMP_LETTER_BODY_MAX_LINE_BREAKS + 1 }, () => 'řádek').join('\n');
    const tooManyLines = Array.from({ length: CAMP_LETTER_BODY_MAX_LINE_BREAKS + 2 }, () => 'řádek').join('\r\n');
    expect(countCampLetterLineBreaks(exactLines)).toBe(CAMP_LETTER_BODY_MAX_LINE_BREAKS);
    expect(campLetterBodySchema.safeParse(exactLines).success).toBe(true);
    expect(campLetterBodySchema.safeParse(tooManyLines).success).toBe(false);
  });
});
