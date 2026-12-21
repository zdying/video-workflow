# tests/ — 自动测试与回归 harness

只读引用 `lib/`、`tools/`、`template/`，不改实现；发现的问题以失败测试 +
报告形式交给协调者/实现方。全部离线运行：无网络、无大模型、无素材依赖
（回归脚本只读旧片字幕数据，源文件缺失时用内嵌样本）。

## 如何运行

在技能根目录 `~/workspace/custom-skills/daiying-caption-news/` 下：

```bash
node --test tests/visual.test.mjs tests/timeline.test.mjs  # JS 单元测试
# 注：本机 Node 24 下 `node --test tests/` 会把目录当模块报错，故用 glob。
python3 -m unittest discover -s tests -p 'test_*.py'      # Python CLI 测试
node tests/regression.mjs                                 # 旧片字幕回归对照表
```

## 各文件测什么

### timeline.test.mjs（node --test）

测 `lib/timeline.mjs` 的 `validateFilm` / `compileCaptions` /
`captionTimingErrors` / `SHOT_TYPES` / `CAPTION_PARAMS`：

- **定版参数锁定**：错峰 0.22、入场 0.38、缩放 1.12、黄块展开 0.30、
  英文淡入 0.40、提前 0.2、句后 0.4、88/33px、x120、基线 948/1014、
  蜂蜜黄 #FFC21A、象牙白 #F7F5EF、墨色 #0E0E0C，逐项断言；
  若库暴露字重/阴影字段，另锁 900 字重、无阴影。
- 合法 film（含 clause 形式字幕）通过；镜头重叠、镜头超 6 秒、未知镜头类型、
  字幕超长（48 字塞一条）、多关键词、停留 <1.8 秒、t1≤t0、超出片长均报错。
- clause 编译：t0 = 首词 start − 0.2（下限 0）、t1 = 末词 end + 0.4
  且不越过下一条 t0，编译后保留 id/zh/en/clause；
  整体错位 0.8 秒、提前消失均被 `captionTimingErrors` 检出。
- 词级时码用库已文档化形状 `{lineId: [{word, start, end}]}`；
  另有一条兼容性测试要求直吃原版 ASR 产物 `words.json` 的元组形状
  `{lineId: [[word, start, end]]}`（`core/tts/asr_check.py` 写出格式）。

预期：全绿。若 `lib/timeline.mjs` 不存在，首条测试明确失败、其余跳过并
注明等待整合——不会假装通过。

### visual.test.mjs（node --test）

测 `lib/caption-news.js` 视觉系统：默认账本 `ledger` 参数（#151512、色义、
暖调色、无星尘/条带/扫描）与 `aurora-night` 显式预设、字幕定版参数、
转场固定集、极光 kind 不在共享库而在 `examples/rebuild-aurora/custom.js`
注册后可渲染、太阳风方向（slope 0、粒子 x 随 t 增大、箭头向右）、
freeze 时间码 chip 默认开、地图/文件 fail-closed 抛错、clause-only
字幕进引擎抛错。用 mock canvas 记录绘制调用，离线运行。

预期：全绿（12 条）。

### test_tools.py（python unittest）

测 `tools/cn.py` 可离线测的部分（临时目录建工程，不碰真实素材）：

- `--help` 列出子命令；未知子命令非零退出。
- `new <dir>` 生成 film.json，meta 为 1920×1080 / 30fps。
- `validate`：合法工程（带占位素材文件）退出码 0；镜头重叠+多关键词+
  短停留的非法工程非零退出并说明原因；不存在的工程非零退出。
- `check` 报告结构：无成片时要么非零退出并说明缺什么，要么写出
  `out/check-report.json` + `.md`，且报告含帧/字幕/黑帧/静默/响度字段；
  不允许无报告却退出码 0。

预期：全绿。若 `tools/cn.py` 不存在，存在性测试失败、其余跳过。

### regression.mjs / regression.md

旧片与演示片代表性字幕（月球/极光/鸟/原版演示共 15 条）的布局宽度与
时序离线核算，输出对照表；参数取共享库 `CAPTION_PARAMS`，与定版漂移时
退出码 1。旧片已知差异（短停留、片头提前量 0、下一句截断）只标记 ⚠。
视觉回归抽帧步骤（协调者亲自看图）在 regression.md。

预期：退出码 0，对照表中 ⚠ 均为 regression.md 已说明的已知差异。

## 哪些需要素材/模型（不在本 harness 内）

- 整片渲染与逐秒帧/黑帧/静默/响度自检：需真实素材与渲染环境，
  走 `tools/cn.py render/check`，报告结构由 test_tools.py 覆盖。
- 配音生成与 ASR 词级时码：需 TTS/ASR 模型，走 `tools/cn.py voice`；
  本 harness 只用手写词时码测编译与对齐逻辑。
- 黄块对位、重影、裁切等视觉项：按 regression.md 抽帧，协调者亲自看图，
  脚本核算不能替代。

## 已知问题

1. ~~`lib/timeline.mjs` 不能直吃元组 words~~ 已修复：词时码归一接受
   元组与对象两种形状，timeline 兼容性测试通过。
2. 直接调 `core/render/still.mjs`、工程 `mix.py`、`ffmpeg` 无校验钩子，
   测试不覆盖此绕过路径；正式流程只走 `tools/cn.py`（见 docs/AUDIT.md）。
3. sample 响度门、中文片英文锚词检查跳过等未闭环项见 docs/AUDIT.md
   修复标注，测试通过不替代审计结论。
