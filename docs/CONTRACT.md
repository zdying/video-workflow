# 内部接口契约

原则：共享组件一份实现 + 模板工程 + 一条命令工具；规则以 `SKILL.md` 为准，规格以 `docs/SPEC.md` 为准；本文件只记接口形状与校验口径。

## 目录分工

- `core/`：核心工具（渲染、配音、音频）。
- `lib/`：共享代码库一份实现（浏览器组件 + 时间轴/校验纯逻辑）。
- `template/`、`tools/`、`examples/`：模板工程、一条命令构建/自检 CLI、示例工程。模板素材为占位图，换真实授权素材后才可交付。
- `tests/`：自动测试与回归 harness（只读引用 lib/tools/template/examples，不改实现；发现问题记录）。
- `SKILL.md`、`README.md`、`docs/`：文档。

## 影片工程格式（模板与示例共用）

工程目录至少含：

- `film.json`（源数据，只写 clause）：`{version:1, meta:{titleZh,titleEn,bugZh,bugTopicZh,bugEn,look?,dur,fps:30,width:1920,height:1080}, voice:{starts:{lineId:秒}}, shots:[...], captions:[...], music:{...}}`
  - `meta.look` 缺省 `ledger`（账本）；`aurora-night` 须显式写。未知 look 抛错。
  - shot: `{id,a,b,type,asset?,credit?,source?,params?}`，type ∈ footage|photo|hook|ledger|lineChart|barChart|split|grid|freeze|mapRoute|document|title|end|custom（或 `custom:<名>`）。切点 a/b 在 0.5s 网格；`params.transition` 只许固定集 hardCut/flash/cardSlide/splitOpen/gridRise/punchIn/mask。
  - caption: `{id,clause:{line,startWord,endWord},zh,en,big?}`——**clause 必填，禁止手写 t0/t1**（手写值与编译值偏差 >0.15s 时 validate 报错，不回写覆盖）。zh 用 `|` 分 2–3 语块、`{关键词}` 标高亮且恰好一个。纯文字拍写 `textOnly:true`（无 clause 时停留仍 ≥1.8s，时码由编译/校验口径处理，见 timeline 实现）。
  - music: `{bpm:120, renderer:'original-synth'（默认合成配乐）|'sampler'（可选，须 samplerApproved:true）, instruments:[...], chords, thin:[[t0,t1]], silences, hits, foley:[{t,type}]}`；foley/events 类型走白名单，whoosh/铃音/叮声与 glockenspiel/vibraphone/tubular_bells 乐器硬报错。
  - `blackFrames`/`flickerAllow`（可选）：`[{a,b,reason}]` 有意黑场/有意闪烁声明区间，`cn.py check` 逐帧纯黑与闪烁检测据此放行；格式非法 validate 硬报错。`voice.pause:{threshold,add}`（可选）：句间停顿参数，默认 0.5/0.15；`cn.py voice` 应用后写 `voice.pauseApplied`（含 baseStarts，幂等）。
- `film.compiled.json`（编译产物，勿手改）：`cn.py validate` 成功后写出，schema 同 film.json，captions 已编译 t0/t1（clause 保留），带 `_compiled:{by,wordsSha256,captionCount}`。校验失败删陈旧产物。`main.js` 默认只读此文件，不存在报错、不回退 film.json；`?film=` 仅调试预览，正式渲染不得用。旧工程 main.js 只读 film.json 时 cn.py 回写编译 t0/t1 保证不丢字幕。
- `audio/lines.json`：配音行 `[{id,voice,speed,text,asr?}]`（英文缺省 bm_george/1.12/en-gb）。
- `audio/vo/`：`<id>.wav`、`dur.json`、`words.json`（词级时码 `{lineId:[[word,start,end],...]}`）、`voice-manifest.json`（wav/words/lines 自签哈希绑定，`cn.py voice` 写；无密钥，防手误不防蓄意重算）。旧工程缺 manifest 须先跑一次 `cn.py voice`（复用 wav、重跑 ASR）。
- `assets/`：预处理后的帧序列/图片；`raw/` 原始素材不进技能。params 内素材引用与顶层 asset 同查存在。
- `custom.js`（可选）：`export function register(registerShot)` 注册定制镜头；选题 kind 只在此注册。未注册 kind 画可见报错面板，不静默黑帧。
- `index.html` + `main.js`：加载 film.compiled.json 与共享库，暴露 `window.DUR/render/READY/EV/TEXTS`（页面契约）。分段契约 `?t0=&t1=`。
- `build.sh`：一条命令构建（调用技能 tools/cn.py）；交付另含 `TREATMENT.md`、`FACTS.md`、`CREDITS`、`SOURCES.md`。

## 编译与 fail-closed 流程

```
film.json(clause) + audio/lines.json + audio/vo/words.json(+manifest 哈希)
  → cn.py validate：validateFilm + compileCaptions 编译 + 词级审计
    （锚词文本对应、口播覆盖率、停留≥1.8s 且≥朗读+0.6s、短分句例外标记）
    + 配音新鲜度 + 素材存在性
  → film.compiled.json → main.js 只读 → lib 引擎 render(t)
```

硬报错（退出码非零）：无 words、无 clause、voicePlaceholder、`--no-asr`、lib 缺失/调用失败、manifest 缺失/哈希不符、声音禁令、实拍占比 <50%、示意图（含 custom）连续 >12s、单镜 >6s（含同 origin 子镜合计）、静态 >3s、切点 off 0.5s 网格、素材重复 >3 处、credit/source 缺失、params 素材缺失、字体 cmap 缺字、关键词 ≠1、fit<0.82、地图/文件缺真实底图/bbox、check issues。长句先缩小 fit≥0.82 后拆句。封面 `out/poster.jpg` 由 `cn.py cover`/`render` 产出（still 抽帧+标题叠加），走同一 validate 前置。

## 共享库 API（lib/）

- `lib/caption-news.js`（浏览器 ES module）：导出 `CAPTION_PARAMS`、`FLASH_PARAMS`（白闪不透明度上限 0.30）、`LOOKS`（ledger 默认 / aurora-night 预设）、`VISUAL_PARAMS`（恒为 ledger）、`TRANSITIONS`、`createEngine(canvas, film, opts)` 返回 `{render(t), texts(), events(), ready, preload, drawCover, components, helpers, duration, failedAssets, look}`。film 须为编译产物（字幕带 t0/t1），clause-only 抛错。组件：captionCard/bug/sourceTag/credit/veil/ledger/num/bigNumber/hook/footage/photo/lineChart/barChart/ledgerCard/dataRows/split/grid/freeze/mapRoute/documentHighlight/titleCard/endCard/drawCover/lowerThird/backdrop/particleField/flowArrows/fieldLines/discImage/diagramLabel/annotate/rowBand/scanBand/chipLabel/glowDisc。内置 kind 只留通用 particleField/dataRows/colorCard；选题 kind 在各工程 custom.js。
- `lib/timeline.mjs`（Node 纯逻辑）：导出 `validateFilm(film) -> {ok,errors[],warnings[],stats}`、`compileCaptions(film, wordTimings)`（句后保留不跨朗读结束后的镜头切点，钳制致停留不足记 `dwellException`）、`captionTimingErrors(captions, wordTimings, opts)`（`opts.shots`/`opts.boundaries` 传切点审计钳制）、`SHOT_TYPES`、`CAPTION_PARAMS`、`VALIDATION_LIMITS`。词时码接受元组与对象两种形状。
- 字幕参数：chunkStagger 0.22、chunkIn 0.38、scaleFrom 1.12、overshoot 0、highlightWipe 0.30、highlightDelay 0.30、enFade 0.40、leadIn 0.2、holdAfter 0.4、zhSize 88、enSize 33、x 120、zhY 948、enY 1014、minFit 0.82、shadowBlur 20、honey #FFC21A、ivory #F7F5EF、ink #0E0E0C、red #FF4A3D、grey #8D8B83、panel #151512。

## 工具 CLI（tools/cn.py）

子命令：`new <dir>`、`validate <project>`、`fonts <project>`、`voice <project>`（`--pause-threshold/--pause-add` 句间停顿参数）、`storyboard <project>`（先 validate+fonts）、`sample <project>`、`render <project>`（含 srt+poster.jpg）、`cover <project>`、`srt <project>`、`check <project>`（逐帧纯黑一帧即报 + 整幅闪烁 + 转场亮度尖峰）、`flicker <project> [--file 素材]`（素材闪烁预检）、`all <project>`（fonts→voice→validate→storyboard→render→check，任一步失败非零退出）。
- 产物不覆盖已有成片：带版本后缀；失败非零退出并说明哪一步。
- 自检报告写 `<project>/out/check-report.json` 与 `.md`（含 frames_checked/black_frames/black_declared_count/flicker/luma_spikes 字段）；闪烁预检报告 `out/flicker-report.json`。
- 计时：所有子命令自动追加 `<project>/out/timing-log.jsonl`（命令/argv/起止/总耗时/状态/退出码/子步骤），接口与退出码不变。
- 渲染复用 core/render（video.mjs/still.mjs/readcheck.mjs/srt.py/mux.sh），路径以技能目录为 LIB。直调 still/mix/ffmpeg 无校验钩子，正式流程只走 cn.py。

## 测试

- `node --test tests/visual.test.mjs`、`node --test tests/timeline.test.mjs` 与 `python3 -m unittest discover -s tests -p 'test_*.py'` 均可跑；无网络、无大模型依赖的测试必须全过；需素材/模型的回归单独标记并说明（`tests/README.md`）。
