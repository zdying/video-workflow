# 共享组件说明

共享库只有一份实现，做片直接调用。整体语法由风格包供（单一来源 `lib/packs.mjs`，规范见 `docs/PACKS.md`）；效果只实现动作、皮肤读包参数。版式与字幕参数见第 4 步，素材调色见第 3 步。

**默认包 `caption-news`**（实拍叠层 tokens，内部名 `overlay`）：实拍始终是主体，数据/图表/示意半透明面板叠全幅实拍；组件侧默认照片推镜 1→1.028、定格时间码 chip 默认开、无星尘/扫描光带/辉光叠层，颜色按语义取不轮换。

变体包与独立包（`aurora-night`、`satellite-briefing` 等）见 `docs/PACKS.md`，非默认包须 `film.meta.pack` 显式选用；未知包抛错。当前包见 `engine.pack`，当前 tokens 见 `engine.tokens`/`helpers.tokens`。

## lib/caption-news.js（浏览器）

入口：`createEngine(canvas, film, {customShots, assetBase, pack})`，返回 `{ready, render(t), texts(), events(), preload(t), drawCover(t), components, helpers, pack, tokens}`；`render(t)` 同步绘制任意时刻一帧（确定性），`events()` 为拟音事件表（禁令见第 4 步「声音设计」），`drawCover` 规则见第 4 步「首页即封面」。

film 须为编译产物（字幕带 t0/t1，由 clause 锚点 + 词级时码编译，见 `docs/CONTRACT.md`）；clause-only 字幕进引擎直接抛错，不静默丢弃；入场提前量只由编译器 leadIn 决定。

组件经 `engine.components` 暴露通用原语与 `effect*` 效果组件，名单以 `lib/caption-news.js` 导出为准；工具 `engine.helpers`：缓动、mulberry/hash01、hexA、gradeOverlay、`tokens`、`accents`、`transitions`。

镜头类型与参数约定见 `lib/caption-news.js` 文件头注释与模板 `template/film.json`。选题专属示意图用定制镜头：`type:"custom"` 加 `params.kind`，或 `type:"custom:<名>"`，在工程 `custom.js` 用 `registerShot` 注册回调，复用字幕、时间轴与素材系统，不改共享库。未注册 kind 画可见报错面板，绝不静默黑帧。转场 `params.transition` 只许当前包转场集（名单见 `docs/PACKS.md`），集外抛错。通用效果镜头用 `type:"effect"` 加 `params.effect` 编号（A02 用 title、C04 用 barChart 增强），参数口径见效果登记表，兼容与参数校验见 `docs/PACKS.md`。

### 内置通用 kind（纯数据驱动，无需 custom.js）

只留与选题无关者：`particleField`（通用粒子场，默认水平流线行列向右 slope 0、行间错位同速）、`dataRows` / `colorCard`（多列数据行）。坐标 x/y 小于 1.5 视为归一化（相对画面），否则为像素。

选题专属 kind **不在共享库**，只在各工程 `custom.js` 注册，只拼装共享原语。方向规则见第 4 步「剪辑与节奏」，`tests/visual.test.mjs` 有方向断言锁定。

### 视觉系统（默认包 caption-news / 变体包 aurora-night）

- **背景/数据行/图表**：`dataBackground` 全幅影像底（`params.bgAsset/bgFrames/pattern`）+ `overlayPanel` 半透明面板，账本行/图表画在面板上（语义色标记条、多列同基线、象牙线图表）；无底图回退纯色底只为旧工程能重渲（校验警告），新工程校验硬拦；旧工程重渲前应补底图或写 `graphicReason`，不把回退当版式用。custom 示意先调 `components.imageBackground(shot,t)` 或 `dataBackground(shot,t)` 再画图形，不自绘纯色底。`rows:[{label,detail,value,unit,result,color,hot,loss,decimals,at}]` 口径以代码为准。
- **低清档案**：footage/photo 写 `params.layout:"archive"` 走 `archiveShot`：同源模糊铺满背景 + 清晰主画面居中（宽高上限读 tokens）+ `params.stripRows` 下部叠层条；不做小窗加文字分栏。对比 `split`/网格 `grid` 是全幅面板语法，不在小窗禁列，每面板须有真实影像。
- **地图（fail-closed）**：须 Natural Earth 真实底图 `asset`（声明 `params.mapSource`）或区域几何 `regions` 且投影 Albers；缺失/不对抛错不画假陆地。五阶单色填充、无数据暗灰+「未单列」图例、主体高亮描边+引线、推近主体；红线见第 3 步「地图红线」。
- **文件（fail-closed）**：须真实页面图 `asset` 与高亮 bbox `marks`；缺失抛错。原句引号版式：大页裁切聚焦、高亮 multiply 左→右扫过原句、左侧大引号窄条；PDF 220dpi、白纸深桌慢推，高亮取 `pdftotext -bbox`，必读印刷字重排。
- **照片/实拍**：调色见 `steps/03-素材.md`「画面可用性与预处理」；aurora-night 才加深蓝青罩+暗角+颗粒。慢推默认见上，`params.zoom/pan/focus/push:false/grade` 可调。档案版式见上。
- **钩子**：字阶分明（kicker 小字 + 高亮块大数字 + 单位/主题词），整行等比适配不裁切。版式量全是镜头标量 params、编辑器可调：`kickerGap` 说明行基线到黄块顶距离、`blockPadX/blockPadRight` 黄块左右内边距、`unitGap` 单位间距、`unitInBlock:false` 单位移黄块外右侧、`subjectGap` 主题词间距；不写用引擎默认值，模板已带显式值。hook 英文行与字幕卡互斥：同一时段只保留一套英文行，`validateFilm` 检出并报错（custom 钩子镜用 `params.hookEnExclusive:true` 声明）。
- **定格**：白闪（上限见 `steps/04-定调与分镜.md`「剪辑与节奏」，读包 `grade.flash`）、推近、去饱和、黄角框收拢，**时间码 chip 默认开**，`params.timecodeChip:false` 才关。
- **封面**：`drawCover` 产出首页原帧（有核心数字取滚动完成帧，无数字可取同镜不同时刻），规则见第 4 步「首页即封面」。
- **角标**：栏目短名高亮块（`meta.bugZh`）+ 标题短名中文（`meta.bugTopicZh`，缺省 `meta.titleZh`），不加英文重复。

字幕参数默认只在包 `caption.params`，建片整份复制进 `film.theme` 后以片内副本为准，数值见第 4 步「字幕参数」；阴影单层不叠绘，高亮字在高亮块内画墨色一遍不带阴影，高亮延后展开不与缩放叠闪。视觉参数由 `tests/visual.test.mjs` 锁定。

## lib/timeline.mjs（Node 纯逻辑）

导出与接口形状见 `docs/CONTRACT.md`「共享库 API」；校验阈值由当前包 `validation.limits` 供；未知包/原生效果异包使用硬报错，客串超额等风格配额只警告，信息指出哪一镜/哪条字幕、哪个字段、为什么。

## 改共享库的规矩

改参数或组件行为必须同步改自动测试并说明；改完跑 `node --test tests/packs.test.mjs tests/effects.test.mjs tests/visual.test.mjs tests/timeline.test.mjs`、`python3 -m unittest discover -s tests -p 'test_*.py'`、`node tests/regression.mjs`，并用示例工程重新渲染抽帧亲自检查。

## 工具实现要点

- 配音：`core/tts/tts.py` 英文缺省见 `steps/02-配音.md`，`lang` 未写按音色前缀推导（bm_/bf_→en-gb、am_/af_→en-us、zf_/zm_→cmn）；中文 `core/tts/tts_zh.py`。生成、转写、停顿与 manifest 口径见第 2 步。
- 自检与计时：`cn.py check` 口径见 `steps/05-渲染.md`「机器检测与异常复查」，`flicker` 见 `steps/03-素材.md`；子命令自动记时到工程 `out/timing-log.jsonl`。
- 配乐依赖：`sh scripts/setup.sh deps music` 只装配乐 Python 依赖；采样库可选包默认不下载，确认后下载存 `core/audio/instruments/`；sampler 按乐器名渲染。声音规则见第 4 步「声音设计」。
- 字体子集离线下载失败时 `cn.py fonts` 明确报错非零退出，不回退系统字体；已有子集覆盖全部文本时离线直接通过。
