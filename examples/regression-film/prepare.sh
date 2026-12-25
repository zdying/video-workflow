#!/bin/sh
# 回归示例自包含准备：由代码绘制的 assets/photo.jpg 生成帧序列（示意画面），
# 再真实生成配音+词级时码。幂等，可重复运行。
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
SKILL=$(cd "$HERE/../.." && pwd)
PY="$SKILL/.venv/bin/python"; [ -x "$PY" ] || PY=python3
"$PY" - "$HERE" <<'PY'
import pathlib, sys
from PIL import Image
here = pathlib.Path(sys.argv[1])
src = Image.open(here / "assets/photo.jpg").convert("RGB")
W, H = src.size
for seq, n, x0, x1 in [("hook",90,0.0,0.06),("river",90,0.06,0.14),("ledger-bg",75,0.30,0.38),("route",105,0.14,0.24),("verdict",75,0.24,0.30),("end-bg",45,0.38,0.44)]:
    out = here / "frames" / seq; out.mkdir(parents=True, exist_ok=True)
    cw = int(W * 0.82); ch = int(cw * 9 / 16)
    for i in range(n):
        x = int((W - cw) * (x0 + (x1 - x0) * i / max(1, n - 1)))
        y = max(0, (H - ch) // 2)
        src.crop((x, y, x + cw, y + ch)).resize((1280, 720)).save(out / f"f_{i+1:03d}.jpg", quality=82)
    print(seq, n)
PY
python3 "$SKILL/tools/cn.py" voice --force "$HERE"
python3 "$SKILL/tools/cn.py" fonts "$HERE"
python3 "$SKILL/tools/cn.py" validate "$HERE"
