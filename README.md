# 字幕新闻技能（caption-news）

剪辑纪实·字幕新闻（Caption News）视频技能，生产级别可用产品。入口与流水线见 `SKILL.md`；五步规则在 `steps/`（文案、配音、素材、定调与分镜、渲染），每步只读对应文档；接口契约 `docs/CONTRACT.md`、组件说明 `docs/COMPONENTS.md` 按需查。许可证与署名见根目录 `LICENSE`、`NOTICE`。

## 快速开始

```sh
# 1. 公共资源检查+一次性下载必需包（幂等；版本钉死见 scripts/assets.json）
sh scripts/setup.sh resources  # 克隆后一次下载必需公共资源（不进仓库）；--check 只检查
# 可选包默认不下载：采样配乐经用户确认后 sh scripts/setup.sh resources --sampler；hdri 用 --hdri

# 2. 先跑自包含示例验证流水线（prepare 生成帧序列+配音+字体并 validate）
sh examples/regression-film/prepare.sh
python3 tools/cn.py render examples/regression-film --low   # 低清全片
# 极光整片示例同理：sh examples/rebuild-aurora/prepare.sh 后 render --low

# 3. 新建一支片子工程（从模板复制），按 steps/ 五步推进：
#    文案 → 配音与素材并行 → 定调与分镜 → 低清全片 → 全清渲染
python3 tools/cn.py new ~/workspace/<film-name>

# 4. 常用命令（关口与顺序见 SKILL.md 和对应 steps/ 文档）
python3 tools/cn.py voice <project>
python3 tools/cn.py contact <project> <候选图/视频...>  # 视频每件三帧、照片一帧
python3 tools/cn.py scan <project> raw/<入选视频...>  # 间隔按时长动态决定，长视频拆多张
python3 tools/cn.py scan <project> raw/<入选视频> --start <起秒> --end <止秒> --interval 1
python3 tools/cn.py segments <project>
python3 tools/cn.py fonts <project>
python3 tools/cn.py validate <project>
python3 tools/cn.py storyboard <project>
python3 tools/cn.py render <project> --low   # 低清全片，审过再渲全清
python3 tools/cn.py check <project> --file <低清全片实际路径>
python3 tools/cn.py render <project>
python3 tools/cn.py check <project> --file <全清成片实际路径>
python3 tools/cn.py cover <project>   # 单独产封面三比例
python3 tools/cn.py srt <project>     # 单独产字幕文件
python3 tools/cn.py flicker <project> --file <素材>  # 素材整幅闪烁预检
python3 tools/cn.py editor <project>  # 本地编辑器（默认路径，任何 Agent 本地可跑；第 1 步文案起可用，文稿/配音页先行，字幕等页第 4 步解锁）
python3 tools/cn.py editor-pack <project>  # 可选：打包 Muse 空间装载包 .editor/space-pack/（仅 Muse 环境）
```

系统工具需自行安装：Node 20+、ffmpeg 7+、Python 3.11+（或 uv）。缺失时安装脚本明确报告，不会假装成功。目录分工见 `docs/CONTRACT.md`「目录分工」；做片按 `SKILL.md` 流水线与对应 `steps/` 文档推进；工具实现细节见 `docs/COMPONENTS.md`「工具实现要点」。

## 测试

```sh
node --test "tests/*.test.mjs"
python3 -m unittest discover -s tests -p 'test_*.py'
```

## 已知限制

- 只做横屏 16:9，不支持竖屏；风格包三套（字幕新闻默认、深蓝星尘变体、卫星简报独立包，见 `docs/PACKS.md`），包外风格不在范围内。
- 配音模型与乐器采样体积大，不进技能包；必需包由 `scripts/setup.sh resources` 一次性下载，采样库可选，版本由 `scripts/assets.json` 钉死校验；离线时相关步骤明确报错。
- 最终生产级验收需要一支完整新片全程走本技能并经逐关口确认；在此之前，示例与回归只证明工具链与组件可用，不替代新片验收。
