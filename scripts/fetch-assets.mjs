#!/usr/bin/env node
// 下载仓库不随 git 分发的二进制素材，并按 SHA256 校验。
//   - assets/music/*.mp3           Kevin MacLeod（incompetech.com），CC BY 4.0
//   - remotion/public/fonts/NotoSansSC.ttf  Noto Sans SC，SIL OFL 1.1
// 用法：node scripts/fetch-assets.mjs [--force] [--only music|font] [--verify]
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// 曲名 → 仓库内文件名。URL 为 incompetech 官方直链，SHA256 为原文件校验和。
const MUSIC = [
  { file: 'piano-uplift.mp3', title: 'Vision of Persistence', sha256: 'fa34fdb630dad4d229c47767f07d6b1717c389e893592108ee93d713f8148591' },
  { file: 'piano-drive.mp3', title: 'Midday Dance', sha256: 'f2d7573cf95087aaa26f98bd99e70a741dbaf8ea43a4dfe34efb7f83a4651ff7' },
  { file: 'piano-steady.mp3', title: 'Stoic Morning', sha256: '43e9639741ee30d1f1540c3dc7233a0b89944ee899189725fd880d0f5334ba7d' },
  { file: 'piano-pulse.mp3', title: 'Dream Culture', sha256: 'f12cbb52bd4b92bd6cf8a343645567c119627e9cbf98108a3eb6ac2cc275ee46' },
  { file: 'piano-bright.mp3', title: 'Water Droplets on the River', sha256: 'ffc7c76be8bc153823bee3627d3393dbfb1a1f599b280433dd79e09cbf111a3f' },
  { file: 'piano-cello.mp3', title: 'Reawakening', sha256: 'b138685f01f2c3857303ef4f8ab1be1de1a23dad17bac1676d3820bcc2cd34d4' },
  { file: 'piano-gentle.mp3', title: 'Luminous Rain', sha256: '73825cc2c4aba34e200e99a6a737ab792f683bbd875f643ca5b00016349a0a24' },
  { file: 'piano-dreamer.mp3', title: 'Dreamer', sha256: '615e65c9ca131c11f8e12970644ed74ef822ec4f643b1d9d0085a223600bcdfb' },
]
const MUSIC_BASE = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/'

const FONT = {
  file: 'remotion/public/fonts/NotoSansSC.ttf',
  url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf',
  sha256: 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da',
}

const args = process.argv.slice(2)
const force = args.includes('--force')
const verifyOnly = args.includes('--verify')
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null

const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const targets = [
  ...(only && only !== 'music' ? [] : MUSIC.map((m) => ({ ...m, path: join(ROOT, 'assets', 'music', m.file), url: MUSIC_BASE + encodeURIComponent(m.title) + '.mp3', kind: 'music' }))),
  ...(only && only !== 'font' ? [] : [{ ...FONT, path: join(ROOT, FONT.file), kind: 'font' }]),
]

let failed = 0
for (const t of targets) {
  const label = `${t.kind}:${t.file}`
  if (existsSync(t.path) && !force) {
    const ok = sha256(t.path) === t.sha256
    console.log(`${ok ? '✓' : '✗'} ${label} ${ok ? '已存在且校验通过' : '已存在但校验和不一致，用 --force 重新下载'}`)
    if (!ok) failed++
    continue
  }
  if (verifyOnly) { console.log(`✗ ${label} 缺失`); failed++; continue }
  mkdirSync(dirname(t.path), { recursive: true })
  const tmp = `${t.path}.part`
  try {
    process.stdout.write(`↓ ${label} … `)
    const res = await fetch(t.url, { redirect: 'follow', signal: AbortSignal.timeout(300000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    writeFileSync(tmp, buf)
    const got = createHash('sha256').update(buf).digest('hex')
    if (got !== t.sha256) { unlinkSync(tmp); throw new Error(`SHA256 不一致：期望 ${t.sha256.slice(0, 12)}，实际 ${got.slice(0, 12)}`) }
    renameSync(tmp, t.path)
    console.log(`完成（${(statSync(t.path).size / 1048576).toFixed(1)} MB）`)
  } catch (e) {
    console.log(`失败：${e.message}`)
    console.log(`  手动下载：${t.url}`)
    console.log(`  放到：${t.path}`)
    if (existsSync(tmp)) unlinkSync(tmp)
    failed++
  }
}

if (failed) {
  console.error(`\n有 ${failed} 个素材未就绪。讲解模式只缺字体时仍可渲染（会回退到系统字体）；剪辑/评述/演示模式的卡点配乐需要音乐文件。`)
  process.exit(1)
}
console.log('\n素材齐备。')
