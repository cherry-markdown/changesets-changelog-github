import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { formatChangelog } from '../lib/format.mjs';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const source = `# Changes

## 0.12.0

### Minor Changes

- feat!: remove old API
- refactor(core)!: change contract
- feat(editor): add export
- deprecate(api): use newOption [PR](https://example.com/pr)

  - oldOption remains available

  \`\`\`md
  ## example heading
  - fix: example code
  \`\`\`

### Patch Changes

- fix: cursor
- bug(editor): selection
- perf(parser): faster
- chore(deps): update runtime
- Updated dependencies [abc]:
  - core@0.12.0
- chore: maintenance
- constructor: plain text

## 0.11.0

### Patch Changes

- previous release
`;

test('groups minor breaking changes and all seven semantic categories', () => {
  const output = formatChangelog(source, '0.12.0');
  const headings = [...output.matchAll(/^### (.+)$/gm)].map((match) => match[1]);
  assert.deepEqual(headings.slice(0, 7), [
    '💥 破坏性变更',
    '📣 废弃通知',
    '✨ 新功能',
    '🐛 Bug 修复',
    '⚡ 性能优化',
    '📦 依赖更新',
    '🛠️ 其他变更',
  ]);
  assert.match(output, /### 💥 破坏性变更\n\n- feat!: remove old API\n\n- refactor\(core\)!: change contract/);
  assert.match(output, /### ✨ 新功能\n\n- feat\(editor\): add export/);
  assert.match(output, /### 🐛 Bug 修复\n\n- fix: cursor\n\n- bug\(editor\): selection/);
  assert.match(output, /### ⚡ 性能优化\n\n- perf\(parser\): faster/);
  assert.match(output, /### 🛠️ 其他变更\n\n- chore: maintenance\n\n- constructor: plain text/);
});

test('preserves deprecation details, links, nested lists and fenced code', () => {
  const output = formatChangelog(source, '0.12.0');
  const entry = source.slice(source.indexOf('- deprecate'), source.indexOf('\n\n### Patch Changes'));
  assert.ok(output.includes(`### 📣 废弃通知\n\n${entry}`));
});

test('keeps generated dependency updates with their package list', () => {
  assert.match(
    formatChangelog(source, '0.12.0'),
    /### 📦 依赖更新\n\n- chore\(deps\): update runtime\n\n- Updated dependencies \[abc\]:\n  - core@0.12.0/,
  );
});

test('preserves previous versions byte for byte and is idempotent', () => {
  const output = formatChangelog(source, '0.12.0');
  assert.equal(output.slice(output.indexOf('## 0.11.0')), source.slice(source.indexOf('## 0.11.0')));
  assert.equal(formatChangelog(output, '0.12.0'), output);
});

test('migrates plain headings and preserves entries without a type', () => {
  const output = formatChangelog('## 0.12.0\n\n### 废弃通知\n\n- legacy API\n', '0.12.0');
  assert.match(output, /### 📣 废弃通知\n\n- legacy API/);
  assert.equal(formatChangelog(output, '0.12.0'), output);
  assert.ok(!output.includes('### 新功能'));
});

test('keeps major changes prominent and fails on missing or empty versions', () => {
  assert.match(formatChangelog('## 1.0.0\n\n### Major Changes\n\n- feat: change API\n', '1.0.0'), /### 💥 破坏性变更/);
  assert.throws(() => formatChangelog(source, 'missing'), /Missing/);
  assert.throws(() => formatChangelog('## 1.0.0\n', '1.0.0'), /Empty/);
});

test('version CLI runs Changesets and formats only changed workspace packages', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'changelog-version-test-'));
  try {
    for (const dir of ['.changeset', 'packages/core', 'packages/unchanged'])
      await mkdir(resolve(root, dir), { recursive: true });
    const json = (path, value) => writeFile(resolve(root, path), JSON.stringify(value));
    await json('package.json', { name: 'fixture', private: true, workspaces: ['packages/*'] });
    await json('packages/core/package.json', { name: 'fixture-core', version: '0.11.0' });
    await json('packages/unchanged/package.json', { name: 'fixture-unchanged', version: '0.11.0' });
    await writeFile(resolve(root, 'packages/unchanged/CHANGELOG.md'), 'unchanged\n');
    await writeFile(resolve(root, 'packages/core/CHANGELOG.md'), '## 0.11.0\n\n- previous release\n');
    // Use the built plugin and stub only GitHub metadata to keep CI deterministic.
    const generator = resolve(root, 'changelog.cjs');
    await writeFile(
      generator,
      `
      const info = require(${JSON.stringify(require.resolve('@changesets/get-github-info'))});
      info.getInfo = async () => ({ links: { user: '[@author](https://example.com/author)', pull: '[#1](https://example.com/pr)', commit: '[abc](https://example.com/commit)' } });
      module.exports = require(${JSON.stringify(resolve(packageRoot, 'dist/index.cjs'))});
    `,
    );
    await json('.changeset/config.json', {
      changelog: [generator, { repo: 'test/fixture' }],
      commit: false,
      fixed: [],
      linked: [],
      access: 'public',
      baseBranch: 'main',
      updateInternalDependencies: 'patch',
      ignore: [],
    });
    const cliManifest = require.resolve('@changesets/cli/package.json');
    await mkdir(resolve(root, 'node_modules/@changesets'), { recursive: true });
    await symlink(dirname(cliManifest), resolve(root, 'node_modules/@changesets/cli'), 'dir');
    await writeFile(resolve(root, '.changeset/feature.md'), '---\n"fixture-core": minor\n---\n\nfeat!: change API\n');
    await writeFile(
      resolve(root, '.changeset/deprecation.md'),
      '---\n"fixture-core": patch\n---\n\ndeprecate: oldOption, use newOption\n\n- Keep oldOption available.\n\n```md\n## nested heading\n```\n',
    );
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync(
      'git',
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', 'commit', '-qm', 'fixture'],
      { cwd: root },
    );
    execFileSync(process.execPath, [resolve(packageRoot, 'bin/version.mjs')], { cwd: root, stdio: 'pipe' });
    const log = await readFile(resolve(root, 'packages/core/CHANGELOG.md'), 'utf8');
    assert.match(log, /## 0.12.0/);
    assert.match(log, /### 💥 破坏性变更/);
    assert.match(log, /### 📣 废弃通知/);
    assert.ok(log.includes('  - Keep oldOption available.'));
    assert.ok(log.includes('  ```md\n  ## nested heading\n  ```'));
    assert.ok(!log.includes('### 🛠️ 其他变更'));
    assert.ok(log.includes('[@author](https://example.com/author)'));
    assert.ok(log.includes('[#1](https://example.com/pr)'));
    assert.ok(log.includes('[abc](https://example.com/commit)'));
    assert.ok(log.endsWith('## 0.11.0\n\n- previous release\n'));
    assert.equal(await readFile(resolve(root, 'packages/unchanged/CHANGELOG.md'), 'utf8'), 'unchanged\n');
    // A subsequent run with no changesets must leave the log untouched.
    execFileSync(process.execPath, [resolve(packageRoot, 'bin/version.mjs')], { cwd: root, stdio: 'pipe' });
    assert.equal(await readFile(resolve(root, 'packages/core/CHANGELOG.md'), 'utf8'), log);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('preview release is explicitly labeled test data and contains all categories', async () => {
  const output = execFileSync(process.execPath, [resolve(packageRoot, 'test/preview-release.mjs')], {
    encoding: 'utf8',
  });
  assert.ok(output.startsWith('# 测试日志 · 全部分类演示'));
  assert.ok(output.includes('均为模拟数据'));
  const headings = [...output.matchAll(/^### (.+)$/gm)].map((match) => match[1]);
  assert.deepEqual(headings, [
    '💥 破坏性变更',
    '📣 废弃通知',
    '✨ 新功能',
    '🐛 Bug 修复',
    '⚡ 性能优化',
    '📦 依赖更新',
    '🛠️ 其他变更',
  ]);
  assert.ok(output.includes('当前版本仍保留 oldOption'));
});

test('CI release notes contain only the generated prerelease and a test-data notice', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'changelog-release-notes-test-'));
  try {
    const dir = resolve(root, 'packages/changesets-changelog-github');
    await mkdir(dir, { recursive: true });
    const version = '0.12.0-test-123-1.0';
    await writeFile(resolve(dir, 'package.json'), JSON.stringify({ name: 'fixture', version }));
    const sample = await readFile(resolve(packageRoot, 'test/fixtures/all-categories.md'), 'utf8');
    await writeFile(
      resolve(dir, 'CHANGELOG.md'),
      formatChangelog(sample.replaceAll('0.12.0-test.20261211.1', version), version) +
        '## 0.11.0\n\n- previous release\n',
    );
    const output = execFileSync(process.execPath, [resolve(packageRoot, 'test/changeset-release-notes.mjs')], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(output.trim(), `tag=fixture@${version}`);
    const notes = await readFile(resolve(root, 'test-release-notes.md'), 'utf8');
    assert.ok(notes.startsWith('# 测试日志'));
    assert.ok(notes.includes('均为模拟数据'));
    assert.ok(!notes.includes('previous release'));
    assert.equal([...notes.matchAll(/^### /gm)].length, 7);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
