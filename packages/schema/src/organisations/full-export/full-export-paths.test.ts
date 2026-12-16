import { describe, expect, it } from 'vitest';

import { FILE_CONTENT_TYPES, UPLOAD_CONTENT_TYPES, ZIP_CONTENT_TYPE } from '@repo/schema/files';

import {
  allocateUniqueFilePath,
  allocateUniqueFolder,
  sanitizeExportFileName,
  sanitizeExportSegment,
} from './full-export-paths.ts';
import { startOrganisationFullExportBodySchema } from './full-export.contracts.ts';

describe('full-export path helpers', () => {
  it('normalizes Czech diacritics, whitespace and forbidden characters safely', () => {
    expect(sanitizeExportSegment('Dvořák Jan', 'ucastnik')).toBe('Dvorak_Jan');
    expect(sanitizeExportSegment('  ../evil\\path:*?"<>|  ', 'fallback')).toBe('evil_path');
    expect(sanitizeExportSegment('...///', 'fallback')).toBe('fallback');
  });

  it('sanitizes filenames while preserving normalized lowercase extensions', () => {
    expect(sanitizeExportFileName('Zpráva lékaře.PDF')).toEqual({ stem: 'Zprava_lekare', ext: '.pdf' });
    expect(sanitizeExportFileName('bez-pripony')).toEqual({ stem: 'bez-pripony', ext: '' });
    expect(sanitizeExportFileName('...jpg', 'foto')).toEqual({ stem: 'foto', ext: '.jpg' });
  });

  it('appends deterministic _2, _3 suffixes on folder and file collisions (case-insensitively)', () => {
    const folders = new Map<string, number>();

    expect(allocateUniqueFolder(folders, 'tabory/lesni/turnus-1', 'Novák Jan', 'ucastnik')).toBe(
      'tabory/lesni/turnus-1/Novak_Jan',
    );
    expect(allocateUniqueFolder(folders, 'tabory/lesni/turnus-1', 'Novák Jan', 'ucastnik')).toBe(
      'tabory/lesni/turnus-1/Novak_Jan_2',
    );
    expect(allocateUniqueFolder(folders, 'tabory/lesni/turnus-1', 'novak jan', 'ucastnik')).toBe(
      'tabory/lesni/turnus-1/novak_jan_3',
    );

    const files = new Set<string>();

    expect(allocateUniqueFilePath(files, 'tabory/lesni/turnus-1/Novak_Jan', 'posudek.pdf')).toBe(
      'tabory/lesni/turnus-1/Novak_Jan/posudek.pdf',
    );
    expect(allocateUniqueFilePath(files, 'tabory/lesni/turnus-1/Novak_Jan', 'Posudek.PDF')).toBe(
      'tabory/lesni/turnus-1/Novak_Jan/Posudek_2.pdf',
    );
    expect(allocateUniqueFilePath(files, 'tabory/lesni/turnus-1/Novak_Jan', 'posudek.pdf')).toBe(
      'tabory/lesni/turnus-1/Novak_Jan/posudek_3.pdf',
    );
  });
});

describe('full-export contracts and file content types', () => {
  it('allows application/zip in FILE_CONTENT_TYPES but never in UPLOAD_CONTENT_TYPES', () => {
    expect(FILE_CONTENT_TYPES).toContain(ZIP_CONTENT_TYPE);
    expect(UPLOAD_CONTENT_TYPES as readonly string[]).not.toContain(ZIP_CONTENT_TYPE);
  });

  it('requires at least one step-up credential (password or totpCode)', () => {
    expect(startOrganisationFullExportBodySchema.safeParse({}).success).toBe(false);
    expect(startOrganisationFullExportBodySchema.safeParse({ password: 'secret' }).success).toBe(true);
    expect(startOrganisationFullExportBodySchema.safeParse({ totpCode: '123456' }).success).toBe(true);
  });
});
