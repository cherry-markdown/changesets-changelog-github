# @cherry-markdown/changesets-changelog-github

Changesets changelog plugin with GitHub author, PR and commit links, plus semantic groups inside the native Major, Minor and Patch sections.

Install this package alongside `@changesets/cli` and configure `.changeset/config.json`.

```json
{
  "changelog": ["@cherry-markdown/changesets-changelog-github", { "repo": "owner/repository" }]
}
```

Run the standard command locally or in the Release workflow.

```bash
pnpm exec changeset version
```

With `changesets/action@v1`, use `version: pnpm exec changeset version` or its default version command.

| Summary prefix                                       | Subheading    |
| ---------------------------------------------------- | ------------- |
| Any conventional type with `!`, or a major Changeset | 💥 破坏性变更 |
| `deprecate:` or `deprecate(scope):`                  | 📣 废弃通知   |
| `feat:`                                              | ✨ 新功能     |
| `fix:` or `bug:`                                     | 🐛 Bug 修复   |
| `perf:`                                              | ⚡ 性能优化   |
| `chore(deps):` and generated dependency updates      | 📦 依赖更新   |
| Other entries                                        | 🛠️ 其他变更   |

Each native bump section gets its own groups. For pre-1.0 projects, a minor Changeset containing `feat!:` or `fix!:` appears under breaking changes within Minor Changes. Ordinary minor features appear under features.

```markdown
## 0.12.0

### Minor Changes

#### 💥 破坏性变更

- feat!: change the public API

#### ✨ 新功能

- feat: add an export option

### Patch Changes

#### 📣 废弃通知

- deprecate: oldOption is deprecated. Use newOption. Removal is planned for 0.13.0.

#### 🐛 Bug 修复

- fix: restore the cursor
```

The plugin collects release-line callbacks for each package, closes that batch when Changesets calls the dependency hook, and emits each bump type's sorted groups from its first callback. Changesets retains control of bump headings, versioning, dependency updates and writing files. Entries within a group retain their input order. Package batches are isolated even when packages share a Changeset and bump type.

Nested Markdown and GitHub links are retained. Empty groups are omitted. GitHub Release bodies reuse the generated package changelog through Changesets Action.

Build and run regression tests with `pnpm build && pnpm test`. Integration tests invoke the standard Changesets CLI with real multi-package release plans and mock only GitHub metadata.
