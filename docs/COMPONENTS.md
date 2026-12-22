# 共享组件说明

共享库只有一份实现，后续做片直接调用，不再每支复制一份再改。整体语法由风格包供：包定义与效果登记的单一来源在 `lib/packs.mjs`，规范见 `docs/PACKS.md`；效果只实现动作、皮肤读包参数。版式坐标与色义见 `steps/04-定调与分镜.md`「版式参数（1920×1080）」，字幕参数见同文件「字幕参数」，素材调色见 `steps/03-素材.md`「画面可用性与预处理」。

**默认包 `caption-news`**（账本 `ledger` tokens）：组件侧默认照片推镜 1→1.028、定格时间码 chip 默认开、无星尘/半透明条带/扫描光带/辉光叠层，颜色按语义取不轮换。

深蓝星尘是变体包 **`aurora-night`**（继承字幕新闻包语法，只换 tokens：深蓝渐变+星尘+辉光+条带+扫描光带+冷调，推镜 1.03→1.11），须 `film.meta.pack`（或旧 `meta.look`）显式选用非默认；未知包/未知 look 抛错。`VISUAL_PARAMS` 恒为默认包 tokens，当前包见 `engine.pack`，当前 tokens 见 `engine.look`/`helpers.lookParams`。

## lib/caption-news.js（浏览器）

```js
import { createEngine, PACKS, EFFECTS } from './caption-news.js';
const engine = createEngine(canvas, film, { customShots, assetBase, pack });
await engine.ready;        // 字体与静态图预载
engine.render(t);          // 同步绘制任意时刻一帧（确定性纯函数）
engine.texts();            // 当前帧文字清单（阅读检查用）
engine.events();           // 拟音事件表（白名单，禁令见 steps/04-定调与分镜.md「声音设计」）
await engine.preload(t);   // 等该时刻素材齐了再渲染
engine.drawCover(t);       // 封面帧 = 首页完成帧原帧（默认不叠标题；meta.cover.at 指定时刻，见 steps/05-渲染.md「导出规格」）
engine.pack;               // 'caption-news'（默认）或 'aurora-night'；engine.look 为 tokens 名（兼容）
```

film 须为编译产物（字幕带 t0/t1，由 clause 锚点 + 词级时码编译，见 `docs/CONTRACT.md`）；clause-only 字幕进引擎直接抛错，不静默丢弃。`inOffset` 已移除，入场提前量只由编译器 leadIn 决定。

组件经 `engine.components` 暴露（只留通用原语）：captionCard、bug、sourceTag、credit、veil、ledger、num、bigNumber、hook、footage、photo、lineChart、barChart、ledgerCard/dataRows、split、grid、freeze、mapRoute、documentHighlight、titleCard、endCard、drawCover、lowerThird、backdrop、glowDisc、rowBand、scanBand、chipLabel、particleField、flowArrows、fieldLines、discImage、diagramLabel、annotate，及效果组件 effectProportion/effectSplitFlap/effectNumberLock/effectDots/effectDocRows/effectDocMark/effectClaimCheck/effectKnown/effectGridStages/effectStaircase/effectPunchCircle/effectFreezeMagnify/effectControlStrip/effectPrintObject/effectTitleToBug/effectBarRanking/effectRundownOpen/effectRundownClose/effectThresholdBreak/effectSpecCard/effectCutCount/effectQuoteStamp/effectCityDocs/effectDealFlip/effectPlannedHeard/effectSilences/effectFoleyCues/effectBandWipe/effectPencilUnderline/effectGreasePencil/effectVerticalTitle/effectLightRiver（实现与参数校验在 `lib/effects.mjs`）。工具 `engine.helpers`：缓动、mulberry/hash01、hexA、gradeOverlay、`VISUAL_PARAMS`、`lookParams`、`ACCENTS`、`TRANSITIONS`。

镜头类型与参数约定见 `lib/caption-news.js` 文件头注释与模板 `template/film.json`。选题专属示意图用定制镜头：`type:"custom"` 加 `params.kind`，或 `type:"custom:<名>"`，在工程 `custom.js` 用 `registerShot` 注册回调，复用字幕、时间轴与素材系统，不改共享库。未注册 kind 画可见报错面板，绝不静默黑帧。转场 `params.transition` 只许当前包转场集（默认包：hardCut/flash/cardSlide/splitOpen/gridRise/punchIn/mask/bandWipe），集外抛错；bandWipe 为 J03 强调色带擦除（双镜合成，入场镜声明 `params.effect="J03"`）。通用效果镜头用 `type:"effect"` 加 `params.effect` 编号（A02 用 title、C04 用 barChart 增强），参数口径见效果登记表，兼容与参数校验见 `docs/PACKS.md`。

### 内置通用 kind（纯数据驱动，无需 custom.js）

只留与选题无关者：`particleField`（通用粒子场，默认水平流线行列向右 slope 0、行间错位同速）、`dataRows` / `colorCard`（多列数据行）。坐标 x/y 小于 1.5 视为归一化（相对画面），否则为像素。

选题专属 kind（粒子碰撞、太阳风、磁层、磁重联、爆发、螺旋沉降、高度标尺等）**不在共享库**，只在各工程 `custom.js` 注册。新选题照此在自己工程 custom.js 写 kind，只拼装共享原语。方向规则：粒子/箭头方向与叙事因果一致（源在左、目标在右则水平向右 slope 0、dir 向右、箭头向右），`tests/visual.test.mjs` 有方向断言锁定。

### 视觉系统（默认包 caption-news / 变体包 aurora-night）

- **背景**：ledger 纯账本底+规则线+红双边距；aurora-night 才有深蓝渐变+辉光+200 星尘+颗粒+暗角。`params.bg` 可调 seed/stars/grain/glow/vignette（仅预设内）。
- **数据行**：ledger 直绘账本底，标记条 8px 按语义色（hot 蜂蜜黄、loss/负值红、其余 `#5E5C55`），多列同一基线（标记条｜标签｜细节｜等宽数值右对齐｜单位｜结果），行逐个展开入场；aurora-night 才有半透明条带 + 26px 彩色竖条 + 扫描光带，颜色缺省按强调色轮换。`rows:[{label,detail,value,unit,result,color,hot,loss,decimals,at}]`。
- **图表**：ledger 象牙线、要点黄、损失红，直绘账本底；aurora-night 加承托面板、面积渐变、辉光描边、节点脉冲。条形图平色条（ledger）/渐变辉光条（aurora-night）。
- **地图（fail-closed）**：须 Natural Earth 真实底图 `asset`（声明 `params.mapSource`）或区域几何 `regions:[{name,points,value,subject}]` 且投影 Albers；缺失/不对抛错不画假陆地。五阶单色填充（`params.scale`）、无数据暗灰+「未单列」图例、主体黄描边+引线、推近主体；route/points 叠加层标签钳制入画；maskAsset+maskRegion 为地图→照片转场。红线见 `steps/03-素材.md`「地图红线」。
- **文件（fail-closed）**：须真实页面图 `asset` 与高亮 bbox `marks:[{x,y,w,h,at,dur}]`（0–1 相对页面或页面 px）；缺失抛错不造假文件。呈现口径见 `steps/03-素材.md`「画面可用性与预处理」。
- **照片/实拍**：调色见 `steps/03-素材.md`「画面可用性与预处理」；aurora-night 才加深蓝青罩+暗角+颗粒。慢推默认见上，`params.zoom/pan/focus/push:false/grade` 可调。
- **钩子**：字阶分明（kicker 小字 + 黄块大数字 + 单位/主题词），整行等比适配不裁切。hook 英文行与字幕卡互斥：同一时段只保留一套英文行，`validateFilm` 检出并报错（custom 钩子镜用 `params.hookEnExclusive:true` 声明）。
- **定格**：白闪（上限见 `steps/04-定调与分镜.md`「剪辑与节奏」，`FLASH_PARAMS` 共用）、推近、去饱和、黄角框收拢，**时间码 chip 默认开**，`params.timecodeChip:false` 才关。
- **封面**：首页即封面，`drawCover` 默认直接产出 `meta.cover.at` 时刻原帧（含角标、字幕、右上署名），不叠标题；`meta.cover.overlayTitle=true` 仅供旧工程显式兼容叠加，默认关。
- **角标**：三段式（频道名黄块 `meta.bugChannel ?? meta.bugZh` + 主题中文 `meta.bugTopicZh ?? meta.titleZh` + 主题英文小 caps `meta.bugTopicEn ?? meta.bugEn`）。

字幕参数由包 `caption.params` 供（兼容别名 `CAPTION_PARAMS` 恒等于默认包），测试锁定，数值见 `steps/04-定调与分镜.md`「字幕参数」；实现要点：阴影单层不叠绘同字形，高亮字在黄块内画墨色一遍不带阴影，高亮延后展开不与缩放叠闪。视觉参数由 `tests/visual.test.mjs` 锁定。

## lib/timeline.mjs（Node 纯逻辑）

- `validateFilm(film)`：结构、镜头、字幕、素材、声音、效果兼容与统计硬校验（阈值由当前包 `validation.limits` 供，见 `steps/04-定调与分镜.md`），错误指出哪一镜/哪条字幕、哪个字段、为什么。未知包/客串超额/原生效果异包使用均硬报错。
- `compileCaptions(film, wordTimings)`：clause 锚点加词级时码编译字幕起止（时钟与停留口径见 `steps/04-定调与分镜.md`「字幕参数」）；接受元组与对象两种词时码形状。
- `captionTimingErrors(captions, wordTimings)`：字幕与配音对齐审计（锚词对应、覆盖率、停留）。
- `PACKS`、`EFFECTS`、`resolvePack`、`checkEffectCompat`：风格包、效果登记与兼容校验（`lib/packs.mjs`，规范见 `docs/PACKS.md`）。
- `CAPTION_PARAMS`、`SHOT_TYPES`、`VALIDATION_LIMITS`：兼容别名，恒等于默认包参数。

## 改共享库的规矩

改参数或组件行为必须同步改自动测试并说明；改完跑 `node --test tests/packs.test.mjs tests/effects.test.mjs tests/visual.test.mjs tests/timeline.test.mjs`、`python3 -m unittest discover -s tests -p 'test_*.py'`、`node tests/regression.mjs`，并用示例工程重新渲染抽帧亲自检查。

长句缩小与字幕审计口径见 `steps/04-定调与分镜.md`「字幕参数」与「校验与总览自检」；接口形状见 `docs/CONTRACT.md`。

## 工具实现要点

- 配音：`core/tts/tts.py` 英文缺省音色/语速/语言见 `steps/02-配音.md`「音色与生成」，`lang` 未写按音色前缀推导（bm_/bf_→en-gb、am_/af_→en-us）；中文 `core/tts/tts_zh.py`。`cn.py voice` 生成 wav+dur.json 后自动 ASR（Whisper base.en，首次下载约 145MB）产词级时码并写 manifest 哈希绑定；已有配音复用只跑转写，`--force` 同音色重生成，`--no-asr` 禁用报错；误读报错停下，改拼写或加 `asr` 字段重跑。句间停顿参数与平移口径见 `steps/02-配音.md`「停顿与时码」。
- 自检与计时：`cn.py check` 口径见 `steps/05-渲染.md`「机器检测与异常复查」，`flicker` 素材预检见 `steps/03-素材.md`「预筛、下载与选段」；子命令自动记时到工程 `out/timing-log.jsonl`。
- 配乐依赖：`sh scripts/setup.sh deps music` 只装配乐 Python 依赖；采样库可选包默认不下载，确认后下载存 `core/audio/instruments/`；sampler 按乐器名渲染（kick/hihat/electric_bass/marimba/cellos/violins/piano/timpani 等）。声音规则见 `steps/04-定调与分镜.md`「声音设计」。
- 字体子集离线下载失败时 `cn.py fonts` 明确报错非零退出，`cn.py all` 在此停下不回退系统字体；已有子集覆盖全部文本时离线直接通过。
