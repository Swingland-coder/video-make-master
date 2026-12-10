import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tts } from '../lib/media.mjs'
import { ROOT, config, readJSON, which } from '../lib/util.mjs'

/** 临时改写 tts 配置，结束后还原。 */
function withTts(patch, fn) {
  const c = config().tts
  const saved = { ...c }
  Object.assign(c, patch)
  try { return fn() } finally { Object.assign(c, saved) }
}

test('command 引擎：按模板调用外部命令，产出 wav 并缓存', { skip: which('ffmpeg') ? false : '需要 ffmpeg' }, () => {
  withTts({
    engine: 'command',
    ext: 'wav',
    command: ['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.6', '{out}'],
  }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'vw-tts-'))
    const r = tts('一句测试口播', dir)
    assert.ok(existsSync(r.path), '应产出 wav')
    assert.ok(r.duration > 0.2 && r.duration < 2, `时长异常：${r.duration}`)
    assert.equal(tts('一句测试口播', dir).path, r.path, '同句应命中缓存')
  })
})

test('command 引擎：{text} 与 {out} 都被替换', { skip: which('ffmpeg') ? false : '需要 ffmpeg' }, () => {
  withTts({
    engine: 'command',
    ext: 'wav',
    command: ['sh', '-c', 'echo "$1" > "$2.txt"; ffmpeg -v error -y -f lavfi -i sine=frequency=220:duration=0.4 "$2"', 'sh', '{text}', '{out}'],
  }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'vw-tts-'))
    const r = tts('替换检查', dir)
    const txt = readdirSync(dir).find((f) => f.endsWith('.txt'))
    assert.ok(txt, '应把 {text} 写进文件')
    assert.equal(readFileSync(join(dir, txt), 'utf8').trim(), '替换检查')
    assert.ok(existsSync(r.path), '应产出 wav')
  })
})

test('未知引擎直接报错', () => {
  withTts({ engine: 'nope' }, () => {
    assert.throws(() => tts('x', mkdtempSync(join(tmpdir(), 'vw-tts-'))), /未知的 tts\.engine/)
  })
})

test('素材清单与下载脚本一致', () => {
  const lib = readJSON(join(ROOT, 'assets', 'music', 'library.json'))
  const src = readFileSync(join(ROOT, 'scripts', 'fetch-assets.mjs'), 'utf8')
  assert.ok(lib.tracks.length >= 8)
  for (const t of lib.tracks) {
    assert.ok(src.includes(t.file), `${t.file} 未登记在 fetch-assets.mjs`)
    assert.ok(src.includes(t.title), `${t.title} 未登记在 fetch-assets.mjs`)
    assert.equal(t.license, 'CC BY 4.0', `${t.file} 许可证应为 CC BY 4.0`)
  }
})

test('SKILL.md 的 frontmatter 可被 Agent 解析', () => {
  const md = readFileSync(join(ROOT, 'SKILL.md'), 'utf8')
  const m = /^---\n([\s\S]*?)\n---\n/.exec(md)
  assert.ok(m, '缺少 frontmatter')
  assert.match(m[1], /^name:\s*video-make-master\s*$/m)
  assert.match(m[1], /^description:\s*\S/m)
})
