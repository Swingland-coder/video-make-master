// 媒体：TTS（macOS say 或自定义命令）、配音混轨、拼图、图片标注。
import { join, basename } from 'node:path'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { ROOT, run, config, probeDuration, ensureDir, writeJSON, readJSON, sha, log } from './util.mjs'
import { chatJSON, imagePart } from './llm.mjs'

/**
 * 合成一句口播，返回 {path, duration}。同句同引擎同音色同语速走缓存。
 * engine=say     macOS 自带语音（默认）
 * engine=command 任意命令行 TTS：把 tts.command 里的 {text}、{out} 换成实际文本与输出路径后执行（不经过 shell）。
 */
export function tts(text, outDir) {
  const c = config().tts
  ensureDir(outDir)
  const key = sha(`${c.engine}|${c.voice}|${c.rate}|${c.ext ?? ''}|${JSON.stringify(c.command ?? '')}|${text}`)
  const wav = join(outDir, `${key}.wav`)
  if (!existsSync(wav)) {
    // 原始音频与目标 wav 必须不同名（tts.ext=wav 时同名会被 ffmpeg 拒绝）
    const raw = join(outDir, `${key}.src.${c.ext ?? (c.engine === 'say' ? 'aiff' : 'mp3')}`)
    if (c.engine === 'say') {
      if (text.startsWith('-')) {
        // 口播以 - 开头会被 say 当成选项，改用 -f 从文件读
        const txt = `${raw}.txt`
        writeFileSync(txt, text)
        run('say', ['-v', c.voice, '-r', String(c.rate), '-o', raw, '-f', txt])
        unlinkSync(txt)
      } else {
        run('say', ['-v', c.voice, '-r', String(c.rate), '-o', raw, text])
      }
    } else if (c.engine === 'command') {
      if (!Array.isArray(c.command) || !c.command.length) throw new Error('tts.engine=command 时需要在配置里给 tts.command（字符串数组，含 {text} 与 {out}）')
      // 先换 {out} 再换 {text}：文本里恰好含有 {out} 时不会被二次替换
      run(c.command[0], c.command.slice(1).map((a) => a.replaceAll('{out}', raw).replaceAll('{text}', text)))
    } else {
      throw new Error(`未知的 tts.engine：${c.engine}（可选 say / command）`)
    }
    if (!existsSync(raw)) throw new Error(`TTS 没有产出音频：${raw}`)
    // 去掉首尾静音，便于精确对齐
    run('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', '-ar', '48000', '-ac', '1', wav])
    unlinkSync(raw)
  }
  return { path: wav, duration: probeDuration(wav) }
}

/** 按时间表把多段 wav 混成一条音轨。items: [{path, at}]，total 秒。 */
export function mixVoice(items, total, out) {
  const args = ['-v', 'error', '-y']
  for (const it of items) args.push('-i', it.path)
  const parts = items.map((it, i) => `[${i}:a]adelay=${Math.round(it.at * 1000)}:all=1[a${i}]`)
  const mix = `${items.map((_, i) => `[a${i}]`).join('')}amix=inputs=${items.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${total.toFixed(3)},atrim=0:${total.toFixed(3)}[out]`
  args.push('-filter_complex', [...parts, mix].join(';'), '-map', '[out]', '-ar', '48000', '-ac', '2', out)
  run('ffmpeg', args)
  return out
}

/** 拼图标签用的中文字体：优先用仓库自带的 Noto Sans SC，其次找系统字体；都没有就不写标签。 */
const LABEL_FONTS = [
  join(ROOT, 'remotion', 'public', 'fonts', 'NotoSansSC.ttf'),
  '/System/Library/Fonts/Hiragino Sans GB.ttc',
  '/System/Library/Fonts/PingFang.ttc',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc',
  'C:\\Windows\\Fonts\\msyh.ttc',
]
let labelFont
function labelFontPath() {
  if (labelFont === undefined) {
    labelFont = LABEL_FONTS.find((p) => existsSync(p)) ?? null
    if (!labelFont) log('找不到可用的中文字体，拼图标签将被跳过（可运行 npm run fetch-assets 下载 Noto Sans SC）')
  }
  return labelFont
}

/** 拼图（每格左上角写标签）。 */
export function tile(images, out, { cols = 4, cellW = 480, labels } = {}) {
  const cellH = Math.ceil((cellW * 9) / 16 / 2) * 2
  const n = images.length
  const args = ['-v', 'error', '-y']
  images.forEach((p) => args.push('-i', p))
  const font = labelFontPath()
  const f = images.map((_, i) => {
    const lab = (labels?.[i] ?? String(i)).replace(/[:'\\%]/g, ' ')
    const base = `[${i}:v]scale=${cellW}:${cellH}:force_original_aspect_ratio=decrease,pad=${cellW}:${cellH}:(ow-iw)/2:(oh-ih)/2:color=black,drawbox=x=0:y=0:w=iw:h=30:color=black@0.6:t=fill`
    return font ? `${base},drawtext=fontfile='${font}':text='${lab}':x=8:y=5:fontsize=20:fontcolor=white[c${i}]` : `${base}[c${i}]`
  })
  const layout = images.map((_, i) => `${(i % cols) * cellW}_${Math.floor(i / cols) * cellH}`).join('|')
  const stack = n === 1 ? `[c0]copy[out]` : `${images.map((_, i) => `[c${i}]`).join('')}xstack=inputs=${n}:layout=${layout}:fill=black[out]`
  args.push('-filter_complex', [...f, stack].join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '3', out)
  run('ffmpeg', args)
  return out
}

/** 视觉模型标注图片：主体、类型、可聚焦区域（0-1 归一化 [x,y,w,h]）、图中文字。 */
export async function annotateImage(path) {
  const prompt = `你是视频图片编辑。标注这张图片，只输出 JSON：
{"subject":"画面主体，一句话","kind":"photo|portrait|stage|chart|screenshot|slide|other",
 "regions":[{"id":"英文小写短id","label":"区域里是什么，≤10字","box":[x,y,w,h]}],
 "text_in_image":"图中清晰可读的文字，没有则空串","quality":"good|ok|poor","notes":"遮挡、水印、马赛克等问题，没有则空串"}
要求：box 为 0 到 1 的归一化坐标（x,y 为左上角）。给 2 到 4 个值得放大的区域，例如人脸、屏幕标题、标志牌、数字。
如果图中有白色方块、马赛克或遮挡，不要把它当作区域，并在 notes 里说明。不要编造图里没有的东西。`
  const j = await chatJSON('vision', [{ role: 'user', content: [{ type: 'text', text: prompt }, imagePart(path)] }], { temperature: 0.1, tag: 'annotate' })
  j.regions = (j.regions ?? []).filter((r) => Array.isArray(r.box) && r.box.length === 4).map((r) => {
    let [x, y, w, h] = r.box.map(Number)
    if ([x, y, w, h].some((v) => v > 1.5)) { x /= 1000; y /= 1000; w /= 1000; h /= 1000 }
    x = Math.max(0, Math.min(0.98, x)); y = Math.max(0, Math.min(0.98, y))
    w = Math.max(0.03, Math.min(1 - x, w)); h = Math.max(0.03, Math.min(1 - y, h))
    return { id: String(r.id).replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'r', label: String(r.label ?? ''), box: [x, y, w, h].map((v) => Math.round(v * 1000) / 1000) }
  })
  const seen = new Set()
  for (const r of j.regions) { let id = r.id, k = 2; while (seen.has(id)) id = `${r.id}${k++}`; r.id = id; seen.add(id) }
  j._model = config().llm.vision.model
  return j
}

export const baseName = (p) => basename(p).replace(/\.[^.]+$/, '')

/**
 * 背景音乐署名。CC BY 4.0 要求 Title / Author / Source / License 四要素齐全（缺许可链接即违约），
 * 格式取自 incompetech 官方 FAQ。片尾必须原样出现，音乐来源见 assets/music/library.json。
 */
export function musicCredit(music) {
  if (!music) return ''
  return `"${music.title}" ${music.artist}\nLicensed under Creative Commons: By Attribution 4.0\nhttps://creativecommons.org/licenses/by/4.0/`
}
