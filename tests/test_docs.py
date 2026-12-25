"""文档流水线防回潮：参数数值只允许出现在归属步骤文档。

SKILL.md 只保留定位、五步流水线、全局红线与会话记账；步骤规则归
steps/ 对应文档，接口归 docs/CONTRACT.md，组件 API 归
docs/COMPONENTS.md，安装归 README.md。其他文件只留引用，不复述数值。
"""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKILL = ROOT / "SKILL.md"
README = ROOT / "README.md"
DOCS = [ROOT / "docs" / "CONTRACT.md", ROOT / "docs" / "COMPONENTS.md",
        ROOT / "docs" / "PACKS.md"]
CHANGELOG = ROOT / "CHANGELOG.md"
TEST_DOCS = [ROOT / "tests" / "README.md", ROOT / "tests" / "regression.md"]
TEMPLATE = ROOT / "template" / "film.json"
STEPS = [
    ROOT / "steps" / "01-文案.md",
    ROOT / "steps" / "02-配音.md",
    ROOT / "steps" / "03-素材.md",
    ROOT / "steps" / "04-定调与分镜.md",
    ROOT / "steps" / "05-渲染.md",
]
ALL_DOCS = [SKILL, README, *DOCS, *STEPS]
# 数值锁定扫描面：全部文档 + CHANGELOG + tests 文档 + 模板注释
SCAN_DOCS = [*ALL_DOCS, CHANGELOG, *TEST_DOCS, TEMPLATE]

# 核心参数数值及唯一归属；同一数字的不同参数用带语境的词组区分。
CORE_OWNERS = {
    "语速 1.12": STEPS[1],
    "bm_george": STEPS[1],
    "≤1.5×": STEPS[2],
    "≤5 处": STEPS[2],
    "0.22": STEPS[3],
    "0.38": STEPS[3],
    "0.40": STEPS[3],
    "0.30": STEPS[3],
    "1800Hz": STEPS[3],
    "whoosh": STEPS[3],
    "0.82": STEPS[3],
    "640×360": STEPS[4],
    "poster.jpg": STEPS[4],
    "−14 LUFS": STEPS[4],
    "主体影像规划目标高于硬下限": STEPS[2],
    "36 格": STEPS[2],
    "24 帧": STEPS[2],
    "20 件": STEPS[2],
    "主体影像硬下限 85%": STEPS[3],
    "C 级氛围 ≤20%": STEPS[2],
    "同类氛围镜 ≤3": STEPS[2],
    "计划用量 1.5 倍": STEPS[2],
    "计划支数 +30%": STEPS[2],
    "12s": STEPS[3],
    "无镜头时长下限": STEPS[3],
    "静态短停 ≤3s": STEPS[3],
    "44px": STEPS[3],
    "语块间距 10px": STEPS[3],
    "120 BPM": STEPS[3],
    "48 字": STEPS[3],
    "客串效果全片 ≤2 镜": STEPS[3],
    "单镜 ≤10s 硬上限": STEPS[3],
    "CRF 18": STEPS[4],
    "YAVG≤20": STEPS[4],
    "-45dB": STEPS[4],
}

STEP_HEADER_LABELS = ["读什么", "不读什么", "输入", "产出", "自检", "关口"]


class TestDocsPipeline(unittest.TestCase):
    def test_spec_removed(self):
        self.assertFalse((ROOT / "docs" / "SPEC.md").exists(),
                         "docs/SPEC.md 不应恢复，内容归流水线步骤文档")

    def test_pipeline_steps_exist_and_are_referenced(self):
        skill = SKILL.read_text(encoding="utf-8")
        for step in STEPS:
            self.assertTrue(step.exists(), f"步骤文档不存在: {step.relative_to(ROOT)}")
            rel = step.relative_to(ROOT).as_posix()
            self.assertIn(f"`{rel}`", skill, f"SKILL.md 流水线应引用 {rel}")
            text = step.read_text(encoding="utf-8")
            for label in STEP_HEADER_LABELS:
                self.assertIn(f"**{label}**", text,
                              f"{rel} 开头应写清「{label}」")

    def test_pipeline_shape(self):
        skill = SKILL.read_text(encoding="utf-8")
        self.assertIn("第 2、3 步在文稿定稿后并行", skill)
        self.assertIn("定调并入第 4 步", skill)
        self.assertIn("不做截段样片", skill)
        render = STEPS[4].read_text(encoding="utf-8")
        self.assertIn("低清全片", render)
        self.assertIn("只回摘要", render)
        self.assertIn("异常才读", render)

    def test_core_tokens_only_in_owner_step(self):
        texts = {path: path.read_text(encoding="utf-8") for path in SCAN_DOCS}
        for token, owner in CORE_OWNERS.items():
            self.assertIn(token, texts[owner],
                          f"核心参数 {token} 应在归属文件 {owner.relative_to(ROOT)}")
            for path, text in texts.items():
                if path == owner:
                    continue
                self.assertNotIn(
                    token, text,
                    f"核心参数 {token} 不得在 {path.relative_to(ROOT)} 复述，"
                    f"只留引用 {owner.relative_to(ROOT)}")

    def test_pause_defaults_not_restated_in_docs(self):
        # 停顿默认区间单一来源 tools/voice_config.py，文档只引用 voice.config
        for path in SCAN_DOCS:
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("0.45–0.65", text, path.relative_to(ROOT))
            self.assertNotIn("0.75–0.95", text, path.relative_to(ROOT))
        self.assertIn("pauseNormal", STEPS[1].read_text(encoding="utf-8"))
        self.assertIn("pauseBeat", (ROOT / "docs" / "CONTRACT.md").read_text(encoding="utf-8"))

    def test_referenced_files_and_sections_exist(self):
        ref_re = re.compile(
            r"`((?:steps/[^`]+|docs/(?:CONTRACT|COMPONENTS)|README|SKILL)\.md)`")
        section_re = re.compile(
            r"`((?:steps/[^`]+|docs/[A-Z]+|README|SKILL)\.md)`「([^」]+)」")
        for path in ALL_DOCS:
            text = path.read_text(encoding="utf-8")
            for ref in sorted(set(ref_re.findall(text))):
                self.assertTrue((ROOT / ref).exists(),
                                f"{path.relative_to(ROOT)} 引用文件不存在: {ref}")
            for ref, section in section_re.findall(text):
                target = (ROOT / ref).read_text(encoding="utf-8")
                headings = re.findall(r"(?m)^#{1,3}\s+(.*)$", target)
                self.assertTrue(
                    any(section in heading for heading in headings),
                    f"{ref} 缺少被引用章节「{section}」，现有标题: {headings}")

    def test_no_spec_references(self):
        for path in [*ALL_DOCS, ROOT / "tests" / "README.md"]:
            self.assertNotIn("SPEC.md", path.read_text(encoding="utf-8"),
                             f"{path.relative_to(ROOT)} 不得引用已删除的 SPEC.md")

    def test_material_shortage_is_flagged_before_storyboard(self):
        script = STEPS[0].read_text(encoding="utf-8")
        footage = STEPS[2].read_text(encoding="utf-8")
        self.assertIn("素材可行性预检", script)
        self.assertIn("不能只写“素材可能偏少”", script)
        self.assertIn("未经用户确认，不把高风险选题当作素材充足推进", script)
        self.assertIn("不出详细素材规划表", script)
        self.assertIn("正式素材规划等文案确认后、第 3 步下载前再出并交用户审", script)
        self.assertIn("先审素材规划，再按预算下载", footage)
        self.assertIn("用户确认后才批量下载", footage)
        self.assertIn("不许先下通用画面垫池子", footage)
        self.assertIn("删除测试", footage)
        self.assertIn("先按主题列机制/任务视觉词表再搜", footage)
        self.assertIn("不冒充具体事件", footage)
        self.assertNotIn("扩搜通用", footage)
        self.assertNotIn("对表备池", footage)
        # 相关性分级与占比口径：规划数值只在第 3 步，硬下限只在第 4 步
        for token in ["A 证据", "B 机制与具体任务", "C 氛围", "主体影像规划目标高于硬下限",
                      "C 级氛围 ≤20%", "同类氛围镜 ≤3",
                      "计划用量 1.5 倍", "计划支数 +30%",
                      "planShots", "planCompositions", "同素材同构图全片最多 1 次",
                      "film.visualPlan.groups", "约 6–8 组"]:
            self.assertIn(token, footage)
        storyboard = STEPS[3].read_text(encoding="utf-8")
        self.assertIn("主体影像硬下限 85%", storyboard)
        self.assertIn("半透明面板叠全幅实拍", storyboard)
        self.assertIn("禁止左右分栏小窗", storyboard)
        self.assertIn("同素材同构图全片最多 1 次", storyboard)
        # 硬拦防回潮：主体影像下限/C 占比/纯图形/小窗/同构图/单镜上限，配额降警告
        self.assertIn("approvedSubjectRatio", storyboard)
        self.assertIn("字幕表逐条读出声查断句", storyboard)
        self.assertIn("配音抽听全部缩写与数字", storyboard)
        self.assertIn("配音抽听全部缩写与数字", STEPS[4].read_text(encoding="utf-8"))
        self.assertNotIn("至少一个关键词高亮", script)
        self.assertNotIn("声音作转场至少两次", storyboard)
        self.assertNotIn("中间切相关画面", storyboard)
        contract_text = (ROOT / "docs" / "CONTRACT.md").read_text(encoding="utf-8")
        self.assertIn("soundExceptions", contract_text)
        self.assertIn("approvedSubjectRatio", contract_text)
        self.assertIn("A/B/C 时长与占比", storyboard)
        self.assertIn("逐镜过删除测试", storyboard)
        skill = SKILL.read_text(encoding="utf-8")
        self.assertIn("审规划后下载", skill)
        self.assertIn("中文 900、英文 500", storyboard)
        # 矛盾防回潮：定位、权利、文件版式、角标、包枚举、高亮块
        skill = SKILL.read_text(encoding="utf-8")
        self.assertIn("字幕新闻为主 + 风格包", skill)
        self.assertNotIn("只做剪辑纪实·字幕新闻", skill)
        self.assertIn("Copernicus Sentinel", footage)
        self.assertNotIn("OFL 素材", footage)
        self.assertNotIn("页旁重排大黄块", footage)
        components = (ROOT / "docs" / "COMPONENTS.md").read_text(encoding="utf-8")
        contract = (ROOT / "docs" / "CONTRACT.md").read_text(encoding="utf-8")
        self.assertIn("不加英文重复", components)
        self.assertNotIn("主题英文小 caps", components)
        self.assertIn("satellite-briefing", components + contract +
                      (ROOT / "docs" / "PACKS.md").read_text(encoding="utf-8"))
        for text in [script, storyboard]:
            self.assertNotIn("关键词黄块", text)
            self.assertIn("高亮块（颜色读包", text)

    def test_usage_accounting_has_generic_rule_and_muse_adapter(self):
        skill = SKILL.read_text(encoding="utf-8")
        contract = (ROOT / "docs" / "CONTRACT.md").read_text(encoding="utf-8")
        self.assertIn("平台有逐调用记录才统计", skill)
        self.assertIn("不用上下文估算", skill)
        self.assertIn("`docs/CONTRACT.md`「用量统计」", skill)
        self.assertIn("agent.agent_message_token_usage", contract)
        self.assertIn("agent.agents.root_session_id", contract)
        self.assertIn("不要用 `agent.token_usage`", contract)
        self.assertIn("其他 Agent 平台使用其自身的实际用量记录", contract)

    def test_skill_size_is_two_to_three_kb(self):
        size = len(SKILL.read_bytes())
        self.assertGreaterEqual(size, 2 * 1024,
                                f"SKILL.md {size}B 小于 2KB，流水线信息可能缺失")
        self.assertLessEqual(size, 3 * 1024,
                             f"SKILL.md {size}B 超过 3KB 上限")


if __name__ == "__main__":
    unittest.main()
