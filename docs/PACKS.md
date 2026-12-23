# 风格包与效果登记规范

风格包定整支片的整体语法；效果库供每个镜头选。效果只实现动作与结构，
皮肤（配色、字体、版式、调色、转场、声音）读当前包参数，不写死。
单一来源：`lib/packs.mjs`（包定义、效果登记、兼容校验），浏览器引擎与
Node 校验共用同一份。

## 风格包

包字段：

| 字段 | 内容 |
|---|---|
| `id` / `nameZh` / `nameEn` | 包标识与名称 |
| `inherits` | 继承语法与原生效果的母包 id 数组（变体包用） |
| `tokens` | 设计参数：背景、辉光、面板、强调色、粒子、纸面、芯片、推镜等视觉参数 |
| `caption` | `{form, params}`：字幕形态与字幕参数（入场、高亮、时钟、版式坐标、色义） |
| `grade` | `{filter, flash:{alphaMax}}`：全片统一调色滤镜与白闪强度上限 |
| `transitions` | 转场集：集外转场校验与渲染均报错 |
| `sound` | `{allowedEvents, engineEvents, bannedTokens, music:{bpm,renderer,samplerRequiresApproval}}`：拟音白名单、引擎事件白名单、禁用声音、配乐口径 |
| `validation` | `{guestLimit, limits}`：客串限额与校验阈值（单镜、静态、停留、占比、网格等） |

现有包：

- `caption-news`（字幕新闻，默认包）：账本 tokens（`ledger`）、语块字幕卡形态。
- `aurora-night`（深蓝星尘，变体包）：继承 `caption-news` 全部语法，
  只换 tokens；须显式选用，不作默认。
- `satellite-briefing`（卫星简报，独立包）：真实卫星/航拍影像为地面，
  分析层灰度（保留约五分之一色度）、发丝线测量标注、单暖强调色、
  主张层第二色；转场集 hardCut/scanSwap（软扫描前锋换图）/whipPan
  （甩镜）/punchIn/mask；校验阈值按测量镜头放宽（单镜 ≤10s；动态实拍占比不设下限，
  因卫星影像是静态板；示意连续上限与默认包一致）。画面语法与字幕新闻不同，故独立成包，不继承。

所有风格包共用同一套大字幕（中文大字+英文小字、语块
错峰入场、关键词高亮，字号版式与字幕校验规则一致），只有皮肤色
读包参数（如卫星包高亮为琥珀）。风格包差异只在画面语法（tokens、
调色、转场、声音、镜头校验阈值），不另设字幕形态。

选包：工程 `meta.pack` 写包 id。不写 `pack` 时按旧 `meta.look` 兼容映射
（`ledger`→`caption-news`、`aurora-night`→`aurora-night`、`satellite-briefing`→`satellite-briefing`）；都不写用默认包。
`pack` 与 `look` 同时写且不一致、未知包、未知 look，一律报错，不回退默认。
引擎 `opts.pack`/`opts.look` 同口径覆盖 meta。`engine.pack` 为当前包 id，
`engine.look` 为当前包 tokens 名（兼容旧读法）。

新包接入：只在 `lib/packs.mjs` 登记包定义；转场集、声音体系、
校验阈值与现有包不同时逐项写全，不靠代码里散落的默认值。包参数改动
须同步自动测试并用示例工程抽帧复查。

## 效果登记

效果条目字段：`id`（效果编号，无编号的既有组件用 slug）、`nameZh`、
`nameEn`、`compat`（`universal` 通用 / `native` 原生 / `guest` 客串）、
`status`（`implemented` 已实现 / `partial` 部分实现）、`pack`（原生效果的
所属包）、`shotTypes`（映射的现有镜头类型）、`components`（映射的共享
组件）、`params`（参数口径）、`requires`（素材/数据前提）、`sound`
（声音事件）、`validation`（校验口径）。

登记表只登记已有实现。未登记效果不得在工程中引用；新效果先实现、
登记，再在分镜中选用。效果实现读包参数供皮肤：同一效果换包只换
tokens/字幕/调色/转场/声音参数，不改动作代码。

镜头引用：`params.effect="编号"`，参数仍写在该镜 `params` 内。
通用效果镜头用 `type:"effect"` 加 `params.effect`（第一批
C02/C05/C08/C09/D02/D04/D07/D08/F05/F10/G02/G03/H04/I09，第二批
A05/L02/C06/C07/C10/D06/E05/F04/H05/K04/K09/D03/G04/B06/I02，
其中 D03/G04/B06 为客串）；A02 用 `type:"title"`、C04 用
`type:"barChart"` 在原镜头类型上增强，J03 用入场镜
`params.transition="bandWipe"` 双镜合成。K04 声明的静默窗口须同步
写 `music.silences` 绝对段（校验对账，混音层硬停配乐）；K09 的
拟音 cue 逐个声明落点与类型，类型走包拟音白名单。
效果参数校验（缺失/非法 fail-closed，指出哪一镜与原因）在
`lib/effects.mjs` 的 `validateEffectParams`，进 `validateFilm` 主路径；
声音事件由同文件 `effectSoundEvents` 展开，类型均在包白名单内
（逐位锁定用 tick，不用铃音）。现有镜头类型与效果的映射见登记表
`shotTypes`；不写 `params.effect` 的工程按原镜头类型照常校验与渲染，
不受兼容校验影响。

## 兼容校验

校验在 `validateFilm` 主路径执行，报错指出哪一镜、为什么：

- 引用未登记效果：报错。
- 原生（`native`）效果：只许所属包使用；继承该包的变体包可用，异包报错。
- 客串（`guest`）效果：须显式声明 `params.guest=true` 并写
  `params.guestReason`；未声明报错。通用效果写了客串声明同样计入限额。
- 客串限额：全片客串镜数超过当前包 `validation.guestLimit` 报错。
- 客串声明不写 `params.effect`：报错（须指明客串哪个效果）。
- 转场不在当前包 `transitions` 内：校验报错，渲染同样抛错。

## 兼容别名

旧导出保留且恒等于默认包对应参数：`CAPTION_PARAMS`、`FLASH_PARAMS`、
`TRANSITIONS`、`LOOKS`、`VISUAL_PARAMS`（引擎侧）、`VALIDATION_LIMITS`、
`BANNED_SOUND_TOKENS`、`ALLOWED_EVENT_TYPES`（校验侧）。新代码读包，
不新增全局写死参数。

## 卫星简报效果（E06–E11）

通用登记、皮肤读包：同一参数在字幕新闻包下换账本皮肤，在卫星包下
为灰度分析层 + 发丝标注。参数口径以 `lib/packs.mjs` 登记表为准。

| 编号 | 效果 | 要点 |
|---|---|---|
| E06 | 卫星影像全屏测量 | 全屏影像板 + 轮廓/锁定框/引线标签/单读数；`grade: color\|grey\|mixed`，mixed 为灰底 + 圆形彩色回来；`date` 可选、`showDate` 默认关（大字年份须与配音所讲年份一致），`instruments:false` 隐藏日期/高度/比例尺 |
| E07 | 今昔对照扫描换图 | 同网格两期影像，`mode: scan\|slider\|split`；scan 为软扫描前锋（forward 北→南、rewind 南→北），不用溶解 |
| E08 | 时间序列逐年推进 | ≥3 期同网格影像锁定框内逐期扫描换图，年份大字、读数逐期实测值（不插值）、旧岸线轮廓累积 |
| E09 | 轨道俯冲与拉回 | 嵌套影像板对数高度插值，高度读数与比例尺同相机；`direction: dive\|climb`；高度须有来源 `altitudeSource` |
| E10 | 测距线 | 两点间带刻度发丝线生长，距离读数滚动；距离须实测 |
| E11 | 地图对照片 | 主张层（印刷地图多边形 + 经纬网）被扫描条撕开，露出真实影像，地名留地表 |

卫星测量镜头同素材不同期影像（date 不同）是测量本身，不计素材
复用上限；同一素材同一期重复出现仍计入。其余镜头复用规则不变。
影像来源与禁源见 `steps/03-素材.md`。叙事与证据对齐规则见
`steps/04-定调与分镜.md` 卫星简报节。
