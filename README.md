# 代应字幕新闻技能（daiying-caption-news）

从 lemo-opuscar 独立出来的剪辑纪实·字幕新闻（Caption News）技能，生产级别可用产品。只做字幕新闻横屏 16:9。

来源仓库：https://github.com/lemomo-ai/lemo-opuscar
风格画廊：https://lemomo-ai.github.io/lemo-opuscar/

本技能先复制原版字幕新闻需要的风格文档、演示源码与核心工具，再把重复部分提取成共享库与模板工程。品质与流程严格按原版，并合并代应的审核关口与字幕定版参数。复制清单、未复制的大文件与许可证见 `docs/COPY-MANIFEST.md`。

## 快速开始

```sh
# 1. 公共资源全量检查+一次性下载（字体/Kokoro/5个采样库/依赖/无头浏览器，幂等）
sh scripts/setup.sh resources  # 克隆后一次下载全部公共资源（约2.9G，不进仓库）；--check 只检查
# 公共资源只下一次，后续直接用；每支视频只下载选题专属素材。

# 3. 新建一支片子工程（从模板复制）
python3 tools/cn.py new ~/workspace/<film-name>

# 4. 校验、字体、配音、分镜、样片、整片、自检
python3 tools/cn.py validate <project>
python3 tools/cn.py storyboard <project>
python3 tools/cn.py sample <project>
python3 tools/cn.py all <project>
```

系统工具需自行安装：Node 20+、ffmpeg 7+、Python 3.11+（或 uv）。缺失时安装脚本会明确报告，不会假装成功。

## 目录

| 目录 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：完整流程、关口与规则 |
| `reference/` | 复制的原版参考：风格/导演/技术文档、演示源码、许可证 |
| `core/` | 复制的核心工具：渲染、配音、音频 |
| `lib/` | 提取的共享代码库：字幕等组件一份实现 |
| `template/` | 新片模板工程 |
| `tools/` | 一条命令构建与自检（`cn.py`） |
| `tests/` | 自动测试与回归 |
| `examples/` | 可实际渲染的回归示例工程 |
| `docs/` | 规格、复制清单、组件说明 |
| `scripts/` | 独立安装与检查 |

## 做一支片子

按 `SKILL.md` 的关口推进：需求确认逐题 → 文稿 → 制作方案 → 视觉定调 → 分镜与配音并行 → 样片 → 整片 → 自检交付。每阶段先自审、代应确认后才解锁下一步。工程数据写在 `film.json` 与 `audio/lines.json`，共享组件从 `lib/` 调用，选题专属示意图用定制镜头接口注册，不重写骨架代码。

## 测试

```sh
node --test tests/
python3 -m unittest discover -s tests -p 'test_*.py'
```

## 声音链

- 默认音色（已确认）：英文 Kokoro `bm_george`（George 英式男声）、语速 1.12、`lang=en-gb`；`core/tts/tts.py` 缺省即此参数，`lang` 未写时按音色前缀推导（bm_/bf_→en-gb、am_/af_→en-us）。中文 edge-tts（`core/tts/tts_zh.py`）。
- `python3 tools/cn.py voice <project>`：生成 `audio/vo/<id>.wav` + `dur.json`，随后自动转写核对（ASR，Whisper base.en，首次下载约 145MB）产出词级时码 `audio/vo/words.json`（`{lineId: [[word,start,end],...]}`，与 `lib/timeline.mjs` 的 `compileCaptions` 直接兼容）。已有配音文件时复用原文件、只跑转写核对并写 `voice-manifest.json` 自签哈希绑定（防手误/陈旧，不防蓄意伪造重签）；`--force` 用同一音色重生成；`--no-asr` 已禁用，传了直接报错（fail-closed）。误读（DIFF）会报错停下，改 `lines.json` 拼写或加 `asr` 字段后重跑，不静默放行。
- 配乐：`sh scripts/setup.sh deps music` 只装配乐 Python 依赖，**采样库 5 库全量下载一次**（约 1.4GB，`sh scripts/resources.sh`），存 `core/audio/instruments/`，后续直接用。sampler 按乐器名渲染（kick/hihat/electric_bass/marimba/cellos/violins/piano/timpani 等）。声音规则：配乐连续、旁白下压低不断；转折收薄（`film.json` 的 `music.thin` 段去鼓与律动、留低音与铺底）；不要 whoosh、不要叮声铃音（glockenspiel/vibraphone/tubular_bells 一并禁），`cn.py validate` 硬报错；响度约 −14 LUFS、真峰值 ≤ −1 dBTP（mux 两遍 loudnorm）。
- 字幕只写 clause 锚点、禁手写 t0/t1；`cn.py validate` 编译出 `film.compiled.json`，`main.js` 只读编译产物。无 words/无 clause/占位配音一律硬报错。封面 `cn.py cover` 产 `out/poster.jpg`（render 一并产出）。默认视觉原版账本 `ledger`，深蓝星尘须 `meta.look:'aurora-night'` 显式选用。
- 字体子集离线下载失败时 `cn.py fonts` 明确报错、非零退出，`cn.py all` 在此停下，不回退系统字体静默渲染；已有子集覆盖全部文本时离线直接通过。

## 已知限制

- 只做字幕新闻横屏；其他风格与竖屏不在范围内。
- 配音模型与乐器采样体积大，不进技能包，由 `scripts/setup.sh deps voice/music` 按原版机制下载；离线时相关步骤会明确报错。
- 最终生产级验收需要一支完整新片全程走本技能并经逐关口确认；在此之前，示例与回归只证明工具链与组件可用，不替代新片验收。
