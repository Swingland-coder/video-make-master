// 公共工具：路径、JSON、子进程、配置。
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const LIB = join(ROOT, 'lib')

export const readJSON = (p, fallback) => {
  if (!existsSync(p)) { if (fallback !== undefined) return fallback; throw new Error(`文件不存在：${p}`) }
  return JSON.parse(readFileSync(p, 'utf8'))
}
export const writeJSON = (p, v) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(v, null, 2) + '\n') }
export const writeText = (p, s) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, s) }
export const readText = (p) => readFileSync(p, 'utf8')
export const ensureDir = (p) => { mkdirSync(p, { recursive: true }); return p }
export const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const log = (...a) => console.error('[vw]', ...a)
/** 画幅 → 画布像素。 */
export const ASPECTS = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350], '3:4': [1080, 1440] }
export function canvasOf(aspect, fallback = '16:9') {
  const a = aspect ?? fallback
  if (!ASPECTS[a]) throw new Error(`aspect 只能是 ${Object.keys(ASPECTS).join(' / ')}，收到 ${a}`)
  return ASPECTS[a]
}

let cfg = null
/** 深合并：对象递归覆盖，数组与标量整体替换。 */
function merge(base, patch) {
  for (const [k, v] of Object.entries(patch ?? {})) {
    const b = base[k]
    if (v && typeof v === 'object' && !Array.isArray(v) && b && typeof b === 'object' && !Array.isArray(b)) merge(b, v)
    else base[k] = v
  }
  return base
}

/**
 * 配置优先级：config.json（默认值，随仓库分发）← config.local.json（本地私有，已 gitignore）← 环境变量。
 * 环境变量：VW_BASE_URL / VW_MODEL_VISION / VW_MODEL_TEXT / VW_VOICE / VW_TTS_ENGINE / VW_BROWSER_EXECUTABLE / VW_CONCURRENCY。
 */
export function config() {
  if (cfg) return cfg
  cfg = readJSON(join(ROOT, 'config.json'))
  const local = join(ROOT, 'config.local.json')
  if (existsSync(local)) merge(cfg, readJSON(local))
  const e = process.env
  if (e.VW_BASE_URL) cfg.llm.baseURL = e.VW_BASE_URL
  if (e.VW_MODEL_VISION) cfg.llm.vision.model = e.VW_MODEL_VISION
  if (e.VW_MODEL_TEXT) cfg.llm.text.model = e.VW_MODEL_TEXT
  if (e.VW_VOICE) cfg.tts.voice = e.VW_VOICE
  if (e.VW_TTS_ENGINE) cfg.tts.engine = e.VW_TTS_ENGINE
  if (e.VW_BROWSER_EXECUTABLE) cfg.render.browserExecutable = e.VW_BROWSER_EXECUTABLE
  if (e.VW_CONCURRENCY) cfg.render.concurrency = Number(e.VW_CONCURRENCY) || cfg.render.concurrency
  return cfg
}

/** 命令是否在 PATH 里（不依赖 shell，跨平台）。 */
export function which(cmd) {
  const dirs = (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  const exts = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : ['']
  return dirs.some((d) => exts.some((x) => {
    try { return statSync(join(d, cmd + x)).isFile() } catch { return false }
  }))
}

export function run(cmd, args, { cwd, input } = {}) {
  const r = spawnSync(cmd, args, { cwd, input, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.error) throw r.error
  if (r.status !== 0) throw new Error(`${cmd} 退出码 ${r.status}：${(r.stderr || '').slice(-1500)}`)
  return r.stdout
}

export const probeDuration = (p) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]).trim())

export function imageSize(p) {
  const o = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', p]).trim()
  const [width, height] = o.split(',').map(Number)
  return { width, height }
}

/** --key value / --flag 参数解析。 */
export function parseArgs(argv) {
  const pos = []; const opt = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const k = a.slice(2); const v = argv[i + 1]
      if (v === undefined || v.startsWith('--')) opt[k] = true
      else { opt[k] = v; i++ }
    } else pos.push(a)
  }
  return { pos, opt }
}

/** 文本归一化：去空白与标点，便于出处比对。 */
export const norm = (s) => String(s ?? '').replace(/[\s\u3000，。！？、；：“”‘’（）《》【】,.!?;:'"()\[\]<>\-—…·|]/g, '').toLowerCase()

/** 画面文字里的页码/编号：01/05、1 / 4、第3章、PART 2、Chapter 1、No.2、①…。视频不是 PPT，不显示这些。 */
const FRAC_RE = /(^|[^\d.])(\d{1,2})\s*[/／]\s*(\d{1,2})(?![\d.])/
const PAGE_RE = /第\s*[\d一二三四五六七八九十]+\s*[章节部分页篇讲幕]|\b(part|chapter|section|step|no\.?)\s*\d+|^\s*0\d(\s|[.、:：·|]|$)|[①②③④⑤⑥⑦⑧⑨⑩]/i
export function pageMark(s) {
  const t = String(s ?? ''), f = FRAC_RE.exec(t)
  // n/m 只在像页码时算：补零（01/05）、斜杠两边留空格（3 / 9），或整段文字就是 n/m；且 1≤n≤m。“3/4 的人”“24/7”不算
  if (f && +f[2] >= 1 && +f[2] <= +f[3] && (/^0\d/.test(f[2]) || /\s[/／]\s/.test(f[0]) || t.trim() === f[0].trim())) return f[0].replace(/^[^\d]/, '').trim()
  const m = PAGE_RE.exec(t); return m ? m[0].trim() : null
}
