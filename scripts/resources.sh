#!/bin/sh
# 公共资源全量检查与一次性下载：字体、Kokoro 模型+音色、全部乐器采样库、
# Node/Python 依赖、无头浏览器。已存在且校验通过的跳过，缺失的一次性补齐；
# 可重复运行（幂等）。每支视频只下载选题专属素材，公共资源不再重复下载。
#   sh scripts/resources.sh           检查并补齐全部公共资源
#   sh scripts/resources.sh --check   只检查报告，不下载（缺失时退出码 1）
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
CHECK_ONLY=""
[ "$1" = "--check" ] && CHECK_ONLY=1
MISSING=0

size_of() { du -sh "$1" 2>/dev/null | cut -f1; }
ok()   { echo "✓ $1  $(size_of "$2")"; }
miss() { echo "✗ $1  缺失"; MISSING=1; }

echo "== 公共资源检查（$ROOT）=="

# --- Node/Python 依赖 + 无头浏览器 ---
if [ -d node_modules/playwright-core ] && [ -x .venv/bin/python ] \
   && [ -f .venv/.caption-news-core ] && [ -f .venv/.caption-news-voice ] && [ -f .venv/.caption-news-music ]; then
  ok "Node/Python 依赖（core+voice+music）" .venv
else
  miss "Node/Python 依赖"
  [ -z "$CHECK_ONLY" ] && sh scripts/setup.sh deps voice music
fi
BROWSER_DIR="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
if ls "$BROWSER_DIR" 2>/dev/null | grep -q chromium; then
  ok "无头浏览器 chromium" "$BROWSER_DIR"
else
  miss "无头浏览器 chromium"
  [ -z "$CHECK_ONLY" ] && node node_modules/playwright-core/cli.js install chromium-headless-shell
fi

# --- Kokoro 模型 + 音色 ---
if [ -s core/tts/kokoro-v1.0.onnx ] && [ -s core/tts/voices-v1.0.bin ]; then
  ok "Kokoro 模型+音色" core/tts
else
  miss "Kokoro 模型+音色"
  [ -z "$CHECK_ONLY" ] && sh scripts/fetch.sh voice
fi

# --- 全部乐器采样库（5 库全量，不再按需）---
for lib in freepats karoryfer salamander vcsl vsco2ce; do
  if [ -d "core/audio/instruments/$lib" ] && [ -n "$(ls -A "core/audio/instruments/$lib" 2>/dev/null)" ]; then
    ok "采样库 $lib" "core/audio/instruments/$lib"
  else
    miss "采样库 $lib"
    [ -z "$CHECK_ONLY" ] && sh scripts/fetch.sh instruments "$lib"
  fi
done

# --- 全量字体（源字体一次下载到 assets/fonts，子集由 cn.py fonts 本地生成）---
mkdir -p assets/fonts
fetch_font() { # $1=文件名 $2=URL
  if [ -s "assets/fonts/$1" ]; then ok "字体 $1" "assets/fonts/$1"; return; fi
  miss "字体 $1"
  [ -n "$CHECK_ONLY" ] && return
  echo "↓ $1"
  curl -fsSL --retry 3 -o "assets/fonts/$1.tmp" "$2"
  mv "assets/fonts/$1.tmp" "assets/fonts/$1"
}
GF="https://raw.githubusercontent.com/google/fonts/main/ofl"
fetch_font "NotoSansSC-wght.ttf"        "$GF/notosanssc/NotoSansSC%5Bwght%5D.ttf"
fetch_font "InterTight-wght.ttf"        "$GF/intertight/InterTight%5Bwght%5D.ttf"
fetch_font "InterTight-Italic-wght.ttf" "$GF/intertight/InterTight-Italic%5Bwght%5D.ttf"
fetch_font "OFL-notosanssc.txt"         "$GF/notosanssc/OFL.txt"
fetch_font "OFL-intertight.txt"         "$GF/intertight/OFL.txt"

# 字体清单（大小+sha256），供校验与 cn.py fonts 溯源
if [ -z "$CHECK_ONLY" ] && [ -x .venv/bin/python ]; then
  .venv/bin/python - <<'PY'
import hashlib, json, pathlib
d = pathlib.Path("assets/fonts"); files = {}
for p in sorted(d.iterdir()):
    if p.name == "fonts-full-manifest.json" or p.suffix == ".tmp": continue
    files[p.name] = {"bytes": p.stat().st_size,
                     "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
(d / "fonts-full-manifest.json").write_text(json.dumps(
    {"source": "google/fonts GitHub ofl/ 全量可变字体（OFL）", "files": files},
    ensure_ascii=False, indent=1), encoding="utf-8")
PY
fi

echo "== 总占用 =="
du -sh assets/fonts core/tts core/audio/instruments node_modules .venv 2>/dev/null
du -sh "$ROOT" | sed 's/^/技能目录合计 /'
if [ -n "$CHECK_ONLY" ] && [ "$MISSING" = 1 ]; then
  echo "有缺失：运行 sh scripts/resources.sh 一次性补齐"; exit 1
fi
echo "公共资源齐备，后续每支视频只下载选题专属素材。"
