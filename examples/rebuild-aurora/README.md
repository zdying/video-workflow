# 极光整片示例（rebuild-aurora）

120 秒整片工程：整片镜头表一次建好，低清渲全片，校验按整片算。
字幕一句一条 clause 编译；合成配乐固定构成 + 点缀音；太阳风水平向右。
素材登记见 `SOURCES.md`/`CREDITS`（borealis CC BY 3.0、spruce CC BY 4.0、
australis/sdo/earth NASA 公有领域）。本示例不发布成片。

## 自包含运行（全新克隆后）

工程不依赖技能目录外文件：静态素材实体在 `assets/`，帧序列派生包在
`assets/seq/*.mp4`（约 5.5MB），配音由台词真实生成。

```sh
sh scripts/setup.sh resources              # 技能根目录：必需公共资源
sh examples/rebuild-aurora/prepare.sh      # 解包帧序列 + 生成配音/词级时码 + 字体 + validate
python3 tools/cn.py render examples/rebuild-aurora --low   # 低清全片
python3 tools/cn.py render examples/rebuild-aurora          # 全清（含封面三比例）
```

`prepare.sh` 幂等：帧序列展开为索引帧，配音 `cn.py voice` 按
`audio/lines.json` 生成（音色口径见第 2 步）并 ASR 核对产词级时码，
随后字体子集与整片 validate。

示例豁免：本工程为整片还原示例，不含 `FACTS.md`/`TREATMENT.md`/
`SEGMENTS.md`/`segments.json`，且 `meta.restoreExceptions` 声明了还原
例外（登记见 `docs/CONTRACT.md` 例外表）；正式工程交付清单见第 5 步。
