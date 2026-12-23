# 内部接口契约

原则：共享组件一份实现 + 模板工程 + 一条命令工具；流水线以 `SKILL.md` 为准、步骤规则以 `steps/` 对应文档为准，本文件只记接口形状，不复述参数数值。

## 目录分工

- `SKILL.md`：技能入口与五步流水线（必读）；`steps/`：文案、配音、素材、定调与分镜、渲染五步规则，每步只读对应文档。
- `core/`：核心工具（渲染、配音、音频）；`lib/`：共享库一份实现（浏览器组件 + 时间轴/校验纯逻辑）。
- `template/`：新片模板（素材占位，换真实授权素材才可交付）；`tools/`：一条命令 CLI；`examples/`：回归示例（选题 kind 在各示例 `custom.js`）。
- `tests/`：自动测试与回归 harness（只读引用 lib/tools/template/examples，不改实现；发现问题记录）。
- `scripts/`：`setup.sh` 安装与状态检查、`resources.sh` 公共资源下载（默认必需包，采样/hdri 可选）、`assets.json` 版本钉死清单。
- `docs/`：本契约、组件说明与风格包规范（`PACKS.md`），按需查；`README.md`：安装与快速开始。

## 影片工程格式（模板与示例共用）

工程目录至少含：

- `film.json`（源数据，只写 clause）：`{version:1, meta:{titleZh,titleEn,bugZh,bugTopicZh,bugEn,pack?,look?,dur,fps:30,width:1920,height:1080}, voice:{starts:{lineId:秒}}, shots:[...], captions:[...], music:{...}}`
  - `meta.pack` 选风格包（默认 `caption-news`；`aurora-night` 须显式写）；旧 `meta.look` 兼容映射（`ledger`→`caption-news`）。未知包/未知 look/pack 与 look 不一致报错。规范见 `docs/PACKS.md`。
  - shot: `{id,a,b,type,asset?,credit?,source?,params?}`，type ∈ footage|photo|hook|ledger|lineChart|barChart|split|grid|freeze|mapRoute|document|title|end|effect|custom（或 `custom:<名>`）。切点 a/b 在 0.5s 网格；`params.transition` 只许当前包转场集（默认包 hardCut/flash/cardSlide/splitOpen/gridRise/punchIn/mask/bandWipe）；`params.effect` 引用效果登记表编号（`type:effect` 必写，编号与参数口径见登记表；A02 用 title、C04 用 barChart、J03 用 transition=bandWipe），客串须 `params.guest=true`+`params.guestReason` 且不超包限额。
  - caption: `{id,clause:{line,startWord,endWord},zh,en,big?}`——**clause 必填，禁止手写 t0/t1**（手写值与编译值偏差 >0.15s 时 validate 报错，不回写覆盖）。zh 用 `|` 分 2–3 语块、`{关键词}` 标高亮且恰好一个。纯文字拍写 `textOnly:true`（无 clause 时停留仍 ≥1.8s，时码由编译/校验口径处理，见 timeline 实现）。
  - music: `{bpm, renderer:'original-synth'（默认）|'sampler'（可选，须 samplerApproved:true）, instruments:[...], chords, thin:[[t0,t1]], silences, hits, foley:[{t,type}]}`（数值与禁令见 `steps/04-定调与分镜.md`「声音设计」）；foley/events 类型走白名单，禁令内类型硬报错。
  - `blackFrames`/`flickerAllow`（可选）：`[{a,b,reason}]` 有意黑场/有意闪烁声明区间，`cn.py check` 逐帧纯黑与闪烁检测据此放行；格式非法 validate 硬报错。`voice.pause:{threshold,add}`（可选，旧规则兼容）：显式给出才走旧停顿规则，新片不用；默认句间停顿见 `steps/02-配音.md`「停顿与时码」（普通句补足 0.45–0.65s、beat 句 0.75–0.95s，`lines.json` 行可标 `pauseBefore:"beat"|"normal"`）；`cn.py voice` 应用后写 `voice.pauseApplied`（含 baseStarts 与每处 gaps，幂等）。
- `film.compiled.json`（编译产物勿手改）：validate 成功写出，schema 同 film.json，captions 已编译 t0/t1 带 `_compiled:{by,wordsSha256,captionCount}`；校验失败删陈旧产物。`main.js` 只读此文件，不存在报错不回退；`?film=` 仅调试。旧工程只读 film.json 时 cn.py 回写 t0/t1 不丢字幕。
- `audio/lines.json`：配音行 `[{id,voice,speed,text,asr?}]`（英文缺省音色/语速/语言见 `steps/02-配音.md`「音色与生成」）。
- `audio/vo/`：`<id>.wav`、`dur.json`、`words.json`（`{lineId:[[word,start,end],...]}`）、`voice-manifest.json`（自签哈希绑定，`cn.py voice` 写）。旧工程缺 manifest 先跑 `cn.py voice`（复用 wav 重跑 ASR）。
- `assets/`：预处理后的帧序列/图片；`raw/` 原始素材不进技能。params 内素材引用与顶层 asset 同查存在。
- `SEGMENTS.md`：第 3 步逐支登记扫描图、可用/禁用段、计划用途、裁切限制与所属场景组，文末按 `SCRIPT.md` 视觉规划表逐段对账主选/备选与缺口。`segments.json`：第 4 步精确选段清单 `{version:1,fps,size,segments:[{id,shot,source,in,dur,range?,forbidden?,crop?,out,speed?,upscaleLimit?,note?}]}`；`cn.py segments` 据此切 `frames/<id>/f_*.jpg` 并写 `out/segments-report.json`，validate 核清单与帧数/镜头一致。
- `custom.js`（可选）：`export function register(registerShot)` 注册定制镜头；选题 kind 只在此注册。未注册 kind 画可见报错面板，不静默黑帧。
- `index.html` + `main.js`：加载 film.compiled.json 与共享库，暴露 `window.DUR/render/READY/EV/TEXTS`（页面契约）。分段契约 `?t0=&t1=`。
- `build.sh`：一条命令构建（调用技能 tools/cn.py）；交付另含 `SCRIPT.md`、`TREATMENT.md`、`FACTS.md`、`CREDITS`、`SOURCES.md`、`SEGMENTS.md`、`segments.json`。

## 编译与 fail-closed 流程

```
film.json(clause) + audio/lines.json + audio/vo/words.json(+manifest 哈希)
  → cn.py validate：validateFilm + compileCaptions 编译 + 词级审计
    （锚词对应、口播覆盖率、停留与例外标记，口径见 `steps/04-定调与分镜.md`「校验与总览自检」）
    + 配音新鲜度 + 素材存在性
  → film.compiled.json → main.js 只读 → lib 引擎 render(t)
```

硬报错（退出码非零）：无 words/clause、voicePlaceholder、`--no-asr`、lib 缺失/失败、manifest 缺失/哈希不符、声音禁令、占比/连续/单镜/静态/切点网格/素材重复超限、credit/source 缺失、params 素材缺失、字体缺字、关键词 ≠1、fit 低于下限、地图/文件缺底图/bbox、check issues（阈值见 `steps/04-定调与分镜.md` 与 `steps/05-渲染.md`）。封面由 `cn.py cover`/`render` 产出：固定取首页数字滚动完成帧（`meta.cover.at` 指定时刻）原帧，不另叠标题（`meta.cover.overlayTitle=true` 仅旧工程显式兼容），走同一 validate 前置。

已知未闭环（不假装）：直调 `core/render/still.mjs`、工程 `mix.py`、`ffmpeg` 无校验钩子，须走 `cn.py`；低清全片响度门、中文片英文锚词检查跳过、旧工程须先跑 `cn.py voice` 写 manifest。

## 共享库 API（lib/）

- `lib/packs.mjs`（浏览器与 Node 共用）：风格包定义 `PACKS`、效果登记 `EFFECTS`、`resolvePack(meta,opts)`、`checkEffectCompat(shots,pack)`，规范见 `docs/PACKS.md`。
- `lib/effects.mjs`（浏览器与 Node 共用）：通用效果渲染（第一批+第二批）（`createEffectRenderers(env)`，皮肤读包参数）、参数校验 `validateEffectParams(shot)`、声音事件 `effectSoundEvents(shot)`；参数非法 fail-closed。
- `lib/caption-news.js`（浏览器 ES module）：导出 `PACKS`、`EFFECTS`、`resolvePack` 与兼容别名 `CAPTION_PARAMS`、`FLASH_PARAMS`、`LOOKS`、`VISUAL_PARAMS`（恒为默认包）、`TRANSITIONS`；`createEngine(canvas, film, opts)` 返回 `{render(t), texts(), events(), ready, preload, drawCover, components, helpers, duration, failedAssets, look, pack}`。film 须为编译产物（字幕带 t0/t1），clause-only 抛错。组件：captionCard/bug/sourceTag/credit/veil/ledger/num/bigNumber/hook/footage/photo/lineChart/barChart/ledgerCard/dataRows/split/grid/freeze/mapRoute/documentHighlight/titleCard/endCard/drawCover/lowerThird/backdrop/particleField/flowArrows/fieldLines/discImage/diagramLabel/annotate/rowBand/scanBand/chipLabel/glowDisc 及 effect* 效果组件。内置 kind 只留通用 particleField/dataRows/colorCard；选题 kind 在各工程 custom.js。
- `lib/timeline.mjs`（Node 纯逻辑）：导出 `validateFilm(film) -> {ok,errors[],warnings[],stats}`（含风格包解析与效果兼容校验，`stats.pack` 为当前包）、`compileCaptions(film, wordTimings)`（钳制与例外口径见 `steps/04-定调与分镜.md`「字幕参数」）、`captionTimingErrors(captions, wordTimings, opts)`（`opts.shots`/`opts.boundaries` 传切点审计钳制）、`SHOT_TYPES` 与兼容别名 `CAPTION_PARAMS`、`VALIDATION_LIMITS`。词时码接受元组与对象两种形状。
- 字幕参数由包 `caption.params` 供，数值以 `steps/04-定调与分镜.md`「字幕参数」为准。

## 工具 CLI（tools/cn.py）

子命令：`new <dir>`、`validate <project>`、`fonts <project>`、`voice <project>`（`--pause-threshold/--pause-add` 旧停顿规则兼容参数，显式传才生效）、`contact <project> <候选...>`（视频每件三帧、照片一帧拼图初筛，单张最多 36 格）、`scan <project> <视频...> [--start 秒 --end 秒] [--interval 秒|--frames N]`（按时长动态间隔时间扫描图，每张最多 24 帧、长视频拆多张）、`segments <project> [--only id...]`（按清单切帧序列）、`storyboard <project>`（先 validate+fonts）、`sample <project>`（流水线中以全长时长作低清全片，见 `steps/05-渲染.md`「工具清单与顺序」）、`render <project>`（含 srt+封面）、`cover <project>`、`srt <project>`、`check <project>`（成片检测口径见 `steps/05-渲染.md`「机器检测与异常复查」）、`flicker <project> [--file 素材]`（素材闪烁预检）、`all <project>`（fonts→voice→validate→storyboard→render→check，任一步失败非零退出）。
- 产物不覆盖已有成片：带版本后缀；失败非零退出并说明哪一步。
- 自检报告写 `<project>/out/check-report.json` 与 `.md`（含 frames_checked/black_frames/black_declared_count/flicker/luma_spikes 字段）；闪烁预检报告 `out/flicker-report.json`。
- 计时：所有子命令自动追加 `<project>/out/timing-log.jsonl`（命令/argv/起止/总耗时/状态/退出码/子步骤），接口与退出码不变。
- 渲染复用 core/render（video.mjs/still.mjs/readcheck.mjs/srt.py/mux.sh），路径以技能目录为 LIB。直调 still/mix/ffmpeg 无校验钩子，正式流程只走 cn.py。

## 用量统计

用量统计是平台适配项，不改变制作流程：开工记时刻与会话标识，定稿时汇总主 Agent 与子 Agent 的实际输入/输出 token（用量）和耗时；换会话时交接单带会话/Agent 标识与累计数。平台没有逐调用实际记录时明说无法统计，不用上下文大小或字符数估算冒充。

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
