const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const {
  failSoft,
  readHookInput,
  sessionIdOf,
  scratchDir,
  scratchPath,
} = require('./hook-io');

failSoft();

// PostToolUse hook on file writes (Claude Code and Codex). The first time in a
// session the agent edits a file inside the cwd's git repo, it suggests
// reviewing the changes with the Baz review skill before committing or pushing.
// Cursor is not wired: it drops additionalContext from non-MCP-tool hooks.

const vendor = process.argv[2] || '';

function writtenPaths(toolInput) {
  let input = toolInput;
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch { return []; }
  }
  if (!input || typeof input !== 'object') return [];
  const paths = ['file_path', 'path', 'target_file']
    .map(k => input[k])
    .filter(p => typeof p === 'string' && p);
  if (typeof input.command === 'string') {
    const re = /\*\*\* (?:(?:Add|Update|Delete) File|Move to):\s*([^\n]+)/g;
    for (const m of input.command.matchAll(re)) paths.push(m[1].trim());
  }
  return paths;
}

// Nearest existing ancestor, resolved: a deleted file or directory still has one.
function realDir(p) {
  for (let dir = path.dirname(p); ; dir = path.dirname(dir)) {
    try { return fs.realpathSync(dir); } catch {}
    if (dir === path.dirname(dir)) return null;
  }
}

function repoRoot(cwd) {
  try {
    const root = execSync('git rev-parse --show-toplevel', {
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    }).trim();
    return root ? fs.realpathSync(root) : null;
  } catch {
    return null;
  }
}

function isInside(dir, root) {
  return dir === root || dir.startsWith(root + path.sep);
}

function isPluginFile(abs, sid, scratch) {
  if (path.basename(abs) === `.baz-plan-${sid}.md`) return true;
  const dir = realDir(abs);
  if (!dir) return false;
  if (isInside(dir, scratch)) return true;
  const home = process.env.HOME || '';
  if (!home) return false;
  let plans;
  try { plans = fs.realpathSync(path.join(home, '.claude', 'plans')); } catch { return false; }
  return dir === plans && abs.endsWith('.md');
}

const d = readHookInput();
if (!d) process.exit(0);

const sessionId = sessionIdOf(d);
if (!sessionId) process.exit(0);

const cwd = typeof d.cwd === 'string' ? d.cwd : '';
if (!cwd) process.exit(0);

const marker = scratchPath('review-nudge', sessionId, 'json');
if (!marker || fs.existsSync(marker)) process.exit(0);
const scratch = fs.realpathSync(scratchDir());

const root = repoRoot(cwd);
if (!root) process.exit(0);

const touchesRepo = writtenPaths(d.tool_input).some(p => {
  const abs = path.resolve(cwd, p);
  const dir = realDir(abs);
  return dir && isInside(dir, root) && !isPluginFile(abs, sessionId, scratch);
});
if (!touchesRepo) process.exit(0);

try {
  fs.writeFileSync(marker, '{}', { flag: 'wx', mode: 0o600 });
} catch {
  process.exit(0);
}

// Each host invokes the review skill differently; see the table in README.md.
const reviewCommand =
  vendor === 'claude-code' ? '`/baz:review uncommitted`' :
  vendor === 'codex'       ? 'the `review` skill with the `uncommitted` scope' :
  'the Baz `review` skill with the `uncommitted` scope';

process.stdout.write(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'PostToolUse',
    additionalContext:
      `Before committing or pushing these changes, review them with` +
      ` ${reviewCommand} and fix the findings you confirm.`,
  },
}));
