# 素材登记（32 秒样片用到的 4 项）

原始文件在 `~/workspace/aurora-formation/raw/`，派生帧序列/静态图经 link-assets.sh 软链引用，
不复制进技能包。完整登记（6 项含未用 spruce/iceland）见原工程 SOURCES.jsonl。

| 素材 | 派生文件 | 来源/作者 | 许可证 | 用途 |
|---|---|---|---|---|
| borealis 拉普兰极光延时 | frames/hook、frames/curtain、frames/curtain2、frames/ending、assets/freeze.jpg | Harriniva Hotels & Safaris / Wikimedia Commons | CC BY 3.0（须署名，画面右上） | S01 钩子底、S02 幕布、S03f/S06f 实拍插入、S06 定格 |
| spruce 紫色极光 | frames/spruce | HachiBoy / Wikimedia Commons | CC BY 4.0（须署名） | S05f 实拍插入 |
| australis ISS 南极光 | frames/earth | NASA Scientific Visualization Studio | 公有领域 | S04 ISS 实拍 |
| sdo 太阳实拍 | assets/sdo_38.jpg | NASA GSFC（images.nasa.gov） | NASA 媒体，一般不受版权保护 | S03 太阳圆盘 |
| earth 阿波罗 17 地球图 | assets/earth_900.jpg | NASA/Apollo 17 crew | 公有领域 | S03/S05 地球圆盘 |

帧序列均为 1440×810、原 12fps 播放，放大 1.33× 到 1920×1080（风格上限 1.5× 内）；
link-assets.sh 展开为 30fps 索引软链以适配 lib footage 按 meta.fps 取帧。
