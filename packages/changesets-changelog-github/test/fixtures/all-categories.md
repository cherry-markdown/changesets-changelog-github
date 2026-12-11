## 0.12.0-test.20261211.1

### Minor Changes

- feat!: 【模拟】调整配置对象结构，旧的扁平配置迁移至 editor 配置项。
- feat(export): 【模拟】新增 Markdown 导出选项。
- deprecate(api): 【模拟】废弃 oldOption，请使用 newOption，计划在 0.13.0 移除。

  - 当前版本仍保留 oldOption。
  - 此迁移计划仅用于演示废弃通知的排版。

### Patch Changes

- fix(editor): 【模拟】修复选区恢复后光标定位错误。
- bug(table): 【模拟】修复表格工具栏遮挡内容。
- perf(parser): 【模拟】减少重复解析，提高长文档处理速度。
- chore(deps): 【模拟】更新示例依赖。
- Updated dependencies:
  - example-runtime@0.12.0-test.20261211.1
- chore(ci): 【模拟】整理构建步骤及日志输出。
- 【模拟】补充维护说明，演示无类型前缀的条目。
