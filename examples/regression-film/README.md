# regression-film（回归示例工程）

18 秒，覆盖 hook / footage / ledger / document / end 与双语 clause 字幕，
120 BPM，动态实拍 9s/18s=50%，与现行校验一致。素材为代码绘制示意图
（`assets/photo.jpg`、`assets/document.png`，无第三方版权），数字为示意数据，
不要当事实引用。

## 运行（全新克隆后）

```sh
sh scripts/setup.sh resources        # 在技能根目录，先装必需公共资源
sh examples/regression-film/prepare.sh  # 生成帧序列 + 真实配音/词级时码 + 字体 + validate
python3 tools/cn.py render examples/regression-film --low   # 低清全片
python3 tools/cn.py render examples/regression-film          # 全清（含封面三比例）
```

`prepare.sh` 幂等：帧序列由示意图平移裁切生成，配音由 `cn.py voice`
按 `audio/lines.json` 真实生成并 ASR 核对，不含占位音轨。
