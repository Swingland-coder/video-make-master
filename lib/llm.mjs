// OpenAI 兼容接口：看图（vision）与文本（text）。密钥只从环境变量或可选的凭据文件读取，不落盘、不写日志。
import { readFileSync, existsSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { config, log, sleep, ensureDir, sha } from './util.mjs'

function token() {
  const c = config().llm
  if (process.env.VW_API_KEY) return process.env.VW_API_KEY
  if (c.apiKeyEnv && process.env[c.apiKeyEnv]) return process.env[c.apiKeyEnv]
  if (c.credentialsFile) {
    const p = c.credentialsFile.replace(/^~/, homedir())
    if (existsSync(p)) {
      const m = new RegExp(`${c.apiKeyEnv}:\\s*(.+)`).exec(readFileSync(p, 'utf8'))
      if (m) return m[1].trim().replace(/^['"]|['"]$/g, '')
    }
  }
  throw new Error(`没有找到 API 密钥：设置环境变量 ${c.apiKeyEnv || 'VW_API_KEY'}（或 VW_API_KEY），或在 config.local.json 里配 credentialsFile`)
}

/** 密钥是否可用（给 doctor 用，不抛错）。 */
export function hasToken() {
  try { token(); return true } catch { return false }
}

/**
 * 调用日志：只记时间、模型名、输入摘要（哈希）与用量，写在工程目录 .vw/llm.jsonl，便于复盘与排障。
 * 不记录原文、图片与回复内容。设 VW_NO_AUDIT=1 完全关闭。
 */
let auditDir = null
export const setAuditDir = (d) => { auditDir = d }
function audit(e) {
  if (!auditDir || process.env.VW_NO_AUDIT) return
  appendFileSync(join(ensureDir(auditDir), 'llm.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n')
}

export async function chat(role, messages, { temperature = 0.4, maxTokens, json = false, retries = 2, tag = '' } = {}) {
  const c = config().llm; const r = c[role]
  const body = { model: r.model, messages, temperature, max_tokens: maxTokens ?? r.maxTokens }
  if (json) body.response_format = { type: 'json_object' }
  let last
  for (let a = 0; a <= retries; a++) {
    try {
      const res = await fetch(`${c.baseURL}/chat/completions`, {
        method: 'POST', signal: AbortSignal.timeout(r.timeoutMs),
        headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const txt = await res.text()
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${txt.slice(0, 300)}`)
      const j = JSON.parse(txt)
      const content = j.choices?.[0]?.message?.content ?? ''
      if (!content.trim()) throw new Error(`空回复 finish_reason=${j.choices?.[0]?.finish_reason}`)
      audit({ role, tag, model: j.model, input: sha(JSON.stringify(messages)), usage: j.usage })
      return content
    } catch (e) {
      last = e
      if (json && /response_format/i.test(String(e.message))) delete body.response_format
      log(`${role}/${r.model} 第 ${a + 1} 次失败：${String(e.message).slice(0, 160)}`)
      await sleep(1500 * (a + 1))
    }
  }
  throw last
}

export function extractJSON(text) {
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const src = fence ? fence[1] : text
  const start = src.search(/[[{]/)
  if (start < 0) throw new Error('输出中没有 JSON')
  const open = src[start]; const close = open === '{' ? '}' : ']'
  let depth = 0; let inStr = false; let esc = false
  for (let i = start; i < src.length; i++) {
    const ch = src[i]
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue }
    if (ch === '"') inStr = true
    else if (ch === open) depth++
    else if (ch === close && --depth === 0) return JSON.parse(src.slice(start, i + 1))
  }
  throw new Error('JSON 不完整')
}

export async function chatJSON(role, messages, opts = {}) {
  const first = await chat(role, messages, { ...opts, json: true })
  try { return extractJSON(first) } catch (e) {
    const again = await chat(role, [...messages, { role: 'assistant', content: first }, { role: 'user', content: `上面的输出无法解析为 JSON（${e.message}）。只输出一个合法 JSON。` }], { ...opts, json: true })
    return extractJSON(again)
  }
}

export function imagePart(path) {
  const b64 = readFileSync(path).toString('base64')
  const mime = /\.png$/i.test(path) ? 'image/png' : /\.webp$/i.test(path) ? 'image/webp' : 'image/jpeg'
  return { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } }
}
