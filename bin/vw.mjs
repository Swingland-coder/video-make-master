#!/usr/bin/env node
// video-make-master 命令行：doctor / init / annotate / catalog / check / build / snap / see / render
import { existsSync, copyFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve, extname, basename } from 'node:path'
import { ROOT, LIB, readJSON, writeJSON, readText, writeText, ensureDir, run, imageSize, parseArgs, log, config, which } from '../lib/util.mjs'
import { setAuditDir, chatJSON, imagePart, hasToken } from '../lib/llm.mjs'
import { annotateImage, tile } from '../lib/media.mjs'
import { SHOTS, checkScript, TRANSITIONS, CAMERAS, RELATIONS } from '../lib/schema.mjs'
import { compile, buildAudio } from '../lib/compile.mjs'

const { pos, opt } = parseArgs(process.argv.slice(2))
const [cmd, ...rest] = pos
const P = (d) => resolve(d ?? '.')

const HELP = `用法：node bin/vw.mjs <命令> ...
  doctor                                                 检查运行环境与配置（建议先跑）
  init <source.pdf|.md|.txt> <projectDir> [--images dir]   抽取正文与配图
  annotate <projectDir> [--force]                         视觉模型标注配图（主体、区域、图中文字）
  catalog [--intent X] [--shot Y]                         查看镜头目录与参数
  check <projectDir>                                      校验 script.json
  build <projectDir> [--mute]                             配音 + 编译时间线（timeline.json）
  snap <projectDir> [--beat id]                           渲染每拍锚点帧，拼 contact.jpg
  see <projectDir>                                        视觉模型逐拍审查锚点帧，写 review.json（三种模式都支持）
  render <projectDir> [--draft]                           渲染 out/final.mp4（--draft 为半分辨率预览）
剪辑模式：
  footage <video> <projectDir> [--no-llm]               素材分析 → footage.json（--no-llm 只做本地测量，不上传画面与字幕）
  cut <projectDir>                                        校验并编译 cut.json → timeline.json（之后 snap / render 同上）
评述剪辑（演讲/发布会 → 带旁白的观点解读片）：
  footage <video> <projectDir>                            同上；另出原话表、镜头表
  transcript <projectDir>                                 打印原话（q 编号）与镜头表（s 编号），写 footage/transcript.md
  talk <projectDir> [--mute]                              校验并编译 talk.json → timeline.json（之后 snap / render 同上）
场景演示（操作录屏 → 跟着一个人过一天的使用场景片，任意画幅）：
  screens <projectDir> <video...>                         录屏分析：操作事件、静止段、屏幕文字 → screens/screens.md + 总览图
  demo <projectDir> [--mute]                              校验并编译 demo.json → timeline.json（之后 snap / render 同上）`

function loadProject(dir) {
  const assets = readJSON(join(dir, 'assets.json'), {})
  const source = existsSync(join(dir, 'source.txt')) ? readText(join(dir, 'source.txt')) : ''
  const script = readJSON(join(dir, 'script.json'))
  return { assets, source, script }
}

function doCheck(dir, { quiet = false } = {}) {
  const { assets, source, script } = loadProject(dir)
  const r = checkScript(script, assets, source)
  if (!quiet || r.errors.length) {
    for (const e of r.errors) console.log(`✗ ${e}`)
    for (const w of r.warnings) console.log(`△ ${w}`)
    console.log(`${r.errors.length ? '未通过' : '通过'}：${r.beats.length} 拍，错误 ${r.errors.length}，提醒 ${r.warnings.length}，按字数估算约 ${r.estSeconds.toFixed(0)} 秒`)
  }
  return { ...r, script }
}

const commands = {
  /** 环境与配置自检。硬性依赖缺失时退出码 1；只影响部分模式的项标 △。 */
  async doctor() {
    const c = config()
    const rows = []
    const add = (name, status, detail = '') => rows.push({ name, status, detail })
    const [maj, min] = process.versions.node.split('.').map(Number)
    add('Node.js', maj > 18 || (maj === 18 && min >= 18) ? 'ok' : 'fail', `${process.versions.node}（需要 ≥ 18.18，建议 20 LTS）`)
    add('ffmpeg / ffprobe', which('ffmpeg') && which('ffprobe') ? 'ok' : 'fail', which('ffmpeg') ? '' : 'macOS: brew install ffmpeg；Debian/Ubuntu: apt install ffmpeg')
    let pyOk = false
    if (which('python3')) { try { run('python3', ['-c', 'import numpy, PIL']); pyOk = true } catch { /* 缺包 */ } }
    add('python3 + numpy + pillow', pyOk ? 'ok' : 'fail', pyOk ? '' : which('python3') ? 'pip3 install numpy pillow' : '需要 Python 3')
    if (c.tts.engine === 'say') {
      add('配音（macOS say）', which('say') ? 'ok' : 'fail', which('say') ? `音色 ${c.tts.voice}，语速 ${c.tts.rate}` : '非 macOS 请把 tts.engine 改成 command，见 docs/CONFIGURATION.md')
    } else if (c.tts.engine === 'command') {
      const bin = c.tts.command?.[0]
      add(`配音（command: ${bin ?? '未配置'}）`, bin && which(bin) ? 'ok' : 'fail', bin ? (which(bin) ? '' : `PATH 里找不到 ${bin}`) : 'tts.command 缺失')
    } else {
      add('配音', 'fail', `未知的 tts.engine：${c.tts.engine}`)
    }
    const hasRemotion = existsSync(join(ROOT, 'node_modules', 'remotion', 'package.json'))
    add('Remotion 依赖', hasRemotion ? 'ok' : 'fail', hasRemotion ? '' : '缺失时运行 npm install（或 ./install.sh）')
    add('模型接口', hasToken() ? 'ok' : 'warn', hasToken() ? `${c.llm.baseURL} · vision=${c.llm.vision.model} · text=${c.llm.text.model}` : `未找到密钥：设置 ${c.llm.apiKeyEnv || 'VW_API_KEY'}（或 VW_API_KEY）。只有 annotate / see / footage / screens 需要模型`)
    add('OCR（swiftc）', which('swiftc') ? 'ok' : 'warn', which('swiftc') ? '' : '只有 footage / screens 需要（macOS Vision）；讲解模式不需要')
    const tracks = readJSON(join(ROOT, 'assets', 'music', 'library.json'), { tracks: [] }).tracks
    const have = tracks.filter((t) => existsSync(join(ROOT, 'assets', 'music', t.file))).length
    add('背景音乐', have === tracks.length ? 'ok' : 'warn', `${have}/${tracks.length} 首${have === tracks.length ? '' : '，缺了运行 npm run fetch-assets（只影响剪辑/评述/演示模式）'}`)
    const hasFont = existsSync(join(ROOT, 'remotion', 'public', 'fonts', 'NotoSansSC.ttf'))
    add('中文字体', hasFont ? 'ok' : 'warn', hasFont ? '' : '缺失时运行 npm run fetch-assets，否则回退到系统字体')
    if (c.render.browserExecutable) add('浏览器', existsSync(c.render.browserExecutable) ? 'ok' : 'warn', existsSync(c.render.browserExecutable) ? c.render.browserExecutable : 'render.browserExecutable 指向的文件不存在，将由 Remotion 自动下载')
    const icon = { ok: '✓', warn: '△', fail: '✗' }
    for (const r of rows) console.log(`${icon[r.status]} ${r.name}${r.detail ? `：${r.detail}` : ''}`)
    const fails = rows.filter((r) => r.status === 'fail').length
    const warns = rows.filter((r) => r.status === 'warn').length
    console.log(`\n平台 ${process.platform} ${process.arch}；${fails ? `${fails} 项缺失` : '硬性依赖齐全'}${warns ? `，${warns} 项可选` : ''}`)
    if (fails) process.exitCode = 1
  },

  async version() {
    console.log(readJSON(join(ROOT, 'package.json')).version)
  },

  async init() {
    const [src, dirArg] = rest
    if (!src || !dirArg) throw new Error('init <source> <projectDir>')
    const dir = ensureDir(P(dirArg))
    const ext = extname(src).toLowerCase()
    const assets = {}
    if (ext === '.pdf') {
      copyFileSync(src, join(dir, 'source.pdf'))
      const out = JSON.parse(run('python3', [join(LIB, 'ingest_pdf.py'), join(dir, 'source.pdf'), dir]))
      for (const im of out.images) assets[basename(im.file).replace(/\.[^.]+$/, '')] = { src: im.file, width: im.width, height: im.height, page: im.page }
    } else {
      writeText(join(dir, 'source.txt'), readText(src))
    }
    if (opt.images) {
      ensureDir(join(dir, 'media'))
      for (const f of readdirSync(opt.images).filter((x) => /\.(jpe?g|png|webp)$/i.test(x)).sort()) {
        const to = join(dir, 'media', f); copyFileSync(join(opt.images, f), to)
        const { width, height } = imageSize(to)
        assets[f.replace(/\.[^.]+$/, '')] = { src: `media/${f}`, width, height }
      }
    }
    writeJSON(join(dir, 'assets.json'), assets)
    const n = Object.keys(assets).length
    if (n) tile(Object.values(assets).map((a) => join(dir, a.src)), join(dir, 'media-contact.jpg'), { labels: Object.keys(assets) })
    console.log(`已初始化 ${dir}：正文 ${Array.from(readText(join(dir, 'source.txt'))).length} 字，图片 ${n} 张${n ? '（总览 media-contact.jpg）' : ''}`)
  },

  async annotate() {
    const dir = P(rest[0]); setAuditDir(join(dir, '.vw'))
    const assets = readJSON(join(dir, 'assets.json'))
    const todo = Object.entries(assets).filter(([, a]) => opt.force || !a.subject)
    let k = 0
    await Promise.all(Array.from({ length: Math.min(4, todo.length) }, async () => {
      while (k < todo.length) {
        const [id, a] = todo[k++]
        try { Object.assign(assets[id], await annotateImage(join(dir, a.src))); log(`标注 ${id}：${assets[id].subject}`) } catch (e) { log(`标注 ${id} 失败：${e.message}`) }
      }
    }))
    writeJSON(join(dir, 'assets.json'), assets)
    for (const [id, a] of Object.entries(assets)) {
      console.log(`${id} ${a.width}x${a.height} [${a.kind ?? '?'}|${a.quality ?? '?'}] ${a.subject ?? ''}${a.notes ? `（${a.notes}）` : ''}`)
      if (a.text_in_image) console.log(`   图中文字：${a.text_in_image}`)
      for (const r of a.regions ?? []) console.log(`   区域 ${r.id}：${r.label} [${r.box.join(',')}]`)
    }
  },

  async footage() {
    const [src, dirArg] = rest
    if (!src || !dirArg) throw new Error('footage <video> <projectDir>')
    const dir = ensureDir(P(dirArg)); setAuditDir(join(dir, '.vw'))
    ensureDir(join(dir, 'media')); copyFileSync(src, join(dir, 'media', 'source' + extname(src).toLowerCase()))
    const { analyzeFootage } = await import('../lib/footage.mjs')
    const llm = !opt['no-llm']
    const fj = await analyzeFootage(join(dir, 'media', 'source' + extname(src).toLowerCase()), dir, { llm })
    fj.src = 'media/source' + extname(src).toLowerCase(); writeJSON(join(dir, 'footage.json'), fj)
    console.log(`素材 ${fj.duration.toFixed(1)} 秒，有效画面 ${fj.crop.slice(0, 2).join('×')}，原话 ${fj.speech.length} 句，时刻 ${fj.moments.length} 个（总览 footage/moments.jpg）`)
    if (!llm) console.log('△ --no-llm：没有把画面和字幕发给模型。moments 为空，cut.json / talk.json 里的片段请用 src:[a,b] 手动给区间；镜头表（s 编号）仍可用')
    console.log(`概要：${fj.summary}`)
    for (const m of fj.moments) console.log(`  ${m.id.padEnd(20)} ${m.in}–${m.out}s 峰 ${m.t}s [${m.kind}] ${m.label}：${m.what}${m.quote ? ` 「${m.quote}」` : ''}`)
  },

  async cut() {
    const dir = P(rest[0])
    const fj = readJSON(join(dir, 'footage.json')), cut = readJSON(join(dir, 'cut.json'))
    const { checkCut, compileCut } = await import('../lib/cut.mjs')
    const r = checkCut(cut, fj)
    for (const e of r.errors) console.log(`✗ ${e}`)
    for (const w of r.warnings) console.log(`△ ${w}`)
    if (r.errors.length) { process.exitCode = 2; return }
    const { timeline, seconds, notes, groups } = compileCut(cut, fj, dir)
    writeJSON(join(dir, 'timeline.json'), timeline)
    for (const n of notes) console.log(`△ ${n}`)
    console.log(`时间线：${seconds} 秒，${timeline.segs.length} 段画面，${timeline.captions.length} 条原声字幕`)
    for (const g of groups) console.log(`  ${String(g.id).padEnd(10)} ${g.from.toFixed(1).padStart(6)}s +${(g.to - g.from).toFixed(1)}s  ${g.title ?? ''}`)
  },

  async screens() {
    const [dirArg, ...vids] = rest
    if (!dirArg || !vids.length) throw new Error('screens <projectDir> <video...>')
    const dir = ensureDir(P(dirArg)); ensureDir(join(dir, 'media')); ensureDir(join(dir, 'screens'))
    const { ocrBin } = await import('../lib/footage.mjs')
    const sj = { recs: {} }
    vids.forEach((v, i) => {
      const id = `r${i + 1}`, rel = `media/${id}${extname(v).toLowerCase()}`
      if (!existsSync(join(dir, rel)) || statSync(join(dir, rel)).size !== statSync(v).size) copyFileSync(v, join(dir, rel))
      log(`分析 ${id}：${basename(v)}`)
      run('python3', [join(LIB, 'screens.py'), join(dir, rel), id, join(dir, 'screens'), ocrBin()])
      sj.recs[id] = { src: rel, file: basename(v) }
    })
    writeJSON(join(dir, 'screens.json'), sj)
    const { loadScreens } = await import('../lib/demo.mjs')
    const recs = loadScreens(dir)
    const lines = ['# 录屏（rec 编号、时长）；之后是按时间的状态表：静止段给屏幕文字，操作段给类型（scroll 滑动 / page 跳转 / local 局部变化）', '']
    for (const [id, r] of Object.entries(recs)) {
      lines.push(`## ${id}  ${sj.recs[id].file}  ${r.duration.toFixed(1)}s  ${r.width}×${r.height}  总览图：${r.sheets.map((x) => `screens/${x}`).join(' ')}`, '')
      for (const sp of r.spans) {
        if (sp.kind === 'still') {
          const mid = Math.floor((sp.t0 + sp.t1) / 2)
          const tx = (r.texts[String(mid)] ?? []).map((x) => x.text).filter((x) => x.length > 1).slice(0, 18).join(' | ')
          lines.push(`${sp.t0.toFixed(1)}–${sp.t1.toFixed(1)}s 静止 ${(sp.t1 - sp.t0).toFixed(1)}s  屏幕：${tx}`)
        } else {
          const e = r.events.find((x) => x.id === sp.event)
          lines.push(`${sp.t0.toFixed(1)}–${sp.t1.toFixed(1)}s ▶ ${e.kind}${e.dir ? `(${e.dir === 'up' ? '上滑' : '下滑'})` : ''}${e.box ? ` 变化区 [${e.box.join(',')}]` : ''}`)
        }
      }
      lines.push('')
    }
    const { pagesOf } = await import('../lib/demo.mjs')
    lines.push('## 画面清单（按屏幕文字归并的静止画面；每个画面要么进片，要么写进 demo.json 的 skip 并说明原因；标「敏感」的不能进片）', '')
    for (const p of pagesOf(recs)) lines.push(`${p.id}  ${p.title}${p.sensitive ? `  【敏感：${p.sensitive}】` : ''}\n    出现：${p.spans.map((x) => `${x.rec} ${x.t0}–${x.t1}s`).join('、')}\n    屏幕：${p.sample}`)
    lines.push('')
    writeText(join(dir, 'screens', 'screens.md'), lines.join('\n'))
    console.log(lines.join('\n'))
  },

  async demo() {
    const dir = P(rest[0])
    const demo = readJSON(join(dir, 'demo.json'))
    const { loadScreens, checkDemo } = await import('../lib/demo.mjs')
    const recs = loadScreens(dir)
    const r = checkDemo(demo, recs)
    const { checkCoverage, checkFormat } = await import('../lib/demo.mjs')
    const fmt = checkFormat(demo, recs)
    r.errors.unshift(...fmt.errors); r.warnings.push(...fmt.warnings)
    const cov = checkCoverage(demo, recs)
    r.errors.push(...cov.errors); r.warnings.push(...cov.warnings)
    console.log(`画面清单 ${cov.pages.length} 个：进片 ${cov.used.length}，skip ${(demo.skip ?? []).length}，敏感 ${cov.pages.filter((p) => p.sensitive).length}`)
    for (const e of r.errors) console.log(`✗ ${e}`)
    for (const w of r.warnings) console.log(`△ ${w}`)
    if (r.errors.length) { process.exitCode = 2; return }
    const { compileDemo } = await import('../lib/democompile.mjs')
    const { timeline, seconds, notes, stillShare } = compileDemo(demo, recs, dir, { voice: !opt.mute })
    writeJSON(join(dir, 'timeline.json'), timeline)
    for (const n of notes) console.log(n)
    if (notes.some((n) => n.startsWith('✗'))) process.exitCode = 2
    console.log(`时间线：${seconds} 秒，${timeline.width}×${timeline.height}，${timeline.shots.length} 个镜头，死画面占 ${Math.round(stillShare * 100)}%`)
    for (const s of timeline.shots) console.log(`  ${s.id.padEnd(8)} ${(s.from / 30).toFixed(1).padStart(6)}s +${(s.dur / 30).toFixed(1)}s  运镜 ${s.cam.length - 2} 段  ${s.fx.map((x) => x.type).join(' ')}  进场 ${s.tin?.kind ?? '-'}`)
  },

  async transcript() {
    const dir = P(rest[0])
    const fj = readJSON(join(dir, 'footage.json'))
    if (!fj.shots) { const { shotList } = await import('../lib/footage.mjs'); fj.shots = shotList({ ...fj, times: fj.person.map((_, i) => i / fj.fps) }, fj.frames); writeJSON(join(dir, 'footage.json'), fj) }
    const mm = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
    const lines = ['# 原话（字幕识别，可能有错字和重复；引用时照抄这里的文字）', '']
    for (const q of fj.speech) lines.push(`${q.id} ${mm(q.t0)} ${q.t0}–${q.t1}s ${q.text}`)
    lines.push('', '# 镜头（kind：speaker 讲者近景 / stage 舞台 / screen 大屏或画面文字 / audience 观众）', '')
    for (const s of fj.shots) lines.push(`${s.id} ${mm(s.t0)} ${s.t0}–${s.t1}s [${s.kind}] ${s.desc}${s.texts.length ? ` 画面字：${s.texts.slice(0, 5).map((t) => t.text).join(' | ')}` : ''}`)
    writeText(join(dir, 'footage', 'transcript.md'), lines.join('\n') + '\n')
    console.log(lines.join('\n'))
  },

  async talk() {
    const dir = P(rest[0])
    const fj = readJSON(join(dir, 'footage.json')), talk = readJSON(join(dir, 'talk.json'))
    const { checkTalk, compileTalk } = await import('../lib/talk.mjs')
    const r = checkTalk(talk, fj)
    for (const e of r.errors) console.log(`✗ ${e}`)
    for (const w of r.warnings) console.log(`△ ${w}`)
    if (r.errors.length) { process.exitCode = 2; return }
    const { timeline, seconds, notes } = compileTalk(talk, fj, dir, { voice: !opt.mute })
    writeJSON(join(dir, 'timeline.json'), timeline)
    for (const n of notes) console.log(`△ ${n}`)
    console.log(`时间线：${seconds} 秒，${timeline.chapters.length} 章，${timeline.beats.length} 拍，${timeline.segs.length} 段画面`)
    for (const c of timeline.chapters) console.log(`  ${String(c.index).padStart(2)} ${(c.from / 30).toFixed(1).padStart(6)}s +${((c.to - c.from) / 30).toFixed(1)}s  ${c.title}`)
  },

  async catalog() {
    const list = Object.entries(SHOTS).filter(([id, s]) => (!opt.intent || s.intents.includes(opt.intent)) && (!opt.shot || id === opt.shot))
    for (const [id, s] of list) {
      console.log(`■ ${id}  意图：${s.intents.join('/')}  能量：${s.energy}${s.marks ? `  marks→args.${s.marks}` : ''}`)
      console.log(`  ${s.desc}`)
      console.log(`  args：${Object.entries(s.args).map(([k, t]) => `${k}=${t}`).join('  ')}`)
    }
    if (!opt.shot) console.log(`\nrelation：${RELATIONS.join(' / ')}\ntransition：${TRANSITIONS.join(' / ')}\ncamera：${CAMERAS.join(' / ')}\n参数类型说明见 references/script.md`)
  },

  async check() {
    const r = doCheck(P(rest[0]))
    if (r.errors.length) process.exitCode = 2
  },

  async build() {
    const dir = P(rest[0])
    const r = doCheck(dir, { quiet: true })
    if (r.errors.length) { process.exitCode = 2; return }
    const { timeline, voiceItems, seconds } = compile(r.script, dir, { voice: !opt.mute })
    timeline.audio = opt.mute ? undefined : buildAudio(voiceItems, timeline, dir)
    writeJSON(join(dir, 'timeline.json'), timeline)
    console.log(`时间线：${timeline.beats.length} 拍，${seconds} 秒，${timeline.subtitles.length} 条字幕，配音 ${timeline.audio ? '有' : '无'}`)
    for (const b of timeline.beats) console.log(`  ${b.id.padEnd(6)} ${b.shot.padEnd(18)} ${(b.from / timeline.fps).toFixed(1).padStart(5)}s +${(b.dur / timeline.fps).toFixed(1)}s  入场 ${b.tin.type}`)
  },

  async snap() {
    const dir = P(rest[0])
    const tl = readJSON(join(dir, 'timeline.json'))
    const { renderStills } = await import('../lib/render.mjs')
    if (tl.comp === 'talk') {
      // 评述剪辑：每拍取图形落定后的一帧；章节卡再取一帧
      const frames = tl.beats.map((b) => ({ frame: b.from + Math.min(b.dur - 10, Math.max(...b.marks, 0) + 30), name: b.id }))
      for (const c of tl.chapters) frames.push({ frame: c.from + 26, name: `c${c.index}-card` })
      if (tl.intro) frames.push({ frame: 50, name: 'title' })
      frames.push({ frame: tl.end.from + 50, name: 'end' })
      frames.sort((a, b) => a.frame - b.frame)
      const files = await renderStills(tl, dir, frames, join(dir, 'snap'), { scale: 0.5 })
      tile(files, join(dir, 'contact.jpg'), { cols: 4, labels: frames.map((f) => `${f.name} ${(f.frame / tl.fps).toFixed(1)}s`) })
      console.log(`静帧 ${files.length} 张，总览 ${join(dir, 'contact.jpg')}`)
      return
    }
    if (tl.comp === 'demo') {
      // 场景演示：每个镜头取开头、每段运镜落定、每个标注中点
      const frames = []
      for (const s of tl.shots) {
        frames.push({ frame: s.from + Math.min(20, s.dur - 1), name: `${s.id}-in` })
        for (const k of s.cam.slice(1)) if (k.e !== 'hold' && k.e !== 'smooth' && k.f < s.dur - 2) frames.push({ frame: s.from + Math.min(s.dur - 1, k.f + 6), name: `${s.id}-z${k.z.toFixed(1)}` })
        for (const x of s.fx.filter((x) => x.type !== 'tap')) frames.push({ frame: s.from + Math.round((x.from + x.to) / 2), name: `${s.id}-${x.type}` })
      }
      const seen = new Set(), uniq = frames.filter((f) => f.frame < tl.frames && !seen.has(f.frame) && seen.add(f.frame)).sort((a, b) => a.frame - b.frame)
      const files = await renderStills(tl, dir, uniq, join(dir, 'snap'), { scale: 0.5 })
      tile(files, join(dir, 'contact.jpg'), { cols: 6, cellW: 320, labels: uniq.map((f) => `${f.name} ${(f.frame / tl.fps).toFixed(1)}s`) })
      console.log(`静帧 ${files.length} 张，总览 ${join(dir, 'contact.jpg')}`)
      return
    }
    if (tl.comp === 'cut') {
      // 剪辑模式：每段画面取中点；要点开场再多取标题卡
      const frames = tl.segs.map((s, i) => ({ frame: s.from + Math.floor(s.dur / 2), name: `s${String(i).padStart(2, '0')}` }))
      for (const g of tl.groups.filter((g) => g.kind === 'point')) frames.push({ frame: g.from + 24, name: `p${g.index}-card` })
      if (tl.end) frames.push({ frame: tl.end.from + 40, name: 'end' })
      frames.sort((a, b) => a.frame - b.frame)
      const files = await renderStills(tl, dir, frames, join(dir, 'snap'), { scale: 0.5 })
      tile(files, join(dir, 'contact.jpg'), { cols: 4, labels: frames.map((f) => `${f.name} ${(f.frame / tl.fps).toFixed(1)}s`) })
      console.log(`静帧 ${files.length} 张，总览 ${join(dir, 'contact.jpg')}`)
      return
    }
    const beats = tl.beats.filter((b) => !opt.beat || b.id === opt.beat)
    const frames = []
    for (const b of beats) {
      const settle = Math.min(b.dur - b.tout.frames - 2, Math.max(b.anchor, ...b.marks) + 48)
      frames.push({ frame: b.from + settle, name: `${b.id}-a` })
      if (opt.beat) frames.push({ frame: b.from + Math.round(b.tin.frames + 4), name: `${b.id}-0` }, { frame: b.from + b.dur - b.tout.frames - 2, name: `${b.id}-z` })
    }
    const files = await renderStills(tl, dir, frames, join(dir, 'snap'), { scale: 0.5 })
    if (!opt.beat) tile(files, join(dir, 'contact.jpg'), { cols: 4, labels: beats.map((b) => `${b.id} ${b.shot}`) })
    console.log(`静帧 ${files.length} 张 → ${join(dir, 'snap')}${opt.beat ? '' : `，总览 ${join(dir, 'contact.jpg')}`}`)
  },

  async see() {
    const dir = P(rest[0]); setAuditDir(join(dir, '.vw'))
    const tl = readJSON(join(dir, 'timeline.json'))
    if (tl.comp === 'talk') return seeTalk(dir, tl)
    if (tl.comp === 'demo') { console.log(`场景演示没有自动审查：直接看 ${join(dir, 'contact.jpg')} 和 snap/ 下的单帧，或从 out/*.mp4 抽帧检查`); return }
    const script = readJSON(join(dir, 'script.json'))
    const byId = Object.fromEntries(script.beats.map((b) => [b.id, b]))
    const results = []
    let k = 0
    const beats = tl.beats
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (k < beats.length) {
        const b = beats[k++]
        const img = join(dir, 'snap', `${b.id}-a.jpg`)
        if (!existsSync(img)) continue
        const sb = byId[b.id]
        const prompt = `你是严格的视频画面审查。这是讲解视频中一拍的落定帧（缩小图）。
本拍口播：「${sb.say}」
本拍意图：${sb.intent ?? ''}；镜头：${b.shot}
逐项检查，只输出 JSON：{"ok":true|false,"issues":[{"kind":"overlap|clip|unreadable|empty|offtopic|ugly|other","detail":"具体位置和问题"}],"score":1到10}
重点：文字是否重叠或被截断、是否压到底部字幕带、主体是否清晰可见、图片是否变形或有白块遮挡、画面是否与口播相关。没有问题时 issues 为空。`
        try {
          const j = await chatJSON('vision', [{ role: 'user', content: [{ type: 'text', text: prompt }, imagePart(img)] }], { temperature: 0.1, tag: 'see' })
          results.push({ id: b.id, shot: b.shot, ...j })
        } catch (e) { results.push({ id: b.id, shot: b.shot, ok: null, error: e.message }) }
      }
    }))
    results.sort((a, b) => beats.findIndex((x) => x.id === a.id) - beats.findIndex((x) => x.id === b.id))
    writeJSON(join(dir, 'review.json'), results)
    for (const r of results) {
      console.log(`${r.ok ? '✓' : r.ok === false ? '✗' : '?'} ${r.id} ${r.shot} ${r.score ?? ''}`)
      for (const i of r.issues ?? []) console.log(`   - [${i.kind}] ${i.detail}`)
      if (r.error) console.log(`   - 审查失败：${r.error}`)
    }
  },

  async render() {
    const dir = P(rest[0])
    const tl = readJSON(join(dir, 'timeline.json'))
    const { renderVideo } = await import('../lib/render.mjs')
    const out = join(dir, 'out', opt.draft ? 'draft.mp4' : 'final.mp4')
    const t0 = Date.now()
    await renderVideo(tl, dir, out, { draft: !!opt.draft })
    console.log(`已渲染 ${out}（${(tl.frames / tl.fps).toFixed(1)} 秒，用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒）`)
  },
}

/** 评述剪辑的看帧：逐拍落定帧 + 本拍旁白与图形，视觉模型挑问题，写 review.json。 */
async function seeTalk(dir, tl) {
  const talk = readJSON(join(dir, 'talk.json'))
  const flat = talk.chapters.flatMap((c, ci) => c.beats.map((b, bi) => ({ id: `${c.id ?? `c${ci + 1}`}.${bi + 1}`, b })))
  const results = []; let k = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (k < flat.length) {
      const { id, b } = flat[k++]
      const img = join(dir, 'snap', `${id}.jpg`)
      if (!existsSync(img)) continue
      const prompt = `你是严格的视频画面审查。这是演讲解读视频中一拍的画面（缩小图）。
本拍旁白：「${b.say ?? ''}」；图形：${b.graphic ? JSON.stringify(b.graphic) : '无'}
只输出 JSON：{"ok":true|false,"issues":[{"kind":"overlap|unreadable|dark|offtopic|ugly|other","detail":"具体位置和问题"}],"score":1到10}
重点：图形或字幕是否压住人物或大屏文字；大屏上的数字和文字是否看得清（不应被压暗）；图形文字是否截断；画面是否和旁白相关。没有问题时 issues 为空。`
      try {
        const j = await chatJSON('vision', [{ role: 'user', content: [{ type: 'text', text: prompt }, imagePart(img)] }], { temperature: 0.1, maxTokens: 1200, tag: 'see' })
        results.push({ id, ...j })
      } catch (e) { results.push({ id, ok: null, error: e.message }) }
    }
  }))
  results.sort((a, b) => flat.findIndex((x) => x.id === a.id) - flat.findIndex((x) => x.id === b.id))
  writeJSON(join(dir, 'review.json'), results)
  for (const r of results) console.log(`${r.ok === false ? '✗' : r.ok ? '✓' : '?'} ${r.id.padEnd(7)} ${r.score ?? '-'}  ${(r.issues ?? []).map((i) => `[${i.kind}] ${i.detail}`).join('；') || r.error || ''}`)
}

if (opt.help || opt.h || cmd === 'help') { console.log(HELP); process.exit(0) }
if (opt.version || cmd === 'version') { console.log(readJSON(join(ROOT, 'package.json')).version); process.exit(0) }
if (!cmd || !commands[cmd]) { console.log(HELP); process.exit(cmd ? 1 : 0) }
commands[cmd]().catch((e) => { console.error(`✗ ${e.stack ?? e.message}`); process.exit(1) })
