#!/bin/sh
# 极光示例自包含准备（全新克隆后一条命令重建）：
# 帧序列由仓库内 assets/seq/*.mp4（已登记授权素材的派生包，见 SOURCES.md）
# 解包展开为 30fps 索引帧；配音由 cn.py voice 按 audio/lines.json 真实生成
# （Kokoro bm_george 1.12）并 ASR 产词级时码；随后字体子集 + validate。
# 幂等，可重复运行。不依赖技能目录外任何文件。
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
SKILL=$(cd "$HERE/../.." && pwd)
command -v ffmpeg >/dev/null || { echo "缺 ffmpeg，先安装系统工具"; exit 1; }
# seq 名:30fps索引帧数（与 film.json 各镜 params.frames 最大值一致）
for spec in hook:138 curtain:138 earth:114 curtain2:228 altitude:180 spruce:171 ending:348; do
  seq=${spec%%:*}; count=${spec##*:}
  mkdir -p "$HERE/frames/$seq" "$HERE/frames/.src-$seq"
  ffmpeg -y -v error -i "$HERE/assets/seq/$seq.mp4" "$HERE/frames/.src-$seq/f_%03d.jpg"
  total=$(ls "$HERE/frames/.src-$seq" | wc -l)
  k=1
  while [ $k -le $count ]; do
    src=$(python3 -c "print(min($total, int(($k-1)/30*12)+1))")
    cp "$(printf '%s/frames/.src-%s/f_%03d.jpg' "$HERE" "$seq" "$src")" \
       "$(printf '%s/frames/%s/f_%03d.jpg' "$HERE" "$seq" "$k")"
    k=$((k+1))
  done
  rm -rf "$HERE/frames/.src-$seq"
  echo "$seq: $count frames"
done
python3 "$SKILL/tools/cn.py" voice --force "$HERE"
python3 "$SKILL/tools/cn.py" fonts "$HERE"
python3 "$SKILL/tools/cn.py" validate "$HERE"
