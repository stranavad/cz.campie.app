#!/usr/bin/env node
// Antigravity CLI PreToolUse hook (.agents/hooks.json -> .agents/hooks/agy-safety-guard.mjs).
// Mirrors the .env and destructive-command protections from .claude/settings.json using
// Antigravity's camelCase protojson stdin/stdout contract.

const ALLOWED_ENV = new Set(['.env.example', '.env.test']);
const ENV_FILE_RE = /(?<![\w.$-])\.env(?![\w-])[\w.*?[\]-]*/g;

const DANGEROUS_CMD_PATTERNS = [
  [/\bgit\s+push\b[^\n]*(\s--force\b|\s-f\b|\s--force-with-lease\b)/, 'Force push is blocked by repo policy.'],
  [/\bgit\s+reset\s+--hard\b/, 'git reset --hard is blocked by repo policy.'],
  [/\bgit\s+clean\b/, 'git clean is blocked by repo policy.'],
  [
    /\bgit\b[^\n]*(\s--no-verify\b|\bcommit\s+-n\b)|\bHUSKY=0\b/,
    'Bypassing git hooks (--no-verify / HUSKY=0) is blocked.',
  ],
  [/(?:^|[;&|]\s*)sudo\b/, 'sudo is blocked by repo policy.'],
  [/\brm\s+-rf\s+(?:\/(?:\s|$)|~)/, 'Destructive rm -rf on root/home is blocked.'],
  [/\b(?:npm|pnpm)\s+publish\b/, 'Publishing packages is blocked.'],
  [/\bgh\s+pr\s+merge\b/, 'Merging PRs automatically is blocked.'],
];

const PROTECTED_EDIT_PATHS = [
  /\/\.claude\/settings\.json$/,
  /\/\.agents\/hooks(?:\.json|\/)/,
  /\/\.husky\//,
  /\/commitlint\.config\.mjs$/,
];

function blockedEnvName(text) {
  if (!text) {
    return null;
  }
  const matches = String(text).match(ENV_FILE_RE) || [];
  return matches.find((name) => !ALLOWED_ENV.has(name)) || null;
}

function basename(p) {
  return p ? String(p).split(/[\\/]/).at(-1) : '';
}

function deny(reason) {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason }) + '\n');
  process.exit(0);
}

let raw = '';
for await (const chunk of process.stdin) {
  raw += chunk;
}

let payload = {};
try {
  payload = JSON.parse(raw || '{}');
} catch {
  process.stdout.write('{}\n');
  process.exit(0);
}

const toolName = payload?.toolCall?.name || '';
const args = payload?.toolCall?.args || {};

if (toolName === 'read_file') {
  const b = blockedEnvName(basename(args.Path));
  if (b) {
    deny(`Reading ${b} is blocked. Only .env.example and .env.test may be read.`);
  }
}

if (toolName === 'edit_file' || toolName === 'write_file') {
  const p = String(args.Path || '');
  if (PROTECTED_EDIT_PATHS.some((re) => re.test(p))) {
    deny(`Editing protected policy/hook file is blocked: ${basename(p)}`);
  }
}

if (toolName === 'run_command') {
  const cmd = String(args.CommandLine || '');
  const b = blockedEnvName(cmd);
  if (b) {
    if (!/^\s*git\s+check-ignore\b/.test(cmd)) {
      deny(
        `Accessing ${b} via shell command is blocked. Inject env vars outside the agent or use .env.example / .env.test.`,
      );
    }
  }
  for (const [re, reason] of DANGEROUS_CMD_PATTERNS) {
    if (re.test(cmd)) {
      deny(reason);
    }
  }
}

process.stdout.write(JSON.stringify({ decision: 'allow' }) + '\n');
