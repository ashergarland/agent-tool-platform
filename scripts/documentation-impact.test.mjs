import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  renameSync,
  readFileSync,
  symlinkSync,
} from 'node:fs';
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

const apiMapping = [
  {
    name: 'Public API',
    owner: 'Example maintainers',
    paths: ['src/api/', 'openapi.json'],
    docs: ['docs/api.md'],
  },
];

// Runs the checker as the action does: from outside the repository it inspects.
function consumerFixture(mapping = apiMapping) {
  const f = fixture();
  const elsewhere = mkdtempSync(join(tmpdir(), 'documentation-impact-cwd-'));
  directories.push(elsewhere);
  const configure = (value) =>
    f.write(
      '.github/documentation-impact.json',
      typeof value === 'string' ? value : JSON.stringify(value),
    );
  if (mapping !== null) configure(mapping);
  const check = (base, head, env = {}) =>
    execFileSync(process.execPath, [script, '--consumer', base, head], {
      cwd: elsewhere,
      encoding: 'utf8',
      env: {
        ...process.env,
        DOCUMENTATION_IMPACT_BODY: '',
        DOCUMENTATION_IMPACT_PLATFORM_REF: '',
        DOCUMENTATION_IMPACT_REPOSITORY: f.cwd,
        GITHUB_STEP_SUMMARY: '',
        ...env,
      },
    });
  return { ...f, configure, check };
}

test('consumer mapping matches literal files and prefixes and requires a listed guide', () => {
  const f = consumerFixture();
  for (const path of ['src/api/users.ts', 'openapi.json', 'openapi.json.bak', 'src/apiary.ts']) {
    f.write(path);
  }
  const base = f.commit();
  f.write('openapi.json.bak', 'changed\n');
  f.write('src/apiary.ts', 'changed\n');
  f.write('packages/runtime/src/index.ts');
  const unmapped = f.commit();
  const none = f.check(base, unmapped);
  assert.match(none, /No mapped public surface detected/);
  assert.doesNotMatch(none, /Runtime exports|mapping file changed/);
  f.write('src/api/users.ts', 'changed\n');
  f.write('openapi.json', 'changed\n');
  f.write('CHANGELOG.md');
  const output = f.check(base, f.commit());
  assert.match(output, /### Public API — Example maintainers/);
  assert.match(output, /"src\/api\/users\.ts"/);
  assert.match(output, /"openapi\.json"<\/code>\n/);
  assert.match(output, /Advisory: no corresponding guide.*docs\/api\.md/);
  f.write('docs/api.md');
  assert.match(f.check(base, f.commit()), /Corresponding guide changed:.*docs\/api\.md/);
});

test('consumer renames report the old path and a deleted guide is not an update', () => {
  const f = consumerFixture();
  f.write('src/api/old.ts');
  f.write('docs/api.md');
  const base = f.commit();
  renameSync(join(f.cwd, 'src/api/old.ts'), join(f.cwd, 'src/moved.ts'));
  rmSync(join(f.cwd, 'docs/api.md'));
  const output = f.check(base, f.commit());
  assert.match(output, /<code>"D"<\/code> <code>"src\/api\/old\.ts"/);
  assert.match(output, /Advisory: no corresponding guide/);
  assert.doesNotMatch(output, /Corresponding guide changed/);
});

test('missing or invalid consumer mappings are reported without any conclusion', () => {
  const valid = apiMapping[0];
  const cases = [
    [null, /is missing at the head commit/],
    ['{ not json', /not valid UTF-8 JSON/],
    [{}, /array of 1 to 50/],
    [[], /array of 1 to 50/],
    [[null], /entry 1 must be an object/],
    [[{ ...valid, regex: '.*' }], /only name, owner, paths and docs/],
    [[{ ...valid, name: '  ' }], /name and owner/],
    [[{ ...valid, owner: 7 }], /name and owner/],
    [[{ ...valid, paths: [] }], /items in both paths and docs/],
    [[{ ...valid, docs: 'README.md' }], /items in both paths and docs/],
    [[{ ...valid, docs: ['docs/'] }], /unsafe/],
    ...['', '/etc/passwd', '../x', 'a/./b', 'a//b', 'a\\b', 'a\nb', '/', 5].map((path) => [
      [{ ...valid, paths: [path] }],
      /unsafe/,
    ]),
    [' '.repeat(70_000), /larger than/],
  ];
  for (const [mapping, reason] of cases) {
    const f = consumerFixture(mapping);
    f.write('packages/runtime/src/index.ts');
    const base = f.commit();
    f.write('packages/runtime/src/index.ts', 'changed\n');
    const output = f.check(base, f.commit());
    assert.match(output, /Mapping unavailable/);
    assert.match(output, reason);
    assert.match(output, /No conclusion about documentation impact/);
    assert.doesNotMatch(output, /No mapped public surface|Runtime exports/);
  }
});

test(
  'a symbolic link is not followed as a consumer mapping',
  { skip: process.platform === 'win32' },
  () => {
    const f = consumerFixture(null);
    f.write('real.json', JSON.stringify(apiMapping));
    mkdirSync(join(f.cwd, '.github'));
    symlinkSync('../real.json', join(f.cwd, '.github/documentation-impact.json'));
    const head = f.commit();
    assert.match(f.check(head, head), /must be a regular file/);
  },
);

test('consumer mapping is read from the head commit and its edits are flagged', () => {
  const f = consumerFixture(null);
  f.write('seed');
  const base = f.commit();
  f.configure(apiMapping);
  const head = f.commit();
  f.configure('uncommitted');
  const output = f.check(base, head, { DOCUMENTATION_IMPACT_REPOSITORY: join(f.cwd, '.github') });
  assert.match(output, /mapping file changed/);
  assert.match(output, /No mapped public surface detected/);
});

test('consumer labels, unusual filenames and explanations render as inert text', () => {
  const f = consumerFixture([
    {
      name: '<img src=x> [link](http://example.invalid) @someone',
      owner: '**bold** `code`',
      paths: ['odd $(touch INJECTED) *dir*/'],
      docs: ['my guide_v2.md'],
    },
  ]);
  f.write('seed');
  const base = f.commit();
  f.write('odd $(touch INJECTED) *dir*/a\nb.js');
  const output = f.check(base, f.commit(), {
    DOCUMENTATION_IMPACT_BODY: '<!-- documentation-impact: no-impact: <script> _why_ -->',
  });
  assert.doesNotMatch(output, /<img|<script|\[link\]|@someone|\*\*bold|_why_|\*dir\*/);
  assert.match(output, /### &#60;img src&#61;x&#62;/);
  assert.match(output, /a\\nb\.js/);
  assert.match(output, /Advisory: no corresponding guide.*my guide&#95;v2\.md/);
  assert.match(output, /justification supplied.*&#60;script&#62; &#95;why&#95;/);
});

test('consumer guide link never uses the consumer commit', () => {
  const f = consumerFixture();
  f.write('seed');
  const head = f.commit();
  const link = (ref) => f.check(head, head, { DOCUMENTATION_IMPACT_PLATFORM_REF: ref });
  const pin = 'a'.repeat(40);
  assert.match(link(pin), new RegExp(`agent-tool-platform/blob/${pin}/docs/`));
  for (const ref of ['', 'v1', ')[x](y']) {
    const output = link(ref);
    assert.match(output, /agent-tool-platform\/blob\/main\/docs\/.*#plat-doc-impact-002--/);
    assert.doesNotMatch(output, new RegExp(`blob/${head}`));
  }
});

test('consumer report is bounded and says when it is truncated', () => {
  const f = consumerFixture(
    Array.from({ length: 50 }, (_, index) => ({
      name: `Surface ${index}`,
      owner: 'Owner',
      paths: ['src/'],
      docs: ['docs/api.md'],
    })),
  );
  f.write('seed');
  const base = f.commit();
  for (let i = 0; i < 60; i++) f.write(`src/${'x'.repeat(100)}-${i}`);
  const output = f.check(base, f.commit(), {
    DOCUMENTATION_IMPACT_BODY: `<!-- documentation-impact: no-impact: ${'y'.repeat(5000)} -->`,
  });
  assert.doesNotMatch(output, /y{1001}/);
  assert.match(output, /10 more not shown/);
  assert.match(output, /Report truncated/);
  assert.ok(output.length < 101_000);
});

test('consumer mode reports absent history and an absent repository as unavailable', () => {
  const f = consumerFixture();
  f.write('seed');
  const head = f.commit();
  for (const output of [
    f.check('0'.repeat(40), head),
    f.check('', ''),
    f.check(head, head, { DOCUMENTATION_IMPACT_REPOSITORY: join(f.cwd, 'absent') }),
  ]) {
    assert.match(output, /Comparison unavailable/);
    assert.match(output, /No conclusion/);
  }
  writeFileSync(join(f.cwd, '.git/shallow'), `${head}\n`);
  assert.match(f.check(head, head), /Comparison unavailable.*Shallow/);
});
