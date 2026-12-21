"""文档去重防回潮：核心参数数值只允许出现在归属文件 SKILL.md。

规则唯一归属（见 SKILL.md 开工前）：参数数值/关口/禁令/校验清单归
SKILL.md，接口归 docs/CONTRACT.md，组件 API 归 docs/COMPONENTS.md，
安装归 README.md。其他文件只留一句引用，不复述数值。
"""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
OWNER = ROOT / "SKILL.md"
OTHERS = [ROOT / "README.md", ROOT / "docs" / "CONTRACT.md",
          ROOT / "docs" / "COMPONENTS.md"]

# 核心参数数值清单：只允许出现在 SKILL.md
CORE_TOKENS = ["1.12", "0.30", "poster.jpg", "0.22", "0.38", "0.40",
               "1800Hz", "bm_george", "whoosh", "0.82", "−14 LUFS"]


class TestDocsDedup(unittest.TestCase):
    def test_spec_removed(self):
        self.assertFalse((ROOT / "docs" / "SPEC.md").exists(),
                         "docs/SPEC.md 已按方案A删除，内容搬入唯一归属")

    def test_core_tokens_only_in_skill(self):
        owner_text = OWNER.read_text(encoding="utf-8")
        for token in CORE_TOKENS:
            self.assertIn(token, owner_text,
                          f"核心参数 {token} 应在归属文件 SKILL.md")
            for path in OTHERS:
                text = path.read_text(encoding="utf-8")
                self.assertNotIn(
                    token, text,
                    f"核心参数 {token} 不得在 {path.relative_to(ROOT)} "
                    f"复述，只留引用 SKILL.md")

    def test_referenced_files_and_sections_exist(self):
        skill = OWNER.read_text(encoding="utf-8")
        # SKILL.md 中引用的文档文件须存在
        for ref in sorted(set(re.findall(r"`((?:docs/(?:CONTRACT|COMPONENTS)|README|SKILL)\.md)`", skill))):
            self.assertTrue((ROOT / ref).exists(), f"引用文件不存在: {ref}")
        # 触发条件表引用的章节须在目标文件有对应标题
        refs = re.findall(r"`(docs/[A-Z]+\.md|README\.md)`「([^」]+)」", skill)
        self.assertTrue(refs, "SKILL.md 应有 docs 触发条件引用")
        for ref, section in refs:
            text = (ROOT / ref).read_text(encoding="utf-8")
            headings = re.findall(r"(?m)^#{1,3}\s+(.*)$", text)
            self.assertTrue(
                any(section in h for h in headings),
                f"{ref} 缺少被引用章节「{section}」，现有标题: {headings}")

    def test_no_spec_references(self):
        for path in [OWNER, *OTHERS, ROOT / "tests" / "README.md"]:
            self.assertNotIn("SPEC.md", path.read_text(encoding="utf-8"),
                             f"{path.relative_to(ROOT)} 不得引用已删除的 SPEC.md")

    def test_skill_mandatory_size(self):
        size = len(OWNER.read_bytes())
        self.assertLessEqual(size, 26 * 1024,
                             f"必读 SKILL.md {size}B 超过 26KB 上限")


if __name__ == "__main__":
    unittest.main()
