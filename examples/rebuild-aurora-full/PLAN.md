# 极光全片还原计划（daiying-caption-news）

数据来源（只读盘点，未修改）：原工程 `~/workspace/aurora-formation/full/index.html`（287 行）、`mix.py`（84 行）、`assets/`、`frames/`、`fonts/`（三者均为指向 `../` 同名目录的符号链接）；成片 `aurora_formation_v2_120s.mp4`（ffprobe：120.000s、1920×1080、24fps、H.264；音频 AAC 48kHz 单声道）；样片工程 `examples/rebuild-aurora/film.json` + `custom.js`（数据格式参考）。
原片画布 1920×1080；字幕/角标（bug）/渐变底由原 `caption()` 统一绘制，4.6s 后无字幕时段也保留渐变+角标「极光 AURORA」。

## 1. 全片镜头表（20 个逻辑镜头）

### 1.1 前 32 秒与样片工程对应关系（简述）

样片 6 个逻辑镜头 = 全片前 6 镜，时点一致：S01-hook 0–4.6（custom `auroraHook`）、S02-curtain 4.6–9.2（footage）、S03-wind 9.2–17.4（custom `auroraWind`，拆 a/b 子镜 9.2–14.2 / 14.2–17.4，`params.origin=9.2` 锚定）、S04-iss 17.4–19.3（footage）、S05-magnetosphere 19.3–26.0（custom `auroraMagnetosphere`，拆 a/b 19.3–22.3 / 22.3–26.0）、S06-freeze 26.0–32.0（freeze）。全片定格镜实际只到 31.0（31.0 切重联示意图），样片为凑 32 秒延到 32.0；全片还原应以 31.0 为切点。
注意：样片字幕 C01–C10 与全片 CAPS 第 1–10 条**时码不一致**（样片整体提前约 0.3–0.4s 且末条延至 32.0，另有 `inOffset` 0.75/0.35 两处），详见第 2 节末注。还原全片时前 10 条用哪套时码需拍板，不能混用。

### 1.2 32 秒之后（重点）及全表

| # | 起–止 (s) | 时长 | 类型 | 素材文件 | 标注文字 | 动画要点 |
|---|---|---|---|---|---|---|
| 1 | 0–4.6 | 4.6 | 实拍+数据钩子 | frames/hook（60 帧@12fps） | 「今夜北极上空的光，源头在」+ 数字滚轮 0→150,000,000「公里外」+ 英文行；右上 credit | 数字 0.15–0.95s ease-out 滚动，蜜黄底块；credit：Harriniva CC BY 3.0 |
| 2 | 4.6–9.2 | 4.6 | 实拍 | frames/curtain（60@12） | credit 同上 | 全屏 cover，contrast 1.07 / saturate 0.92 / brightness 0.98 |
| 3 | 9.2–17.4 | 8.2 | 示意图 | assets/sdo_38.jpg（太阳圆盘）、assets/earth_900.jpg（地球，14.2s 淡入） | 「太阳」「太阳风 · 每秒数百公里」「地球」 | 太阳左圆盘慢推（R 300→318）；140 黄粒子自 x=620 向右流，10.7s 后速度 260→520 px/s；3 支右向箭头正弦摆动 |
| 4 | 17.4–19.3 | 1.9 | 实拍 | frames/earth（36@12，只用前 1.9s） | 无 credit（见第 4 节） | 空间站视角地球/极光 |
| 5 | 19.3–26.0 | 6.7 | 示意图 | assets/earth_900.jpg | 「太阳风」「磁层」（引线）「地球」 | 地球 cx=1180,R=190；5 层磁力线 19.3–21.2 生长；110 粒子左→右、近地球上下偏转绕障 |
| 6 | 26.0–31.0 | 5.0 | 定格 | frames/freeze/f_001.jpg | 四角取景框；credit Harriniva | 推近 1→1.08（26–26.6s）后缓漂至约 1.12；音乐收薄（第 3 节） |
| 7 | 31.0–42.3 | 11.3 | 示意图（磁重联/磁尾储能） | assets/earth_900.jpg | 「太阳风」「地球」「磁尾 · 储存能量」 | 地球 cx 760→610（36–38s 左移）；7 条磁尾线向右拉至画面右缘；x=1500 处蜜黄辉光 34–42.3s 渐强（储能）；90 粒子左→右并向中线收拢 |
| 8 | 42.3–46.4 | 4.1 | 示意图（能量释放） | assets/earth_900.jpg | 「地球」「能量释放」 | x=1500 处扩散环 R 60→580、42.3–44.2s 淡出；70 绿粒子自磁尾向左、上下两路汇向两极；地球 cx 跳回 760（见第 5 节） |
| 9 | 46.4–50.1 | 3.7 | 示意图（螺旋沉降） | assets/earth_900.jpg | 「电子」「北磁极」「地球」 | 地球 cx=960,cy=560,R=260；110 绿粒子沿磁力线自上而下螺旋（横向摆动 ±14px）汇向北极；北极绿辉光呼吸 |
| 10 | 50.1–53.9 | 3.8 | 实拍 | frames/earth（自头重播） | 无 credit | 与第 4 镜同序列重用 |
| 11 | 53.9–58.5 | 4.6 | 示意图（极光卵） | assets/earth_900.jpg | 「北磁极」（引线）「极光卵」（引线）「地球」 | 地球 R=300；绿色椭圆环绕北极点（环半径 156、线宽 26±7 呼吸、透明度脉动） |
| 12 | 58.5–62.7 | 4.2 | 实拍 | frames/curtain2（64@8，只用前 4.2s） | credit Harriniva | — |
| 13 | 62.7–68.7 | 6.0 | 实拍+数据标注 | frames/altitude（56@8，用 6s） | 右侧高度尺 300/200/100/0 km；「极光层」 | 蜜黄带在 100–200km 刻度间 63.2–64.2s 向下生长；credit Harriniva |
| 14 | 68.7–75.3 | 6.6 | 示意图（碰撞激发） | 无（纯绘制） | 「电子」「氧 O · 氮 N」；原子符号 O/O/N/N/O | 5 个原子圆环（绿 O、红 O、蓝 N、粉 N、绿 O）69.6s 起每 0.85s 依次点亮辉光；60 黄电子左→右横穿 |
| 15 | 75.3–84.9 | 9.6 | 数据卡（颜色来源） | 无（纯绘制） | 标题「颜色从哪里来」；4 行：氧/100–200 km/绿色、氧/200 km 以上/红色、氮/高层大气/蓝色、氮/幕布下缘/粉红 | 行依次于 76.2/77.8/80.8/82.8s 滑入（0.7s）；83.5s 后蜜黄扫光带循环横扫 |
| 16 | 84.9–89.7 | 4.8 | 实拍 | frames/curtain2（自头重播） | credit Harriniva | 与第 12 镜同素材重用 |
| 17 | 89.7–97.3 | 7.6 | 实拍 | frames/curtain2（自 89.5 锚点近乎自头重播，用至约第 62 帧） | credit Harriniva | 同素材第三次使用 |
| 18 | 97.3–103.0 | 5.7 | 实拍 | frames/spruce（88@8，用 5.7s） | credit：HachiBoy · CC BY 4.0 | 云杉林上空极光 |
| 19 | 103.0–108.4 | 5.4 | 示意图（极光卵扩张） | assets/earth_900.jpg | 同第 11 镜 | 卵环半径 156→246（103–106.5s ease-out 扩张），「极光卵」标注随环右移 |
| 20 | 108.4–120.0 | 11.6 | 实拍+片尾标题 | frames/ending（104@8，用 11.6s） | 108.4–116 credit Harriniva；116s 起暗罩 0.42 + 标题「极光，是地球大气自己在发光」+ "The Aurora: Earth's Air, Lit From Within" + 素材署名行 | 标题 116–116.9s 淡入；字幕至 119.3，末 0.7s 只有渐变+角标 |

原工程分段渲染：`RANGES={1:[0,42],2:[42,84],3:[84,120],4:[84,103],5:[103,120]}`，成片由 part1+part2+part4+part5 拼接（part3 被 4+5 取代）。新技能还原无需沿用分段，但注意 42/84/103 三处原为渲染接缝。

## 2. 35 条分句字幕表

来源：`index.html` 的 `CAPS` 数组（硬编码起止秒、语块数组、关键词、英文）。下表中文按 film.json 格式转写：语块以 `|` 分隔、关键词以 `{}` 包裹。0–4.9s 无分句字幕（钩子英文行单独绘制）；119.3–120.0 无字幕。

| # | 起–止 (s) | 中文 | 英文 |
|---|---|---|---|
| 1 | 4.9–6.4 | 它出发时\|{不是光} | Not as light, |
| 2 | 6.4–9.3 | 而是一股\|{带电粒子流} | but as a wind of charged particles streaming from the Sun: |
| 3 | 9.3–10.9 | 这就是\|{太阳风} | the solar wind. |
| 4 | 10.9–14.4 | 每秒\|{数百公里} | It races through space at hundreds of kilometers every second, |
| 5 | 14.4–17.5 | 几天之后\|{抵达地球} | and after a few days, it reaches Earth. |
| 6 | 17.5–19.3 | 地球并非\|{毫无防备} | Earth is not defenseless. |
| 7 | 19.3–22.3 | 磁场形成\|{巨大护盾} | Its magnetic field forms a vast shield, |
| 8 | 22.3–26.0 | 磁层把太阳风\|{挡向两侧} | the magnetosphere, that turns most of the solar wind aside. |
| 9 | 26.0–28.7 | 护盾不只是\|{阻挡}风暴 | But the shield does not simply block the storm. |
| 10 | 28.7–31.0 | 它还会\|{收集能量} | It also collects its energy. |
| 11 | 31.0–36.0 | 太阳风磁场与地球磁场\|{相连} | When the wind's field links with Earth's own, in magnetic reconnection, |
| 12 | 36.0–40.3 | 能量注入磁层\|{储存在磁尾} | energy pours into the magnetosphere and is stored in its long tail, |
| 13 | 40.3–42.3 | 磁尾被拉向\|{背阳一侧} | stretched away from the Sun. |
| 14 | 42.3–46.2 | 然后能量\|{突然释放} | Then, often in sudden bursts, that energy is released. |
| 15 | 46.2–50.1 | 电子沿磁力线\|{被加速} | Electrons are accelerated along magnetic field lines, |
| 16 | 50.1–53.7 | 螺旋沉降\|{极地}周围 | spiraling down toward the regions around the magnetic poles. |
| 17 | 53.7–56.5 | 这就是极光\|偏爱{极地}的原因 | That is why auroras favour the poles. |
| 18 | 56.5–62.5 | 磁力线汇聚\|形成{极光卵} | Field lines converge there, guiding particles into auroral ovals. |
| 19 | 62.5–65.6 | {100–200 公里}\|高空 | About one hundred to two hundred kilometers overhead, |
| 20 | 65.6–68.5 | 电子撞击\|{氧和氮} | those electrons strike oxygen and nitrogen. |
| 21 | 68.5–72.5 | 碰撞使气体\|{被激发} | The collisions excite the gases, |
| 22 | 72.5–75.5 | 回落时\|释放能量{发光} | and as they settle back, they release the energy as light. |
| 23 | 75.5–77.6 | {颜色}\|由此而来 | The colors follow from that. |
| 24 | 77.6–80.6 | 这个高度氧\|发出{绿色} | At those heights, oxygen gives the familiar green. |
| 25 | 80.6–84.9 | 更高处氧\|发出{红色} | Higher still, above roughly two hundred kilometers, oxygen can glow red. |
| 26 | 84.9–87.4 | 氮\|带来{蓝色} | Nitrogen adds blue, |
| 27 | 87.4–89.7 | 下缘有时\|{粉红}镶边 | and along the lower edge, sometimes a pink fringe. |
| 28 | 89.7–92.6 | 粒子沿{磁力线}\|运动 | And because the particles follow magnetic field lines, |
| 29 | 92.6–97.1 | {光幕}垂落\|随磁场波动 | the glow hangs in curtains and arcs that ripple as the field changes. |
| 30 | 97.1–101.1 | 太阳爆发引发\|{地磁暴} | When a powerful eruption from the Sun drives a geomagnetic storm, |
| 31 | 101.1–104.7 | 极光卵\|{扩张} | the oval expands, carrying the lights far from the poles, |
| 32 | 104.7–108.2 | {低纬}天空\|也能看见 | sometimes into skies that almost never see them. |
| 33 | 108.2–111.3 | 极光{不是太阳}\|照亮夜空 | So an aurora is not the Sun shining on the night. |
| 34 | 111.3–114.7 | 是地球大气\|{自己在发光} | It is Earth's own air, glowing from within, |
| 35 | 114.7–119.3 | 能量跨越\|{1.5 亿公里}抵达 | lit by energy that crossed 150 million kilometers to get here. |

时码来源：`CAPS` 硬编码，原工程内无逐词时码文件（未找到 words/lines 类数据）；字幕边界与配音的对应方式在所读文件内无说明。样片 film.json 对第 1–10 条另有重定时（4.6–6.4 / 6.4–8.9 / 8.9–10.7 / 10.7–14.0 / 14.0–16.9 / 16.9–18.9 / 18.9–21.9 / 21.9–25.9 / 25.9–27.9 / 27.9–32.0，含两处 inOffset），与上表不同；全片还原须二选一并全片统一核对配音。

## 3. 配音、配乐、拟音

### 配音
- `mix.py` 引用 5 段配音文件 `../audio/voice/P1.wav` … `P5.wav`（相对 full/，即 `aurora-formation/audio/voice/`），混入起点：P1=0.4s、P2=17.7s、P3=53.9s、P4=75.3s、P5=108.4s。注意 P3/P4/P5 起点恰与镜头切点重合（53.9 极光卵、75.3 颜色卡、108.4 片尾）。
- 各段时长、采样率：所读文件内未找到（mix.py 做了重采样到 48kHz 的兼容处理）。样片 film.json 注明 P1/P2 为 Kokoro `bm_george`、语速 1.12、复用原文件；P3–P5 是否同音色同语速，所读文件内未找到，需向原工程音频目录核对（本次盘点范围外）。
- 混音处理：配音 `tanh(voice*1.6)*0.75` 软限幅；音乐在配音活跃段（|voice|>0.02、0.15s 平滑）压低至 45%（duck 1−0.55）；总线 `tanh(mix*1.05)`；单声道、48kHz、总长按 121s 生成（成片 120s）。

### 配乐（mix.py 全合成，无采样）
- 120 BPM，拍长 0.5s，小节 2s；根音每小节轮换 A2(110Hz)→F2(87.31)→G2(98)→A2，8s 循环（样片 film.json `music.chords` 即 Am/F/G/Am 每 2s 一格，全片需延至 60 格）。
- 织体：kick 每 2 拍（1s）一次；hat 在每拍 +0.25s（第 8 拍为开镲）；八分音符贝斯（根音，第 4 拍 +0.25 处升五度）；马林巴式 16 分音符稀疏旋律（音阶 A C E G A C E ×2，`(beat*4+s16)%3!=1` 跳过）；每小节 2s 低音铺底。
- 收薄点（thin）：26.0–32.0（定格段；全片定格镜 26–31，收薄延至 32 覆盖重联镜开头 1s）与 114.5s 至结尾。收薄时停 kick/hat/马林巴/贝斯后半拍，只留每拍贝斯（增益 0.30，正常 0.42）+ 铺底。注意 mix.py 注释写「hard stop / silence」，实际代码并非静默——还原以代码为准。样片 film.json `thin:[[26,32]]`，全片需加 `[114.5,120]`。
- 重击（hits）：0s 钩子（kick 增益 1.2 + 110Hz 长音）；42.3s 能量释放（kick 1.3 + 220Hz）；114.5s 结尾和弦（110 / 164.81 / 220Hz，3.5s）。样片 film.json `hits` 只有 `hook:0`，42.3 与 114.5 两处在新技能数据格式中的表达方式未在样片中出现，需确认。
- 结尾无淡出：贝斯+铺底持续到 121s 生成终点，成片在 120s 截断。

### 拟音
- 实际混入的只有数字滚轮 tick：0.15–0.95s、每 0.045s 一记 1800Hz 短音（样片 film.json `foley:[{t:0.15,d:0.8,type:"rattle"}]` 对应此项）。
- `index.html` 的 `window.EV` 标注了 whoosh 事件（9.2、19.3s）与 cut/freeze/counter，但 mix.py 中 whoosh 函数只定义、从未调用，成片无 whoosh；风声底（wind bed）算了但增益为 0（注释：观众分辨不出是什么）。还原时不要按 EV 补 whoosh/风声。

## 4. 素材清单与授权

### frames/（实际文件，9 个序列共 541 帧，约 31MB）
| 序列 | 帧数 | 采样率（index.html） | 分辨率 | 全片使用 |
|---|---|---|---|---|
| hook | 60 | 12fps | 1440×810 | 镜 1 |
| curtain | 60 | 12fps | 1440×810 | 镜 2 |
| sun | 72 | 12fps | 1440×810 | **未使用**（仅被 PARTSEQS 加载，render 从不绘制；太阳用 sdo 静图） |
| earth | 36 | 12fps | 1440×810 | 镜 4、10（重播） |
| freeze | 1 | — | 1440×810 | 镜 6 |
| altitude | 56 | 8fps | 1280×720 | 镜 13 |
| curtain2 | 64 | 8fps | 1152×648 | 镜 12、16、17（三用） |
| spruce | 88 | 8fps | 1152×648 | 镜 18 |
| ending | 104 | 8fps | 1152×648 | 镜 20 |

### assets/（25 个文件，约 2.3MB；全片实际只用 2 个）
- 使用中：`earth_900.jpg`（900×900，地球圆盘贴图）、`sdo_38.jpg`（1920×1080，太阳圆盘贴图）。
- 未使用（23 个，疑为选片/对照残留，还原不需要）：australis_15/31、borealis_69/91/123、caption_crop、iceland_1–8、look_bg1/2、peek_australis/borealis/cira/sdo/space/spruce、spruce_16。

### fonts/
`InterTight.ttf`（568KB）、`NotoSansSC-900-sub.woff2`（149KB，子集）。样片工程已改用技能自带字体子集，全片还原时字幕新字（如「磁尾」「卵」「氮」）须确认子集覆盖——原全片子集字符表在所读文件内未找到。

### 授权（以画面内 credit 与片尾署名为准）
- Harriniva Hotels & Safaris · CC BY 3.0：hook、curtain、freeze、curtain2、altitude、ending 序列（各镜右上 credit）。
- HachiBoy · CC BY 4.0：spruce 序列。
- NASA（公有领域）：片尾署名行列出；推定对应 earth 序列与 sdo/earth 静图，但 earth 镜（4、10）画面内**无 credit**，逐素材授权对应表在所读文件内未找到，还原时建议给 earth 镜补 credit 或核对原始出处后再定。

## 5. 示意图方向逻辑核对点

总原则：太阳在左、太阳风水平向右；磁尾向右（背阳）；释放后电子向左回地球、再沿磁力线向下沉降极地。逐镜核对（原片含糊处标 ⚠）：

- **镜 3 太阳风**：粒子 x=620 起向右流、3 支箭头向右，一致。⚠ 粒子流全高分布（y 70–830）、地球 14.2s 淡入后粒子从地球右侧继续涌出，观感像穿过地球；且加速时点 10.7s 比字幕「每秒数百公里」10.9s 早 0.2s。还原时粒子应在地球处被遮挡/绕开或止于地球左缘。
- **镜 5 磁层**：粒子左→右、近地球上下偏转，一致。⚠ 无箭头，方向只靠运动；偏转公式在进入/离开影响区时粒子 y 位置跳变（`px<cx+R*1.2` 后突然取消推力），且粒子最终仍穿到右缘，与「挡向两侧」字幕不完全吻合（应沿磁层两侧向右后方流走并弱化）。磁力线无箭头、无 N/S 极性标注。
- **镜 7 重联/磁尾**：磁尾线向右拉、辉光在右（储能），方向与「背阳一侧」一致。⚠ 画面内无太阳，「太阳风」标注在左是唯一方向线索；粒子只流到 x≈890 就回绕消失，到不了右侧储能区，「相连/注入」无视觉落点；无反向的太阳风磁场线，重联点不可见。时序错位：储能辉光 34s 起（字幕「储存在磁尾」36.0 起）、地球左移 36–38s（字幕「磁尾被拉向背阳」40.3 起），画面均提前于旁白。
- **镜 8 能量释放**：绿粒子自右（磁尾）向左汇向两极，与镜 7 流向相反——叙事上正确（能量回注），但 ⚠ 无箭头、与前镜粒子同为横向运动，观众易误读为太阳风反向；且粒子相位随机、开场即布满全程，不是「释放后才出发」。⚠ 地球 cx 由镜 7 末的 610 跳回 760，切点画面跳动，还原须统一。
- **镜 9 螺旋沉降**：粒子自上而下、左右两路汇向北极，一致。⚠ 只画北极（字幕「极地周围」为复数）；「电子」标注在左上、无引线，与粒子群无对应；粒子轨迹是近似正弦摆动，不严格贴合所绘磁力线；字幕「螺旋沉降」50.1s 起时画面已切实拍（镜 10），沉降画面实际配的是「被加速」一句。
- **镜 11/19 极光卵**：椭圆环绕北极点、扩张方向向外，一致。⚠ 无南极卵；环画在地球盘面上、透视含糊（像贴在表面而非高空）；镜 19 字幕「低纬天空也能看见」时无纬度线/地名参照，扩张到什么程度算低纬无从判断。镜 11 在 58.5s 切实拍，字幕 18「形成极光卵」后半（58.5–62.5）配的是光幕实拍。
- **镜 13 高度尺**：刻度上高下低（300→0km），蜜黄带落在 100–200km 间，与字幕一致。⚠ 带的位置与实拍画面中光幕实际位置无引线对应，纯属示意叠加；字幕 19 于 62.5s 起、镜头 62.7s 才切入，晚 0.2s。
- **镜 14 碰撞**：电子左→右横穿原子群，方向与太阳风来向一致。⚠ 电子穿原子而过、不停不停偏，原子点亮顺序（69.6s 起每 0.85s 一个）与电子到达时刻无关；原子环从一开始就是彩色，「激发后才发光」只靠辉光强弱区分；字幕 22「回落时释放能量发光」（72.5–75.5）期间辉光不减反增（末原子 73.0s 才点亮），无回落/放光动作。红 O 在上、粉 N 在下，隐含高度编码但无标注，与镜 15 的行序也对不上。
- **镜 15 颜色卡**：无方向问题，但 ⚠ 行出现时刻全面提前于旁白：绿行 76.2（字幕绿 77.6）、红行 77.8（字幕红 80.6）、蓝行 80.8（字幕蓝 84.9，画面上已切走）、粉行 82.8（字幕粉红 87.4）——即蓝/粉两行在旁白讲到时画面已是实拍光幕，数据卡只真正配上了绿/红两句。行序绿→红→蓝→粉非高度序（红最高却排第二），还原时或改行序或加高度轴说明。

## 6. 共享组件可直接驱动 vs 需定制

依据样片工程已实际用到的共享库接口（`custom.js` 注入的 components：footage、veil、hook、backdrop、discImage、particleField、flowArrows、diagramLabel、fieldLines、glowDisc；film.json 的 shot type：footage、freeze、custom）。共享库本身不在本次盘点范围内，以下分类以样片用法为据，未在样片出现的组件能力标「未验证」。

### 可直接驱动（只写 film.json 数据）
- footage：镜 2、4、10、12、16、17、18（curtain/earth/curtain2/spruce 序列，含 credit 字段）。
- freeze：镜 6（样片 S06 参数改 b=31.0）。
- 已有 custom 种类复用：镜 1 `auroraHook`、镜 3 `auroraWind`、镜 5 `auroraMagnetosphere`（样片 custom.js 原样带入；镜 3/5 仍需按单镜时长校验拆 a/b 子镜）。

### 需新增 custom 种类（写 custom.js 选题逻辑，底层仍拼共享组件）
| 新种类 | 镜 | 拼装的共享组件 | 备注 |
|---|---|---|---|
| auroraReconnection | 7 | backdrop、discImage、fieldLines、particleField（水平向右）、glowDisc、diagramLabel | 11.3s 须拆 2–3 子镜（origin 锚定）；磁尾线、储能辉光为选题绘制 |
| auroraBurst | 8 | backdrop、discImage、fieldLines、particleField（向左汇极，方向与太阳风相反，须显式参数）、diagramLabel | 扩散环为选题绘制 |
| auroraSpiral | 9 | backdrop、discImage、fieldLines、glowDisc、diagramLabel | 螺旋沉降粒子轨迹（沿线参数化）particleField 未验证能否表达，预计需选题内自绘粒子 |
| auroraOval | 11、19 | backdrop、discImage、diagramLabel | 椭圆环+呼吸/扩张参数（expand 0→1 两镜共用一种类） |
| auroraAltitude | 13 | footage + 选题绘制高度尺/蜜黄带 | 叠加层模式，样片未出现，未验证 footage 之上叠绘的接口 |
| auroraCollision | 14 | backdrop、particleField（水平向右）、diagramLabel | 原子圆环/点亮时序为选题绘制 |
| auroraColorCard | 15 | backdrop | 行卡片/扫光为选题绘制；9.6s 须拆子镜 |
| auroraEnding | 20 | footage + 标题/署名叠加 | 11.6s 须拆子镜；标题组件未在样片出现，未验证 |

### 预计数据量（估算）
- film.json：20 逻辑镜拆子镜后约 26–28 条 shots（镜 3、5、7、15、17、20 拆分）、35 条 captions、music chords 60 格 + thin 2 段 + foley 1 条 + hits 1–3 处、voice starts 5 条；文件约 900–1100 行（样片 388 行对应 8 shots/10 captions/16 chords）。
- custom.js：现有 3 种类（75 行）+ 新增 8 种类，估计总量 250–350 行。
- 素材链接：沿用样片做法把序列按 30fps 展开索引，唯一序列 7 个（hook/curtain/earth/curtain2/altitude/spruce/ending）+ freeze 静图，展开后约 1,500 个帧链接（源帧 469 张）；静图 2 张（earth_900、sdo_38）。sun 序列与 23 个未用 assets 不带入。
- 配音：P1–P5 五个 wav 复用原文件（样片已带 P1/P2，P3–P5 待补，时长/音色待核对，见第 3 节）。
