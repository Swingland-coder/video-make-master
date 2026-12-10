// Remotion 渲染：按源码摘要缓存 bundle，本地 HTTP 提供工程素材，渲染成片与静帧。
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { existsSync, statSync, createReadStream, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve, normalize, extname, relative, isAbsolute } from 'node:path'
import { ROOT, config, log, sha, ensureDir } from './util.mjs'

const require = createRequire(join(ROOT, 'node_modules', 'noop.cjs'))
const { bundle } = require('@remotion/bundler')
const { selectComposition, renderMedia, renderStill, ensureBrowser } = require('@remotion/renderer')

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.json': 'application/json' }

/**
 * 静态文件服务（支持 Range），只暴露 projectDir 内的普通文件：
 * - 越界路径、目录、软链指向工程目录之外 → 404/403
 * - 只给本机来源（Remotion 的本地页面）开 CORS，浏览器里其他网站读不到工程目录
 * - 路径判断用 relative()，Windows 的反斜杠也能正确工作
 */
export function serve(rootDir) {
  const root = realpathSync(resolve(rootDir))
  const server = createServer((req, res) => {
    let rel
    try { rel = decodeURIComponent((req.url ?? '/').split('?')[0]) } catch { res.writeHead(400); res.end(); return }
    const origin = req.headers.origin
    const cors = origin && /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin) ? { 'access-control-allow-origin': origin, vary: 'origin' } : {}
    const file = normalize(join(root, rel))
    const inRoot = (p) => { const r = relative(root, p); return r !== '' && !r.startsWith('..') && !isAbsolute(r) }
    if (!inRoot(file)) { res.writeHead(404, cors); res.end(); return }
    let st
    try { st = statSync(file) } catch { res.writeHead(404, cors); res.end(); return }
    if (!st.isFile()) { res.writeHead(404, cors); res.end(); return }
    let real
    try { real = realpathSync(file) } catch { res.writeHead(404, cors); res.end(); return }
    if (!inRoot(real)) { res.writeHead(403, cors); res.end(); return }
    const size = st.size; const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
    if (m) {
      const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1])
      const end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(size - 1, Number(m[2]))
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) { res.writeHead(416, { ...cors, 'content-range': `bytes */${size}` }); res.end(); return }
      res.writeHead(206, { ...cors, 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
      createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res); return
    }
    res.writeHead(200, { ...cors, 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size })
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ base: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })))
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'public' ? [] : walk(join(dir, e.name))) : [join(dir, e.name)])
}

let bundled = null
let fontWarned = false
async function getBundle() {
  if (bundled) return bundled
  const src = join(ROOT, 'remotion')
  if (!fontWarned && !existsSync(join(src, 'public', 'fonts', 'NotoSansSC.ttf'))) {
    fontWarned = true
    log('缺少 remotion/public/fonts/NotoSansSC.ttf，中文会回退到系统字体（运行 npm run fetch-assets 下载）')
  }
  const files = walk(src).filter((f) => /\.tsx?$/.test(f)).sort()
  // 摘要里带上依赖版本与镜头目录：升级 Remotion 或改 shots.json 后不会复用旧 bundle
  const extra = [join(ROOT, 'package.json'), join(ROOT, 'lib', 'shots.json')].filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('|')
  const digest = sha(files.map((f) => relative(src, f) + readFileSync(f, 'utf8')).join('|') + '|' + extra)
  const cacheDir = join(ROOT, '.cache', `bundle-${digest}`)
  if (existsSync(join(cacheDir, 'index.html'))) { bundled = cacheDir; return bundled }
  log('打包 Remotion 合成…')
  bundled = await bundle({ entryPoint: join(src, 'index.tsx'), outDir: cacheDir, publicDir: join(src, 'public'), webpackOverride: (c) => c })
  return bundled
}

function chromium() {
  const r = config().render
  const exe = r.browserExecutable && existsSync(r.browserExecutable) ? r.browserExecutable : undefined
  return { browserExecutable: exe, chromiumOptions: r.gl ? { gl: r.gl } : undefined }
}

let chromeReady = null
/**
 * 先把 Chrome Headless Shell 准备好再渲染。首次渲染要下载约 140 MB，
 * 如果让它发生在渲染过程中，页面会在下载期间 delayRender 超时，第一次 snap / render 直接失败。
 */
async function ensureChrome() {
  if (!chromeReady) {
    chromeReady = ensureBrowser({ ...chromium(), logLevel: 'info' }).catch((e) => { chromeReady = null; throw e })
  }
  return chromeReady
}

export async function renderVideo(timeline, projectDir, out, { draft = false } = {}) {
  const r = config().render
  await ensureChrome()
  const serveUrl = await getBundle()
  const srv = await serve(projectDir)
  try {
    const inputProps = { timeline, base: srv.base }
    const composition = await selectComposition({ serveUrl, id: 'film', inputProps, ...chromium() })
    ensureDir(join(out, '..'))
    let last = -1
    await renderMedia({
      serveUrl, composition, inputProps, codec: 'h264', outputLocation: out, ...chromium(),
      scale: draft ? 0.5 : 1, crf: draft ? 28 : 18, concurrency: r.concurrency, x264Preset: draft ? 'veryfast' : 'medium',
      audioBitrate: '192k', logLevel: 'error', timeoutInMilliseconds: 120000,
      onProgress: ({ progress }) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; log(`渲染 ${p * 10}%`) } },
    })
    return out
  } finally { srv.close() }
}

/** 渲染指定帧为 jpg。frames: [{frame, name}] */
export async function renderStills(timeline, projectDir, frames, outDir, { scale = 0.5 } = {}) {
  await ensureChrome()
  const serveUrl = await getBundle()
  const srv = await serve(projectDir)
  ensureDir(outDir)
  try {
    const inputProps = { timeline, base: srv.base }
    const composition = await selectComposition({ serveUrl, id: 'film', inputProps, ...chromium() })
    const files = []
    for (const { frame, name } of frames) {
      const output = join(outDir, `${name}.jpg`)
      await renderStill({ serveUrl, composition, inputProps, frame: Math.min(composition.durationInFrames - 1, Math.max(0, frame)), output, imageFormat: 'jpeg', jpegQuality: 82, scale, ...chromium(), logLevel: 'error' })
      files.push(output)
    }
    return files
  } finally { srv.close() }
}
