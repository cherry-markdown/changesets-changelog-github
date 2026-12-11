import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const github = require('@changesets/get-github-info');
github.getInfo = async ({ commit }) => {
  await new Promise(setImmediate);
  if (commit === 'fail') throw new Error('GitHub metadata unavailable');
  return {
    links: {
      user: '[@author](https://example.com/author)',
      pull: '[#1](https://example.com/pr)',
      commit: `[${commit}](https://example.com/commit)`,
    },
  };
};
const plugin = require('../dist/index.cjs');
const options = { repo: 'test/fixture' };
const changeset = (id, summary, type = 'patch', commit = id) => ({
  id,
  summary,
  commit,
  releases: [{ name: 'core', type }],
});
function batch(entries, dependencies = []) {
  const lines = entries.map((entry) => plugin.getReleaseLine(entry, entry.releases[0].type, options));
  const dependency = plugin.getDependencyReleaseLine(entries, dependencies, options);
  return Promise.all([...lines, dependency]);
}

test('groups interleaved types once and preserves stable semantic order', async () => {
  const lines = await batch([
    changeset('fix1', 'fix: first fix'),
    changeset('feat', 'feat: feature'),
    changeset('fix2', 'bug(editor): second fix'),
    changeset('deprecated', 'deprecate: old API'),
    changeset('perf', 'perf: faster'),
    changeset('deps', 'chore(deps): update'),
    changeset('other', 'chore: maintenance'),
    changeset('breaking', 'feat!: change API'),
  ]);
  assert.deepEqual(
    [...lines[0].matchAll(/^#### (.+)$/gm)].map((match) => match[1]),
    ['💥 破坏性变更', '📣 废弃通知', '✨ 新功能', '🐛 Bug 修复', '⚡ 性能优化', '📦 依赖更新', '🛠️ 其他变更'],
  );
  assert.ok(lines[0].indexOf('first fix') < lines[0].indexOf('second fix'));
  assert.ok(lines.slice(1).every((line) => line === ''));
});

test('keeps minor and patch groups separate, and minor features distinct from breaking changes', async () => {
  const lines = await batch([
    changeset('minor', 'feat: minor feature', 'minor'),
    changeset('patch', 'fix: patch fix'),
    changeset('break', 'fix!: minor breaking', 'minor'),
  ]);
  assert.ok(lines[0].includes('💥 破坏性变更'));
  assert.ok(lines[0].includes('minor feature'));
  assert.ok(!lines[0].includes('patch fix'));
  assert.ok(lines[1].includes('🐛 Bug 修复'));
  assert.equal(lines[2], '');
});

test('isolates simultaneously rendered packages with matching bump types', async () => {
  const first = batch([changeset('shared', 'feat: shared', 'minor'), changeset('first', 'fix: first only', 'minor')]);
  const second = batch([
    changeset('shared', 'feat: shared', 'minor'),
    changeset('second', 'perf: second only', 'minor'),
  ]);
  const [a, b] = await Promise.all([first, second]);
  assert.ok(a[0].includes('first only') && !a[0].includes('second only'));
  assert.ok(b[0].includes('second only') && !b[0].includes('first only'));
});

test('combines dependency updates with patch dependency entries and handles dependency-only packages', async () => {
  const dependency = { name: 'runtime', newVersion: '0.12.0' };
  const lines = await batch([changeset('deps', 'chore(deps): update')], [dependency]);
  assert.equal((lines[0].match(/#### 📦 依赖更新/g) || []).length, 1);
  assert.ok(lines[0].includes('  - runtime@0.12.0'));
  assert.equal(lines[1], '');
  const onlyDependencies = await batch([], [dependency]);
  assert.ok(onlyDependencies[0].startsWith('#### 📦 依赖更新'));
  const minorAndDependencies = await batch([changeset('minor', 'feat: new', 'minor')], [dependency]);
  assert.ok(!minorAndDependencies[0].includes('runtime@'));
  assert.ok(minorAndDependencies[1].includes('runtime@0.12.0'));
});

test('preserves nested Markdown, metadata, and empty or unknown type summaries', async () => {
  const lines = await batch([changeset('nested', 'deprecate: old API\n\n- detail\n\n```md\n## sample\n```')]);
  assert.ok(lines[0].includes('  - detail\n\n  ```md\n  ## sample\n  ```'));
  for (const link of ['[@author]', '[#1]', '[nested]']) assert.ok(lines[0].includes(link));
  const unknown = await batch([changeset('unknown', 'constructor: unrecognized')]);
  assert.ok(unknown[0].startsWith('#### 🛠️ 其他变更'));
  assert.deepEqual(await batch([]), ['']);
});

test('standalone hook calls settle and failures propagate without contaminating later calls', async () => {
  const standalone = await plugin.getReleaseLine(changeset('single', 'feat: single'), 'patch', options);
  assert.ok(standalone.includes('single'));
  await assert.rejects(
    Promise.all([
      plugin.getReleaseLine(changeset('fail', 'fix: failure', 'patch', 'fail'), 'patch', options),
      plugin.getDependencyReleaseLine([], [], options),
    ]),
    /GitHub metadata unavailable/,
  );
  await assert.rejects(plugin.getReleaseLine(changeset('missing', 'feat: missing'), 'patch', null), /repo/);
  assert.ok((await batch([changeset('recovered', 'fix: recovered')]))[0].includes('recovered'));
});

test('plain changeset version preserves native headings and groups real multi-package release plans', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'native-changelog-test-'));
  try {
    for (const dir of ['.changeset', 'packages/core', 'packages/client', 'packages/unchanged'])
      await mkdir(resolve(root, dir), { recursive: true });
    const json = (path, value) => writeFile(resolve(root, path), JSON.stringify(value));
    await json('package.json', { name: 'fixture', private: true, workspaces: ['packages/*'] });
    await json('packages/core/package.json', { name: 'core', version: '0.11.0' });
    await json('packages/client/package.json', {
      name: 'client',
      version: '0.11.0',
      dependencies: { core: '^0.11.0' },
    });
    await json('packages/unchanged/package.json', { name: 'unchanged', version: '0.11.0' });
    const oldLog = '# Changes\n\n## 0.11.0\n\n- previous release\n';
    for (const name of ['core', 'client', 'unchanged'])
      await writeFile(resolve(root, `packages/${name}/CHANGELOG.md`), oldLog);
    const generator = resolve(root, 'changelog.cjs');
    await writeFile(
      generator,
      `
      const info = require(${JSON.stringify(require.resolve('@changesets/get-github-info'))});
      info.getInfo = async ({ commit }) => ({ links: { user: '[@author](https://example.com/author)', pull: '[#1](https://example.com/pr)', commit: '[' + commit + '](https://example.com/commit)' } });
      module.exports = require(${JSON.stringify(resolve(packageRoot, 'dist/index.cjs'))});
    `,
    );
    await json('.changeset/config.json', {
      changelog: [generator, options],
      commit: false,
      fixed: [],
      linked: [],
      access: 'public',
      baseBranch: 'main',
      updateInternalDependencies: 'patch',
      ignore: [],
    });
    const add = (id, releases, summary) =>
      writeFile(
        resolve(root, `.changeset/${id}.md`),
        `---\n${Object.entries(releases)
          .map(([name, type]) => `"${name}": ${type}`)
          .join('\n')}\n---\n\n${summary}\n`,
      );
    await add('a-fix', { core: 'patch' }, 'fix: repair');
    await add('b-shared', { core: 'minor', client: 'minor' }, 'feat: shared feature');
    await add('c-feature', { core: 'patch' }, 'feat: patch feature');
    await add('d-fix', { core: 'patch' }, 'bug: another fix');
    await add('e-breaking', { core: 'minor' }, 'feat!: minor breaking API');
    await add('f-deprecate', { core: 'patch' }, 'deprecate: old API\n\n- still available\n\n```md\n## example\n```');
    await add('g-perf', { core: 'patch' }, 'perf: faster');
    await add('h-deps', { core: 'patch' }, 'chore(deps): update');
    await add('i-other', { core: 'patch' }, 'chore: maintenance');
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync(
      'git',
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', 'commit', '-qm', 'fixture'],
      { cwd: root },
    );
    const cli = process.env.CHANGESETS_TEST_CLI || require.resolve('@changesets/cli/bin.js');
    execFileSync(process.execPath, [cli, 'version'], { cwd: root, stdio: 'pipe' });
    const core = await readFile(resolve(root, 'packages/core/CHANGELOG.md'), 'utf8');
    const client = await readFile(resolve(root, 'packages/client/CHANGELOG.md'), 'utf8');
    assert.match(core, /## 0.12.0\n\n### Minor Changes\n\n#### 💥 破坏性变更/);
    const patch = core.slice(core.indexOf('### Patch Changes'), core.indexOf('## 0.11.0'));
    assert.deepEqual(
      [...patch.matchAll(/^#### (.+)$/gm)].map((match) => match[1]),
      ['📣 废弃通知', '✨ 新功能', '🐛 Bug 修复', '⚡ 性能优化', '📦 依赖更新', '🛠️ 其他变更'],
    );
    assert.equal((patch.match(/#### 🐛 Bug 修复/g) || []).length, 1);
    assert.ok(patch.includes('  - still available\n\n  ```md\n  ## example\n  ```'));
    assert.ok(core.endsWith(oldLog.slice(oldLog.indexOf('## 0.11.0'))));
    assert.ok(client.includes('### Minor Changes\n\n#### ✨ 新功能'));
    assert.ok(!client.includes('minor breaking API') && !client.includes('maintenance'));
    assert.ok(client.includes('### Patch Changes\n\n#### 📦 依赖更新'));
    assert.ok(client.includes('  - core@0.12.0'));
    assert.equal(await readFile(resolve(root, 'packages/unchanged/CHANGELOG.md'), 'utf8'), oldLog);
    execFileSync(process.execPath, [cli, 'version'], { cwd: root, stdio: 'pipe' });
    assert.equal(await readFile(resolve(root, 'packages/core/CHANGELOG.md'), 'utf8'), core);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
