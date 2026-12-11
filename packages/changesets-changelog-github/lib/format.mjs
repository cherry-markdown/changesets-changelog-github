import { fromMarkdown } from 'mdast-util-from-markdown';

const groupTitles = new Map([
  ['破坏性变更', '💥 破坏性变更'],
  ['废弃通知', '📣 废弃通知'],
  ['新功能', '✨ 新功能'],
  ['Bug 修复', '🐛 Bug 修复'],
  ['性能优化', '⚡ 性能优化'],
  ['依赖更新', '📦 依赖更新'],
  ['其他变更', '🛠️ 其他变更'],
]);
const typeGroups = new Map([
  ['feat', '新功能'],
  ['fix', 'Bug 修复'],
  ['bug', 'Bug 修复'],
  ['perf', '性能优化'],
  ['deprecate', '废弃通知'],
]);

export function formatChangelog(changelog, version) {
  const nodes = fromMarkdown(changelog).children;
  const start = nodes.findIndex(
    (node) => node.type === 'heading' && node.depth === 2 && node.children[0]?.value === version,
  );
  if (start === -1) throw new Error(`Missing changelog entry for ${version}`);
  const next = nodes.findIndex((node, index) => index > start && node.type === 'heading' && node.depth <= 2);
  const end = next === -1 ? changelog.length : nodes[next].position.start.offset;
  const groups = new Map([...groupTitles.keys()].map((group) => [group, []]));
  let sectionGroup = '其他变更';
  for (const node of nodes.slice(start + 1, next === -1 ? undefined : next)) {
    const source = changelog.slice(node.position.start.offset, node.position.end.offset);
    if (node.type === 'heading' && node.depth === 3) {
      const title = node.children.map((child) => child.value || '').join('');
      const knownGroup = [...groupTitles].find(([group, label]) => title === group || title === label);
      if (knownGroup) {
        sectionGroup = knownGroup[0];
        continue;
      }
      if (['Major Changes', 'Minor Changes', 'Patch Changes'].includes(title)) {
        sectionGroup = title === 'Major Changes' ? '破坏性变更' : '其他变更';
        continue;
      }
    }
    if (node.type !== 'list' || node.ordered) {
      groups.get(sectionGroup).push(source);
      continue;
    }
    for (const item of node.children) {
      const entry = changelog.slice(item.position.start.offset, item.position.end.offset);
      const prefix = entry.match(/^[-+*]\s+([a-z]+)(?:\(([^\n)]*)\))?(!)?:/i);
      const type = prefix?.[1].toLowerCase();
      const scope = prefix?.[2]?.toLowerCase();
      let group = typeGroups.get(type) || sectionGroup;
      if ((type === 'chore' && scope === 'deps') || /^[-+*]\s+Updated dependencies\b/i.test(entry)) {
        group = '依赖更新';
      }
      if (sectionGroup === '破坏性变更' || prefix?.[3]) group = '破坏性变更';
      groups.get(group).push(entry);
    }
  }
  const sections = [...groups]
    .filter(([, entries]) => entries.length)
    .map(([group, entries]) => `### ${groupTitles.get(group)}\n\n${entries.join('\n\n')}`);
  if (!sections.length) throw new Error(`Empty changelog entry for ${version}`);
  const headingEnd = nodes[start].position.end.offset;
  return `${changelog.slice(0, headingEnd)}\n\n${sections.join('\n\n')}\n\n${changelog.slice(end)}`;
}
