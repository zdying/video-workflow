# 极光 32 秒样片重建（rebuild-aurora）

基准：`~/workspace/aurora-formation/aurora_sample_32s_v2.mp4`（1920×1080、24fps、32.0 秒）。
用新技能共享库（lib/caption-news.js）+ 模板数据（film.json）+ 定制镜头（custom.js）还原：
同文稿、George 配音、素材、镜头、配乐参数；画面由共享组件驱动，不复制原工程代码。
只做前 32 秒，不含 32 秒之后镜头。

## 镜头覆盖（6 个逻辑镜，8 个子镜条目）

| 逻辑镜 | 时段 | 实现 |
|---|---|---|
| S01 钩子大数字 | 0–4.6 | custom auroraHook 包装 lib hook 组件（实拍底 + 150,000,000 滚动；锚定滑出时点还原硬切） |
| S02 实拍幕布 | 4.6–9.2 | lib footage（borealis 帧序列） |
| S03 太阳风示意 | 9.2–17.4 | custom auroraWind（拆 a/b 子镜，origin 锚定连续） |
| S04 ISS 实拍 | 17.4–19.3 | lib footage（australis 帧序列） |
| S05 磁层示意 | 19.3–26.0 | custom auroraMagnetosphere（拆 a/b 子镜） |
| S06 定格 | 26.0–32.0 | lib freeze（全幅角框，timecodeChip 关） |

太阳风 8.2 秒、磁层 6.7 秒超过单镜约 6 秒校验上限，故在地球淡入点（14.2 秒）与
字幕切点（22.3 秒）拆子镜；custom 以 params.origin 为动画零点，切点画面不跳。

## 字幕取舍：有意差异候选（须代应拍板，不默默改）

样片字幕是旧合并版，整片是拆分版，两者逐秒不可同时满足：

- 样片合并例：5.5–10 秒「它出发时不是光 是一股粒子流」、16–19 秒「几天后抵达地球
  地球并非毫无防备」、21–26 秒「磁场形成护盾挡开太阳风」、27–32 秒「护盾还会收集能量」
  一条挂满定格段（英文亦合并）。
- 本工程取整片拆分版 10 条（C01–C10）：分句一条一条出、与配音逐句对应，符合现行
  定版规则（禁止合并长字幕提前显示）。理由：分句规则是代应已定的硬规则，样片合并版
  正是被该规则淘汰的旧版；逐秒可比性靠同切点、同画面、同配音保证，字幕差异逐条可列。
- 唯一向样片靠拢的调整：末条 C10「它还会收集能量」由整片 28.7–31.0 延长到 32.0，
  因样片定格段延至 32 秒收尾；仍是单句、不合并，29.5/31.5 秒与样片同文可比。
- 若代应要求逐字复刻样片合并字幕，须另行拍板豁免分句规则，改 film.json captions 即可。

## 其他有意差异（共享库默认值 vs 样片）

- fps 30（技能定版）vs 样片 24；帧序列原 12fps 播放已展开为 30fps 索引，节奏一致。
- 示意图底：共享深蓝渐变 + 星尘辉光 vs 样片纯色底 + 方点星；粒子为圆点斜向点阵流
  （与样片同类）；天体圆盘带收敛后的大气辉光环与明暗界，不吃深蓝调色叠层。
- 实拍调色叠层（青色罩 + 暗角）为共享默认但已收敛，亮度向样片对齐。
- 钩子：黄块渐变 + 扫光 vs 样片平涂黄块；数字滚动时段对齐 0.15–0.95 秒
  （0.5 秒同刻数字同为 123,303,223）。lib hook 末 0.28 秒滑出无关闭参数，
  custom 包装以合成镜头锚定滑出起点，还原样片 4.6 秒硬切。
- 定格：角框位置对齐样片（90,90–1830,790），但 lib 角框自外向内收拢入场、带辉光，
  样片为四角展开；推近 1.08+0.05 与样片一致，去饱和已关（saturate=1）。
- 角标：meta.bugStyle=simple 还原样片单黄块「极光 AURORA」；署名 chip 版式为共享默认。
- ISS 段样片无署名（NASA 公有领域），本工程同样不上屏署名，登记在 CREDITS/SOURCES；
  validate 会给该镜 credit 缺失警告，属有意保留。validate 另有单镜偏长警告（钩子/幕布
  4.6 秒、太阳风子镜 5 秒、定格 6 秒，均持续有动作）与 footage 占比 20% 警告——
  统计只算 type=footage，钩子底与定格实拍未计，实际实拍画面 17.1/32 秒约 53%。
- 字幕时点：按词级时码对齐开口（提前 0.2 秒规则），相邻条 t1=后条 t0 无空档；
  C01/C02 受钩子切点 4.6 秒 + 最短停留 1.8 秒约束，C02 入场晚于开口（6.4 vs 6.0 秒），
  精确对齐会使 C01 只停留 0.9 秒不过校验，属拆分版固有取舍；C03/C05/C08 提前至
  入场动画在开口前完成。分句内容不变。

## 素材与配音配乐

- 素材不复制进技能包：link-assets.sh 以相对软链引用原工程已登记授权素材
  （borealis CC BY 3.0、australis/sdo/earth NASA 公有领域），登记见 SOURCES.md/CREDITS。
  工程移出技能目录时需改软链或复制素材。
- 配音复用原文件 audio/vo/P1.wav、P2.wav（Kokoro bm_george、语速 1.12，起点 0.4/17.7 秒，
  P2 随样片在 32 秒截断）；词级时码 audio/words.json 一并引用。
- 配乐 audio/mix.py 按原 mix 参数移植到技能 core/audio sampler 采样乐器
  （kick/hihat/electric_bass/marimba/cellos/violins，credits 见 CREDITS）：120BPM、
  根音 A2/F2/G2/A2 循环、定格段收薄、钩子重击、数字滚轮 tick、旁白 ducking；
  无 whoosh/铃音/风声底。**采样音色与原合成版不同，须代应试听确认。**

## 运行

```sh
sh link-assets.sh        # 首次：链接素材与配音
sh build.sh validate     # 校验 film.json
sh build.sh fonts        # 字体子集（缺字须为 0）
python3 audio/mix.py     # 混音 -> out/mix.wav
# 静帧：node ../../core/render/still.mjs . 2.5 6.0 13.0 18.5 24.0 29.5 --out out/stills
```

静帧对照见 out/compare/（新旧同刻并排图）与 out/COMPARE.md。

## 迁移记录（新技能 fail-closed 校验下）

- 配音：`cn.py voice` 复用原 P1/P2 wav（哈希不变），重跑 ASR 产 `audio/vo/words.json`
  与 `voice-manifest.json`；旧 `audio/words.json` 软链已删（陈旧时码遮蔽新 ASR）。
- 镜头表按现行硬规则迁移：切点落 0.5s 网格；太阳风/磁层示意段插入真实实拍
  （curtain2/spruce/ending 帧段，登记见 SOURCES/CREDITS），动态实拍占比达标；
  定格缩至 29–32s。画面与原样片逐秒对照关系随之改变，渲染前须重新逐秒对比。
- 字幕 12 条 clause 编译，对照表见 `out/caption-timing-table.md`；末条 C10
  「它还会收集能量」开口 28.80s、字幕 28.60s 出现（提前 0.2s）。
- `cn.py validate` 通过（0 errors，停留例外等 warnings 明示）。未渲染。
