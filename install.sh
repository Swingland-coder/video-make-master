#!/usr/bin/env bash
# video-make-master 安装脚本：把 skill 装到你的 Agent 的 skills 目录，装 Node 依赖，下载素材，检查外部工具。
#
# 用法：
#   ./install.sh                              装到 ~/.agents/skills/video-make-master
#   ./install.sh ~/.claude/skills/video-make-master  装到指定目录（Claude Code / Codex 等）
#   ./install.sh --no-assets                  只装代码，不下载音乐与字体
#   VW_NODE_MODULES=/path/to/node_modules ./install.sh   复用已有的 Remotion 运行时
#
# 常见 Agent 的 skills 目录：
#   Claude Code  ~/.claude/skills/video-make-master
#   Codex        ~/.codex/skills/video-make-master
#   通用         ~/.agents/skills/video-make-master
set -eo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST=""
WITH_ASSETS=1

usage() {
  sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^#\{1,\} \{0,1\}//'
}

for a in "$@"; do
  case "$a" in
    -h|--help) usage; exit 0 ;;
    --no-assets) WITH_ASSETS=0 ;;
    -*) echo "未知参数：$a（用 --help 查看用法）" >&2; exit 1 ;;
    *) DEST="$a" ;;
  esac
done
DEST="${DEST:-$HOME/.agents/skills/video-make-master}"

command -v node >/dev/null || { echo "缺少 node（需要 ≥ 18.18，建议 20 LTS）" >&2; exit 1; }
command -v npm >/dev/null || { echo "缺少 npm" >&2; exit 1; }

# 1) 复制代码（不带 node_modules / .git / 缓存）
if [ "$SRC" != "$DEST" ]; then
  if [ -e "$DEST" ]; then
    BAK="$DEST.bak-$(date +%Y%m%d%H%M%S)"
    mv "$DEST" "$BAK"
    echo "已把旧版本备份到 $BAK"
  fi
  mkdir -p "$DEST"
  (cd "$SRC" && tar cf - --exclude=./node_modules --exclude=./.git --exclude=./.cache --exclude=./.vw .) | (cd "$DEST" && tar xf -)
  echo "已复制到 $DEST"
fi
cd "$DEST"

# 2) Node 依赖
[ -L node_modules ] && rm node_modules
if [ -n "${VW_NODE_MODULES:-}" ]; then
  ln -s "$VW_NODE_MODULES" node_modules
  echo "复用 Remotion 运行时：$VW_NODE_MODULES"
else
  npm install --omit=dev --no-audit --no-fund
fi

# 3) 素材（音乐 + 字体，按 SHA256 校验）
if [ "$WITH_ASSETS" = 1 ]; then
  node scripts/fetch-assets.mjs || echo "素材未全部就绪：讲解模式仍可渲染（回退系统字体），剪辑/评述/演示模式的卡点配乐需要音乐文件"
else
  echo "已跳过素材下载（之后可运行 npm run fetch-assets）"
fi

# 4) 外部工具
miss=0
warn=0
for t in ffmpeg ffprobe python3; do
  command -v "$t" >/dev/null || { echo "缺少 $t"; miss=1; }
done
python3 -c "import numpy, PIL" 2>/dev/null || { echo "缺少 Python 包：pip3 install numpy pillow"; miss=1; }
python3 -c "import pdfplumber, pypdfium2" 2>/dev/null || { echo "缺少 Python 包（PDF 抽取用）：pip3 install pdfplumber pypdfium2"; warn=1; }
if [ "$(uname -s)" = "Darwin" ]; then
  command -v say >/dev/null || { echo "缺少 say（macOS 自带语音）；或把 tts.engine 改成 command，见 docs/CONFIGURATION.md"; miss=1; }
  command -v swiftc >/dev/null || { echo "缺少 swiftc：只有 footage / screens 的 OCR 需要，讲解模式不受影响"; warn=1; }
else
  echo "非 macOS：默认的 say 配音不可用，请把 tts.engine 改成 command（见 docs/CONFIGURATION.md）；footage / screens 的 OCR 也需要 macOS"
  warn=1
fi

echo
if [ "$miss" = 0 ]; then
  echo "video-make-master 已安装到 $DEST"
else
  echo "video-make-master 已复制到 $DEST，请先补齐上面缺少的工具"
fi
[ "$warn" = 1 ] && echo "（有可选依赖缺失，详见上面提示与 node bin/vw.mjs doctor）"

cat <<EOF

下一步：
  1) 配置模型：export OPENAI_API_KEY=sk-...        # 任何 OpenAI 兼容接口，见 docs/CONFIGURATION.md
  2) 自检：    node "$DEST/bin/vw.mjs" doctor
  3) 在你的 Agent 里说：「把 ./article.md 做成 90 秒讲解视频」
EOF
[ "$miss" = 0 ] || exit 1
