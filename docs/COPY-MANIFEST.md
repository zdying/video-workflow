# 复制清单（Copy Manifest）

来源仓库：https://github.com/lemomo-ai/lemo-opuscar
原版 commit：`439b98af08b04400f8fd8a8dd19cd773c0c96532`（复制与审计时 HEAD）
原则：只复制剪辑纪实·字幕新闻（Caption News）横屏所需内容；保留许可证全文、署名与来源说明；大体积模型与采样不进技能包，按原版机制按需下载。

## 已复制（初次复制 54 个源文件：reference 33 + core 21）

| 源 | 目标 | 用途 |
|---|---|---|
| `AGENTS.md`、`DIRECTOR.md`、`TECHNIQUE.md` | `reference/` | 原版工作流、导演与技术规范（对照） |
| `styles/caption-news/STYLE.md`、`DEMO.md`、`style.json` | `reference/` | 字幕新闻风格不变量与演示说明 |
| `styles/caption-news/demo/` 源码 | `reference/demo/` | 演示片《蜜蜂账本》源码：main.js、index.html、timeline.json、build.sh、audio/lines.json、audio/mix.py、tools/、CREDITS、FACTS.md、SOURCES.md/.jsonl、events.json、字体许可证 |
| `LICENSE`、`core/README.md` | `reference/LICENSE`、`reference/CORE-README.md` | 许可证索引与核心工具说明 |
| `core/render/*`（11） | `core/render/` | 逐帧渲染、抽帧、阅读检查、字幕导出、混音合成 |
| `core/tts/tts.py`、`tts_zh.py`、`asr_check.py` 及来源/许可证（5） | `core/tts/` | Kokoro 英文配音、edge-tts 中文配音、语音转写核对 |
| `core/audio/sampler.py`、`sfx.py`、`pluck.py`、`INSTRUMENTS.md`（4） | `core/audio/` | 采样配乐、拟音合成、拨弦合成、乐器与许可证说明 |
| `core/lib.js`（1） | `core/lib.js` | 原版共享小工具 |
| `tools/fetch.sh`、`tools/assets.json` | `scripts/fetch.sh`、`scripts/assets.json` | 大文件下载机制（配音模型、乐器采样；校验和、断点续传） |
| `package.json`、`package-lock.json`、`requirements*.txt` | 技能根目录 | 依赖清单（核心/配音/配乐三层；见下方改动记录） |

初次复制 reference 33 个文件（含自著 `reference/README.md`，见下）+ core 21 个文件 = 54 个；其中与原版哈希完全一致 54 个源文件中的绝大多数，被改动 7 个见下。审计修复后补齐：`reference/LICENSES/` 13 份许可证全文 + `reference/REUSE.toml` + demo 缺失 5 文件（见下），reference 现 53 个文件。

## 审计修复补齐（自原版同 commit 复制，哈希一致）

- **许可证全文**：`LICENSES/` 13 份（CC-BY-2.0/3.0/4.0、CC-BY-NC-4.0、CC0-1.0、ISC、MIT、ODbL-1.0、OFL-1.1、LicenseRef-Clawd/IBTrACS/PublicDomain/ThirdPartyMarks）→ `reference/LICENSES/`；`REUSE.toml`（逐文件许可证规则）→ `reference/REUSE.toml`。此前只复制索引 `LICENSE`，包内拿不到任何许可证全文，现已补齐。
- **demo 缺失 5 文件**（原版 demo 内有、初次复制漏掉，现已补齐）：`demo/assets/states.json`（Natural Earth 州几何）、`demo/audio/cues.json`、`demo/audio/vo/dur.json`、`demo/audio/vo/words.json`、`demo/stills/styleframe.jpg` → `reference/demo/` 对应路径。演示原始素材与帧序列仍未复制（见未复制表），demo 仍是只读对照源码，不是可直接运行的回归基准；`reference/demo/build.sh` 的 `LIB` 默认已适配为技能根（`reference/demo/../..`）并在文件头注明只读、勿原地运行做用户片。

## 自著文件登记（非复制）

- `reference/README.md`：本技能自著的参考目录索引，非原版文件。
- `SKILL.md`、`README.md`、`docs/*`、`lib/*`、`template/*`、`tools/cn.py`、`tests/*`、`examples/*`、`scripts/setup.sh`（重写，见下）：本技能自著/提取。

## 未复制（按需获取）

| 内容 | 获取方式 |
|---|---|
| Kokoro 模型 `kokoro-v1.0.onnx`、`voices-v1.0.bin`（约 350MB） | `sh scripts/setup.sh deps voice`，下载到 `core/tts/`；来源见 `core/tts/KOKORO-SOURCES.md` |
| 乐器采样库（freepats/karoryfer/salamander/vcsl/vsco2ce） | **按乐器按需**：sampler 渲染时只下载用到的库；或预取单库 `sh scripts/setup.sh deps music <lib>` / `sh scripts/fetch.sh instruments <lib>`，下载到 `core/audio/instruments/`；许可证见 `core/audio/INSTRUMENTS.md`。不全量下载 5 库（约 1.4GB） |
| 演示片原始素材与帧序列 | 演示 `reference/demo/tools/fetch_sources.sh` 与 `prep.sh`；仅回归对照时按需获取，素材许可证见 `reference/demo/CREDITS` 与 `SOURCES.md` |
| 其他 98 种风格 | 不在本技能范围内，需要时回原仓库 https://github.com/lemomo-ai/lemo-opuscar |
| Node/Python 依赖包与无头浏览器 | `sh scripts/setup.sh deps` 安装到技能目录（node_modules/、.venv/） |
| `requirements-dev.txt`（维护者依赖，含 librosa） | **未复制**：只在重建采样索引（`sampler.py build_index`）时需要，非做片必需。引用它的提示（`core/audio/sampler.py`、`core/audio/INSTRUMENTS.md`、`requirements.txt` 注释）已注明未随技能复制；需要时回原仓库取该文件或单独 `pip install librosa` |

## core 未复制的非字幕新闻文件与悬空引用

原版 `core/` 共 47 个源文件（不含采样/模型/缓存），本技能复制 21 个，未复制 26 个（审计报告记 27，实数 26）：`core/README.md`（已改名复制到 `reference/CORE-README.md`，不算缺失）、`core/assets/polyhaven/` 12 个（CC0 模型/纹理）、`core/fonts/` 10 个（OFL 子集字体）、`core/image/gen_image.py`、`core/post/crt.js`、`core/three/post.js`。复制过来的文档仍引用它们，形成悬空指令，读时须知本技能无此能力：

- `reference/CORE-README.md`：`core/three/post.js`、`core/post/crt.js`、`core/fonts/`、`core/assets/polyhaven/`、`core/image/gen_image.py` 条目及相对链接（`fonts/OFL.md` 等）在本技能内失效。
- `reference/TECHNIQUE.md`：§1 图像生成（`core/image/gen_image.py`）、§9 three.js/`core/three/post.js`、§11 `core/fonts/`、§12 `core/post/crt.js` 与其他风格路径——字幕新闻不用，忽略。
- `reference/AGENTS.md`：✦ 风格图像生成检查（`core/image/gen_image.py`）与 99 风格清单——本技能只做字幕新闻，忽略。
- `reference/CORE-README.md` 仍写原版 tts 默认值（af_bella 等），与本技能 `core/tts/tts.py` 实际默认（bm_george/1.12）不一致，以 tts.py 与 README 为准。

## 改动记录（复制后改了什么，据实）

路径/提示修正（逻辑未改）：

- `scripts/fetch.sh`：资产清单路径 `tools/assets.json` → `scripts/assets.json`，命令提示同步。
- `core/audio/sampler.py`：下载脚本与资产清单路径 `tools/` → `scripts/`（含 docstring 一处漏改已补）；`core/audio/INSTRUMENTS.md` 旧路径 `tools/fetch.sh` → `scripts/fetch.sh` 已补。
- `core/tts/tts_zh.py`、`asr_check.py`、`core/audio/pluck.py`、`core/render/page.mjs`：安装提示 `sh plugin/skills/lemo-opuscar/scripts/setup.sh` → `sh scripts/setup.sh`。
- `requirements.txt`、`requirements-voice.txt`、`requirements-music.txt`：注释内旧安装路径改为 `sh scripts/setup.sh …` / `sh scripts/fetch.sh …`，并注明 requirements-dev 未复制。
- `reference/demo/build.sh`：`LIB` 默认改为技能根并加只读注明（见上）。
- `package.json`：删无引用依赖 `three`（全仓 grep 无 import，字幕新闻不用 three.js；`package-lock.json` 未同步重生成，装依赖时以 package.json 为准）。

**逻辑变更（非仅路径）**：

- `core/tts/tts.py`：默认音色 `af_bella` → **`bm_george`**、默认语速 `0.92` → **1.12**、新增语言推导（未写 `lang` 时按音色前缀：bm_/bf_→en-gb、am_/af_→en-us、zf_/zm_→cmn）。这是代应定版音色（George 固定），见 `SKILL.md` 优先级表。副作用：显式写 `lang:"en-us"` 又不写 `voice` 时，英式音色 bm_george 按 en-us 合成；要英式发音须写 `lang:"en-gb"` 或不写 lang。
- `scripts/setup.sh`：整体重写为独立版，只检查/安装本技能依赖，不克隆或依赖完整 lemo-opuscar 库。相对原版丢失：克隆/更新库、`demo` 子命令、并发锁、损坏 venv 自修复、Node 依赖变更检测。采样改为按需（原版按需取乐器包；本技能 `deps music` 只装 Python 依赖，指定单库才 fetch，渲染时 sampler 按乐器自动 fetch）。

## 许可证与署名

- 原版代码与文档许可证见 `reference/LICENSE`（索引）+ `reference/LICENSES/`（13 份全文）+ `reference/REUSE.toml`（逐文件规则）；Kokoro 来源与许可证见 `core/tts/KOKORO-SOURCES.md`、`core/tts/LICENSE-Apache-2.0.txt`；乐器采样许可证见 `core/audio/INSTRUMENTS.md`；演示素材署名见 `reference/demo/CREDITS`。
- 用户影片不带原版演示的署名卡与水印；每支片子的第三方素材在工程 `CREDITS` 逐个登记来源与许可证。

## 体积说明

技能目录在盘实际占用以模型+采样为主（审计时约 1.7G：Kokoro 模型、乐器采样、.venv、node_modules）。「大文件不进技能包」靠 `.gitignore` 兜底（`node_modules/`、`.venv/`、`core/tts/kokoro-v1.0.onnx`、`core/tts/voices-v1.0.bin`、`core/audio/instruments/` 等已忽略）；**直接拷贝整个文件夹会带走大文件**，分发时须按 .gitignore 排除，或只拷源码后在目标机跑 `scripts/setup.sh` 按需下载。
