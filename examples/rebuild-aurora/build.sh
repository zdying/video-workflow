#!/bin/sh
# 一条命令构建：validate → fonts → voice → storyboard → render → check
# 技能目录定位：CN_SKILL 环境变量 > cn.py new 时写入的路径 > 工程在技能内时相对 ../..
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
CN_SKILL=${CN_SKILL:-__CN_SKILL__}
[ -f "$CN_SKILL/tools/cn.py" ] || CN_SKILL=$(cd "$HERE/../.." && pwd)
[ -f "$CN_SKILL/tools/cn.py" ] || { echo "找不到技能目录（tools/cn.py）：设置 CN_SKILL=<daiying-caption-news 技能根>"; exit 1; }
export CN_SKILL
exec python3 "$CN_SKILL/tools/cn.py" "${1:-all}" "$HERE" ${2:+--dur "$2"}
