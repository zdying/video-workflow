# 极光整片示例（rebuild-aurora）

120 秒整片工程：整片镜头表一次建好，样片取前段低清截取渲染，校验按整片算。
字幕一句一条 clause 编译；合成配乐固定构成 + 点缀音；太阳风水平向右。
素材登记见 `SOURCES.md`/`CREDITS`（borealis CC BY 3.0、spruce CC BY 4.0、
australis/sdo/earth NASA 公有领域）。本示例不发布成片。

## 自包含运行（全新克隆后）

工程不依赖技能目录外文件：静态素材实体在 `assets/`，帧序列派生包在
`assets/seq/*.mp4`（约 5.5MB），配音由台词真实生成。

```sh
sh scripts/setup.sh resources              # 技能根目录：必需公共资源
sh examples/rebuild-aurora/prepare.sh      # 解包帧序列 + 生成配音/词级时码 + 字体 + validate
python3 tools/cn.py sample examples/rebuild-aurora --dur 8   # 前 8 秒低清样片
python3 tools/cn.py all examples/rebuild-aurora              # 整片
```

`prepare.sh` 幂等：帧序列展开为 30fps 索引（源 12fps），配音
`cn.py voice` 按 `audio/lines.json` 生成（Kokoro bm_george、语速 1.12）
并 ASR 核对产词级时码，随后字体子集与整片 validate。
