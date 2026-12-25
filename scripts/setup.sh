#!/bin/sh
# caption-news 安装与检查
#   sh scripts/setup.sh                  只检查：系统工具与依赖状态，不下载、不安装
#   sh scripts/setup.sh deps             安装核心依赖（Node 包、无头浏览器、Python 核心包）到本技能目录
#   sh scripts/setup.sh deps voice       追加配音层（Kokoro/edge-tts/语音检查 + Kokoro 模型下载到 core/tts/）
#   sh scripts/setup.sh deps music       追加配乐层 Python 依赖；采样包按需取，不全量下载
#   sh scripts/setup.sh resources        必需公共资源下载一次（字体/Kokoro/依赖/浏览器，幂等；版本钉死）
#   sh scripts/setup.sh resources --sampler  追加可选采样库 5 库（约1.4GB，采样配乐经用户确认后）
#   sh scripts/setup.sh resources --hdri     追加可选 hdri（字幕新闻路径不用）
#   sh scripts/setup.sh deps music <lib> 只 fetch 指定单个采样库（freepats|karoryfer|salamander|vcsl|vsco2ce）
# 采样按乐器按需：sampler 渲染时只下载用到的库；也可预取单个库：
#   sh scripts/fetch.sh instruments <lib>   或   .venv/bin/python core/audio/sampler.py --need <乐器名|mix.py>
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

find_py() {
  for c in python3.12 python3.13 python3.11 python3 python; do
    command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2>/dev/null && { echo "$c"; return 0; }
  done
  return 1
}

check() {
  miss=""
  if command -v node >/dev/null 2>&1; then
    [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || miss="$miss node20+(found $(node -v))"
  else miss="$miss node20+"; fi
  if command -v ffmpeg >/dev/null 2>&1; then
    ffv=$(ffmpeg -version 2>/dev/null | sed -n '1s/^ffmpeg version n\{0,1\}\([0-9][0-9]*\)\..*/\1/p')
    [ -z "$ffv" ] || [ "$ffv" -ge 7 ] || miss="$miss ffmpeg7+(found $ffv.x)"
  else miss="$miss ffmpeg7+"; fi
  command -v uv >/dev/null 2>&1 || find_py >/dev/null || miss="$miss python3.11+(or uv)"
  [ -n "$miss" ] && echo "! missing system tools:$miss (install them yourself; this script does not install system software)"
  core="✗"; [ -d node_modules/playwright-core ] && [ -d node_modules/@napi-rs/canvas ] && [ -x .venv/bin/python ] && core="✓"
  voice="✗"; [ -f core/tts/kokoro-v1.0.onnx ] && [ -f core/tts/voices-v1.0.bin ] && voice="✓"
  music_n=0; music_libs=""
  for l in freepats karoryfer salamander vcsl vsco2ce; do
    if [ -d "core/audio/instruments/$l" ]; then music_n=$((music_n+1)); music_libs="$music_libs $l"; fi
  done
  echo "packages: core $core · voice-model $voice · music-samples $music_n/5 libs on disk${music_libs:+ ($music_libs)} (on-demand, 5/5 not required)"
  [ "$core" = "✗" ] && echo "! core not installed yet: run 'sh scripts/setup.sh deps' before the first render"
  [ "$voice" = "✗" ] && echo "! voice model not downloaded yet: run 'sh scripts/setup.sh deps voice' when a film needs narration"
  [ "$music_n" -lt 5 ] && echo "! sample libraries are fetched on demand per instrument (sampler downloads only the libs a score uses); prefetch one with 'sh scripts/setup.sh deps music <lib>' or 'sh scripts/fetch.sh instruments <lib>'"
  echo "SKILL=$ROOT"
}

deps() {
  tiers="core"; music_lib=""
  for t in "$@"; do case $t in
    voice|music) tiers="$tiers $t" ;;
    freepats|karoryfer|salamander|vcsl|vsco2ce) music_lib="$t"; tiers="$tiers music" ;;
    *) echo "usage: sh scripts/setup.sh deps [voice] [music [freepats|karoryfer|salamander|vcsl|vsco2ce]]"; exit 1 ;;
  esac; done
  command -v npm >/dev/null 2>&1 || { echo "✗ npm not found: install Node 20+ first"; exit 1; }
  [ -d node_modules/playwright-core ] && [ -d node_modules/@napi-rs/canvas ] || npm install --no-audit --no-fund --loglevel=error
  node node_modules/playwright-core/cli.js install chromium-headless-shell
  if [ ! -x .venv/bin/python ]; then
    if command -v uv >/dev/null 2>&1; then uv venv --quiet --python 3.12 .venv
    else py=$(find_py) || { echo "✗ Python 3.11+ is needed (or install uv)"; exit 1; }; "$py" -m venv .venv; fi
  fi
  for t in $tiers; do
    req="requirements.txt"; [ "$t" = core ] || req="requirements-$t.txt"
    marker=".venv/.caption-news-$t"
    sig=$(cat "$req" | cksum | cut -d' ' -f1)
    [ -f "$marker" ] && [ "$(cat "$marker")" = "$sig" ] && continue
    if command -v uv >/dev/null 2>&1; then uv pip install --quiet --python .venv/bin/python -r "$req"
    else .venv/bin/python -m pip install --quiet --disable-pip-version-check -r "$req"; fi
    echo "$sig" > "$marker"
  done
  case " $tiers " in *" voice "*) [ -f core/tts/kokoro-v1.0.onnx ] && [ -f core/tts/voices-v1.0.bin ] || sh scripts/fetch.sh voice ;; esac
  case " $tiers " in *" music "*)
    # 采样按需：不全量下载 5 库。指定了单个库才 fetch 该库；否则只装 Python 依赖，
    # 渲染时 sampler 按乐器自动 fetch 缺失库（或手动按乐器预取，见文件头）。
    if [ -n "$music_lib" ]; then
      [ -d "core/audio/instruments/$music_lib" ] || sh scripts/fetch.sh instruments "$music_lib"
    else
      echo "music: python deps ready; sample libraries fetch on demand per instrument."
      echo "  prefetch one lib:  sh scripts/setup.sh deps music <freepats|karoryfer|salamander|vcsl|vsco2ce>"
      echo "  or by instrument:  .venv/bin/python core/audio/sampler.py --need <instrument|path/to/mix.py>"
    fi ;;
  esac
  check
}

case "$1" in
  "") check ;;
  deps) shift; deps "$@" ;;
  resources) shift; exec sh scripts/resources.sh "$@" ;;
  *) echo "usage: sh scripts/setup.sh [deps [voice] [music [lib]] | resources [--check] [--sampler] [--hdri]]"; exit 1 ;;
esac
