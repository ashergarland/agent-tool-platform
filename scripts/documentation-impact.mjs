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

const quote = (value) =>
  `<code>${JSON.stringify(value).replace(/[&<>`[\]|]/g, (char) => `&#${char.charCodeAt(0)};`)}</code>`;

class EvidenceUnavailable extends Error {}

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

function report(base, head, body) {
  const lines = ['## Documentation impact (advisory)', '', 'Rule: PLAT-DOC-IMPACT-001.', ''];
  const justification = findJustification(body);
  if (justification) {
    lines.push(`No-impact justification supplied (not verified): ${quote(justification)}`, '');
  } else {
    lines.push('No non-empty no-impact justification supplied.', '');
  }

  try {
    const { changes, mergeBase, headCommit } = compare(base, head);
    lines.push(
      `[Rule PLAT-DOC-IMPACT-001](https://github.com/ashergarland/agent-tool-platform/blob/${headCommit}/docs/documentation-impact.md#plat-doc-impact-001--advisory-path-evidence)`,
      '',
      `Comparison: ${quote(mergeBase)} → ${quote(headCommit)}`,
      '',
    );
    let affected = 0;
    for (const surface of surfaces) {
      const paths = changes.filter(({ path }) => surface.matches(path));
      if (!paths.length) continue;
      affected++;
      const docs = changes.filter(
        ({ status, path }) => status !== 'D' && surface.docs.includes(path),
      );
      lines.push(`### ${surface.name} — ${surface.owner}`);
      for (const { status, path } of paths) lines.push(`- ${quote(status)} ${quote(path)}`);
      lines.push(
        docs.length
          ? `- Corresponding guide changed: ${docs.map(({ path }) => quote(path)).join(', ')}.`
          : `- Advisory: no corresponding guide added or modified (${surface.docs.map(quote).join(', ')}).`,
        '',
      );
    }
    if (!affected) lines.push('No mapped public surface detected.', '');
    const internal = changes.filter(
      ({ path }) => !surfaces.some((surface) => surface.matches(path)) && !/\.md$/i.test(path),
    );
    if (internal.length) {
      lines.push(
        'Other non-documentation paths changed; review impact and explain internal-only changes.',
        '',
      );
    }
    lines.push('Path evidence does not establish semantic correctness or completeness.');
  } catch (error) {
    const reason =
      error instanceof EvidenceUnavailable
        ? error.message
        : 'Git comparison failed; check that both commits and their merge history are available.';
    lines.push(
      `Comparison unavailable for base ${quote(base ?? '')} and head ${quote(head ?? '')}: ${reason}`,
      '',
      'No conclusion about documentation impact can be drawn.',
    );
  }
  return `${lines.join('\n')}\n`;
}

const summary = report(
  process.argv[2],
  process.argv[3],
  process.env.DOCUMENTATION_IMPACT_BODY ?? '',
);
process.stdout.write(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
