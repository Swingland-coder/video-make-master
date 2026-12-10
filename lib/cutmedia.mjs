// 剪辑模式媒体处理：清理片段（裁黑边、16:9、放大锐化、去水印、虚化原字幕带）、定格帧、原声+音乐混音。
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { ROOT, run, ensureDir, sha, round } from './util.mjs'

const W = 1920, H = 1080
const VERSION = 'c5'

/** footage 归一化框 → 输出像素框（外扩 pad 像素，限制在画面内）。 */
const px = (b, padX, padY) => {
  const x = Math.max(2, Math.round(b[0] * W - padX)), y = Math.max(2, Math.round(b[1] * H - padY))
  const w = Math.min(W - 2 - x, Math.round(b[2] * W + 2 * padX)), h = Math.min(H - 2 - y, Math.round(b[3] * H + 2 * padY))
  return { x, y, w: w - (w % 2), h: h - (h % 2) }
}

export function cleanFilter(fj) {
  const [cw, ch, cx, cy] = fj.crop
  const chain = [`crop=${cw}:${ch}:${cx}:${cy}`, `scale=${W}:${H}:flags=lanczos`, 'unsharp=5:5:0.55:5:5:0', 'eq=contrast=1.04:saturation=1.08']
  for (const o of fj.overlays ?? []) { const r = px(o.box, Math.round(o.box[2] * W * 0.3), Math.round(o.box[3] * H * 0.45)); chain.push(`delogo=x=${r.x}:y=${r.y}:w=${r.w}:h=${r.h}`) }
  // 原字幕带不在这里处理：合成时用遮幅把它推出画面（见 compileCut 的 frameDy）
  return `[0:v]${chain.join(',')}[v]`
}

/** 截取并清理一段原片：返回工程内相对路径。 */
export function clipFile(fj, dir, t0, t1) {
  const src = join(dir, fj.src)
  const key = sha(`${VERSION}|${fj.src}|${t0}|${t1}|${JSON.stringify(fj.crop)}|${JSON.stringify(fj.overlays)}|${JSON.stringify(fj.subsBand)}`)
  const rel = `clips/${key}.mp4`, out = join(dir, rel)
  if (!existsSync(out)) {
    ensureDir(join(dir, 'clips'))
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.max(0, t0)), '-t', String(round(t1 - t0, 3)), '-i', src, '-filter_complex', cleanFilter(fj), '-map', '[v]', '-an',
      '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-g', '15', out])
  }
  return rel
}

/** 定格帧（同样清理）。 */
export function stillFile(fj, dir, t) {
  const key = sha(`${VERSION}|${fj.src}|still|${t}`)
  const rel = `clips/${key}.jpg`, out = join(dir, rel)
  if (!existsSync(out)) {
    ensureDir(join(dir, 'clips'))
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', join(dir, fj.src), '-filter_complex', cleanFilter(fj), '-map', '[v]', '-frames:v', '1', '-q:v', '2', out])
  }
  return rel
}

/** 响度预处理（缓存）。 */
function normAudio(input, outPath, I, loop = false) {
  ensureDir(join(outPath, '..'))  // 首次安装时 .cache 还不存在
  if (!existsSync(outPath)) run('ffmpeg', ['-v', 'error', '-y', '-i', input, '-vn', '-af', `loudnorm=I=${I}:TP=-2:LRA=11`, '-ar', '48000', '-ac', '2', outPath])
  return outPath
}

/**
 * 混音：原声片段 items[{s0,s1,at,vol}] + 音乐（含闪避窗口 ducks[[a,b]]）。total 秒。
 */
export function mixCut(fj, dir, { items, music, musicStart = 0, ducks, total }) {
  ensureDir(join(dir, 'audio'))
  const srcN = normAudio(join(dir, fj.src), join(dir, 'audio', 'source-norm.wav'), -18)
  const args = ['-v', 'error', '-y', '-i', srcN]
  const parts = []; const labels = []
  if (items.length) {
    parts.push(`[0:a]asplit=${items.length}${items.map((_, i) => `[s${i}]`).join('')}`)
    items.forEach((it, i) => {
      const len = round(it.s1 - it.s0, 3)
      parts.push(`[s${i}]atrim=${it.s0}:${it.s1},asetpts=PTS-STARTPTS,volume=${it.vol},afade=t=in:d=0.06,afade=t=out:st=${Math.max(0, len - 0.08)}:d=0.08,adelay=${Math.round(it.at * 1000)}:all=1[a${i}]`)
      labels.push(`[a${i}]`)
    })
  }
  if (music) {
    const mN = normAudio(join(ROOT, 'assets', 'music', music.file), join(ROOT, '.cache', `music-${music.id}-n20.wav`), -20)
    args.push('-stream_loop', '-1', '-i', mN)
    const w = ducks.map(([a, b]) => `clip((t-${round(a - 0.3, 3)})/0.3\\,0\\,1)*clip((${round(b + 0.3, 3)}-t)/0.3\\,0\\,1)`)
    const vol = w.length ? `0.9-0.7*min(1\\,${w.join('+')})` : '0.9'
    parts.push(`[1:a]atrim=${musicStart}:${round(musicStart + total, 3)},asetpts=PTS-STARTPTS,volume='${vol}':eval=frame,afade=t=in:d=0.8,afade=t=out:st=${round(Math.max(0, total - 2.8), 3)}:d=2.8[m]`)
    labels.push('[m]')
  }
  if (!labels.length) return null
  parts.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,alimiter=limit=0.9,loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${round(total, 3)},atrim=0:${round(total, 3)}[out]`)
  args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-ar', '48000', '-ac', '2', join(dir, 'audio', 'mix.wav'))
  run('ffmpeg', args)
  return 'audio/mix.wav'
}

/** 评述剪辑混音：旁白（按时刻排）+ 低音量钢琴垫底，有旁白时再压一点。 */
export function mixTalk(dir, { voices, music, total, musicVol = 0.32 }) {
  ensureDir(join(dir, 'audio'))
  const args = ['-v', 'error', '-y']
  const parts = [], labels = []
  voices.forEach((v, i) => { args.push('-i', v.path); parts.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(v.at * 1000)}:all=1[v${i}]`); labels.push(`[v${i}]`) })
  if (voices.length) { parts.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[vo]`) }
  if (music) {
    const mN = normAudio(join(ROOT, 'assets', 'music', music.file), join(ROOT, '.cache', `music-${music.id}-n20.wav`), -20)
    args.push('-stream_loop', '-1', '-i', mN)
    parts.push(`[${voices.length}:a]atrim=0:${round(total, 3)},asetpts=PTS-STARTPTS,volume=${musicVol},afade=t=in:d=1.2,afade=t=out:st=${round(Math.max(0, total - 3), 3)}:d=3[m]`)
  }
  const ins = [voices.length ? '[vo]' : '', music ? '[m]' : ''].filter(Boolean)
  if (!ins.length) return null
  parts.push(`${ins.join('')}amix=inputs=${ins.length}:normalize=0:dropout_transition=0,alimiter=limit=0.95,apad=whole_dur=${round(total, 3)},atrim=0:${round(total, 3)}[out]`)
  args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-ar', '48000', '-ac', '2', join(dir, 'audio', 'talk.wav'))
  run('ffmpeg', args)
  return 'audio/talk.wav'
}
