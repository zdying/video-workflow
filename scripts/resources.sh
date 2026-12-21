#!/bin/sh
# 公共资源检查与一次性下载（只下需要的）：默认只下必需包——全量字体、
# Kokoro 模型+音色、Node/Python 依赖、无头浏览器。5 个乐器采样库与 hdri
# 为可选包：采样配乐经用户确认时才需要，默认不下载、--check 不报缺失。
# 已存在且校验通过的跳过，缺失的一次性补齐；可重复运行（幂等）。
# 每支视频只下载选题专属素材，公共资源不再重复下载。
#
# 版本钉死：资源包版本由 scripts/assets.json 清单钉死（发布仓库 + release
# tag + 每包 sha256，下载后校验，失败报错退出）；字体钉死 google/fonts
# 具体提交并逐文件 sha256 校验。升级资源须改清单（tag/提交/哈希）并复验，
# 不跟随 latest 或浮动分支。
#
#   sh scripts/resources.sh              检查并补齐必需公共资源
#   sh scripts/resources.sh --check      只检查报告，不下载（必需包缺失时退出码 1）
#   sh scripts/resources.sh --sampler    追加下载 5 个乐器采样库（约 1.4GB，可选）
#   sh scripts/resources.sh --hdri       追加下载 hdri 环境光贴图（可选，字幕新闻路径不用）
#   --check 可与 --sampler/--hdri 组合：此时可选包缺失也报缺失。
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
CHECK_ONLY=""
WANT_SAMPLER=""
WANT_HDRI=""
for arg in "$@"; do
  case "$arg" in
    --check) CHECK_ONLY=1 ;;
    --sampler) WANT_SAMPLER=1 ;;
    --hdri) WANT_HDRI=1 ;;
    *) echo "usage: sh scripts/resources.sh [--check] [--sampler] [--hdri]"; exit 1 ;;
  esac
done
MISSING=0

size_of() { du -sh "$1" 2>/dev/null | cut -f1; }
ok()   { echo "✓ $1  $(size_of "$2")"; }
miss() { echo "✗ $1  缺失"; MISSING=1; }
opt()  { echo "○ $1  可选，未下载（需要时：sh scripts/resources.sh $2）"; }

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

# --- Kokoro 模型 + 音色（必需，版本由 assets.json 钉死）---
if [ -s core/tts/kokoro-v1.0.onnx ] && [ -s core/tts/voices-v1.0.bin ]; then
  ok "Kokoro 模型+音色" core/tts
else
  miss "Kokoro 模型+音色"
  [ -z "$CHECK_ONLY" ] && sh scripts/fetch.sh voice
fi

# --- 乐器采样库（可选：采样配乐经用户确认时才需要，默认不下载）---
for lib in freepats karoryfer salamander vcsl vsco2ce; do
  if [ -d "core/audio/instruments/$lib" ] && [ -n "$(ls -A "core/audio/instruments/$lib" 2>/dev/null)" ]; then
    ok "采样库 $lib（可选）" "core/audio/instruments/$lib"
  elif [ -n "$WANT_SAMPLER" ]; then
    miss "采样库 $lib（可选，已要求下载）"
    [ -z "$CHECK_ONLY" ] && sh scripts/fetch.sh instruments "$lib"
  else
    opt "采样库 $lib" "--sampler"
  fi
done

# --- hdri 环境光贴图（可选：字幕新闻路径用不到，默认不下载）---
if [ -d core/assets/polyhaven ] && [ -n "$(ls -A core/assets/polyhaven 2>/dev/null)" ]; then
  ok "hdri 环境光贴图（可选）" core/assets/polyhaven
elif [ -n "$WANT_HDRI" ]; then
  miss "hdri 环境光贴图（可选，已要求下载）"
  [ -z "$CHECK_ONLY" ] && sh scripts/fetch.sh hdri
else
  opt "hdri 环境光贴图" "--hdri"
fi

# --- 全量字体（必需；钉死 google/fonts 提交，逐文件 sha256 校验）---
# 升级字体：改 GF_COMMIT 与下表哈希，下载后复验，再提交。
GF_COMMIT="ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9"
GF="https://raw.githubusercontent.com/google/fonts/$GF_COMMIT/ofl"
mkdir -p assets/fonts
sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1;
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
fetch_font() { # $1=文件名 $2=URL $3=sha256
  if [ -s "assets/fonts/$1" ]; then
    if [ "$(sha256_of "assets/fonts/$1")" = "$3" ]; then ok "字体 $1" "assets/fonts/$1"; return; fi
    echo "✗ 字体 $1 校验失败（与钉死版本哈希不符）"; MISSING=1
    [ -n "$CHECK_ONLY" ] && return
    echo "↓ 重新下载 $1"
  else
    miss "字体 $1"
    [ -n "$CHECK_ONLY" ] && return
    echo "↓ $1"
  fi
  curl -fsS -L --retry 3 -o "assets/fonts/$1.tmp" "$2"
  if [ "$(sha256_of "assets/fonts/$1.tmp")" != "$3" ]; then
    rm -f "assets/fonts/$1.tmp"
    echo "✗ 字体 $1 下载后 sha256 校验失败，已删除；版本钉死于 google/fonts@$GF_COMMIT，请检查网络后重试" >&2
    exit 1
  fi
  mv "assets/fonts/$1.tmp" "assets/fonts/$1"
}
fetch_font "NotoSansSC-wght.ttf"        "$GF/notosanssc/NotoSansSC%5Bwght%5D.ttf"        "a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da"
fetch_font "InterTight-wght.ttf"        "$GF/intertight/InterTight%5Bwght%5D.ttf"       "b81b73dcb64df3c230cabade7df6c5773bf863233f24c9ee51087519f1f88b6f"
fetch_font "InterTight-Italic-wght.ttf" "$GF/intertight/InterTight-Italic%5Bwght%5D.ttf" "15d3edf0c3d2560658529b8c4c7398d06c730a4695484c680b6c9ca9e4385be2"
fetch_font "OFL-notosanssc.txt"         "$GF/notosanssc/OFL.txt"                          "1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9"
fetch_font "OFL-intertight.txt"         "$GF/intertight/OFL.txt"                          "50240ab035cf1b6b3307940235481d515c4b6de3ab1fa843dbe59e7892cb9d58"

# 字体清单（大小+sha256），供校验与 cn.py fonts 溯源
if [ -z "$CHECK_ONLY" ] && [ -x .venv/bin/python ]; then
  GF_COMMIT="$GF_COMMIT" .venv/bin/python - <<'PY'
import hashlib, json, os, pathlib
d = pathlib.Path("assets/fonts"); files = {}
for p in sorted(d.iterdir()):
    if p.name == "fonts-full-manifest.json" or p.suffix == ".tmp": continue
    files[p.name] = {"bytes": p.stat().st_size,
                     "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
(d / "fonts-full-manifest.json").write_text(json.dumps(
    {"source": f"google/fonts@{os.environ['GF_COMMIT']} ofl/ 全量可变字体（OFL），版本钉死",
     "files": files},
    ensure_ascii=False, indent=1), encoding="utf-8")
PY
fi

echo "== 总占用 =="
for d in assets/fonts core/tts core/audio/instruments node_modules .venv; do
  [ -e "$d" ] && du -sh "$d"
done
du -sh "$ROOT" | sed 's/^/技能目录合计 /'
if [ -n "$CHECK_ONLY" ] && [ "$MISSING" = 1 ]; then
  echo "有缺失：运行 sh scripts/resources.sh 一次性补齐必需包（可选包加 --sampler/--hdri）"; exit 1
fi
echo "必需公共资源齐备，后续每支视频只下载选题专属素材。"
