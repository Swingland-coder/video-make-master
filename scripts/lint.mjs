#!/usr/bin/env node
// 提交前自检：JS 语法、JSON 合法性、Python 语法，以及「不该进仓库的私有信息」扫描。
// 用法：npm run lint
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SELF = fileURLToPath(import.meta.url)
const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', 'out', 'snap', 'voice', 'footage', 'screens', '.vw', '__pycache__', 'assets', 'remotion/public'])
const TEXT_EXT = new Set(['.mjs', '.js', '.ts', '.tsx', '.json', '.py', '.swift', '.md', '.sh', '.yml', '.yaml', '.txt'])

// 命中即失败的模式。规则本身写在本文件里，所以扫描时跳过本文件。
const RULES = [
  { name: '个人绝对路径', re: /\/Users\/[A-Za-z0-9._-]+/ },
  { name: '公司/内网域名', re: /\b[\w.-]*\.(baidu|baidubce|weiyun|baidu-int)\.com\b/i },
  { name: '疑似 API 密钥', re: /\b(?:sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/ },
  { name: '私钥块', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: '内部凭据文件', re: /\.dsh\/\.credentials|credentials\.yaml/ },
]

const problems = []
const files = []
;(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(p) }
    else if (TEXT_EXT.has(extname(e.name))) files.push(p)
  }
})(ROOT)

const hasPython = spawnSync('python3', ['-V']).status === 0
for (const p of files) {
  const rel = relative(ROOT, p)
  const src = readFileSync(p, 'utf8')
  if (p !== SELF) {
    for (const r of RULES) {
      const m = r.re.exec(src)
      if (m) problems.push(`${rel}: ${r.name}（${m[0].slice(0, 40)}）`)
    }
  }
  if (extname(p) === '.mjs') {
    const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' })
    if (r.status !== 0) problems.push(`${rel}: 语法错误 ${(r.stderr || '').trim().split('\n')[0]}`)
  } else if (extname(p) === '.json') {
    try { JSON.parse(src) } catch (e) { problems.push(`${rel}: JSON 不合法（${e.message}）`) }
  } else if (extname(p) === '.py' && hasPython) {
    const r = spawnSync('python3', ['-c', 'import ast,sys; ast.parse(open(sys.argv[1], encoding="utf8").read())', p], { encoding: 'utf8' })
    if (r.status !== 0) problems.push(`${rel}: Python 语法错误 ${(r.stderr || '').trim().split('\n').pop()}`)
  }
}

const size = statSync(ROOT).isDirectory() ? files.length : 0
if (problems.length) {
  console.error(`检查了 ${size} 个文本文件，发现 ${problems.length} 个问题：`)
  for (const p of problems) console.error(`  ✗ ${p}`)
  process.exit(1)
}
console.log(`✓ 检查了 ${size} 个文本文件：语法、JSON、Python 均通过，未发现私有信息`)
