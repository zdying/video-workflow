# daiying-caption-news 审计报告

## 修复后结论（A/B/C 三部分修复后追加，原审计内容保留在后）

审计三处结构性问题已基本闭环：①代码强制力改 fail-closed——`compileCaptions` 接生产全路径、clause-only、 无 words/placeholder/`--no-asr`/lib 缺失硬报错、声音禁令进 `validateFilm`、check 非零退出、审计迎合堵（锚词对应/覆盖率/自签哈希 manifest，防手误不防蓄意重算）；②视觉系统恢复原版账本 `ledger` 为默认（#151512+色义+暖调色+版式坐标），深蓝星尘降为具名预设 `look:'aurora-night'`，极光 kind 移出共享库、地图/文件 fail-closed；③原版细则落实进 `SKILL.md`（必读含 AGENTS/DEMO、Treatment 先于 demo、优先级条款逐条裁决、叙事语法/120BPM/转场集/版式表/拟音表/素材名单/地图与版权红线/交付文件名等），SPEC/CONTRACT/COMPONENTS/COPY-MANIFEST 同步改实话，许可证全文与 demo 缺文件补齐，visual 测试改对新实现。

证据：`node --test tests/timeline.test.mjs tests/visual.test.mjs` 40/40（timeline 28 + visual 12）；Python 测试 47/47（A 部分报告）。未渲染影片、未听音频，成片级验收仍待一支完整新片逐关口走完。

仍未修（如实，不假装闭环）：直调 `core/render/still.mjs`/工程 `mix.py`/`ffmpeg` 无校验钩子（须走 cn.py）；sample 响度门未强制；中文片英文锚词检查跳过；旧工程须先跑一次 `cn.py voice` 写 voice-manifest；高亮延后 0.30s 量无代应明文出处（工程取值待确认）；模板素材为占位图（换真实授权素材才可交付）。逐项状态见下表。

### 逐项修复状态

| 项 | 状态 | 证据 |
|---|---|---|
| S1 compileCaptions 未接生产 | ✅ 已修 | `tools/cn.py validate` 编译写 `film.compiled.json`，`template/main.js` 只读 compiled；clause-only 进引擎抛错（visual 测试） |
| S2 clause-only 无 words 静默丢字幕 | ✅ 已修 | 无 words/clause 硬报错；srt 条数与 captions 一致性校验（`cn.py srt`） |
| S3 词级审计条件触发 | ✅ 已修 | fail-closed：无 words/placeholder/`--no-asr`/lib 缺失在 validate/render/sample/all/storyboard/cover/srt 全硬报错 |
| S4 声音禁令不在 validate | ✅ 已修 | `lib/timeline.mjs validateFilm` 查 music/foley/events 白名单（whoosh/铃音/钟琴类报错） |
| S5 check 退出码恒 0 | ✅ 已修 | check issues 非零退出，all 任一步失败非零、不报「全部完成」；mux 超标同理 |
| S6 lib 缺失回退弱校验 | ✅ 已修 | lib 缺失/调用失败硬报错，不回退 |
| S7 审计可迎合 | ✅ 已修（中文 en 锚词除外） | 锚词文本对应、口播覆盖率、末条 t1 上限、voice-manifest 哈希绑定 words/wav/lines；⚠️ 中文片英文锚词检查跳过，未修 |
| S8 封面无交付路径 | ✅ 已修 | `cn.py cover` 产 `out/poster.jpg`，render 一并产出，走 validate 前置 |
| S9 直调渲染层零校验 | ⚠️ 部分 | storyboard 先 validate+fonts、render 前置字体/配音检查、video.mjs 钩子；❌ 直调 still/mix/ffmpeg 仍无钩子，未修，正式流程只走 cn.py |
| 2.1 深蓝覆盖账本/色义/冷调/程序化地图纸面/选题 kind/定格 chip/采样全量/模板错误模式/去阴影 | ✅ 已修 | 默认 ledger（#151512+色义+暖调色+坐标），aurora-night 预设；地图/文件 fail-closed 抛错；极光 kind 移 `examples/rebuild-aurora/custom.js`；freeze chip 默认开；采样按需；模板 clause-only/120BPM/采样配乐；阴影恢复原版 20px 单层（依据见 COMPONENTS）。visual 12/12 锁定 |
| 2.2 规则弱化（实拍占比/示意图含 custom/静态 3s/单镜/空档/重复素材/credit/params 素材/字体 cmap/停留 1.8s/关键词恰一/切点网格/电平数值等） | ✅ 已修（sample 响度门除外） | 硬校验清单见 `docs/SPEC.md` 七；电平数值 RMS 高 8–10dB、duck 约 45% 写 SKILL 并裁决原版不一致；⚠️ sample 响度门未强制，未修 |
| 2.3 靠 reference 引用、文档缺席 | ✅ 已修 | SKILL 必读含 `reference/AGENTS.md`+`DEMO.md`（Treatment 先于 demo）、优先级条款逐条、叙事语法/网格/转场/版式/拟音/名单/地图版权红线/FACTS/交付文件名/责任告知/无署名 grep/适用范围登记表/fps30/中文联网/方向逻辑全落实 |
| 复制完整性 | ✅ 已修 | COPY-MANIFEST 据实：tts.py 逻辑变更+副作用、33+21、commit 439b98af…、reference/README 自著登记、LICENSES 13 份+REUSE.toml 补齐、demo 缺 5 文件补齐、build.sh 路径适配+只读注明、setup.sh 重写差异、core 未复制 26 文件悬空清单（审计记 27，实数 26）、.gitignore 体积说明、requirements-dev 缺失处理、删 three（grep 无引用，package-lock 已重生成无 three） |
| 轻微（SPEC/CONTRACT 未同步、COMPONENTS 自相矛盾、tests/README 已知问题、旧路径、适用范围表） | ✅ 已修 | SPEC/CONTRACT clause 必填+compiled+fail-closed 同步；COMPONENTS 改实话；tests/README 已知问题更新；sampler.py:441/INSTRUMENTS/requirements 旧路径补改；适用范围登记表进 SKILL |
| 其他未修 | ❌ 如实 | 旧工程须跑 `cn.py voice` 写 manifest；高亮延后 0.30 量依据为既有实现、待代应确认；模板素材占位；示例 regression-film 仍旧格式（placeholder/无真实地图）未迁移 |

---

## 独立复审（未参与修复者实测，2026-12-21）

方法：以模板构造合法基线工程（伪造 wav/words/manifest 仅为探针），逐项变异跑 `cn.py validate/srt/cover/storyboard/check`；测试全套复跑。未改代码、未渲染。

**结论：修复状态表基本属实，严重项 S1–S8 均被硬拦截；但「模板合法」不成立，另有两条迎合路径仍通。**

| 探针 | 结果 |
|---|---|
| 手写 t0/t1 与 clause 并存且不一致 | ✅ exit 1（偏差 >0.15s 报错） |
| 无 clause 只有手写 t0/t1 | ✅ exit 1 |
| 删 words.json（validate/srt/cover/storyboard） | ✅ 全部 exit 1 |
| voicePlaceholder=true | ✅ exit 1 |
| whoosh 进 params.events / music.foley、glockenspiel 乐器 | ✅ 全部 exit 1 |
| 实拍占比 0% | ✅ exit 1（下限 50% 硬校验） |
| 手改 words.json | ✅ exit 1（manifest 哈希不符） |
| 锚错词 / 删一条字幕（覆盖率） | ✅ exit 1 |
| check 黑帧+静默 mp4 | ✅ exit 1 |
| lib 缺失（CN_SKILL 指向空目录） | ✅ exit 1，不回退 |
| textOnly 字幕 t1 拉到 9s | ✅ exit 1（与下一条重叠） |
| **模板原样 + 合法配音产物** | ❌ **exit 1**：模板 S01 `params.en` 与首条字幕 C01 同屏重叠，过不了自家校验——模板不是合法示范，删 params.en 后基线才通过（0 errors/3 warnings）。修复表「模板 clause-only/120BPM/采样配乐」未提此项 |
| **改 words + 重算 manifest 哈希** | ⚠️ exit 0：manifest 是作者可重算的自签哈希，无密钥绑定；蓄意伪造 words 并重签即可让字幕按假时码编译。防手误有效，防蓄意无效——「手改绕不过」表述过强 |
| **voice.starts 整体平移 +0.4s** | ⚠️ exit 0：starts 是混音与字幕编译的共同来源（template mix.py 同读 starts），平移后音画仍一致，属设计内；但 starts 与实际混音若在工程 mix.py 里另写死则查不出 |
| noCaptionLines 标记整行无字幕 | ⚠️ exit 0：显式标记的设计出口，靠人工审查标记合理性 |

其他核实：视觉默认 `ledger`（#151512+色义）属实，`aurora-night` 须显式选用；极光 kind 已不在共享库（仅注释提及）；优先级条款在 SKILL.md:15 齐全（8 项冲突逐条裁决）；LICENSES 13 份在位；package.json 已删 three 但 package-lock 仍含（与修复表自述一致）。
测试复跑：node 40/40、python unittest 47/47 全绿——但模板重叠缺陷不在测试覆盖内（无「模板+配音产物 validate 通过」用例），测试全绿仍不能代替验收。
示例 rebuild-aurora 当前 validate exit 1（words 行集合 P1–P5 与 lines P1/P2 不一致，旧工程未迁移），与「旧工程须跑 cn.py voice」自述一致，但样片工程目前不可校验、不可渲染。
未修项可接受性：直调 still/mix/ffmpeg 无钩子——正式流程只走 cn.py 时可接受，须靠流程纪律；sample 响度门未强制——样片非交付物，可接受；中文 en 锚词跳过——中文片 en 为译文，逻辑成立，可接受；manifest 自签——防手误目的达成，表述应改实话；模板 params.en 重叠——**不可接受**，模板是新片起点，须修并补模板合法性测试。

### 复审问题修复（2026-12-21）

1. 模板 S01 `params.en` 已删（英文只由字幕 C01 承担）；新增测试「模板+合法配音产物 validate 通过」（tests/test_tools.py），模板配上 wav/words/manifest 与占位帧后 validate exit 0。
2. manifest 表述改实话：自签哈希防手误/陈旧、不防蓄意伪造重算（SPEC/CONTRACT/README/AUDIT 同步）；`voice.starts` 整体平移属设计内、工程 mix.py 另写死起点查不出，`noCaptionLines` 出口靠人工审查——均已在 SPEC 明示。
3. rebuild-aurora 已迁移：`cn.py voice` 复用原 P1/P2 wav（哈希不变）重跑 ASR 写 manifest；镜头表按硬规则迁移（0.5s 网格、实拍插入、定格 29–32s），字幕 12 条 clause 编译，`validate` exit 0（0 errors/9 warnings）；对照表 `examples/rebuild-aurora/out/caption-timing-table.md`，末条 C10 开口 28.80s、字幕 28.60s（提前 0.2s）。迁移中修两处工具缺陷：ASR 首词负时码（-0.6）钳制、clips 截断行 words 超出截断时长误报；连续口播封顶停留记例外。未渲染，画面逐秒对照关系已变，渲染前须重做对比。
4. `package-lock.json` 已用 npm 重生成，three 已去除（grep 0 处）。

---

## 结论先行

**新技能不是严格按照原技能来的。** 复制件本身基本完好（61 个源文件复制件中 54 个与原版哈希完全一致），代应定版参数与审核关口在文档层落实较好；但三处结构性问题使「严格按原版品质与流程」不成立：

1. **代码强制力是 fail-open（失败放行）**：刚写入的 clause 锚点、强制审计、fit 下限 0.82 只在「有词级时码 + 走 cn.py validate/render/sample/all」这一条窄路径上成立；无词级时码、占位配音、`--no-asr`、直接调渲染层、lib 缺失回退等廉价绕过路径，能让无字幕、错位字幕、whoosh、黑帧/响度不合格的成片以退出码 0「全部完成」。这正是极光样片末尾字幕提前约 0.8 秒能一路交付的根因，修复尚未闭环。
2. **视觉系统被极光片质感擅自覆盖**：共享库默认深蓝星尘、冷调调色、程序化地形、程序化纸面，与原版账本黑 `#151512`、暖调、Natural Earth 真实地图、真实文件证据不是一套；`docs/COMPONENTS.md:3` 声称「版式、配色、调色与动效语法按 STYLE.md」，与同文件 :43-48 正文自相矛盾。极光选题专属 kind（solarWind/magnetosphere 等）沉淀进通用库，与「定制镜头只写选题逻辑」矛盾。
3. **原版细则靠引用撑着且无优先级条款**：叙事语法、120 BPM 切点网格、版式参数表、拟音表、素材白/黑名单、地图红线等只存在于 `reference/` 原文，新技能文档未复述；`SKILL.md:18` 必读清单不含 AGENTS.md 与 DEMO.md；reference 原版数值（字幕入场 0.12/0.13s、whoosh/铃音、两次真静默、字幕时钟）与代应定版正面冲突时，没有一条优先级条款裁决。

审计范围：原版 `~/lemo-opuscar/`（AGENTS/DIRECTOR/TECHNIQUE/STYLE/DEMO/demo 源码/core）、原技能 `lemo-opuscar/SKILL.md`、代应工作流 `daiying-video-workflow/SKILL.md`；被审新技能全部目录。方法：逐文件 SHA-256 diff、规则逐条对照、代码探针（内存校验 + 实跑 validate，未渲染）。未改技能代码。

---

## 一、严重问题（会产出错误成片）

| # | 问题 | 证据 | 影响 | 修复建议 |
|---|---|---|---|---|
| S1 | `compileCaptions` 生产路径从未被调用；t0/t1 仍须手写，clause 只是事后审计锚点 | `lib/timeline.mjs:187` 定义；全仓调用方只有 `tests/timeline.test.mjs`；cn.py/main.js/lib 渲染端均不编译 | 「时间由词级时码编译」未实现；手写值只要与词时码 ±0.15s 内一致即放行，写错锚点/覆盖不全查不出 | cn.py 或 main.js 真接 compileCaptions 生成 t0/t1，或 validate 对 clause-only 硬报错，二选一闭环 |
| S2 | clause-only 字幕 + 无 words.json → 字幕被引擎与 srt 静默丢弃，退出码 0 | `lib/caption-news.js:153` 过滤无 t0/t1 字幕；`tools/cn.py:404-412` srt 只取含 t0 者；`lib/timeline.mjs:319` 只要求 t0/t1 与 clause 有其一 | 渲染出无字幕成片 + 空 srt 可交付 | 同 S1；srt 条数与 captions 条数一致性校验 |
| S3 | 词级审计条件触发，缺失只警告不报错 | `tools/cn.py:200-223`：`words_path and lib.exists() and captions` 任一不满足只加警告；实跑 `validate template` 通过并警告「字幕时码未经审计」 | 删/改名 words.json、从未跑 voice、`--no-asr`（cn.py:666）、`meta.voicePlaceholder=true`（cn.py:647，模板注释还教人用）全绕过审计 | render/sample/all 无 words 或无 clause 时硬报错（fail-closed），或显式 `--allow-unaudited` 开关并留痕 |
| S4 | 声音禁令不在 validate 主路径 | `validateFilm` 完全不查 music；探针：whoosh foley + glockenspiel 乐器 → `ok=true`。硬报错只在不可达的内置回退（cn.py:157-163）与混音时 mix.py（只查 foley）；`params.events` 可任意塞 whoosh（caption-news.js:2260-2261） | 代应明确禁止的 whoosh/铃音可进成片，渲染完混音才爆或不爆 | music 规则移入 validateFilm；events 类型白名单 |
| S5 | check 只记 issues、退出码恒 0，all 忽略结果报「全部完成」 | `tools/cn.py:572-637,642-655`；mux 超标只警告 exit 0，静默音频跳过 loudnorm 仍出片 | 黑帧、长静默、响度偏离、真峰值超限不阻断交付 | check issues 使 check/all 非零退出；mux 超标同理 |
| S6 | lib 缺失/调用失败回退更弱的内置校验 | `tools/cn.py:87,188-196`：镜头 >6s 只警告（探针 20s 单镜 ok）、clause 字幕整条跳过、无实拍占比/宽度/关键词检查；警告文案还误报「未找到词级时码」 | 删 lib 即降级为近乎无校验 | lib 缺失硬报错，不回退 |
| S7 | 审计可被迎合：只核 film.json 与 words.json 两个作者可控文件一致性 | `voice.starts` 偏移（cn.py:205）、手改 words.json、clause 锚错词（不查词文本与字幕语义对应）、只锚部分口播（探针：其余口播无字幕返回 []）、末条 t1 任意延长（timeline.mjs:255）全放行；陈旧 `audio/words.json` 优先于新 ASR 的 `audio/vo/words.json`（cn.py:200 vs :358-360） | 审计通过 ≠ 字幕真对齐 | words 与 wav 新鲜度绑定；口播词覆盖率与词文本对应检查；末条 t1 上限 |
| S8 | 封面无交付路径 | lib 有 `drawCover`（caption-news.js:2069），cn.py 从不调用、main.js 不暴露、rebuild out/ 无封面 | 交付清单含封面但工具产不出 | 封面接进 render/all 或明确不做 |
| S9 | 直接调渲染层零校验；storyboard 不校验；render 不查 fonts/voice/storyboard/check | 路径矩阵见第三节；`cn.py:535` storyboard 无 validate；core/render/video.mjs、mix.py、ffmpeg 均可直调 | 任何一步被跳过无拦截 | render 前置条件检查（字体/配音/分镜产物存在且新鲜） |

## 二、中等问题（规则弱化 / 擅自改变）

### 2.1 擅自改变（原版与代应工作流均无据）

| 问题 | 证据 |
|---|---|
| 深蓝星尘视觉系统覆盖账本暖调：背景 `#0A1226→#0B1020→#04060E`+200 星尘、半透明条带、彩色竖条；账本 `#151512`、54px 规则线、红双边距丢失 | COMPONENTS.md:43-44 vs 原版 STYLE:50；COMPONENTS.md:3 声称按 STYLE.md 自相矛盾 |
| 色义丢失：红 `#FF4A3D`=损失、灰标签色义无；颜色改「按强调色轮换」 | COMPONENTS.md:44；CONTRACT 只剩 honey/ivory/ink 三色 |
| 调色暖→冷：原版 `contrast(1.07) saturate(0.92) brightness(0.98)`+6% 暖 soft-light，改深蓝青叠层，未标注代应定版 | COMPONENTS.md:48 vs STYLE:63 |
| 程序化地形替代真实地图：无底图时造陆地团块/等高线，与原版 Natural Earth+Albers+五阶单色相反；有底图时投影/色阶规则无 | COMPONENTS.md:46 vs STYLE:54 |
| 程序化纸面替代真实文件证据：素材缺失自动转程序化假文件，与「证据上屏」相悖；原版要求 PDF 220dpi、bbox 高亮坐标 | COMPONENTS.md:47 vs STYLE:10,55 |
| 极光选题 kind 进共享库：solarWind/magnetosphere/reconnection/burst/spiralDescent/auroralOval/altitudeRuler/excitedAtoms | COMPONENTS.md:18,28-38；与 SPEC:8 提取清单、COMPONENTS:3「定制只写选题逻辑」矛盾 |
| 定格时间码 chip 默认关（原版默认开）；角标三段式变体；照片推镜 1.03→1.11 默认值；hook 英文行互斥规则；inOffset 入场提前机制 | COMPONENTS.md:50,51,48,55,68 |
| 采样包全量下载 5 库约 1.4GB，与原版按需取乐器包相反 | scripts/setup.sh:61-64；README:63 |
| 模板示范错误模式：手写 t0/t1 无 clause、112 BPM（原版 120）、合成配乐为默认渲染器、voicePlaceholder 注释 | template/film.json、template/audio/mix.py |
| 字幕去阴影：代应工作流只说「无重影」，去阴影本身无明确出处（原版 20px 软阴影） | SKILL.md:44；工作流:54 |

### 2.2 规则弱化（只写文档没代码强制 / 只警告）

| 规则 | 现状 | 证据 |
|---|---|---|
| 动态实拍占比 ≥一半（代应） | 下限写 0.4 且只警告；rebuild 实测 20% 通过；custom 实拍底不计入 | timeline.mjs:59,445-446 |
| 示意图/数据卡连续 ≤约 12s | 只警告；且 DIAGRAM_TYPES 不含 custom——示意图主要载体恰是 custom，探针 20s 纯 custom 连警告都没有 | timeline.mjs:60,65,433 |
| 静态短停 ≤3s | 文档只说「短停」，3s 阈值丢失；无静态画面检测 | SKILL/SPEC vs 工作流:48 |
| 单镜头 ≤约 6s | >6s 硬报错但 title/end 只警告、>4.5s 只警告；拆 a/b 子镜+params.origin 连续动画可绕过意图（rebuild 太阳风 8.2s、磁层 6.7s 即如此）；恰好 6.0s 放行 | timeline.mjs:281-288；rebuild custom.js:3-4 |
| 镜头空档/首末无画面 | 只警告（黑帧来源） | timeline.mjs:434-439 |
| 素材重复使用 ≤3 处不同时间段 | 无检查 | 全仓无 duplicate 逻辑 |
| credit/source 上屏、许可证 | 只警告；custom 镜头素材不在检查类型内；不查 SOURCES/CREDITS 存在与内容 | timeline.mjs:67-68,305-310；rebuild S04 缺 credit 仅警告 |
| asset 存在 | 只查顶层 shot.asset；params 内 sunAsset/earthAsset/bgAsset/pattern 帧不查，缺图渲染占位图，failedAssets 无人检查 | cn.py:224-228 |
| 字体子集缺字 0 | render/sample/storyboard 不查字体，缺失回退系统字体照常渲染；无 cmap 校验；已有子集只查大小>0+字符集超集，损坏 woff2 也过；charset 不扫 lib 硬编码文案 | cn.py:258-310 |
| 字幕最短停留 1.8s / 理想朗读+0.6s | 有 clause 完全豁免（探针 0.5s 通过；rebuild C01 停留 0.9s）；+0.6s 文档丢失；阅读速度 lib 无检查 | timeline.mjs:325-326；SPEC:37 |
| 关键词每条一个 | >1 硬报错，0 个放行；语块数 2–3 只警告；en 缺失只警告 | timeline.mjs:331,334-345 |
| 配音语速 1.1–1.17 | 只警告且仅 cmd_voice 查；已有 wav 复用无从核对 | cn.py:323-328 |
| 配音/音乐电平数值（RMS 高约 8–10dB、duck 约 45%） | 文档只说「压低不断」，数值全丢；原版两处数值不一致未裁决 | SKILL:61/SPEC:51 vs STYLE:72-73、TECHNIQUE:104 |
| 分段缓存指纹 | 不含帧序列实际帧、params 素材、fonts、timeline.mjs；换帧/换字体仍命中旧画面 | cn.py:372-392 |
| check 选片 | 取 out/ mtime 最新 film*.mp4，可能检错版本；不核时长与 meta.dur | cn.py:576-583 |

### 2.3 靠 reference 引用、被审文档缺席的整块规则

叙事语法（静音优先/字幕即镜头/证据上屏、第 4 帧钩子时点、一次转折、事实顺序、原生招式 9 个中暗度比例/地图 mask/推镜画圈无组件）、120 BPM 半拍网格与镜头时长带（实拍 1.5–3s、数据卡 3–4.5s）、转场固定集、版式参数表（角标/来源标签/署名/下三分之一坐标、渐变参数）、拟音全表、素材白/黑名单（Commons 只用 CC0/公有/CC BY，不用 CC BY-SA 等）、人物与生成图规则、地图红线（中国入画完整性等，仅「默认无国界」一句）、版权红线、台标裁切/隐私打码、FACTS.md 要求、交付文件名与 srt 命名、责任告知、无署名 grep 检查。因 SKILL.md:18 强制读 reference 且 reference 与原版逐字相同，执行时有据；但 AGENTS.md/DEMO.md 不在必读清单（Treatment 先于 demo 的顺序规则随之丢失），且无优先级条款裁决四处正面冲突：字幕入场数值、whoosh/铃音、两次真静默 vs 禁只剩环境声、字幕时钟 vs 分句对齐。

## 三、代码强制力路径矩阵

| 入口 | validateFilm | 词级审计 | fonts | voice/ASR | storyboard | check |
|---|---|---|---|---|---|---|
| validate | ✓ | 条件 | – | – | – | – |
| sample/render（cn.py:438） | ✓ | 条件 | ✗ | ✗ | ✗ | ✗ |
| all（cn.py:642） | ✓（render 内再验） | 条件 | ✓ | ✓（voicePlaceholder 可跳） | ✓ | ✓ 但结果被忽略 |
| storyboard（cn.py:535） | ✗ | ✗ | ✗ | ✗ | 本身 | – |
| 直接调 core/render、mix.py、ffmpeg | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

`all` 是目前唯一较完整路径（voice 生成 words 后靠 render 内二次 validate 审计）；其余入口均有缺口。fit 下限 0.82 校验按估算宽（全角 88px、半角 0.55em）硬报错，渲染按 measureText 实测但无下限钳制（caption-news.js:583），估算与实测不一致时可渲染出小于约 72px 而无人报错。

测试覆盖缺口：声音禁令测的是不可达的内置回退路径（test_voice_fonts.py:28-45）；无审计接线集成测试，test_tools.py:91-96 的「合法工程」恰是无 clause 无 words 且断言退出码 0，把绕过路径锁成预期；无 check 退出码、实拍占比、示意图连续、credit、素材重复、字体 cmap、封面、srt 一致性、缓存指纹、太阳风方向断言。测试全绿与上述严重问题并存——不能用测试通过代替审计结论。

## 四、复制完整性

- 54 个文件与原版哈希完全一致（reference 33 + core 21），无复制损坏；core 字幕新闻链路（render 11/11、tts 5/5、audio 4/4、lib.js）无缺件；下载机制（校验和、断点续传）完整。
- 被改动 7 个：fetch.sh、sampler.py、pluck.py、asr_check.py、tts_zh.py、page.mjs 为路径/提示修正（sampler.py:441 一处漏改）；**tts.py 改了逻辑**——默认音色 af_bella→bm_george、语速 0.92→1.12、语言推导（L20-24,63-69），副作用：显式 lang=en-us 不写 voice 时英式音色按 en-us 合成。setup.sh 整体重写，丢失克隆/更新、demo 子命令、并发锁、损坏 venv 自修复、Node 依赖变更检测。
- COPY-MANIFEST.md 三处实质性不实：① L35「仅修正路径与提示文字，逻辑未改」与 tts.py 实际变更矛盾，且 reference/CORE-README.md:52 仍写原版默认值；② L4/L44「保留许可证」不完整——只复制索引 LICENSE，全文 LICENSES/ 13 份与 REUSE.toml 未复制，包内拿不到任何许可证全文；③ L12 demo 源码未披露缺失 5 个文件（assets/states.json、audio/cues.json、audio/vo/dur.json、words.json、stills/styleframe.jpg），且 reference/demo/build.sh:7,16-17 路径未适配新位置，照现样跑不起来，是只读对照源码而非可运行回归基准。
- 其他：requirements-dev.txt 缺失但多处仍引用（sampler.py:339 等）；文件数分项写错（34+20 实为 33+21，总数巧合正确）；未记录原版 commit（审计时 HEAD 439b98af）；reference/README.md 自著未登记；package.json 仍依赖 three（无引用）；技能目录当前实际占 1.7G（模型+采样在盘），「大文件不进技能包」只靠 .gitignore 兜底，直接拷贝文件夹会带走。
- core 缺失 27 个非字幕新闻文件（polyhaven 模型、core/fonts、gen_image.py、crt/three 后期），但复制过来的文档仍引用它们，形成悬空指令。

## 五、规则逐条对照（摘要）

状态：✅ 严格一致/明文落实｜🔀 代应定版差异（有据）｜⚠️ 弱化｜❌ 缺失｜🚩 擅自改变｜📎 仅靠 reference 引用。

| 规则组 | 状态 | 说明 |
|---|---|---|
| 字幕入场四参数（错峰 0.22/入场 0.38/缩放 1.12→1+渐入/黄块 0.30 实测留距/900 统一/英文淡入 0.40） | 🔀✅ | SKILL:44、SPEC:33-35、COMPONENTS:53、CONTRACT:27 全一致；高亮「起始延后」量与过冲缓动参数丢失⚠️ |
| 分句对齐（clause 一条一条、提前 0.2/句后 0.4、禁合并） | ✅ 文档 / ❌ 代码闭环 | SKILL:52 强化为锚点审计（容差 ±0.15 为新增工程参数）；代码见 S1-S3 |
| 长句缩小不硬拆（fit 下限 0.82） | 🔀⚠️ | SKILL:53、COMPONENTS:70 明文，与原版「换行就拆」相反；代应工作流全文无此条，出处不在被审规则文档；SPEC:36「阅读不足靠拆分句」未调和优先顺序；渲染无下限钳制 |
| 声音禁令（禁 whoosh/铃音/只剩环境声、收薄不断乐、滚轮声保留） | ✅ 文档 / ❌ 代码 | SKILL:61、SPEC:51-52 明文且扩到乐器级；validate 主路径无检查（S4）；滚轮/对焦快门具体例子未复述 |
| 审核关口链、逐题确认、配音单独成步、一张大图分镜、最小改动、逐秒验收、不给放弃选项 | ✅ | SKILL:23-65、SPEC:41-46 基本全落实；分镜阶段验收标准、带声完整过一遍、标杆对照、一轮修正复查丢失⚠️ |
| 配音工具链（Kokoro/edge-tts、整段连贯、ASR 核对、默认 George 1.12） | ✅🔀 | SKILL:51、SPEC:50；音色固定覆盖原版按片选角，有代应依据 |
| 响度 −14 LUFS / 真峰 ≤−1 dBTP | ✅ 文档 / ⚠️ 代码 | SKILL:65、SPEC:53；check/mux 不阻断（S5） |
| render(t) 契约、确定性、单时间轴 | ✅⚠️ | CONTRACT:21、COMPONENTS:10-15；cue 检查无；fps 30 只在 CONTRACT:15，SKILL/SPEC/README 不提 |
| 叙事语法、镜头时长带、转场集、版式参数、拟音表、素材名单、地图红线 | 📎⚠️ | 见 2.3；原生招式缺 2–3 招 |
| 视觉系统、地图、文件、调色、选题 kind | 🚩 | 见 2.1 |
| 叙事方向逻辑（太阳风水平向右类） | ❌ | 六文档无方向核对规则，代应工作流亦无此条；当前 rebuild 代码方向正确（见第六节）但无规则与测试锁定 |
| 交付清单（成片/封面/srt/TREATMENT/CREDITS/源码） | ⚠️ | SKILL:65 只列四项；文件名、srt 命名、责任告知、grep 检查丢失；封面无产出路径（S8） |
| 安装分层 | ⚠️🚩 | 全量下载采样包；中文配音联网提示无 |

## 六、示例工程 rebuild-aurora 真实状态

- **真由新技能驱动**：main.js/index.html/build.sh 与 template md5 一致，经 lib/caption-news.js 加载共享库，非原工程单文件拷贝；custom.js 75 行只拼装 lib components，参数为移植微调（太阳 x=282、地球 x=1500/R132 等），非代码复用。
- 素材与配音软链复用原工程：assets/、frames/（340 软链）、audio/vo/P1.wav/P2.wav、words.json、dur.json 全部指向 ~/workspace/aurora-formation/，移出技能目录即断链；README/SOURCES 有登记（CC BY 3.0、NASA 公有领域）。
- film.json 当前状态：10 条字幕全部带 clause 锚点 + 手写 t0/t1（C01 4.9–5.8 … C10 28.52–32.0），实跑 validate 通过（0 errors / 6 warnings：四镜 >4.5s、S04 缺 credit、实拍占比 20%）。**但 film.json 修改时间晚于 out/film-v5.mp4，当前 clause 版字幕尚未渲染，v5 不是它的产物**；原片 CAPS、v5 srt、当前 film.json 三套时码互不相同；rebuild-aurora-full/PLAN.md 记录的也是旧时码。全片渲染已按代应要求停止，rebuild-aurora-full 只有 PLAN.md 无工程。
- 太阳风方向当前代码正确：太阳左（x=282）、地球右（x=1500）、particleSlope=0 水平流（caption-news.js:86,1017-1045）、箭头向右（:1066-1078）、磁层绕障偏转。仅代码核对，未渲染验证；无方向规则与测试锁定，下次仍可写错。

## 七、轻微问题（文档不一致）

- SPEC:36-37 未同步长句缩小与 clause 强制审计，仍写「阅读不足靠拆分句」「约 14 字内、≥1.8s」；CONTRACT 字幕格式仍写 t0/t1 或 clause 二选一，未把 clause 写成必填。
- COMPONENTS:3「按 STYLE.md」与正文深蓝系统矛盾（见 2.1，定性为中等，此处只记文档自相矛盾）。
- tests/README.md 已知问题仍写「timeline 不能直吃元组 words」，与实现不符。
- COPY-MANIFEST 文件数分项、体积口径、未记录 commit、reference/README.md 未登记（见第四节）。
- 多处旧路径漏改：sampler.py:441、INSTRUMENTS.md:7,347、requirements 注释、CORE-README 相对链接全失效。
- 适用范围登记表制度（代应工作流:28,111-120）未移植；SKILL:44 只标「仅字幕新闻」。

## 八、修复优先级建议（供拍板，未动手）

1. **高**：审计 fail-closed（S3）+ compileCaptions 真接线或 clause-only 硬报错（S1/S2）+ music 规则进 validateFilm（S4）+ check/mux 非零退出（S5）+ lib 缺失硬报错（S6）。
2. **高**：视觉系统定性拍板——深蓝星尘是代应定版还是擅自改变；若定版，写入文档并标注与原版差异，COMPONENTS:3 改实话；程序化地图/纸面与「证据上屏」的关系拍板。
3. **中**：优先级条款（代应定版 > reference 原版）+ AGENTS/DEMO 进必读清单；示意图统计纳入 custom、实拍占比/credit 按规则定级、asset 全查、字体 cmap 校验、审计覆盖率与新鲜度、封面接线、storyboard 先 validate、缓存指纹补全。
4. **中**：COPY-MANIFEST 更正（tts.py 逻辑变更、许可证全文补齐、demo 缺失披露与路径适配或明确只读）；模板改 clause 示范、120 BPM、采样配乐默认。
5. **测试**：补审计接线、声音禁令生产路径、check 退出码、方向断言等集成测试；改 test_tools 合法工程用例不再锁死绕过路径。

未查项：未渲染、未听音频、未看画面；太阳风方向与字幕对齐为代码/数据核对，非成片验收。
