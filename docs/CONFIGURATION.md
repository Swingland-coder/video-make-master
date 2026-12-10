# 配置

三层，后面的覆盖前面的：

1. `config.json` — 随仓库分发的默认值
2. `config.local.json` — 你的私有配置（已在 `.gitignore` 里，不会被提交）
3. 环境变量

`config.example.json` 是一份带注释的完整示例：`cp config.example.json config.local.json` 后按需修改。

## 模型接口（`llm`）

任何 OpenAI 兼容的 `chat/completions` 接口都可以。`vision` 需要模型能看图。

```json
{
  "llm": {
    "baseURL": "https://api.openai.com/v1",
    "apiKeyEnv": "OPENAI_API_KEY",
    "vision": { "model": "gpt-4o-mini", "maxTokens": 6000, "timeoutMs": 240000 },
    "text":   { "model": "gpt-4o-mini", "maxTokens": 8000, "timeoutMs": 300000 }
  }
}
```

| 环境变量 | 覆盖 |
|---|---|
| `VW_BASE_URL` | `llm.baseURL` |
| `VW_API_KEY` | 密钥（优先于 `apiKeyEnv`） |
| `VW_MODEL_VISION` / `VW_MODEL_TEXT` | 模型名 |
| `VW_NO_AUDIT=1` | 关闭 `.vw/llm.jsonl` 调用日志 |

密钥按 `VW_API_KEY` → `<apiKeyEnv>` → `credentialsFile`（可选，默认不设）的顺序找，**只读不写盘、不进日志**。

常见端点：

| 服务 | baseURL | 密钥变量 |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | `OPENAI_API_KEY` |
| OpenRouter | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY` |
| DeepSeek | `https://api.deepseek.com/v1` | `DEEPSEEK_API_KEY` |
| 阿里云百炼 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `DASHSCOPE_API_KEY` |
| Ollama（本机） | `http://127.0.0.1:11434/v1` | 任意非空值 |

只有 `annotate`、`see`、`footage` 需要模型；`build` / `cut` / `talk` / `demo` / `snap` / `render` 不需要。

## 配音（`tts`）

```json
{ "tts": { "engine": "say", "voice": "Tingting", "rate": 200 } }
```

- `engine: "say"`（默认）— macOS 自带语音。`VW_VOICE` 可换音色（`say -v ?` 列表）。
- `engine: "command"` — 任意命令行 TTS。把 `tts.command` 数组里的 `{text}`、`{out}` 换成实际文本和输出路径后执行（参数数组，不经过 shell）；`tts.ext` 是命令产出的音频扩展名。

```json
{
  "tts": {
    "engine": "command",
    "ext": "mp3",
    "command": ["edge-tts", "--voice", "zh-CN-XiaoxiaoNeural", "--text", "{text}", "--write-media", "{out}"]
  }
}
```

> 安全：需要 shell 时用 `sh -c '… "$1" …' sh {text} {out}` 把文本当**位置参数**传进去，不要把 `{text}` 拼进脚本字符串（文本里的引号和换行会破坏命令）。

OpenAI TTS（需要 `jq` 与 `curl`）：

```json
{
  "tts": {
    "engine": "command",
    "ext": "mp3",
    "command": ["sh", "-c", "jq -Rs '{model:\"tts-1\",voice:\"alloy\",input:.}' \"$1\" | curl -sS -o \"$2\" -H \"Authorization: Bearer $OPENAI_API_KEY\" -H 'Content-Type: application/json' -d @- https://api.openai.com/v1/audio/speech", "sh", "{text}", "{out}"]
  }
}
```

完全不要配音：`vw build|talk|demo --mute`（时长按字数估算）。

## 渲染（`render`）

```json
{ "render": { "width": 1920, "height": 1080, "fps": 30, "concurrency": 4, "browserExecutable": null, "gl": "angle" } }
```

- `browserExecutable` 留空 → 首次渲染时 Remotion 自动下载 Chrome Headless Shell（约 140 MB，需要联网），放在**当前工作目录**的 `node_modules/.remotion/`。`vw snap` / `vw render` 会先把浏览器准备好再开始渲染，不会因为下载而超时。已有浏览器用 `VW_BROWSER_EXECUTABLE` 指定。
- `concurrency` 影响渲染速度与内存；`VW_CONCURRENCY` 可覆盖。
- `gl`：Linux 无 GPU 的 headless 环境可试 `swangle`。

## 节奏（`timing`）

```json
{ "timing": { "lead": 0.25, "gap": 0.18, "hold": 1.0, "settle": 0.6, "anchorAdvance": 0.12, "tail": 1.2, "subtitleMaxChars": 18 } }
```

单位是秒（`subtitleMaxChars` 除外）。改这些会直接影响所有模式的节奏，改完跑一遍 `vw snap` 看 contact.jpg。

## 自检

```bash
node bin/vw.mjs doctor
```

逐项检查 Node、ffmpeg、Python 包、配音引擎、Remotion 依赖、模型密钥、OCR、音乐与字体；硬性依赖缺失时退出码为 1。
