import type { ChangelogFunctions, VersionType } from '@changesets/types';
import { getInfo } from '@changesets/get-github-info';

const headings = new Map([
  ['breaking', '💥 破坏性变更'],
  ['deprecate', '📣 废弃通知'],
  ['feat', '✨ 新功能'],
  ['fix', '🐛 Bug 修复'],
  ['perf', '⚡ 性能优化'],
  ['deps', '📦 依赖更新'],
  ['other', '🛠️ 其他变更'],
]);

type ReleaseArgs = Parameters<ChangelogFunctions['getReleaseLine']>;

interface Entry {
  type: VersionType;
  group: string;
  line: Promise<string>;
  resolve: (value: string) => void;
  reject: (error: unknown) => void;
}

let pending: Entry[] = [];

function getGroup(summary: string, type: VersionType): string {
  const prefix = summary.split('\n')[0].match(/^([a-z]+)(?:\(([^)]*)\))?(!)?:/i);
  if (type === 'major' || prefix?.[3]) return 'breaking';
  const name = prefix?.[1].toLowerCase();
  if (name === 'chore' && prefix?.[2]?.toLowerCase() === 'deps') return 'deps';
  if (name === 'bug') return 'fix';
  return name && headings.has(name) ? name : 'other';
}

async function releaseLine([changeset, , options]: ReleaseArgs): Promise<string> {
  if (!options?.repo) {
    throw new Error('Please provide the "repo" option, for example { "repo": "org/repo" }.');
  }
  if (!changeset.commit) throw new Error('No commit found for changeset.');
  const { links } = await getInfo({ repo: options.repo, commit: changeset.commit });
  const suffix = `${links.user || ''}${links.pull ? `(${links.pull})` : ''}${links.commit ? `(${links.commit})` : ''}`;
  const [firstLine, ...remaining] = changeset.summary.split('\n');
  const details = remaining.map((line) => (line ? `  ${line}` : '')).join('\n');
  const entry = `- ${firstLine}${suffix ? ` ${suffix}` : ''}`;
  return details ? `${entry}\n${details}` : entry;
}

function renderGroups(groups: Map<string, string[]>): string {
  return [...headings]
    .filter(([group]) => groups.get(group)?.length)
    .map(([group, title]) => `#### ${title}\n\n${groups.get(group)!.join('\n\n')}`)
    .join('\n\n');
}

async function finishBatch(entries: Entry[], dependencyLine: Promise<string>): Promise<string> {
  try {
    const [lines, dependency] = await Promise.all([Promise.all(entries.map((entry) => entry.line)), dependencyLine]);
    const byType = new Map<VersionType, Map<string, string[]>>();
    entries.forEach((entry, index) => {
      if (!byType.has(entry.type)) byType.set(entry.type, new Map());
      const groups = byType.get(entry.type)!;
      if (!groups.has(entry.group)) groups.set(entry.group, []);
      groups.get(entry.group)!.push(lines[index]);
    });
    const patchGroups = byType.get('patch');
    if (dependency && patchGroups) {
      if (!patchGroups.has('deps')) patchGroups.set('deps', []);
      patchGroups.get('deps')!.push(dependency);
    }
    // The first callback of each bump type carries that type's grouped content.
    // The remaining callbacks return empty strings, which Changesets filters out.
    for (const entry of entries) {
      const groups = byType.get(entry.type);
      entry.resolve(groups ? renderGroups(groups) : '');
      byType.delete(entry.type);
    }
    return dependency && !patchGroups ? renderGroups(new Map([['deps', [dependency]]])) : '';
  } catch (error) {
    for (const entry of entries) entry.reject(error);
    throw error;
  }
}

const getReleaseLine: ChangelogFunctions['getReleaseLine'] = (...args) => {
  const batch = pending;
  const result = new Promise<string>((resolve, reject) => {
    batch.push({ type: args[1], group: getGroup(args[0].summary, args[1]), line: releaseLine(args), resolve, reject });
  });
  // Also settle standalone hook calls. In the CLI the dependency hook closes
  // this package's batch synchronously before the microtask runs.
  queueMicrotask(() => {
    if (pending !== batch) return;
    pending = [];
    void finishBatch(batch, Promise.resolve('')).catch(() => {});
  });
  return result;
};

async function dependencyLine([changesets, dependencies, options]: Parameters<
  ChangelogFunctions['getDependencyReleaseLine']
>): Promise<string> {
  if (!dependencies.length) return '';
  const links = await Promise.all(
    changesets.map(async (changeset) => {
      if (!changeset.commit) return '';
      if (!options?.repo) throw new Error('Please provide the "repo" option.');
      return (await getInfo({ repo: options.repo, commit: changeset.commit })).links.commit;
    }),
  );
  const commits = links.filter(Boolean).join(', ');
  return [
    `- Updated dependencies${commits ? ` [${commits}]` : ''}:`,
    ...dependencies.map((dependency) => `  - ${dependency.name}@${dependency.newVersion}`),
  ].join('\n');
}

const getDependencyReleaseLine: ChangelogFunctions['getDependencyReleaseLine'] = (...args) => {
  // Changesets invokes this once per package, after queuing all release lines.
  // Closing the batch here keeps packages and bump types isolated.
  const entries = pending;
  pending = [];
  return finishBatch(entries, dependencyLine(args));
};

const changelogFunctions: ChangelogFunctions = { getReleaseLine, getDependencyReleaseLine };
export default changelogFunctions;
