# regression-film（回归示例工程）

18 秒，覆盖 hook / photo / ledger / mapRoute / document / end 六类镜头与双语字幕，
供协调者一条命令验证整条流水线：

    python3 ../../tools/cn.py all .
    # 或 sh build.sh

## 素材与配音说明（重要）
- `assets/photo.jpg`：代码绘制（PIL 生成的河道示意图），无第三方版权；镜头已标「示意图」。
- `audio/vo/*.wav`：**合成占位音轨**（音节节奏哼鸣，非真人、非 TTS），只验证混音/ducking/时长；
  `film.json` 中 `meta.voicePlaceholder=true`，`cn.py all` 因此跳过配音生成。
  正式配音：删掉该标记，删 `audio/vo/*.wav`，跑 `cn.py voice .`（需 setup voice 模型）。
- 文案数字为示意数据，不对应真实河流，不要当事实引用。

## 预期产物
out/film.mp4 + film.srt、out/storyboard.jpg、out/check-report.json/.md、out/check/ 拼图。
