#!/bin/sh
# 单步命令入口：./build.sh <子命令> [参数]，如 ./build.sh render --low / ./build.sh render。
# 没有一键全流程：五步与关口按 SKILL.md 逐步走，低清审过才渲全清。
# 技能目录定位：CN_SKILL 环境变量 > cn.py new 时写入的路径 > 工程在技能内时相对 ../..
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
CN_SKILL=${CN_SKILL:-__CN_SKILL__}
[ -f "$CN_SKILL/tools/cn.py" ] || CN_SKILL=$(cd "$HERE/../.." && pwd)
[ -f "$CN_SKILL/tools/cn.py" ] || { echo "找不到技能目录（tools/cn.py）：设置 CN_SKILL=<daiying-caption-news 技能根>"; exit 1; }
export CN_SKILL
[ $# -ge 1 ] || { echo "用法: ./build.sh <子命令> [参数]（如 render --low、render、validate、editor）"; exit 2; }
cmd=$1; shift
exec python3 "$CN_SKILL/tools/cn.py" "$cmd" "$HERE" "$@"
