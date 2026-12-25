# 内部接口契约

原则：共享组件一份实现 + 模板工程 + 一条命令工具；流水线以 `SKILL.md` 为准、步骤规则以 `steps/` 对应文档为准，本文件只记接口形状，不复述参数数值。

## 目录分工

- `SKILL.md` 入口与流水线；`steps/` 五步规则，每步只读对应文档；`docs/` 本契约、组件说明、风格包规范，按需查；`README.md` 安装与快速开始。
- `core/` 核心工具（渲染、配音、音频）；`lib/` 共享库一份实现；`template/` 新片模板（素材占位，换真实授权素材才可交付）；`tools/` 一条命令 CLI；`examples/` 回归示例；`tests/` 自动测试；`scripts/` 安装、资源下载与版本钉死清单（`assets.json` + sha256，升级改清单复验、不跟随 latest）。

## 影片工程格式（模板与示例共用）

工程目录至少含：

- `film.json`（源数据，只写 clause）：`{version:1, meta:{titleZh,titleEn,bugZh,bugTopicZh?,pack?,stage?,dur,fps,width,height,cover?}, script?:{titleZh,titleEn,bugZh,bugTopicZh,lines:[{id,zh,en}]}, visualPlan?:{groups:[{title,claim,visual,grade,route,planShots,planCompositions,planClips,planSeconds}],approvedSubjectRatio?}, voice:{config?:{voice,speed,lang,pauseNormal:[min,max],pauseBeat:[min,max]},starts:{lineId:秒}}, theme:{caption:{...},colors:{...}}, shots:[...], captions:[...], music:{...}}`（画幅与帧率数值见第 5 步「导出规格」）
  - `theme`：主题配置整份副本。全局默认只在 `lib/packs.mjs`（包 `caption.params` + `THEME_COLORS`），模板不存副本；`cn.py new` 建片时整份复制进 `film.json`，渲染与校验只读片内副本、直接改副本；改全局默认改 packs，只影响以后新建的片。theme 必填且须完整：缺 theme、缺字段、类型错、未知字段 validate 均报错并说明补法（从 packs 默认整份复制），不做回退与合并补齐。
  - `meta.pack` 选风格包，非默认包须显式写；未知包报错。规范见 `docs/PACKS.md`。
  - `script` 文稿源数据（第 1 步起，编辑器文稿页可改/粘贴导入）：标题、角标栏目 `bugZh`、标题短名 `bugTopicZh`、逐行 `lines[{id,zh,en}]` 是源；字幕条 `captions` 由文稿行派生（`clause.line`=行 id），配音行 `audio/lines.json` 由文稿行派生（英文配音取 `en`、中文取 `zh`）。`meta.titleZh/titleEn/bugZh/bugTopicZh` 与 script 同步，编辑器保存时以 script 写回 meta。无 `script` 的旧工程照常校验渲染，编辑器只显示原有页签、不报错。
  - `voice.config` 配音选择 `{voice,speed,lang,pauseNormal,pauseBeat}`（编辑器配音页可改；音色/语速/语言生成配音时同步进 `audio/lines.json` 每行，两档停顿区间供 `cn.py voice` 拼接句间间隔；默认值单一来源 `tools/voice_config.py`，`cn.py new` 建片注入、编辑器默认显示与校验都读它，旧工程缺停顿字段按默认、保存写全，区间非法保存与生成都报错）；`meta.stage` 当前步号，决定编辑器页签解锁：有 script 即文稿/配音页可用，`stage>=4` 字幕/主题/封面/镜头页解锁，`stage<4` 后四页置灰标「第 4 步分镜起可用」；无 stage 的旧工程原有页签全可用。推进步骤时 Agent 更新 stage。
  - `visualPlan` 素材规划（第 3 步下载前交用户审，规则与数值见第 3 步「相关性分级」）：按段落节拍分组，每组 `title/claim/visual` 说明论点与画面为什么成立，`grade` 为 A/B/C，`route` 为实拍/文件证据/混合（数据/示意组写混合并注明叠层底图），`planShots/planCompositions` 为计划镜头数与不同构图备量（构图池先于秒数，备量口径见第 3 步），`planClips/planSeconds` 为计划下载支数与秒数。`approvedSubjectRatio`（可选）是素材规划审定时用户批准的该片主体影像占比下限，写了校验按批准值硬拦、不写按包下限（数值与口径见第 3、4 步）；与还原旧片的 `meta.restoreExceptions` 不混用。stage>=3 无 visualPlan 报错。
  - shot: `{id,a,b,type,grade?,sceneTag?,asset?,credit?,source?,params?}`，type ∈ footage|photo|hook|ledger|lineChart|barChart|split|grid|freeze|mapRoute|document|title|end|effect|custom（或 `custom:<名>`）；`grade` 相关性等级与规划组同口径，C 级必填 `sceneTag` 同类标签。画面字段在 `params`：`compositionKey` 构图标识（主体影像镜与文件证据镜必填、全片不重复；自报标识，机器查标识重复、画面真同构图靠总览人查）、`bgAsset/bgFrames/pattern` 数据示意叠层底图（hook/ledger/图表/title/end/custom/effect 必填，bgAsset 须为可核素材引用、只写 bgFrames 数字不算底图，纯图形例外写 `graphicReason`）、`bgGrade` 叠层底图相关性、`layout:"archive"`+`stripRows` 低清档案版式（小窗分栏 layout 值硬拦；对比 split/网格 grid 全幅面板不在禁列）、`panelAlpha` 叠层面板透明度、`progression` 长镜推进、`longShotReason` 超单镜上限例外。有 `visualPlan` 且 `meta.stage>=4` 时逐镜 `grade` 必填并执行主体影像/纯图形/构图硬拦；无规划/未标注的旧工程不追溯（单镜上限与同构图重复仍拦，例外字段同上）。切点 a/b 参考网格随 `music.bpm` 推导、离格只警告（口径见第 4 步「剪辑与节奏」）；`params.transition` 只许当前包转场集（名单见 `docs/PACKS.md`）；`params.effect` 引用效果登记表编号（`type:effect` 必写，编号与参数口径见登记表），客串须 `params.guest=true`+`params.guestReason`（缺一硬报错，超参考限额只警告，见第 4 步）。
  - caption: `{id,clause:{line,startWord,endWord},zh,en?,big?}`——**clause 必填，禁止手写 t0/t1**（手写值与编译值偏差超容差时 validate 报错，容差见包 `validation.limits`，不回写覆盖）。zh 按标点分语块、`{关键词}` 标高亮（有明确关键词才标、可无，无高亮只警告），语块数与高亮口径见第 1 步。en 随配音语言：英文配音必填口播原句，中文配音可缺省。纯文字拍写 `textOnly:true`（停留口径见第 4 步，时码由编译/校验处理，见 timeline 实现）。
  - music: `{bpm（单片可调，默认读包）, renderer:'original-synth'（默认）|'sampler'（可选，须 samplerApproved:true）, instruments:[...], chords, thin:[[t0,t1]], silences, hits, foley:[{t,type}], soundExceptions?:[{type,reason}]}`（数值与口径见 `steps/04-定调与分镜.md`「声音设计」）；foley/events 白名单外与禁令内类型只警告，`soundExceptions` 声明例外免警告（格式非法报错）。
  - `blackFrames`/`flickerAllow`（可选）：`[{a,b,reason}]` 有意黑场/有意闪烁声明区间，`cn.py check` 逐帧纯黑与闪烁检测据此放行；格式非法 validate 硬报错。句间停顿见 `steps/02-配音.md`「停顿与时码」；`cn.py voice` 应用后写 `voice.pauseApplied`（含 baseStarts 与每处 gaps，幂等）。
- `film.compiled.json`（编译产物勿手改）：validate 成功写出，captions 已编译 t0/t1 带 `_compiled`；失败删陈旧产物。`main.js` 只读此文件，不存在报错不回退；`?film=` 仅调试。
- `audio/lines.json`：配音行 `[{id,voice,speed,text,asr?}]`（英文缺省音色/语速/语言见 `steps/02-配音.md`「音色与生成」）。
- `audio/vo/`：`<id>.wav`、`dur.json`、`words.json`（`{lineId:[[word,start,end],...]}`）、`voice-manifest.json`（自签哈希绑定，`cn.py voice` 写）。缺 manifest 先跑 `cn.py voice`（复用 wav 重跑 ASR）。
- `assets/`：预处理后的帧序列/图片；`raw/` 原始素材不进技能。params 内素材引用与顶层 asset 同查存在。
- `SEGMENTS.md`：逐支登记扫描图、可用/禁用段、所属规划组与相关性等级、计划用途、裁切限制与场景组，文末按规划组对账计划与实际下载。`segments.json`：精确选段清单 `{version:1,fps,size,segments:[{id,shot,source,in,dur,range?,forbidden?,crop?,out,speed?,upscaleLimit?,composition?,note?}]}`，`in/dur` 为源入点与成片时长，`range` 为批准可用窗，`crop` 为 `[宽,高,x,y]` 且宽高比与目标一致，`composition` 为构图标识（与分镜 `compositionKey` 同口径，重复硬拦；同源 crop 完全相同硬拦），`out` 在 `frames/` 下；`cn.py segments` 据此切帧并写报告，validate 核清单与帧数/镜头一致。
- `custom.js`（可选）：`export function register(registerShot)` 注册定制镜头；选题 kind 只在此注册。未注册 kind 画可见报错面板，不静默黑帧。
- `index.html` + `main.js`：加载 film.compiled.json 与共享库，暴露 `window.DUR/render/READY/EV/TEXTS`（页面契约）。分段契约 `?t0=&t1=`。
- `build.sh`：单步命令入口（`./build.sh <子命令> [参数]` 调用技能 tools/cn.py，无一键全流程）；交付另含 `SCRIPT.md`、`TREATMENT.md`、`FACTS.md`、`CREDITS`、`SOURCES.md`、`SEGMENTS.md`、`segments.json`。

## 编译与 fail-closed 流程

```
film.json(clause) + audio/lines.json + audio/vo/words.json(+manifest 哈希)
  → cn.py validate：validateFilm + compileCaptions 编译 + 词级审计
    （锚词对应、口播覆盖率、停留与例外标记，口径见 `steps/04-定调与分镜.md`「校验与总览自检」）
    + 配音新鲜度 + 素材存在性
  → film.compiled.json → main.js 只读 → lib 引擎 render(t)
```

硬报错（退出码非零）只留机器能核且真有害的：无 words/clause、voicePlaceholder、`--no-asr`、lib 缺失/失败、manifest 缺失/哈希不符、相关性等级完整性、C 级氛围占比上限、主体影像占比下限（包下限或 `approvedSubjectRatio` 批准值）、纯色/纯图形镜（无影像底且无 `graphicReason`）、小窗分栏 layout、同构图重复（`compositionKey`/`composition`/同源同 crop）、单镜超上限无 `longShotReason`、构图备量不足（`planCompositions` 对 `planShots`）、同素材重叠源时间段、credit/source 缺失（公有领域同来源已署名可省）、params 素材缺失、字体缺字、fit 低于下限、英文配音 en 缺失、地图/文件缺底图/bbox、check issues（阈值见第 3、4、5 步）。风格配额只警告不拦（长镜未写推进/静态/切点网格/纯图形连续/同素材处数/C 同类/客串超额/无高亮/停留不足/声音禁令与白名单外/署名偏长），警告进 validate 报告，交审报分布。封面由 `cn.py cover`/`render` 产三比例（文件名与裁切口径见第 5 步，裁切读 `meta.cover.ratios`、无则居中），规则见第 4 步「首页即封面」，走同一 validate 前置。

已知未闭环（不假装）：直调底层渲染、工程 `mix.py`、`ffmpeg` 无校验钩子，须走 `cn.py`；低清响度门、中文片英文锚词检查跳过。

## 共享库 API（lib/）

- `lib/packs.mjs`（浏览器与 Node 共用）：风格包定义 `PACKS`、效果登记 `EFFECTS`、`resolvePack(meta,opts)`、`checkEffectCompat(shots,pack)`，规范见 `docs/PACKS.md`。
- `lib/effects.mjs`：通用效果渲染（`createEffectRenderers(env)`，皮肤读包参数）、参数校验 `validateEffectParams`、声音事件 `effectSoundEvents`；参数非法 fail-closed。
- `lib/caption-news.js`（浏览器 ES module）：导出 `PACKS`、`EFFECTS`、`resolvePack`、`createEngine`；`createEngine(canvas, film, opts)` 返回 `{render, texts, events, ready, preload, drawCover, components, helpers, duration, failedAssets, tokens, pack}`。film 须为编译产物，clause-only 抛错。组件名单以导出为准；内置 kind 只留通用 particleField/dataRows/colorCard，选题 kind 在各工程 custom.js。
- `lib/timeline.mjs`（Node 纯逻辑）：导出 `validateFilm`（含包解析与效果兼容校验，`stats.pack` 为当前包）、`compileCaptions`、`captionTimingErrors`、`SHOT_TYPES`。词时码接受元组与对象两种形状（ASR 输入健壮性）。
- 字幕参数默认只在包 `caption.params`，建片时整份复制进 `film.theme`，片内副本权威；数值口径见 `steps/04-定调与分镜.md`「字幕参数」。

## 工具 CLI（tools/cn.py）

子命令：`new`、`validate`、`fonts`、`voice`、`contact`、`scan`、`segments`、`storyboard`、`render`（`--low` 低清全片）、`cover`、`srt`、`check`、`flicker`、`editor`、`editor-pack`；没有一键全流程命令，五步与关口逐步走。参数与口径见各步骤文档，`--help` 为准。
- 产物不覆盖已有成片：带版本后缀；失败非零退出并说明哪一步。
- 自检报告写 `<project>/out/check-report.json` 与 `.md`（含 frames_checked/black_frames/black_declared_count/flicker/luma_spikes 字段）；闪烁预检报告 `out/flicker-report.json`。
- 计时：所有子命令自动追加 `<project>/out/timing-log.jsonl`（命令/argv/起止/总耗时/状态/退出码/子步骤），接口与退出码不变。
- 渲染复用 core/render，路径以技能目录为 LIB；正式流程只走 cn.py。

## 编辑器（按需交付，与 Agent 无关）

编辑器第 1 步起可用、按需交付：用户要改文稿/选配音（文稿/配音页）、改分镜或改成片时再发，不强制随每步交付物同消息发，不拖慢主线；用户已在用编辑器时发最新版。页签按阶段解锁（见上 `meta.stage` 口径）。两条渠道等价、共用同一份工程数据与 `CHANGES.json` 格式：默认路径是本地运行，`cn.py editor <工程目录> [--port N]`（默认 8765）启动本地服务交地址，保存写回 `film.json` 并生成变更清单，任何 Agent 本地跑技能都完整支持、不依赖 Muse。仅在 Muse 环境（手机/云端，本机地址够不着）时，用可选的 `cn.py editor-pack <工程目录>` 打包、把当前工程装进「字幕新闻编辑器」空间发卡片；`editor-pack` 不进核心流程、不是本地使用的前置。禁止发 `127.0.0.1` 本机地址给手机。浏览器打开即编辑器（技能 `editor/` 静态应用，原生 JS 无构建）：预览是同一套 `lib/` canvas 引擎 + 工程 `custom.js` + 工程字体，素材走低清代理帧；改文稿（标题/角标/逐行中英文/整篇粘贴导入拆行）、配音选择（音色清单/语速/语言/普通句与段落转折停顿区间，本地版可生成一句试听）、字幕（中英文，`{}` 标高亮可多个）、主题参数、镜头 params、封面比例裁切（简版）；有 `out/mix.wav` 时声画同步播放。保存先弹变更清单确认。

- 准备产物在 `<工程>/.editor/`：`proxy/` 代理帧（同目录结构同文件名，已有跳过）、`mix.mp3`（混音压缩）、`editor-data.json`（编辑器数据与保存基线）。可选的 `cn.py editor-pack`（仅 Muse 渠道）另产 `.editor/space-pack/` 空间装载包：`project.json`（stage/script/visualPlan/voiceConfig/meta/shots 带 grade 与 sceneTag/captions 带时码/theme/cover，空间装载后同样能改文稿选配音）、`proxy/` 代理帧图集、`mix.mp3`（有混音才有）、`fonts/` 工程字体、`custom.js`（有才有）、`manifest.json`（片名/镜数/时长/生成时间与文件清单）；已有文件增量跳过。纯静态托管（无保存接口）时编辑器保存改为下载 `CHANGES.json` + `film.json`，由 Agent 写回。
- `editor-data.json`：`{version, projectName, stage, script（可为 null）, visualPlan（可为 null）, voiceConfig（可为 null，含停顿区间）, voiceDefaults, voicePauseBounds, meta, shots（grade/sceneTag 随镜）, captions（带 t0/t1，zh 不带竖线）, theme（工程 `film.json` 的整份副本，缺 theme 报错）, cover:{ratio169|ratio43|ratio34:{cropX,cropY,cropScale}}, thumbs:{shotId:代理帧相对路径}, hasAudio, timingEstimated, sourceHash}`。字幕时码优先 `film.compiled.json`，没有就按 `voice.starts` 估并标 `timingEstimated`（正式时码仍以 validate 编译为准）。
- 保存 `POST /api/save {project, changes}`：服务端以 `editor-data.json` 为基线重算字段级 diff（不信任客户端清单），写回前先校验文稿/配音基本项（行 id 唯一、zh 非空、音色在清单、语速在规范区间、语言合法、停顿区间合法）与字幕/主题（`lib/timeline.mjs` `validateCaptionsAndTheme`，与正式 validate 同一份规则；无字幕条的第 1 步工程跳过字幕校验），不合格返回明确错误且不写文件；合格才写回 `film.json`（script/voice.config 原样写回、标题角标同步 meta、字幕保留 clause 并去掉编译时码、封面裁切存 `meta.cover.ratios`）并在工程根生成 `CHANGES.json`，同时刷新基线。`film.json` 在编辑期间被改过（sourceHash 不符）返回 409，不覆盖。
- 配音试听（本地版）：`POST /api/voice-preview {voiceConfig, text?}`，服务端白名单校验后固定命令 `core/tts/tts.py` 生成一句样例 wav 返回播放；单飞、生成中再 POST 返回 409。空间版无服务端时按钮提示不可用、只保存选择。
- 渲染全清按钮：确认低清已审、字幕改字不自动重配音后，有未保存改动先保存，再 `POST /api/render`（无参数，固定命令 `cn.py render` → `cn.py check --file <out 最新 mp4>`，日志 `.editor/render.log`，单飞、渲染中再 POST 返回 409）；`GET /api/render` 返回 `{state:idle|running|done|error, startedAt, finishedAt, output, error}`，前端每 2 秒轮询显示状态。
- `CHANGES.json`：`{savedAt, project, changes:[{path, oldValue, newValue, description（大白话）, redo:[...]}], todo:[去重后的待重做事项]}`。Agent 保存后读它照单重做，不用用户口头同步。影响规则：

| 改了什么 | 待重做 |
|---|---|
| 文稿行（中/英） | 事实复核该行 + 重新派生字幕 + 同步 lines 并重配音该行 + 时码重编译 |
| 文稿整篇导入/大改（行数变或半数以上行改） | 全文事实核查（排最前）+ 字幕派生 + 受影响行重配音 |
| 配音音色/语速/语言 | 全片重配音（同步 lines）+ 时码重编译 + 重渲受影响段并重混音 |
| 配音停顿区间（pauseNormal/pauseBeat） | 按新区间重拼配音时码（`cn.py voice`，不重录逐行音频）+ 时码重编译 |
| 标题/角标（文稿页或 meta） | 首页与封面重渲 |
| 字幕文字（中/英） | 重配音该句 + 时码重编译 + 重渲受影响段并重混音 |
| 字幕仅标点/高亮 | 只重渲字幕 |
| theme 参数 | 只重渲受影响段 |
| 镜头 params（非素材） | 只重渲该镜 |
| 镜头素材/署名/来源 | 权利与署名登记复查 + 只重渲该镜 |
| 镜头起止/顺序 | 时码重编译 + 配乐落点复查 + 重渲受影响段 |
| meta 标题/角标 | 首页与封面重渲 |
| 封面裁切 | 只重产封面三比例（`cn.py cover`） |
| 素材规划 visualPlan | 重新确认素材规划与下载预算，确认后再下载/换素材 |

## 例外开关登记

例外只许下表字段；新例外先登记再写代码。数值口径见所属步骤，本表不复述。

| 字段 | 作用 | 谁能用 |
|---|---|---|
| `meta.restoreExceptions:[{rule,reason}]` | 指定硬规则降为警告并留痕（还原旧片用，不得为过校验改画面） | 还原工程显式声明，写 reason |
| `film.blackFrames` / `film.flickerAllow` | 声明有意黑场 / 有意强闪区间，check/flicker 放行该区间 | 确有意为之时声明区间 |
| `captions[].dwellException` | 短分句停留不足的编译留痕，审计据此放行 | 只由时码编译写入，不手写 |
| `params.hookEnExclusive:true` | custom 钩子镜声明英文行与字幕互斥 | custom 钩子镜 |
| `params.guest:true` + `params.guestReason` | 借用客串效果并写理由（参考上限见第 4 步，超限警告） | 客串效果镜，两字段缺一报错 |
| `film.visualPlan.approvedSubjectRatio` | 素材规划审定时用户批准的该片主体影像占比下限，校验按批准值硬拦 | 规划表预计达不到包下限且用户已批准时写 |
| `params.graphicReason` | 纯图形镜例外理由，免影像底硬拦（仍不计主体影像占比） | 确须纯图形且用户已确认时写 |
| `params.longShotReason` | 超单镜上限长镜例外理由 | 文件证据/谈判等确有信息推进的长镜写 |
| `params.progression` | 长镜镜内推进说明（动作/叠层逐项/推镜） | 长镜写，数值口径见第 4 步 |
| `music.soundExceptions:[{type,reason}]` | 声明有意使用的禁令内/白名单外声音，免警告 | 确有意为之时声明，格式非法报错 |
| `music.samplerApproved:true` | 采样配乐经用户确认 | 用户确认后才写 |
| `meta.voicePlaceholder:true` | 占位配音标记；validate/render/交付一律硬报错 | 仅占位阶段，交付前必须删 |
| `params.sourceTag:false` | 不画左上来源标签（`source` 数据仍必填校验） | 首页等来源只留署名一处时 |
| `voice.noCaptionLines` | 无字幕口播标记：一字段两种条目，字符串=整行，`{line,startWord,endWord}`=词范围 | 口播无对应字幕处显式标记 |
| `voice.clips:{lineId:秒}` | 声明该行只用前 N 秒（样片截断，混音同样截断） | 截断样片；截断后口播词须用 noCaptionLines 标记 |
| `params.compareSameAsset:true` | 同镜同素材多面板对比，免同段重复报错 | 确为同素材对比时 |
| `params.srcRange:[起,止]` / `srcIn`+`srcOut` | 标明该镜用源素材哪一段，同素材复用须各段不同且换裁切构图 | 同素材多镜复用时必填 |
| `params.compositionKey` / segments `composition` | 构图标识，同构图全片最多 1 次，重复硬拦；segments 每段必填并与对应镜头 compositionKey 同值对账 | 主体影像镜与文件证据镜必填（新工程） |

## 用量统计

用量统计是平台适配项，不改变制作流程：开工记时刻与会话标识，定稿时汇总主+子 Agent 实际输入/输出用量与耗时；换会话交接单带标识与累计数。无逐调用实际记录时明说无法统计，不估算冒充。

Muse 环境用 `muse.db` 查询。先按其规则读 schema、querying 与相关表说明，再以本片 `chat_id` 查 `agent.agents.root_session_id` 下的主 Agent，子 Agent 按 `parent_agent_id` 关联到主 Agent 一并汇总（子 Agent 的 `root_session_id` 不是本片会话，只查 root 会漏算），关联 `agent.agent_message_token_usage`。不要用 `agent.token_usage` 代替消息级记录，也不要用上下文估计快照。

```sql
SELECT a.agent_id, a.kind, a.depth,
       count(u.message_id) AS message_rows,
       coalesce(sum(u.input_tokens), 0) AS input_tokens,
       coalesce(sum(u.output_tokens), 0) AS output_tokens
FROM agent.agents a
LEFT JOIN agent.agent_message_token_usage u ON u.agent_id = a.agent_id
WHERE a.root_session_id = '<chat_id>'
GROUP BY a.agent_id, a.kind, a.depth
ORDER BY a.depth, a.agent_id
LIMIT 100
```

其他 Agent 平台使用其自身的实际用量记录；没有等价记录时只记耗时并注明用量不可得，不要求实现 Muse 的表结构。

## 测试

- `node --test tests/packs.test.mjs tests/effects.test.mjs tests/visual.test.mjs tests/timeline.test.mjs` 与 `python3 -m unittest discover -s tests -p 'test_*.py'` 均可跑；无网络、无大模型依赖的测试必须全过；需素材/模型的回归单独标记并说明（`tests/README.md`）。
