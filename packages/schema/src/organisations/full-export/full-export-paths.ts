// Pure deterministic ZIP path sanitization and collision numbering for the Owner's full Organisation export.

/**
 * Strip diacritics, path separators and unsafe characters from one ZIP path segment (folder or filename stem).
 * @param value raw segment text
 * @param fallback used when nothing safe remains
 */
export function sanitizeExportSegment(value: string, fallback: string): string {
  const cleaned = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');

  return cleaned === '' ? fallback : cleaned;
}

/**
 * Sanitize a file name while preserving its final extension.
 * @param rawFileName original file name
 * @param fallbackStem stem used when the base name has no safe characters
 */
export function sanitizeExportFileName(rawFileName: string, fallbackStem = 'soubor'): { stem: string; ext: string } {
  const trimmed = rawFileName.trim();
  const dot = trimmed.lastIndexOf('.');
  const hasExt = dot > 0 && dot < trimmed.length - 1;
  const rawStem = hasExt ? trimmed.slice(0, dot) : trimmed;
  const rawExt = hasExt ? trimmed.slice(dot + 1) : '';
  const stem = sanitizeExportSegment(rawStem, fallbackStem);
  const cleanExt = rawExt
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();

  return { stem, ext: cleanExt === '' ? '' : `.${cleanExt}` };
}

/**
 * Allocate a deterministic unique folder path under a parent folder, appending `_2`, `_3`, ... on collisions.
 * @param usedFolders collision counter map keyed by lowercase parent/base
 * @param parentPath parent folder path inside the ZIP
 * @param rawName folder name before sanitization
 * @param fallback used when rawName sanitizes to empty
 */
export function allocateUniqueFolder(
  usedFolders: Map<string, number>,
  parentPath: string,
  rawName: string,
  fallback: string,
): string {
  const base = sanitizeExportSegment(rawName, fallback);
  const key = `${parentPath}/${base}`.toLowerCase();
  const seen = usedFolders.get(key) ?? 0;

  usedFolders.set(key, seen + 1);
  const segment = seen === 0 ? base : `${base}_${seen + 1}`;

  return parentPath === '' ? segment : `${parentPath}/${segment}`;
}

/**
 * Allocate a deterministic unique file path inside a folder, appending `_2`, `_3`, ... before the extension on collisions.
 * @param usedPaths set of already allocated lowercase ZIP paths
 * @param folder target folder path inside the ZIP
 * @param rawFileName original filename
 * @param fallbackStem fallback stem when rawFileName has no safe characters
 */
export function allocateUniqueFilePath(
  usedPaths: Set<string>,
  folder: string,
  rawFileName: string,
  fallbackStem = 'soubor',
): string {
  const { stem, ext } = sanitizeExportFileName(rawFileName, fallbackStem);
  let candidate = `${folder}/${stem}${ext}`;
  let suffix = 2;

  while (usedPaths.has(candidate.toLowerCase())) {
    candidate = `${folder}/${stem}_${suffix}${ext}`;
    suffix++;
  }

  usedPaths.add(candidate.toLowerCase());

  return candidate;
}
