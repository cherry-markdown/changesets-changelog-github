import { readFile } from 'node:fs/promises';
import { formatChangelog } from '../lib/format.mjs';

const source = await readFile(new URL('./fixtures/all-categories.md', import.meta.url), 'utf8');
const notice =
  '# 测试日志 · 全部分类演示\n\n> 本页所有改动条目、API 名称、依赖名称与移除计划均为模拟数据，仅用于验证发布日志的分类、图标与 Markdown 排版。\n';
process.stdout.write(`${notice}\n${formatChangelog(source, '0.12.0-test.20261211.1')}`);
