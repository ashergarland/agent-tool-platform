import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const surfaces = [
  {
    name: 'Runtime exports',
    owner: 'Platform Runtime',
    matches: (path) =>
      path === 'packages/runtime/package.json' ||
      path === 'packages/runtime/src/index.ts' ||
      /^packages\/runtime\/src\/[^/]+\/index\.ts$/.test(path),
    docs: ['packages/runtime/README.md'],
  },
  {
    name: 'Deployment schemas',
    owner: 'Platform Runtime',
    matches: (path) =>
      path.startsWith('packages/runtime/schemas/deployment/v1/') ||
      path === 'packages/runtime/src/deployment/schemas.ts',
    docs: ['docs/deployment-contracts.md'],
  },
  {
    name: 'Registry schemas',
    owner: 'Platform Registry',
    matches: (path) =>
      path.startsWith('packages/capability-registry/schemas/v1/') ||
      path === 'packages/capability-registry/src/schema.ts',
    docs: ['packages/capability-registry/README.md'],
  },
  {
    name: 'Agent preparation',
    owner: 'Platform Agent Kit',
    matches: (path) =>
      [
        'packages/agent-kit/src/preparation.ts',
        'packages/agent-kit/src/readiness.ts',
        'packages/agent-kit/src/schemas.ts',
        'packages/agent-kit/src/instance.ts',
      ].includes(path),
    docs: ['packages/agent-kit/README.md'],
  },
  {
    name: 'Builder contract',
    owner: 'Platform Builder',
    matches: (path) =>
      [
        'apps/agent-builder/src/shared/contracts.ts',
        'apps/agent-builder/src/server/service.ts',
      ].includes(path),
    docs: ['apps/agent-builder/README.md'],
  },
];

const PLATFORM_URL = 'https://github.com/ashergarland/agent-tool-platform/blob';
const CONFIG_PATH = '.github/documentation-impact.json';
const MAX_CONFIG_BYTES = 64 * 1024;
const MAX_SURFACES = 50;
const MAX_ENTRIES = 100;
const MAX_LABEL = 200;
const MAX_VALUE = 1000;
const MAX_LISTED = 50;
const MAX_REPORT = 100_000;

const entity = (char) => `&#${char.codePointAt(0)};`;
const quote = (value) => {
  const text = value.length > MAX_VALUE ? `${value.slice(0, MAX_VALUE)}…` : value;
  return `<code>${JSON.stringify(text).replace(/[&<>`[\]|*_~]/g, entity)}</code>`;
};
const label = (value) => value.replace(/[^\p{L}\p{N} ]/gu, entity);
const list = (values, separator = ', ') =>
  [
    ...values.slice(0, MAX_LISTED),
    ...(values.length > MAX_LISTED ? [`${values.length - MAX_LISTED} more not shown`] : []),
  ].join(separator);

class EvidenceUnavailable extends Error {}
class ConfigUnavailable extends Error {}

function git(...args) {
  return execFileSync('git', args, {
    encoding: 'buffer',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function compare(base, head) {
  if (!base || !head) throw new EvidenceUnavailable('Both base and head revisions are required.');
  const text = (buffer) => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new EvidenceUnavailable('Git output contains paths that are not valid UTF-8.');
    }
  };
  if (text(git('rev-parse', '--is-shallow-repository')).trim() !== 'false') {
    throw new EvidenceUnavailable('Shallow history may be incomplete.');
  }
  const resolve = (ref) =>
    text(git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`)).trim();
  const baseCommit = resolve(base);
  const headCommit = resolve(head);
  const mergeBase = text(git('merge-base', baseCommit, headCommit)).trim();
  if (!mergeBase) throw new EvidenceUnavailable('No merge base available.');
  const raw = text(
    git(
      'diff',
      '--name-status',
      '-z',
      '--no-renames',
      '--no-ext-diff',
      '--no-textconv',
      mergeBase,
      headCommit,
      '--',
    ),
  );
  const fields = raw ? raw.slice(0, -1).split('\0') : [];
  if (fields.length % 2 !== 0) throw new EvidenceUnavailable('Incomplete Git path evidence.');
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) {
    changes.push({ status: fields[i], path: fields[i + 1] });
  }
  return { changes, mergeBase, headCommit };
}

function isSafePath(path, allowPrefix) {
  if (typeof path !== 'string' || /[\u0000-\u001f\u007f\\]/.test(path)) return false;
  const file = allowPrefix && path.endsWith('/') ? path.slice(0, -1) : path;
  return file.split('/').every((segment) => !['', '.', '..'].includes(segment));
}

function parseConfig(source) {
  let entries;
  try {
    entries = JSON.parse(source);
  } catch {
    throw new ConfigUnavailable('is not valid UTF-8 JSON.');
  }
  const bounded = (value, limit) => Array.isArray(value) && value.length && value.length <= limit;
  if (!bounded(entries, MAX_SURFACES)) {
    throw new ConfigUnavailable(`must be an array of 1 to ${MAX_SURFACES} objects.`);
  }
  return entries.map((entry, index) => {
    const invalid = (reason) => new ConfigUnavailable(`entry ${index + 1} ${reason}`);
    if (
      !entry ||
      typeof entry !== 'object' ||
      Object.keys(entry).sort().join() !== 'docs,name,owner,paths'
    ) {
      throw invalid('must be an object with only name, owner, paths and docs.');
    }
    const { name, owner, paths, docs } = entry;
    for (const value of [name, owner]) {
      if (typeof value !== 'string' || !value.trim() || value.length > MAX_LABEL) {
        throw invalid(`needs a name and owner of 1 to ${MAX_LABEL} characters.`);
      }
    }
    if (!bounded(paths, MAX_ENTRIES) || !bounded(docs, MAX_ENTRIES)) {
      throw invalid(`needs 1 to ${MAX_ENTRIES} items in both paths and docs.`);
    }
    if (
      !paths.every((path) => isSafePath(path, true)) ||
      !docs.every((path) => isSafePath(path, false))
    ) {
      throw invalid('has an unsafe or non-repository-relative path.');
    }
    return {
      name,
      owner,
      matches: (path) =>
        paths.some((item) => (item.endsWith('/') ? path.startsWith(item) : path === item)),
      docs,
    };
  });
}

// Read the committed blob, not the working tree, so a symbolic link cannot redirect the read.
function loadConfig(commit) {
  const entry = git('ls-tree', '-z', '--full-tree', commit, '--', CONFIG_PATH).toString();
  if (!entry) throw new ConfigUnavailable('is missing at the head commit.');
  const [mode, , object] = entry.split(/\s/, 3);
  if (mode !== '100644' && mode !== '100755') {
    throw new ConfigUnavailable('must be a regular file.');
  }
  if (Number(git('cat-file', '-s', object).toString()) > MAX_CONFIG_BYTES) {
    throw new ConfigUnavailable(`is larger than ${MAX_CONFIG_BYTES} bytes.`);
  }
  let source;
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(git('cat-file', 'blob', object));
  } catch {
    throw new ConfigUnavailable('is not valid UTF-8 JSON.');
  }
  return parseConfig(source);
}

function findJustification(body) {
  const sections = [];
  let section = [];
  let fence;
  for (const line of body.split(/\r?\n/)) {
    const match = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (
        match &&
        match[1][0] === fence[0] &&
        match[1].length >= fence.length &&
        /^[ \t]*$/.test(match[2])
      ) {
        fence = undefined;
      }
    } else if (match && (match[1][0] !== '`' || !match[2].includes('`'))) {
      sections.push(section.join('\n'));
      section = [];
      fence = match[1];
    } else {
      section.push(line);
    }
  }
  sections.push(section.join('\n'));
  for (const text of sections) {
    for (const match of text.matchAll(
      /<!--\s*documentation-impact:\s*no-impact:\s*([\s\S]*?)\s*-->/g,
    )) {
      const justification = match[1].trim();
      if (justification) return justification;
    }
  }
}

function truncate(summary) {
  if (summary.length <= MAX_REPORT) return summary;
  const kept = summary.slice(0, summary.lastIndexOf('\n', MAX_REPORT));
  return `${kept}\n\nReport truncated: findings are incomplete, so review the full diff.\n`;
}

function report(base, head, body, consumer) {
  const rule = consumer ? 'PLAT-DOC-IMPACT-002' : 'PLAT-DOC-IMPACT-001';
  const lines = ['## Documentation impact (advisory)', '', `Rule: ${rule}.`, ''];
  const justification = findJustification(body);
  if (justification) {
    lines.push(`No-impact justification supplied (not verified): ${quote(justification)}`, '');
  } else {
    lines.push('No non-empty no-impact justification supplied.', '');
  }

  try {
    if (process.env.DOCUMENTATION_IMPACT_REPOSITORY) {
      process.chdir(process.env.DOCUMENTATION_IMPACT_REPOSITORY);
    }
    const { changes, mergeBase, headCommit } = compare(base, head);
    // A consumer's head is not a Platform commit; link by the action's own pin instead.
    const actionRef = process.env.DOCUMENTATION_IMPACT_PLATFORM_REF ?? '';
    const guide = consumer
      ? `${/^[0-9a-f]{40}$/.test(actionRef) ? actionRef : 'main'}/docs/documentation-impact.md#plat-doc-impact-002--shared-consumer-checker`
      : `${headCommit}/docs/documentation-impact.md#plat-doc-impact-001--advisory-path-evidence`;
    lines.push(
      `[Rule ${rule}](${PLATFORM_URL}/${guide})`,
      '',
      `Comparison: ${quote(mergeBase)} → ${quote(headCommit)}`,
      '',
    );
    const mapped = consumer ? loadConfig(headCommit) : surfaces;
    if (consumer && changes.some(({ path }) => path === CONFIG_PATH)) {
      lines.push('The mapping file changed in this comparison; review it with these findings.', '');
    }
    let affected = 0;
    for (const surface of mapped) {
      const paths = changes.filter(({ path }) => surface.matches(path));
      if (!paths.length) continue;
      affected++;
      const docs = changes.filter(
        ({ status, path }) => status !== 'D' && surface.docs.includes(path),
      );
      lines.push(`### ${label(surface.name)} — ${label(surface.owner)}`);
      lines.push(
        list(
          paths.map(({ status, path }) => `- ${quote(status)} ${quote(path)}`),
          '\n',
        ),
      );
      lines.push(
        docs.length
          ? `- Corresponding guide changed: ${list(docs.map(({ path }) => quote(path)))}.`
          : `- Advisory: no corresponding guide added or modified (${list(surface.docs.map((path) => quote(path)))}).`,
        '',
      );
    }
    if (!affected) lines.push('No mapped public surface detected.', '');
    const internal = changes.filter(
      ({ path }) => !mapped.some((surface) => surface.matches(path)) && !/\.md$/i.test(path),
    );
    if (internal.length) {
      lines.push(
        'Other non-documentation paths changed; review impact and explain internal-only changes.',
        '',
      );
    }
    lines.push('Path evidence does not establish semantic correctness or completeness.');
  } catch (error) {
    if (error instanceof ConfigUnavailable) {
      lines.push(`Mapping unavailable: ${quote(CONFIG_PATH)} ${error.message}`);
    } else {
      const reason =
        error instanceof EvidenceUnavailable
          ? error.message
          : 'Git comparison failed; check that both commits and their merge history are available.';
      lines.push(
        `Comparison unavailable for base ${quote(base ?? '')} and head ${quote(head ?? '')}: ${reason}`,
      );
    }
    lines.push('', 'No conclusion about documentation impact can be drawn.');
  }
  return truncate(`${lines.join('\n')}\n`);
}

const args = process.argv.slice(2);
const consumer = args[0] === '--consumer';
if (consumer) args.shift();
const summary = report(args[0], args[1], process.env.DOCUMENTATION_IMPACT_BODY ?? '', consumer);
process.stdout.write(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
