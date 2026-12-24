# tests/ — 自动测试与回归 harness

只读引用 `lib/`、`tools/`、`template/`，不改实现；发现的问题以失败测试 +
报告形式交给实现方。全部离线运行：无网络、无大模型、无素材依赖
（回归脚本用内嵌字幕样本）。

## 如何运行

在技能根目录 `~/workspace/custom-skills/caption-news/` 下：

```bash
node --test tests/visual.test.mjs tests/timeline.test.mjs  # JS 单元测试
# 注：本机 Node 24 下 `node --test tests/` 会把目录当模块报错，故用 glob。
python3 -m unittest discover -s tests -p 'test_*.py'      # Python CLI 测试
node tests/regression.mjs                                 # 字幕样本回归对照表
```

## 各文件测什么

### timeline.test.mjs（node --test）

测 `lib/timeline.mjs` 的 `validateFilm` / `compileCaptions` /
`captionTimingErrors` / `SHOT_TYPES`，字幕参数读 `lib/packs.mjs` 当前包：

- **规范参数锁定**：字幕入场、字号、坐标与色义逐项断言（数值出处第 4 步「字幕参数」，代码单一来源 `lib/packs.mjs`）；字重中文 900、英文 500，单层软阴影。
- 合法 film（含 clause 形式字幕）通过；镜头重叠、镜头超 6 秒、未知镜头类型、
  字幕超长、无关键词高亮、停留过短、t1≤t0、超出片长均报错。
- clause 编译：t0 = 首词 start − leadIn（下限 0）、t1 = 末词 end + holdAfter
  且不越过下一条 t0，编译后保留 id/zh/en/clause；
  整体错位 0.8 秒、提前消失均被 `captionTimingErrors` 检出。
- 词级时码用库已文档化形状 `{lineId: [{word, start, end}]}`；
  另有一条兼容性测试要求直吃ASR 产物 `words.json` 的元组形状
  `{lineId: [[word, start, end]]}`（`core/tts/asr_check.py` 写出格式）。

预期：全绿。若 `lib/timeline.mjs` 不存在，首条测试明确失败、其余跳过并
注明等待整合——不会假装通过。

### visual.test.mjs（node --test）

测 `lib/caption-news.js` 视觉系统：默认包账本 tokens（色义、
暖调色、无星尘/条带/扫描）与 `aurora-night` 显式预设、字幕规范参数、
转场固定集、选题 kind 不在共享库而在工程 `custom.js`
注册后可渲染、流向方向（slope 0、粒子 x 随 t 增大、箭头向右）、
freeze 时间码 chip 默认开、地图/文件 fail-closed 抛错、clause-only
字幕进引擎抛错。用 mock canvas 记录绘制调用，离线运行。

预期：全绿。

### test_tools.py（python unittest）

测 `tools/cn.py` 可离线测的部分（临时目录建工程，不碰真实素材）：

- `--help` 列出子命令；未知子命令非零退出。
- `new <dir>` 生成 film.json，画幅与帧率符合第 5 步导出规格。
- `validate`：合法工程（带占位素材文件）退出码 0；镜头重叠+无关键词高亮+
  短停留的非法工程非零退出并说明原因；不存在的工程非零退出。
- `check` 报告结构：无成片时要么非零退出并说明缺什么，要么写出
  `out/check-report.json` + `.md`，且报告含帧/字幕/黑帧/静默/响度字段；
  不允许无报告却退出码 0。

预期：全绿。若 `tools/cn.py` 不存在，存在性测试失败、其余跳过。

### regression.mjs / regression.md

代表性字幕样本（共 15 条，内嵌）的布局宽度与
时序离线核算，输出对照表；参数取共享库 `lib/packs.mjs` 默认包字幕参数，与规范漂移时
退出码 1。样本已知差异（短停留、片头提前量 0、下一句截断）只标记 ⚠。
视觉回归抽帧步骤（亲自看图）在 regression.md。

预期：退出码 0，对照表中 ⚠ 均为 regression.md 已说明的已知差异。

## 哪些需要素材/模型（不在本 harness 内）

- 整片渲染与逐秒帧/黑帧/静默/响度自检：需真实素材与渲染环境，
  走 `tools/cn.py render/check`，报告结构由 test_tools.py 覆盖。
- 配音生成与 ASR 词级时码：需 TTS/ASR 模型，走 `tools/cn.py voice`；
  本 harness 只用手写词时码测编译与对齐逻辑。
- 黄块对位、重影、裁切等视觉项：按 regression.md 抽帧，亲自看图，
  脚本核算不能替代。

## 已知问题

1. ~~`lib/timeline.mjs` 不能直吃元组 words~~ 已修复：词时码归一接受
   元组与对象两种形状，timeline 兼容性测试通过。
2. 直接调 `core/render/still.mjs`、工程 `mix.py`、`ffmpeg` 无校验钩子，
   测试不覆盖此绕过路径；正式流程只走 `tools/cn.py`。
3. 低清响度门、中文片英文锚词检查跳过等未闭环项见 `docs/CONTRACT.md`
   「编译与 fail-closed 流程」已知未闭环，测试通过不替代人工验收。
