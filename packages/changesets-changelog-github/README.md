# @cherry-markdown/changesets-changelog-github

Generate Changesets entries with GitHub author, pull request and commit links, then group each new version's changelog before the version PR is committed.

Configure the existing plugin in `.changeset/config.json`.

```json
{
  "changelog": ["@cherry-markdown/changesets-changelog-github", { "repo": "owner/repository" }]
}
```

Install this package and `@changesets/cli` in the workspace root. Use the package's version command in `package.json`.

```json
{
  "scripts": {
    "changeset-version": "cherry-changeset-version"
  }
}
```

Point `changesets/action@v1` at that script.

```yaml
with:
  version: yarn changeset-version
```

The command runs the caller's installed `changeset version`, then formats the newly versioned packages' `CHANGELOG.md` entries. Changesets Action commits the grouped logs in its version PR and uses them for GitHub Release bodies.

| Summary prefix                                                 | Heading       |
| -------------------------------------------------------------- | ------------- |
| Any conventional type with `!`, or entries under Major Changes | 💥 破坏性变更 |
| `deprecate:` or `deprecate(scope):`                            | 📣 废弃通知   |
| `feat:`                                                        | ✨ 新功能     |
| `fix:` or `bug:`                                               | 🐛 Bug 修复   |
| `perf:`                                                        | ⚡ 性能优化   |
| `chore(deps):` or generated `Updated dependencies` entries     | 📦 依赖更新   |
| Other entries                                                  | 🛠️ 其他变更   |

Scoped types are supported. A `minor` changeset with `feat!:` or `fix!:` is grouped as breaking, supporting pre-1.0 releases. Ordinary minor features stay in the features group. Deprecation notices should describe the replacement and planned removal version.

```markdown
---
'package-name': patch
---

deprecate: oldOption is deprecated. Use newOption. Removal is planned for 0.13.0.
```

Nested Markdown and GitHub links are retained. Earlier versions are retained byte for byte, empty groups are omitted, and repeated formatting is stable. Missing or empty entries fail the version command before formatted logs are written.

For integrations that already run Changesets, the formatter is also exported as an ESM function.

```js
import { formatChangelog } from '@cherry-markdown/changesets-changelog-github/format';

const grouped = formatChangelog(changelog, '0.12.0');
```

Build and run the tests from the repository root with `pnpm build && pnpm test`.

Generate a clearly labeled sample covering all seven categories with `pnpm --filter @cherry-markdown/changesets-changelog-github preview:release`. Its entries are simulated test data.
