# 共享组件说明

共享库只有一份实现，后续做片直接调用，不再每支复制一份再改。来源：复制并提取自原版演示 `reference/demo/main.js` 与已交付片子的重复实现。版式、配色、调色与动效语法按 `reference/STYLE.md`（账本系统），字幕入场用代应定版参数（冲突裁决见 `SKILL.md` 优先级表）。

**默认视觉是原版账本 `ledger`**：账本卡 `#151512` + 54px 规则线（4.5% 白）+ 红双边距 x=78/86；色义 honey `#FFC21A`=要点/增益/高亮、红 `#FF4A3D`=损失/尖峰/坏数字、象牙 `#F7F5EF`=其余、灰 `#8D8B83`=标签/单位、`#5E5C55`=不重要的条（颜色按语义取，不轮换）；调色 `contrast(1.07) saturate(0.92) brightness(0.98)` + 6% 暖 soft-light（文件 4%）；版式坐标按 STYLE §2（字幕 x=120、中文基线 948、英文 1014、角标 x=96 y=52、来源 y=108、署名右上、下三分之一 y=742、底部渐变 y=560 起、顶部渐变 200px、数据卡轻渐变 y=820 起）；照片推镜默认 1→1.028（原版 1.025–1.03）；定格时间码 chip 默认开。无星尘、无半透明条带、无扫描光带、无辉光叠层。

深蓝星尘（`#0A1226→#0B1020→#04060E` + 200 星尘 + 青绿辉光 + 半透明条带 α=0.08 + 26px 彩色竖条 + 扫描光带 + 冷调叠层 + 照片推镜 1.03→1.11）是具名预设 **`look:'aurora-night'`**（极光样片质感），须在 `film.meta.look` 或 `opts.look` 显式选用，不是共享默认；未知 look 抛错不回退。`VISUAL_PARAMS` 恒为默认 ledger 预设，当前片预设见 `engine.look` / `helpers.lookParams`。

## lib/caption-news.js（浏览器）

```js
import { createEngine, CAPTION_PARAMS, LOOKS, VISUAL_PARAMS, TRANSITIONS } from './caption-news.js';
const engine = createEngine(canvas, film, { customShots, assetBase, look });
await engine.ready;        // 字体与静态图预载
engine.render(t);          // 同步绘制任意时刻一帧（确定性纯函数）
engine.texts();            // 当前帧文字清单（阅读检查用）
engine.events();           // 拟音事件表（白名单，无 whoosh、无铃音点缀）
await engine.preload(t);   // 等该时刻素材齐了再渲染
engine.drawCover(t);       // 封面帧（交付名 poster.jpg，经 cn.py cover/render 产出）
engine.look;               // 'ledger'（默认）或 'aurora-night'
```

film 须为编译产物（字幕带 t0/t1，由 clause 锚点 + 词级时码编译，见 `docs/CONTRACT.md`）；clause-only 字幕进引擎直接抛错，不静默丢弃。`inOffset` 已移除，入场提前量只由编译器 leadIn 决定。

组件（经 `engine.components` 暴露，只留通用原语）：字幕卡 captionCard、角标 bug、来源标签 sourceTag、署名 credit、渐变遮罩 veil、账本底 ledger、等宽数字 num、大数字 bigNumber、钩子 hook、实拍 footage、照片 photo、折线图 lineChart、条形图 barChart、数据行 ledgerCard/dataRows、分屏 split、网格 grid、定格 freeze、地图 mapRoute、文件高亮 documentHighlight、标题 titleCard、片尾 endCard、封面 drawCover、下三分之一 lowerThird、背景 backdrop、辉光 glowDisc、条带 rowBand、扫描光带 scanBand、标签底衬 chipLabel、粒子场 particleField、流向箭头 flowArrows、磁力线 fieldLines、天体圆盘 discImage、示意标签 diagramLabel、定格标注 annotate。工具（`engine.helpers`）：缓动、确定性伪随机 mulberry/hash01、hexA、调色叠层 gradeOverlay、`VISUAL_PARAMS`、`lookParams`、`ACCENTS`、`TRANSITIONS`。

镜头类型与参数约定见 `lib/caption-news.js` 文件头注释与模板 `template/film.json`。选题专属示意图用定制镜头：`type:"custom"` 加 `params.kind`，或 `type:"custom:<名>"`，在工程 `custom.js` 用 `registerShot` 注册回调，复用字幕、时间轴与素材系统，不改共享库。未注册 kind 画可见报错面板，绝不静默黑帧。转场 `params.transition` 只许固定集（hardCut/flash/cardSlide/splitOpen/gridRise/punchIn/mask），集外抛错。

### 内置通用 kind（纯数据驱动，无需 custom.js）

只留与选题无关者：`particleField`（通用粒子场，默认水平流线行列向右 slope 0、行间错位同速）、`dataRows` / `colorCard`（多列数据行）。坐标 x/y 小于 1.5 视为归一化（相对画面），否则为像素。

极光选题 kind（`excitedAtoms` 碰撞激发、`solarWind` 太阳风、`magnetosphere` 磁层、`reconnection` 磁重联、`burst` 爆发、`spiralDescent` 螺旋沉降、`auroralOval` 极光卵、`altitudeRuler` 高度标尺，及别名 spiral/oval/altitude）**不在共享库**，只在示例工程 `examples/rebuild-aurora/custom.js` 注册（`auroraHook`/`auroraWind`/`auroraMagnetosphere` 为该片拼装镜）。新选题照此在自己工程 custom.js 写 kind，只拼装共享原语。方向规则：粒子/箭头方向与叙事因果一致（太阳风源左目标右则水平向右 slope 0、dir 向右、箭头向右），`tests/visual.test.mjs` 有方向断言锁定。

### 视觉系统（ledger 默认 / aurora-night 预设）

- **背景**：ledger 纯账本底 `#151512` + 规则线 + 红双边距；aurora-night 才有深蓝渐变 + 径向辉光 + 200 星尘 + 颗粒 + 暗角。镜头 `params.bg` 可调 seed/stars/grain/glow/vignette（仅预设内）。
- **数据行**：ledger 直绘账本底，标记条 8px 按语义色（hot 蜂蜜黄、loss/负值红、其余 `#5E5C55`），多列同一基线（标记条｜标签｜细节｜等宽数值右对齐｜单位｜结果），行逐个展开入场；aurora-night 才有半透明条带 + 26px 彩色竖条 + 扫描光带，颜色缺省按强调色轮换。`rows:[{label,detail,value,unit,result,color,hot,loss,decimals,at}]`。
- **图表**：ledger 象牙线、要点黄、损失红，直绘账本底；aurora-night 加承托面板、面积渐变、辉光描边、节点脉冲。条形图平色条（ledger）/渐变辉光条（aurora-night）。
- **地图（fail-closed）**：必须给 Natural Earth 来源真实底图资产 `asset`（声明 `params.mapSource`）或区域几何 `regions:[{name,points,value,subject}]`，且投影 Albers（`params.projection`）；无底图/无几何/投影不对/底图无来源直接抛错，**不画程序化假陆地**。区域五阶单色 sequential 填充（`params.scale={hue:'red'|'honey',min,max}`）、无数据暗灰 +「未单列」图例、主体黄描边 + 引线标签、地图推近主体；route/points 为叠加路线层，节点标签钳制入画、纵向避让；maskAsset+maskRegion 为地图→照片 mask 转场。地图红线见 `SKILL.md`（DIRECTOR §13）。
- **文件（fail-closed）**：必须给真实页面图 `asset`（PDF 220dpi 渲染）与高亮 bbox `marks:[{x,y,w,h,at,dur}]`（pdftotext -bbox 坐标换算，0–1 相对页面或页面 px）；缺资产或缺 bbox 直接抛错，**不造程序化假文件**。白纸深桌、±1–2° 倾斜、软阴影；荧光高亮 multiply 扫过（不遮字）+ 下划线；读出的数字在页旁重排大黄块。
- **照片/实拍**：统一调色 + 6% 暖（ledger 无冷调叠层；aurora-night 才加深蓝青罩 + 暗角 + 颗粒）+ 渐变遮罩。照片默认慢推 1→1.028（aurora-night 1.03→1.11），`params.zoom/pan/focus/push:false/grade` 可调。
- **钩子**：字阶分明（kicker 小字 + 黄块大数字 + 单位/主题词），整行等比适配不裁切。hook 英文行与字幕卡互斥：同一时段只保留一套英文行，`validateFilm` 检出并报错（custom 钩子镜用 `params.hookEnExclusive:true` 声明）。
- **定格**：白闪、推近、去饱和、黄角框收拢，**时间码 chip 默认开**（原版），`params.timecodeChip:false` 才关。
- **角标**：三段式（频道名黄块 `meta.bugChannel ?? meta.bugZh` + 主题中文 `meta.bugTopicZh ?? meta.titleZh` + 主题英文小 caps `meta.bugTopicEn ?? meta.bugEn`）。

字幕定版参数（`CAPTION_PARAMS`，测试锁定）：语块错峰 0.22 秒、入场 0.38 秒、缩放 1.12→1 加渐入无过冲、黄块展开 0.30 秒且实测宽度前后留间距、900 字重统一、英文行淡入 0.40 秒；中文 88px、英文 33px、左对齐 x=120、基线 948/1014。阴影恢复原版 20px 软阴影（单层 shadowBlur、offsetY 4）：依据是代应只要求无重影、未要求去阴影——非高亮字只画一遍带阴影，高亮字在黄块内画墨色一遍且不带阴影，不叠绘同字形，故无重影。高亮起始延后 `highlightDelay=0.30` 秒：依据是代应工作流只定「起始延后」、未定量，取既有定版实现量 0.30（语块近 settled 后黄块再展开，不与缩放叠闪）；此量无代应明文出处，属工程取值，已在审计标注待确认。视觉参数由 `tests/visual.test.mjs` 锁定（ledger 默认 + aurora-night 预设）。

## lib/timeline.mjs（Node 纯逻辑）

- `validateFilm(film)`：结构、镜头、字幕、素材、声音与统计硬校验（实拍 ≥50%、示意图含 custom ≤12s、单镜 ≤6s、静态 ≤3s、切点 0.5s 网格、素材重复 ≤3、credit/source、声音禁令与 events 白名单、关键词恰好一个、fit≥0.82 等），错误指出哪一镜/哪条字幕、哪个字段、为什么。
- `compileCaptions(film, wordTimings)`：clause 锚点加词级时码编译字幕起止（开口前 0.2 秒、句末后 0.4 秒，停留 ≥1.8 秒短分句例外标记，不合并）；接受元组与对象两种词时码形状。
- `captionTimingErrors(captions, wordTimings)`：字幕与配音对齐审计（锚词对应、覆盖率、停留）。
- `CAPTION_PARAMS`、`SHOT_TYPES`、`VALIDATION_LIMITS`：定版参数与校验阈值。

## 改共享库的规矩

改参数或组件行为必须同步改自动测试并说明；改完跑 `node --test tests/visual.test.mjs tests/timeline.test.mjs`、`python3 -m unittest discover -s tests -p 'test_*.py'`、`node tests/regression.mjs`，并用示例工程重新渲染抽帧亲自检查。

长句缩小规则：语义完整的一句过宽时优先等比缩小字号保持一条（`CAPTION_PARAMS.minFit=0.82`，中文 88px→约 72px，英文同步比例，渲染按实测 fit 缩小并钳制下限、低于下限 console.error 提示拆句）；fit 低于下限校验才要求拆句。字幕时码强制审计：每条须带 `clause` 锚点，`cn.py validate` 编译并审计（提前量 0.2 秒、句后 0.4 秒、停留与覆盖率），无 words/无 clause/占位配音硬报错，见 `docs/CONTRACT.md`。
