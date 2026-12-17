import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

import { buildExternalV1OpenApiDocument } from '../packages/schema/dist/external-v1/index.js';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT_PATH = resolve(ROOT_DIR, 'openapi/v1.json');
const checkOnly = process.argv.includes('--check');

const document = buildExternalV1OpenApiDocument();
const prettierConfig = (await prettier.resolveConfig(OUTPUT_PATH)) ?? {};
const formatted = await prettier.format(JSON.stringify(document, null, 2), {
  ...prettierConfig,
  filepath: OUTPUT_PATH,
});

if (checkOnly) {
  let existing;

  try {
    existing = await readFile(OUTPUT_PATH, 'utf8');
  } catch {
    console.error('openapi/v1.json is missing. Run `pnpm openapi:generate` and commit the snapshot.');
    process.exit(1);
  }

  if (existing !== formatted) {
    console.error(
      'openapi/v1.json is out of date with packages/schema/src/external-v1/ or packages/schema/src/webhooks/. Run `pnpm openapi:generate` and review the diff for backwards compatibility (v1 is additive-only).',
    );
    process.exit(1);
  }

  console.log('openapi/v1.json is up to date.');
} else {
  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, formatted, 'utf8');
  console.log('Wrote openapi/v1.json.');
}
