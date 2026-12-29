import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, renameSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, test } from 'node:test';

const script = resolve('scripts/documentation-impact.mjs');
const directories = [];
const runGit = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'documentation-impact-'));
  directories.push(cwd);
  runGit(cwd, 'init', '-q');
  runGit(cwd, 'config', 'user.name', 'Fixture');
  runGit(cwd, 'config', 'user.email', 'fixture@example.invalid');
  const write = (path, content = 'initial\n') => {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  const commit = () => {
    runGit(cwd, 'add', '-A');
    runGit(cwd, 'commit', '-qm', 'fixture', '--allow-empty');
    return runGit(cwd, 'rev-parse', 'HEAD');
  };
  const check = (base, head, body = '') =>
    execFileSync(process.execPath, [script, base, head], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, DOCUMENTATION_IMPACT_BODY: body, GITHUB_STEP_SUMMARY: '' },
    });
  return { cwd, write, commit, check };
}

afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('mapped surfaces require their own changed guide, not an unrelated README', () => {
  const f = fixture();
  const paths = [
    'packages/runtime/src/index.ts',
    'packages/runtime/schemas/deployment/v1/deployment-instance.schema.json',
    'packages/capability-registry/src/schema.ts',
    'packages/agent-kit/src/preparation.ts',
    'apps/agent-builder/src/shared/contracts.ts',
  ];
  for (const path of paths) f.write(path);
  f.write('README.md');
  const base = f.commit();
  for (const path of paths) f.write(path, 'changed\n');
  f.write('README.md', 'changed\n');
  const head = f.commit();
  const output = f.check(base, head);
  for (const name of [
    'Runtime exports',
    'Deployment schemas',
    'Registry schemas',
    'Agent preparation',
    'Builder contract',
  ]) {
    assert.match(output, new RegExp(`### ${name}`));
  }
  assert.equal((output.match(/Advisory: no corresponding guide/g) ?? []).length, 5);
  f.write('packages/runtime/README.md', 'new guide\n');
  const documented = f.check(base, f.commit());
  assert.match(documented, /Corresponding guide changed:.*packages\/runtime\/README\.md/);
  assert.equal((documented.match(/Advisory: no corresponding guide/g) ?? []).length, 4);
});

test('deletions and renames report both paths; deleting a guide does not satisfy it', () => {
  const f = fixture();
  const watched = 'packages/runtime/src/index.ts';
  const guide = 'packages/runtime/README.md';
  f.write(watched);
  f.write(guide);
  const base = f.commit();
  renameSync(join(f.cwd, watched), join(f.cwd, 'packages/runtime/src/old.ts'));
  rmSync(join(f.cwd, guide));
  const output = f.check(base, f.commit());
  assert.match(output, /<code>"D"<\/code> <code>"packages\/runtime\/src\/index.ts"/);
  assert.match(output, /Advisory: no corresponding guide/);
  assert.doesNotMatch(output, /Corresponding guide changed/);
  const renamed = f.commit();
  renameSync(join(f.cwd, 'packages/runtime/src/old.ts'), join(f.cwd, watched));
  assert.match(
    f.check(renamed, f.commit()),
    /<code>"A"<\/code> <code>"packages\/runtime\/src\/index.ts"/,
  );
});

test('docs-only, internal-only and explicit justification remain distinguishable', () => {
  const f = fixture();
  f.write('notes.md');
  f.write('internal.js');
  const base = f.commit();
  f.write('notes.md', 'changed\n');
  const docs = f.check(base, f.commit());
  assert.match(docs, /No mapped public surface detected/);
  assert.doesNotMatch(docs, /Other non-documentation paths/);
  f.write('internal.js', 'changed\n');
  const head = f.commit();
  const internal = f.check(base, head, '<!-- documentation-impact: no-impact: refactor only -->');
  assert.match(internal, /Other non-documentation paths/);
  assert.match(internal, /refactor only/);
  assert.match(f.check(base, head, '<!-- documentation-impact: no-impact:   -->'), /No non-empty/);
  f.write('packages/runtime/src/index.ts');
  assert.match(
    f.check(base, f.commit(), '<!-- documentation-impact: no-impact: internal only -->'),
    /Advisory: no corresponding guide/,
  );
});

test('fenced examples are ignored but a real justification is shown alongside mapped findings', () => {
  const f = fixture();
  f.write('packages/runtime/src/index.ts');
  const base = f.commit();
  f.write('packages/runtime/src/index.ts', 'changed\n');
  const head = f.commit();
  const example = '<!-- documentation-impact: no-impact: example only -->';
  for (const body of [
    `  \`\`\`html\n  ${example}\n  \`\`\``,
    `~~~html\r\n${example}\r\n~~~`,
    `> \`\`\`\n> ${example}\n> \`\`\``,
    `\`\`\`\`\n\`\`\`\n${example}\n\`\`\`\n\`\`\`\``,
    `\`\`\`html\n${example}`,
  ]) {
    const output = f.check(base, head, body);
    assert.match(output, /No non-empty no-impact justification supplied/);
    assert.match(output, /Advisory: no corresponding guide/);
  }
  const output = f.check(
    base,
    head,
    `\`\`\`html\n${example}\n\`\`\`\n\n<!-- documentation-impact: no-impact: actual reason -->`,
  );
  assert.match(output, /No-impact justification supplied.*actual reason/);
  assert.doesNotMatch(output, /example only/);
  assert.match(output, /Advisory: no corresponding guide/);
});

test('missing history is visible and advisory', () => {
  const f = fixture();
  f.write('file');
  const head = f.commit();
  const output = f.check('0000000000000000000000000000000000000000', head);
  assert.match(output, /Comparison unavailable/);
  assert.doesNotMatch(output, /No mapped public surface detected/);
  writeFileSync(join(f.cwd, '.git/shallow'), `${head}\n`);
  assert.match(f.check(head, head), /Comparison unavailable/);
});

test('unusual filenames and justification are displayed as inert data in the summary', () => {
  const f = fixture();
  const path = 'packages/runtime/schemas/deployment/v1/odd\n\t$(touch INJECTED)<tag>.json';
  f.write('seed');
  const base = f.commit();
  f.write(path);
  const head = f.commit();
  const summaryPath = join(f.cwd, 'summary');
  const output = execFileSync(process.execPath, [script, base, head], {
    cwd: f.cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GITHUB_STEP_SUMMARY: summaryPath,
      DOCUMENTATION_IMPACT_BODY: '<!-- documentation-impact: no-impact: <img src=x> `text` -->',
    },
  });
  assert.match(output, /odd\\n\\t\$\(touch INJECTED\)&#60;tag&#62;\.json/);
  assert.match(output, /&#60;img src=x&#62;/);
  assert.match(output, /&#96;text&#96;/);
  assert.equal(readFileSync(summaryPath, 'utf8'), output);
  assert.throws(() => readFileSync(join(f.cwd, 'INJECTED')));
});

test(
  'non-UTF-8 Git paths make evidence unavailable',
  { skip: process.platform === 'win32' },
  () => {
    const f = fixture();
    f.write('seed');
    const base = f.commit();
    const directory = join(f.cwd, 'packages/runtime/schemas/deployment/v1');
    mkdirSync(directory, { recursive: true });
    writeFileSync(Buffer.concat([Buffer.from(`${directory}/`), Buffer.from([0xff])]), 'data');
    assert.match(f.check(base, f.commit()), /Comparison unavailable.*not valid UTF-8/);
  },
);
