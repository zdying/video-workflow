#!/bin/sh
# 素材引用：已登记授权素材不复制进技能包，用相对软链引用原工程文件
# （~/workspace/aurora-formation，登记见SOURCES.md/CREDITS）。
# 帧序列原为12fps播放，lib footage按meta.fps=30索引，故展开为30fps索引软链：
# 第k帧(30fps) -> 原序列 floor((k-1)/30*12)+1 帧，画面节奏与样片一致。
# 工程移出技能目录时需按新相对位置改SRC或把素材复制进assets/frames。
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
SRC="$HERE/../../../../aurora-formation"
[ -d "$SRC/frames" ] || { echo "找不到原工程素材: $SRC"; exit 1; }
mkdir -p "$HERE/assets" "$HERE/audio/vo" "$HERE/frames"
# 静态图（太阳/地球/定格帧）
ln -sf "../../../../../aurora-formation/assets/sdo_38.jpg" "$HERE/assets/sdo_38.jpg"
ln -sf "../../../../../aurora-formation/assets/earth_900.jpg" "$HERE/assets/earth_900.jpg"
ln -sf "../../../../../aurora-formation/frames/freeze/f_001.jpg" "$HERE/assets/freeze.jpg"
# 配音复用原文件（Kokoro bm_george 1.12）；词级时码由 cn.py voice ASR 产出 audio/vo/words.json + voice-manifest.json，不再软链旧 words
ln -sf "../../../../../../aurora-formation/audio/voice/P1.wav" "$HERE/audio/vo/P1.wav"
ln -sf "../../../../../../aurora-formation/audio/voice/P2.wav" "$HERE/audio/vo/P2.wav"
ln -sf "../../../../../aurora-formation/audio/voice/dur.json" "$HERE/audio/dur.json"
# 帧序列展开：seq 名 逻辑时长秒 原帧数
expand() {
  name=$1; dur=$2; total=$3
  mkdir -p "$HERE/frames/$name"
  count=$(python3 -c "import math;print(math.ceil($dur*30))")
  k=1
  while [ $k -le $count ]; do
    src=$(python3 -c "print(min($total, int(($k-1)/30*12)+1))")
    ln -sf "$(printf '../../../../../../aurora-formation/frames/%s/f_%03d.jpg' "$name" "$src")" \
      "$(printf '%s/frames/%s/f_%03d.jpg' "$HERE" "$name" "$k")"
    k=$((k+1))
  done
  echo "$name: $count frames (30fps index -> 12fps source)"
}
expand hook 4.6 60
expand curtain 4.6 60
expand earth 1.9 36
expand curtain2 2.5 64
expand spruce 2.5 88
expand ending 5 104
echo "assets linked from $SRC"
