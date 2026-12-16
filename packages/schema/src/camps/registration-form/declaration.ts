import { z } from 'zod';

import { fileLinkSchema } from '@repo/schema/files';

const MAX_DECLARATIONS = 30;

// A Registration declaration as stored in a draft and frozen in a version: its wording, whether guardians
// must tick it, and at most one document to read first, a web page or an uploaded PDF.
export const declarationSchema = z
  .object({
    id: z.uuid(),
    text: z.string().trim().min(1).max(2000),
    mandatory: z.boolean(),
    // https or http only, so it cannot run script.
    url: z
      .url({ protocol: /^https?$/ })
      .max(500)
      .nullable(),
    fileId: z.uuid().nullable(),
  })
  .refine(({ url, fileId }) => url === null || fileId === null, { path: ['url'], message: 'declaration_link_twice' });

export type Declaration = z.infer<typeof declarationSchema>;

export const declarationsSchema = z
  .array(declarationSchema)
  .max(MAX_DECLARATIONS)
  .refine(
    (declarations) => new Set(declarations.map(({ id }) => id)).size === declarations.length,
    'declaration_duplicate',
  );

// A declaration as a page shows it: its document's link, if any, works for a few minutes without a session.
export const shownDeclarationSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  mandatory: z.boolean(),
  url: z.string().nullable(),
  file: z.object({ id: z.uuid(), link: fileLinkSchema }).nullable(),
});

export type ShownDeclaration = z.infer<typeof shownDeclarationSchema>;

// Fixed ids of the four preset declarations every new Camp starts with; kept in one place so the API
// preset and the missing-document check stay aligned.
export const PRESET_DECLARATION_IDS = {
  gdpr: '00000000-0000-7000-8000-00000000d001',
  binding: '00000000-0000-7000-8000-00000000d002',
  terms: '00000000-0000-7000-8000-00000000d003',
  accuracy: '00000000-0000-7000-8000-00000000d004',
} as const;

// Preset declarations that reference external documents (GDPR notice, camp terms and cancellation policy)
// and should carry either a link or an uploaded PDF before publishing.
export const PRESET_DOCUMENT_DECLARATION_IDS = [PRESET_DECLARATION_IDS.gdpr, PRESET_DECLARATION_IDS.terms] as const;

const DOCUMENT_DECLARATION_SET: ReadonlySet<string> = new Set(PRESET_DOCUMENT_DECLARATION_IDS);

/**
 * Tell whether a preset document declaration is still missing both a web URL and an uploaded PDF.
 * @param declaration a stored or shown declaration
 */
export function declarationMissingDocument(declaration: {
  readonly id: string;
  readonly url: string | null;
  readonly file?: { readonly id: string } | null;
  readonly fileId?: string | null;
}): boolean {
  if (!DOCUMENT_DECLARATION_SET.has(declaration.id)) {
    return false;
  }

  const hasUrl = declaration.url !== null && declaration.url.trim() !== '';
  const hasFile = (declaration.file ?? null) !== null || (declaration.fileId ?? null) !== null;

  return !hasUrl && !hasFile;
}
