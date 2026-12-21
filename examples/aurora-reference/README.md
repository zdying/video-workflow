# 极光对照基准与前 32 秒样片重建输入清单

基准片：`~/workspace/aurora-formation/aurora_sample_32s_v2.mp4`（1920×1080、24 fps、32.0 秒）
整片：`~/workspace/aurora-formation/full/out/video.mp4`（1920×1080、24 fps、120.0 秒，与 `aurora_formation_v2_120s.mp4` 同长）
原工程：`~/workspace/aurora-formation/full/index.html`（单文件 canvas，287 行）+ `full/mix.py`
登记：`~/workspace/aurora-formation/{CREDITS.md,FACTS.md,SCRIPT.md,SOURCES.jsonl,STORYBOARD.md}`

本目录只放对照抽帧与本清单，未改旧片、未下载新素材、未改技能代码。

## 重要差异：样片 ≠ 整片前 32 秒（重建前必须定口径）

亲自抽帧对照确认：样片与整片镜头画面、切点基本一致，但字幕版本不同。

- 样片字幕是旧版合并长字幕，如 5.5 秒「它出发时不是光 是一股{粒子流}」、16 秒「几天后抵达地球 地球并非{毫无防备}」、21 秒「磁场形成{护盾}挡开太阳风」、27–32 秒「护盾还会{收集能量}」一条挂满定格段。
- 整片 `full/index.html` 的 `CAPS` 已按代应规则拆分句（见下表），且定格段为 26–31 秒、31 秒起已切磁重联示意；样片定格延续到 32 秒收尾。
- 同一时刻 PSNR 对照：2.5 秒完全一致（inf），12.5 秒 53.5 dB（近一致），21.0 秒 20.6 dB、29.5 秒 20.8 dB（字幕不同所致）。

建议口径：画面/切点/配音/配乐按样片，字幕分句用整片 `CAPS` 的拆分版（符合现行技能规则：分句一条一条出、不合并）。若要逐帧复刻样片字幕，则与现行字幕规则冲突，须代应另行拍板。

## 一、前 32 秒镜头表（重建输入）

切点取自 `full/index.html` 渲染分发（`t<4.6 hook / <9.2 curtain / <17.4 wind / <19.3 earth / <26 magnetosphere / <31 freeze`，样片定格延至 32.0）。

| # | 时段 | 类型 | 画面与素材文件 | 许可证/署名 | 字幕分句（整片拆分版，{ }=黄块关键词） |
|---|---|---|---|---|---|
| 1 | 0–4.6 | 钩子/大数字 hook（实拍底） | 极光延时帧序列 `aurora-formation/frames/hook/f_001–060.jpg`（1440×810，12 fps 播放，放大 1.33× 到 1920×1080）；引子行「今夜北极上空的光，源头在」+ 黄块大数字 0→150,000,000 滚动（0.15–0.95 秒 ease-out）+「公里外」+ 英文行 | 原始素材 `raw/borealis.webm`（1920×1080、128.2 秒）Harriniva Hotels & Safaris，CC BY 3.0，右上角署名「视频 Harriniva Hotels & Safaris · CC BY 3.0」 | 钩子自带中英行，无字幕卡（与 lib hook 的 `params.en` 不可叠加规则一致） |
| 2 | 4.6–9.2 | 实拍 footage | 极光幕布延时 `frames/curtain/f_001–060.jpg`（1440×810，12 fps） | 同上 borealis，CC BY 3.0，右上角署名 | 4.9–6.4「它出发时\|{不是光}」/ Not as light,；6.4–9.3「而是一股\|{带电粒子流}」/ but as a wind of charged particles streaming from the Sun: |
| 3 | 9.2–17.4 | 定制示意 custom: solar-wind | 星空底（代码）+ 左侧太阳圆盘（真实图 `assets/sdo_38.jpg` 1920×1080 裁圆，慢推 R 300→318）+ 140 个黄色粒子向右流（10.7 秒后加速 260→520 px/s）+ 3 支黄箭头 + 标注「太阳」「太阳风 · 每秒数百公里」；14.2 秒起右侧淡入地球圆盘（`assets/earth_900.jpg` 900×900 裁圆）+「地球」 | 太阳图源自 `raw/sdo.mp4`（NASA GSFC SDO，1920×1080、49.3 秒，NASA 媒体一般不受版权保护，登记为公有领域）；地球图源自 `raw/earth.jpg`（Apollo 17，NASA，3000×3002，公有领域） | 9.3–10.9「这就是\|{太阳风}」；10.9–14.4「每秒\|{数百公里}」；14.4–17.5「几天之后\|{抵达地球}」 |
| 4 | 17.4–19.3 | 实拍 footage（空间站） | ISS 南极光帧序列 `frames/earth/f_001–036.jpg`（1440×810，12 fps） | 原始素材 `raw/australis.webm`（1920×1080、49.6 秒）NASA Scientific Visualization Studio，公有领域，无署名要求（画面无 credit） | 17.5–19.3「地球并非\|{毫无防备}」/ Earth is not defenseless. |
| 5 | 19.3–26.0 | 定制示意 custom: magnetosphere | 星空底 + 地球圆盘（earth_900，R=190，中心 1180,480）+ 10 条蓝色磁力线贝塞尔曲线生长（19.3–21.2 秒）+ 110 个黄色粒子被推开绕行 + 标注「太阳风」「磁层」（引线）「地球」 | 地球图 NASA 公有领域（同上）；其余代码绘制 | 19.3–22.3「磁场形成\|{巨大护盾}」；22.3–26.0「磁层把太阳风\|{挡向两侧}」 |
| 6 | 26.0–32.0（整片 26–31） | 定格 freeze（实拍底） | 定格帧 `frames/freeze/f_001.jpg`（1440×810）慢推 1.0→1.08→+0.05 + 黄色四角取景框展开（26–26.5 秒） | borealis，CC BY 3.0，右上角署名 | 整片：26.0–28.7「护盾不只是\|{阻挡}风暴」；28.7–31.0「它还会\|{收集能量}」。样片：合并为一条「护盾还会{收集能量}」挂到 32 秒 |

角标全程：左上黄块「极光 AURORA」（x96 y52，高 46，900 字重 30px）。渐变：底部 y560→1080 黑 0→84%，顶部 200px 黑 55%→0。调色：`contrast(1.07) saturate(0.92) brightness(0.98)`。字幕：中文 900 字重 88px 基线 y948、英文 500 字重 33px 基线 y1014、x120 左对齐；入场错峰 0.22、入场 0.38、缩放 1.12→1、黄块展开 0.30 且前后留 24px 间距、无阴影、英文淡入 0.40——即现行定版参数。

### 配音（前 32 秒）

- 文件：`aurora-formation/audio/voice/P1.wav`（16.623 秒，0.4 秒起，至约 17.0 秒）、`P2.wav`（35.471 秒，17.7 秒起，样片只用到约 30.3 秒「…collects its energy.」为止，其后至 32 秒无配音）。
- 音色：Kokoro `bm_george`，语速 1.12，en-gb；文本见 `audio/voice/lines.json`（数字拼写朗读），词级时码 `audio/voice/words.json`（P1/P2 相对各段起点，首词有 -0.6 秒偏移需注意），段时长 `dur.json`。
- P1 文本：The light over the Arctic tonight began one hundred and fifty million kilometers away. Not as light, but as a wind of charged particles streaming from the Sun: the solar wind. It races through space at hundreds of kilometers every second, and after a few days, it reaches Earth.
- P2 前半：Earth is not defenseless. Its magnetic field forms a vast shield, the magnetosphere, that turns most of the solar wind aside. But the shield does not simply block the storm. It also collects its energy.

### 配乐/拟音（`full/mix.py`，程序合成，48 kHz）

- 120 BPM 脉冲：kick（偶数拍）+ hat（偏移 0.25 秒）+ 八分电贝斯 + 十六分马林巴式固定音型 + 每小节低音铺底；和弦根音 A2/F2/G2/A2 循环；旁白下 ducking 约 55%。
- 钩子重击：0 秒 kick + 110 Hz 低音。
- 数字滚轮拟音：0.15–0.95 秒每 45 ms 一 tick（代应已确认保留类）。
- 定格段 26–32 秒：kick/hat/马林巴停，只剩贝斯与铺底（不是全静默）；风声底增益为 0（已按代应意见去掉，代码里保留但 `wind_gain=0`）。
- whoosh 函数已定义但全片未调用；无铃音/叮声。重建时不要自行加回。
- 整片混音文件 `full/mix.wav`（121 秒）；样片音频为其前 32 秒口径。

### 字体

`aurora-formation/fonts/NotoSansSC-900-sub.woff2`（子集，仅 900）+ `InterTight.ttf`（可变字体全量）。新技能 lib 默认字体族 SC9/SC5/IT8/IT5，重建工程需备齐子集或映射，缺字须为 0。

## 二、通用组件（lib 可替代） vs 极光专属（定制镜头）

lib 已有（`lib/caption-news.js`，见 `docs/COMPONENTS.md`）：字幕卡、角标、来源标签、署名、渐变遮罩、账本底、等宽数字、大数字、hook、footage、photo、折线/条形图、split、grid、freeze、mapRoute、document、title、end、封面、lowerThird；`lib/timeline.mjs` 有校验与分句编译。

前 32 秒映射：

- 直接替代：镜 1 hook（大数字滚动+引子+英文行，注意 hook 英文行与字幕卡不可同现）、镜 2/4 footage（帧序列）、镜 6 freeze（定格+角框，lib freeze 另有 timecode chip，原片没有，须关掉或接受差异）、全部字幕卡/角标/署名/渐变。
- 定制镜头（custom 注册，不改 lib）：镜 3 太阳风示意（太阳圆盘裁切+粒子流+箭头+地球淡入+标注）、镜 5 磁层示意（磁力线生长+粒子绕行+引线标注）。两者共用子件：星空底、真实图裁圆（earthDisc）、粒子系统、标注 label——建议在工程 `custom.js` 内做共享 helper，两个 custom kind 共用。
- 声音：配乐/拟音不在 lib 画面组件内，走技能 core 音频链；原 `mix.py` 是极光专属编曲（根音循环、定格停鼓、滚轮 tick 时点），重建需按新工程音频接口重写或移植参数，不能直接当通用组件。

## 三、素材总盘点（已登记授权，含整片与备选）

极光工程 `SOURCES.jsonl` + `CREDITS.md` 登记 6 项，原始文件都在 `aurora-formation/raw/`：

| 素材 | 文件 | 来源/作者 | 许可证 | 规格 | 用途/复用判断 |
|---|---|---|---|---|---|
| borealis 拉普兰极光延时 | raw/borealis.webm | Harriniva Hotels & Safaris / Wikimedia Commons | CC BY 3.0（须署名） | 1920×1080，128.2 秒 | 开场/幕布/定格/高度/结尾多处帧序列来源；示例实拍首选，同一源全片 ≤3 处规则下整片已多处复用不同段，重建照原片即可 |
| spruce 紫色极光 | raw/spruce.webm | HachiBoy / Wikimedia Commons | CC BY 4.0（须署名） | 4928×3264，19.8 秒 | 地磁暴段（97.3–103 秒）帧序列 `frames/spruce` 88 帧；前 32 秒不用 |
| australis ISS 南极光 | raw/australis.webm | NASA SVS | 公有领域 | 1920×1080，49.6 秒 | 镜 4 及 50.1–53.9 秒 earth 序列 |
| sdo 太阳实拍 | raw/sdo.mp4 | NASA GSFC（images.nasa.gov） | NASA 媒体，一般不受版权保护 | 1920×1080，49.3 秒 | 静态裁切 `assets/sdo_38.jpg` 做太阳圆盘；`frames/sun` 72 帧序列已备但整片代码未用 |
| earth 阿波罗 17 地球图 | raw/earth.jpg | NASA/Apollo 17 crew | 公有领域 | 3000×3002 | `assets/earth_900.jpg`（900×900）示意图地球圆盘底图 |
| iceland 冰岛延时 | raw/iceland.webm | G. Edward Johnson / Wikimedia Commons | CC BY 4.0 | 1920×1080，8.4 秒 | 已弃用（云厚光弱，见 STORYBOARD.md），不要复活 |

派生帧序列（`aurora-formation/frames/`，均 1440×810）：hook 60、curtain 60、sun 72、earth 36、altitude 56、curtain2 64、spruce 88、ending 104、freeze 1。播放帧率：hook/curtain/sun/earth 12 fps，其余 8 fps。放大到 1920 为 1.33×，在风格上限 1.5× 内。

技能内素材：`reference/demo/` 只有演示源码与登记（`CREDITS`/`SOURCES.md` 列蜜蜂片素材与许可证），素材文件本身不在技能包内，不能直接复用画面；`examples/regression-film/assets/photo.jpg`（1920×1080）与 `document.png`（1400×1800）均为代码绘制示意、无第三方版权，文案数字是示意数据，只验证流水线，不可当真实素材/事实。

鸟工程地图底图：`bird-navigation/raw/bluemarble.jpg`（3840×1920）NASA Visible Earth「Whole world - land and oceans」（Blue Marble），公有领域，登记于 `bird-navigation/SOURCES.md` 与 `produce/CREDITS.md`；派生全屏底图 `produce/assets/map_pacific.jpg`、`map_atlantic.jpg`（均 1920×1080，墨卡托裁切调色、无国界）。极光片没有地图镜，此底图只作 lib mapRoute 的可用性证据，不进极光重建。

月球工程登记（`moon-far-side-v2/CREDITS`、`SOURCES-v2.md`）全部为 NASA/公有领域素材，与极光重建无关，仅确认登记格式一致。

## 四、对照抽帧清单（本目录，亲自打开检查过）

整片代表帧（1920×1080，源 `full/out/video.mp4`）：

| 文件 | 时刻 | 镜头类型 | 质感要点 |
|---|---|---|---|
| 01-hook-big-number.jpg | 2.5 | 钩子/大数字+实拍 | 黄块满宽大数字、引子小字在上、英文行在下、底部渐变压暗湖面、右上署名 chip |
| 02-real-curtain.jpg | 6.0 | 实拍+字幕卡 | 幕布占上半、字幕左下、关键词黄块间距正常 |
| 03-solar-wind-diagram.jpg | 13.0 | 定制示意（太阳风） | 真实太阳圆盘质感强；粒子为规则斜列点阵、箭头扁平，深蓝星空底偏空 |
| 04-magnetosphere-diagram.jpg | 24.0 | 定制示意（磁层） | 真实地球+细蓝磁力线，线条无辉光、标注小而远，画面中部偏空 |
| 05-freeze-turn.jpg | 29.5 | 定格+字幕 | 黄角框、实拍云层与幕布，字幕拆分版 |
| 06-real-curtain-oval-caption.jpg | 60.0 | 实拍+字幕 | 紫绿幕布+松林剪影，字幕讲极光卵但画面无环形标注（图文对应弱） |
| 07-altitude-ruler-real.jpg | 66.0 | 实拍+高度标尺 | 右侧标尺 0/100/200/300 km + 黄色极光层块，标尺贴右缘、字小 |
| 08-collision-diagram.jpg | 71.0 | 定制示意（碰撞） | O/N 彩色描边圆+径向辉光（绿最亮）、黄色电子点散布；元素稀疏、圆内空、无轨迹线——与代应截图一致，是质感短板 |
| 09-color-ledger.jpg | 84.0 | 账本/数据卡（颜色表） | 深蓝底+半透明行面板+左侧色条，行距大、右半空；83.5 秒后有半透明黄竖条扫过（截图中的竖条即此 sweep，易误读为渲染瑕疵）；无账本横线/红边距、无来源标签 |
| 10-real-spruce-purple.jpg | 100.0 | 实拍（紫色极光） | 粉紫幕布满幅、署名 HachiBoy CC BY 4.0 |
| 11-ending-caption-real.jpg | 113.0 | 实拍+结论字幕 | 斜幕布+湖面倒影，字幕回扣 |
| 12-end-card.jpg | 118.0 | 片尾 | 居中大标题+英文副题黄字+底部素材署名小字；但结论字幕卡仍在左下与署名行重叠挤压，角标仍在——片尾版式短板 |

样片前 32 秒对照帧（源 `aurora_sample_32s_v2.mp4`，新旧同刻对照用）：`sample32-t00.5-hook-rolling.jpg`（数字滚动中 123,303,223）、`t02.5-hook`、`t05.5-curtain`、`t08.0-curtain`、`t10.0-wind`、`t12.5-wind`、`t16.0-wind-earth`、`t18.5-earth-real`、`t21.0-magnetosphere`、`t24.0-magnetosphere`、`t27.0-freeze`、`t29.5-freeze`、`t31.5-freeze-end`。注意样片字幕为合并版（见上差异节），对照时以画面/切点为准、字幕以整片拆分版为准。

代应两张截图对应：碰撞镜（约 70.2 秒）与颜色账本镜（约 82–84 秒，含黄色 sweep 竖条），与 08/09 号帧一致。

质感总评（对照 STYLE.md）：实拍与字幕卡是强项（渐变、字阶 88/33、黄块、角标、署名齐）；示意图是短板——星空底为纯色 #0B1020+方点星、无渐变层次，粒子点阵规则感强，磁力线/原子圆无辉光或辉光不均，面板为半透明平涂、无账本纹理，标注字号 40px 偏小且与元素距离远。缓动：字幕与黄块已是定版参数；示意元素多为线性/匀速运动（粒子匀速、sweep 匀速），缺 ease 与呼吸感。极光片无地图镜、无文件镜，lib 的 mapRoute/document 在此片无法验收。

## 五、120 秒整片重建覆盖缺口（评估）

整片镜头分发（`full/index.html`）：hook 0–4.6、curtain 4.6–9.2、wind 9.2–17.4、earth 17.4–19.3、magnetosphere 19.3–26、freeze 26–31、reconnection 31–42.3、burst 42.3–46.4、spiral 46.4–50.1、earth 50.1–53.9、oval 53.9–58.5、curtain2 58.5–62.7、altitude 62.7–68.7、collision 68.7–75.3、colorCard 75.3–84.9、curtain2 84.9–97.3（两段）、spruce 97.3–103、oval 扩张 103–108.4、ending 108.4–120（116 秒起片尾卡）。

- lib 直接覆盖：全部实拍段（hook/curtain/earth/curtain2/spruce/ending 底）、freeze、字幕/角标/署名/渐变、片尾 end（版式需处理字幕重叠，见 12 号帧）。
- 需定制镜头（custom）：wind、magnetosphere、reconnection（磁尾拉伸+储能辉光）、burst（释放环+极向粒子）、spiral（电子螺旋沉降+极光辉光）、oval（极光卵椭圆环+标注，含扩张版）、altitude（实拍+标尺叠加，可做 custom 或 footage+overlay）、collision（原子圆+辉光+电子流）、colorCard（行面板逐行点亮+色条+sweep；lib ledger 是账本底+数字行，与此表结构不同，硬套会变形，建议 custom 或扩展 ledger 行类型）。
- 配音 P3（53.9 起）/P4（75.3 起）/P5（108.4 起）文件齐，词级时码齐；配乐全程同一 `mix.py` 逻辑（42.3 秒爆发重击、114.5 秒后收束和弦、定格停鼓）。
- 缺口结论：整片重建无素材缺口（帧序列、静态图、配音、登记全齐），缺口全在定制示意图数量（8 类）与质感提升（辉光/粒子/面板/标注）；mapRoute、document、split、grid、图表类 lib 组件在极光片中无对应镜头，整片重建也验收不到，须靠 regression-film 或后续新片覆盖。
