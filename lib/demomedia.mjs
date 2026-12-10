// 场景演示的素材烘焙：按镜头把录屏裁到有效区、变速/定格烧进片段（30fps），再出一份低清虚化版垫背景。
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { run, ensureDir, sha, round } from './util.mjs'

const VERSION = 'd2'

/**
 * 镜头的时间片：[{kind:'play', a, b, speed} | {kind:'hold', t, len}]，按播放顺序。
 * ramp 段速度 >2 时，前后各补 0.2 秒过渡速（sqrt），避免硬起硬停。
 */
export function pieces(sh) {
  const a = +sh.from, b = +sh.to
  const cuts = []
  for (const r of [...(sh.ramp ?? [])].sort((x, y) => x.from - y.from)) {
    const sp = +r.speed, mid = Math.sqrt(sp)
    if (sp > 2 && r.to - r.from > 0.8) {
      cuts.push({ a: r.from, b: r.from + 0.2, speed: mid }, { a: r.from + 0.2, b: r.to - 0.2, speed: sp }, { a: r.to - 0.2, b: r.to, speed: mid })
    } else cuts.push({ a: r.from, b: r.to, speed: sp })
  }
  const out = []
  let t = a
  for (const c of cuts) { if (c.a > t + 0.01) out.push({ kind: 'play', a: t, b: c.a, speed: 1 }); out.push({ kind: 'play', ...c }); t = c.b }
  if (b > t + 0.01) out.push({ kind: 'play', a: t, b, speed: 1 })
  // 定格：在 at 处插入
  for (const fz of (sh.moves ?? []).filter((m) => m.type === 'freeze').sort((x, y) => x.at - y.at)) {
    const k = out.findIndex((p) => p.kind === 'play' && fz.at >= p.a && fz.at <= p.b)
    if (k < 0) continue
    const p = out[k], L = +(fz.len ?? 1.8)
    const parts = [{ ...p, b: fz.at }, { kind: 'hold', t: fz.at, len: L }, { ...p, a: fz.at }].filter((x) => x.kind === 'hold' || x.b - x.a > 0.02)
    out.splice(k, 1, ...parts)
  }
  let o = 0
  for (const p of out) { p.o = round(o, 4); o += p.kind === 'hold' ? p.len : (p.b - p.a) / p.speed; p.o1 = round(o, 4) }
  return out
}

/** 源时刻 → 镜头内输出秒数（定格点取定格开始）。 */
export const srcToOut = (ps, t) => {
  for (const p of ps) if (p.kind === 'play' && t >= p.a - 1e-6 && t <= p.b + 1e-6) return p.o + (t - p.a) / p.speed
  const last = ps[ps.length - 1]
  return t < ps[0].a ? 0 : last.o1
}
/** 镜头内输出秒数 → 源时刻与是否定格。 */
export const outToSrc = (ps, o) => {
  for (const p of ps) if (o >= p.o - 1e-6 && o < p.o1 + 1e-6) return p.kind === 'hold' ? { t: p.t, hold: true, speed: 0 } : { t: p.a + (o - p.o) * p.speed, hold: false, speed: p.speed }
  const l = ps[ps.length - 1]; return { t: l.kind === 'hold' ? l.t : l.b, hold: true, speed: 0 }
}

/** 烘焙一个镜头：返回 {fg, bg, dur}（工程内相对路径）。 */
export function bakeShot(rec, dir, sh, ps) {
  const [sx, sy, sw, shh] = rec.screen
  const cw = Math.round(sw * rec.width / 2) * 2, ch = Math.round(shh * rec.height / 2) * 2
  const cx = Math.round(sx * rec.width), cy = Math.round(sy * rec.height)
  const key = sha(`${VERSION}|${rec.src}|${JSON.stringify(ps.map(({ kind, a, b, speed, t, len }) => [kind, a, b, speed, t, len]))}|${cw}x${ch}`)
  ensureDir(join(dir, 'clips'))
  const fg = `clips/${key}.mp4`, bg = `clips/${key}-bg.mp4`
  const t0 = Math.max(0, Math.min(...ps.map((p) => (p.kind === 'hold' ? p.t : p.a))) - 0.5)
  const t1 = Math.max(...ps.map((p) => (p.kind === 'hold' ? p.t : p.b))) + 0.1
  if (!existsSync(join(dir, fg))) {
    const f = [`[0:v]crop=${cw}:${ch}:${cx}:${cy},setsar=1,split=${ps.length}${ps.map((_, i) => `[i${i}]`).join('')}`]
    ps.forEach((p, i) => {
      if (p.kind === 'hold') f.push(`[i${i}]trim=start=${round(p.t - t0, 4)}:duration=0.05,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${p.len},trim=duration=${p.len},setpts=PTS-STARTPTS[p${i}]`)
      else f.push(`[i${i}]trim=start=${round(p.a - t0, 4)}:end=${round(p.b - t0, 4)},setpts=(PTS-STARTPTS)/${p.speed}[p${i}]`)
    })
    f.push(`${ps.map((_, i) => `[p${i}]`).join('')}concat=n=${ps.length}:v=1:a=0,fps=30,format=yuv420p[v]`)
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(round(t0, 3)), '-t', String(round(t1 - t0, 3)), '-i', join(dir, rec.src), '-filter_complex', f.join(';'), '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-g', '15', join(dir, fg)])
  }
  if (!existsSync(join(dir, bg))) {
    // 背景：同一段画面缩到很小再高斯模糊，渲染时放大铺满；轻微降亮让前景设备立住
    run('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, fg), '-vf', 'scale=144:-2:flags=area,gblur=sigma=5,eq=brightness=-0.07:saturation=1.2', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-g', '15', join(dir, bg)])
  }
  return { fg, bg, dur: ps[ps.length - 1].o1, size: [cw, ch] }
}
