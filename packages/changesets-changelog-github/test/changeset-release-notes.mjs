import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fromMarkdown } from 'mdast-util-from-markdown';

const pkg = JSON.parse(await readFile('packages/changesets-changelog-github/package.json', 'utf8'));
assert.ok(pkg.version.includes('-test-'), 'Expected a Changesets test prerelease version');
const changelog = await readFile('packages/changesets-changelog-github/CHANGELOG.md', 'utf8');
const nodes = fromMarkdown(changelog).children;
const start = nodes.findIndex(
  (node) => node.type === 'heading' && node.depth === 2 && node.children[0]?.value === pkg.version,
);
assert.ok(start >= 0, 'Missing generated version entry');
const next = nodes.findIndex((node, index) => index > start && node.type === 'heading' && node.depth <= 2);
const entry = changelog
  .slice(nodes[start].position.start.offset, next < 0 ? undefined : nodes[next].position.start.offset)
  .trim();
const headings = [...entry.matchAll(/^### (.+)$/gm)].map((match) => match[1]);
assert.deepEqual(headings, [
  '💥 破坏性变更',
  '📣 废弃通知',
  '✨ 新功能',
  '🐛 Bug 修复',
  '⚡ 性能优化',
  '📦 依赖更新',
  '🛠️ 其他变更',
]);
const deprecation = entry.slice(entry.indexOf('### 📣 废弃通知'), entry.indexOf('### ✨ 新功能'));
assert.ok(/当前版本仍(?:可使用|保留) oldOption/.test(deprecation), 'Deprecation details must stay with their entry');
const notice =
  '# 测试日志 · 全部分类演示\n\n> 本页所有条目均为模拟数据，仅用于验证 Changesets 升版、日志分组和 CI 发布链路。API 变更、依赖更新和移除计划均为测试示例。\n';
await writeFile('test-release-notes.md', `${notice}\n${entry}\n`);
console.log(`tag=${pkg.name}@${pkg.version}`);
