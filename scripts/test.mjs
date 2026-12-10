#!/usr/bin/env node
// 逐个文件交给 node --test，兼容不支持 glob 的 Node 版本与 Windows 的 cmd。
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests')
const files = readdirSync(dir).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => join(dir, f))
if (!files.length) { console.error('tests/ 下没有测试文件'); process.exit(1) }
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' })
process.exit(r.status ?? 1)
