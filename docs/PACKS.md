# 风格包与效果登记规范

风格包定整支片的整体语法；效果库供每个镜头选。效果只实现动作与结构，皮肤（配色、字体、版式、调色、转场、声音）读当前包参数，不写死。单一来源：`lib/packs.mjs`（包定义、效果登记、兼容校验），浏览器引擎与Node 校验共用同一份。

## 风格包

包字段：`id/nameZh/nameEn`、`inherits`（母包 id 数组）、`tokens`（视觉设计参数）、`caption{form,params}`、`grade{filter,flash.alphaMax}`、`transitions`（转场集，集外报错）、`sound{allowedEvents,engineEvents,bannedTokens,music}`、`validation{guestLimit,limits}`。

现有包：

- `caption-news`（字幕新闻，默认包）：账本 tokens（`ledger`）、语块字幕卡形态；转场集 hardCut（默认）/flash/cardSlide/splitOpen/gridRise/punchIn/mask/bandWipe（J03 强调色带擦除，双镜合成，入场镜声明 `params.effect="J03"`），无溶解、翻页、3D 翻转。
- `aurora-night`（深蓝星尘，变体包）：继承 `caption-news` 全部语法，只换 tokens；须显式选用，不作默认。
- `satellite-briefing`（卫星简报，独立包）：真实卫星/航拍影像为地面，分析层灰度（保留约五分之一色度）、发丝线测量标注、单暖强调色、主张层第二色；转场集 hardCut/scanSwap（软扫描前锋换图）/whipPan（甩镜）/punchIn/mask；校验阈值按测量镜头放宽（单镜 ≤10s；动态实拍占比不设下限，因卫星影像是静态板；示意连续上限与默认包一致）。画面语法与字幕新闻不同，故独立成包，不继承。

所有风格包共用同一套大字幕（中文大字+英文小字、语块错峰入场、关键词高亮，字号版式与字幕校验规则一致），只有皮肤色读包参数（如卫星包高亮为琥珀）。风格包差异只在画面语法（tokens、调色、转场、声音、镜头校验阈值），不另设字幕形态。

选包：工程 `meta.pack` 写包 id。不写 `pack` 时按旧 `meta.look` 兼容映射（`ledger`→`caption-news`、`aurora-night`→`aurora-night`、`satellite-briefing`→`satellite-briefing`）；都不写用默认包。`pack` 与 `look` 同时写且不一致、未知包、未知 look，一律报错，不回退默认。引擎 `opts.pack`/`opts.look` 同口径覆盖 meta。`engine.pack` 为当前包 id，`engine.look` 为当前包 tokens 名（兼容旧读法）。

新包接入：只在 `lib/packs.mjs` 登记包定义；转场集、声音体系、校验阈值与现有包不同时逐项写全，不靠代码里散落的默认值。包参数改动须同步自动测试并用示例工程抽帧复查。

## 效果登记

效果条目字段：`id`、`nameZh/nameEn`、`compat`（universal/native/guest）、`status`（implemented/partial）、`pack`（原生所属包）、`shotTypes`、`components`、`params`、`requires`、`sound`、`validation`，口径以登记表为准。

登记表只登记已有实现，未登记效果不得引用；新效果先实现、登记，再选用。效果换包只换皮肤参数，不改动作代码。

镜头引用：`params.effect="编号"`，参数仍写在该镜 `params` 内；通用效果镜头用 `type:"effect"` 加 `params.effect`，少数效果在原镜头类型上增强或以转场声明，口径见登记表。K04 声明的静默窗口须同步写 `music.silences` 绝对段（校验对账，混音层硬停配乐）；K09 的拟音 cue 逐个声明落点与类型，类型走包拟音白名单。
效果参数校验在 `lib/effects.mjs` 的 `validateEffectParams`，进 `validateFilm` 主路径；声音事件由 `effectSoundEvents` 展开，类型均在包白名单内。

## 兼容校验

校验在 `validateFilm` 主路径执行，报错指出哪一镜、为什么：

- 引用未登记效果：报错。
- 原生（`native`）效果：只许所属包使用；继承该包的变体包可用，异包报错。
- 客串（`guest`）效果：须显式声明 `params.guest=true` 并写`params.guestReason`；未声明报错。通用效果写了客串声明同样计入限额。
- 客串限额：全片客串镜数超过当前包 `validation.guestLimit` 报错。
- 客串声明不写 `params.effect`：报错（须指明客串哪个效果）。
- 转场不在当前包 `transitions` 内：校验报错，渲染同样抛错。

## 兼容别名

旧导出保留且恒等于默认包对应参数：`CAPTION_PARAMS`、`FLASH_PARAMS`、`TRANSITIONS`、`LOOKS`、`VISUAL_PARAMS`（引擎侧）、`VALIDATION_LIMITS`、`BANNED_SOUND_TOKENS`、`ALLOWED_EVENT_TYPES`（校验侧）。新代码读包，不新增全局写死参数。

## 卫星简报效果（E06–E11）

通用登记、皮肤读包：同一参数在字幕新闻包下换账本皮肤，在卫星包下为灰度分析层 + 发丝标注。参数口径以 `lib/packs.mjs` 登记表为准。

| 编号 | 效果 | 要点 |
|---|---|---|
| E06 | 卫星影像全屏测量 | 全屏影像板 + 轮廓/锁定框/引线标签/单读数；`grade: color\|grey\|mixed`，mixed 为灰底 + 圆形彩色回来；`date` 可选、`showDate` 默认关（大字年份须与配音所讲年份一致），`instruments:false` 隐藏日期/高度/比例尺 |
| E07 | 今昔对照扫描换图 | 同网格两期影像，`mode: scan\|slider\|split`；scan 为软扫描前锋（forward 北→南、rewind 南→北），不用溶解 |
| E08 | 时间序列逐年推进 | ≥3 期同网格影像锁定框内逐期扫描换图，年份大字、读数逐期实测值（不插值）、旧岸线轮廓累积 |
| E09 | 轨道俯冲与拉回 | 嵌套影像板对数高度插值，高度读数与比例尺同相机；`direction: dive\|climb`；高度须有来源 `altitudeSource` |
| E10 | 测距线 | 两点间带刻度发丝线生长，距离读数滚动；距离须实测 |
| E11 | 地图对照片 | 主张层（印刷地图多边形 + 经纬网）被扫描条撕开，露出真实影像，地名留地表 |

卫星测量镜头同素材不同期影像（date 不同）不计素材复用上限，同一期重复仍计入；其余复用规则见第 3 步。影像来源见 `steps/03-素材.md`，叙事与证据对齐见第 4 步卫星简报节。
