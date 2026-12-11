#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { getPackages } from '@manypkg/get-packages';
import { formatChangelog } from '../lib/format.mjs';

async function versionPackages() {
  const root = process.cwd();
  const require = createRequire(resolve(root, 'package.json'));
  const { packages } = await getPackages(root);
  const versions = new Map(packages.map((pkg) => [pkg.dir, pkg.packageJson.version]));
  execFileSync(process.execPath, [require.resolve('@changesets/cli/bin.js'), 'version'], { stdio: 'inherit' });
  const updates = [];
  for (const pkg of packages) {
    const manifest = JSON.parse(await readFile(resolve(pkg.dir, 'package.json'), 'utf8'));
    if (manifest.version === versions.get(pkg.dir)) continue;
    const path = resolve(pkg.dir, 'CHANGELOG.md');
    const changelog = await readFile(path, 'utf8');
    updates.push({ path, content: formatChangelog(changelog, manifest.version) });
  }
  // Validate all entries before writing any formatted logs.
  for (const update of updates) await writeFile(update.path, update.content);
}

versionPackages().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
