"""声音规则（生产路径）与字体 cmap 离线测试。

声音禁令测 cn.py validate 全路径（lib/timeline.mjs validateFilm 主路径），
不再测已删除的内置回退。字体：已有子集须 cmap 缺字 0 才离线通过；
损坏 woff2、cmap 缺字、全量源字体缺失都明确报错，不静默降级；子集本地生成不联网。
"""
import hashlib
import importlib.util
import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

SKILL = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("cn", SKILL / "tools" / "cn.py")
cn = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cn)
spec2 = importlib.util.spec_from_file_location("test_tools", SKILL / "tests" / "test_tools.py")
tt = importlib.util.module_from_spec(spec2)
spec2.loader.exec_module(tt)


def build_font(path, chars):
    """用 fontTools 造一个 cmap 覆盖 chars 的最小 TTF（空字形，只测 cmap）。"""
    from fontTools.fontBuilder import FontBuilder
    from fontTools.ttLib.tables._g_l_y_f import Glyph
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder([".notdef", "g1"])
    fb.setupCharacterMap({ord(c): "g1" for c in chars})
    fb.setupGlyf({".notdef": Glyph(), "g1": Glyph()})
    fb.setupHorizontalMetrics({".notdef": (500, 0), "g1": (500, 0)})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({"familyName": "Test", "styleName": "Regular"})
    fb.setupOS2()
    fb.setupPost()
    fb.save(str(path))


def write_font_subset(proj, chars=None):
    charset = cn.collect_charset(proj)
    fdir = proj / "fonts"; fdir.mkdir(exist_ok=True)
    files = {}
    for _, _, fname in cn.FONT_FACES:
        build_font(fdir / fname, chars if chars is not None else charset)
        files[fname] = {"bytes": (fdir / fname).stat().st_size,
                        "sha256": hashlib.sha256((fdir / fname).read_bytes()).hexdigest()}
    (fdir / "fonts-manifest.json").write_text(
        json.dumps({"charset": charset, "files": files}, ensure_ascii=False), encoding="utf-8")
    return charset


class TestSoundRulesProductionPath(unittest.TestCase):
    """whoosh/铃音/白名单外经 cn.py validate（生产路径）只警告不硬拦；
    music.soundExceptions 声明例外免警告，格式非法仍拦。"""

    def _expect_rejected(self, mutate):
        film = tt.valid_film()
        mutate(film)
        with tempfile.TemporaryDirectory() as td:
            proj = tt.write_project(Path(td), film)
            with self.assertRaises(cn.StepError):
                cn.cmd_validate(proj)

    def _expect_warned(self, mutate, needle):
        film = tt.valid_film()
        mutate(film)
        with tempfile.TemporaryDirectory() as td:
            proj = tt.write_project(Path(td), film)
            result = cn.cmd_validate(proj)
            self.assertTrue(result["ok"])
            self.assertTrue(any(needle in w for w in result["warnings"]),
                            result["warnings"])

    def test_whoosh_and_bell_foley_warned(self):
        for typ in ("whoosh", "ding", "bell", "chime", "glockenspiel", "vibraphone", "tubular_bells"):
            with self.subTest(type=typ):
                self._expect_warned(
                    lambda f, t=typ: f["music"].update(foley=[{"t": 1.0, "type": t}]),
                    "禁用声音")

    def test_bell_instrument_warned(self):
        self._expect_warned(lambda f: f["music"].update(instruments=["marimba", "glockenspiel"]), "禁用声音")
        self._expect_warned(lambda f: f["music"].update(instruments=["vibraphone"]), "禁用声音")

    def test_params_events_whoosh_warned(self):
        self._expect_warned(
            lambda f: f["shots"][0].update(params={"events": [{"at": 0.5, "type": "whoosh"}]}),
            "禁用声音")

    def test_unknown_event_type_warned_whitelist(self):
        self._expect_warned(
            lambda f: f["music"].update(events=[{"t": 1.0, "type": "laserZap"}]),
            "不在白名单")

    def test_sound_exception_declared_no_warning(self):
        film = tt.valid_film()
        film["music"].update(
            foley=[{"t": 1.0, "type": "wind"}],
            soundExceptions=[{"type": "wind", "reason": "海洋题材真实环境声"}])
        with tempfile.TemporaryDirectory() as td:
            proj = tt.write_project(Path(td), film)
            result = cn.cmd_validate(proj)
            self.assertTrue(result["ok"])
            self.assertFalse(any("wind" in w for w in result["warnings"]),
                             result["warnings"])
        self._expect_rejected(
            lambda f: f["music"].update(soundExceptions=[{"type": "wind"}]))

    def test_counter_rattle_kept(self):
        film = tt.valid_film()
        film["music"]["foley"] = [{"t": 1.0, "type": "rattle"}, {"t": 2.0, "type": "counter"}]
        with tempfile.TemporaryDirectory() as td:
            proj = tt.write_project(Path(td), film)
            result = cn.cmd_validate(proj)
            self.assertTrue(result["ok"])

    def test_thin_range_validated(self):
        self._expect_rejected(lambda f: f["music"].update(thin=[[4, 2]]))

    def test_missing_thin_warns_not_errors(self):
        film = tt.valid_film()
        del film["music"]["thin"]
        with tempfile.TemporaryDirectory() as td:
            proj = tt.write_project(Path(td), film)
            result = cn.cmd_validate(proj)
            self.assertTrue(result["ok"])
            self.assertTrue(any("thin" in w for w in result["warnings"]))


class TestFontsCmap(unittest.TestCase):
    def _project(self, root):
        (root / "film.json").write_text(json.dumps(
            {"meta": {"titleZh": "极光"}}, ensure_ascii=False), encoding="utf-8")
        return root

    def test_missing_full_fonts_fails_loudly(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(Path(td))
            with mock.patch.object(cn, "SKILL", Path(td) / "no-skill"):
                with self.assertRaises(cn.StepError) as ctx:
                    cn.cmd_fonts(proj)
            self.assertIn("resources.sh", str(ctx.exception))
            self.assertTrue((proj / "fonts" / "charset.txt").exists())

    def test_existing_subset_cmap_passes_offline(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(Path(td))
            write_font_subset(proj)
            with mock.patch.object(cn.urllib.request, "urlopen",
                                   side_effect=AssertionError("不应联网")):
                r = cn.cmd_fonts(proj)
            self.assertEqual(r["missing"], 0)
            self.assertFalse(r["fetched"])

    def test_corrupt_font_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(Path(td))
            charset = cn.collect_charset(proj)
            fdir = proj / "fonts"; fdir.mkdir()
            files = {}
            for _, _, fname in cn.FONT_FACES:
                (fdir / fname).write_bytes(b"x" * 64)  # 损坏 woff2，大小 >0 也不能过
                files[fname] = {"sha256": hashlib.sha256(b"x" * 64).hexdigest()}
            (fdir / "fonts-manifest.json").write_text(
                json.dumps({"charset": charset, "files": files}, ensure_ascii=False),
                encoding="utf-8")
            problems = cn.check_font_files(proj, charset)
            self.assertTrue(problems, "损坏字体必须被 cmap/文件头校验拦下")
            with self.assertRaises(cn.StepError):
                cn.require_fonts(proj, "render")

    def test_cmap_missing_char_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(Path(td))
            charset = cn.collect_charset(proj)
            missing = "极" if "极" in charset else charset[0]
            write_font_subset(proj, chars=charset.replace(missing, ""))
            problems = cn.check_font_files(proj, charset)
            self.assertTrue(any("缺字" in p for p in problems), problems)

    def test_latin_faces_not_required_to_cover_cjk(self):
        # Inter Tight 面只须覆盖拉丁/符号，汉字由 Noto Sans SC 面承担
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(Path(td))
            charset = cn.collect_charset(proj)
            fdir = proj / "fonts"; fdir.mkdir()
            files = {}
            for _, _, fname in cn.FONT_FACES:
                chars = charset if fname.startswith("sc") else \
                    "".join(c for c in charset if ord(c) < 0x3000)
                build_font(fdir / fname, chars)
                files[fname] = {"sha256": hashlib.sha256((fdir / fname).read_bytes()).hexdigest()}
            (fdir / "fonts-manifest.json").write_text(
                json.dumps({"charset": charset, "files": files}, ensure_ascii=False),
                encoding="utf-8")
            self.assertEqual(cn.check_font_files(proj, charset), [])

    def test_stale_charset_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(Path(td))
            write_font_subset(proj)
            # 文本新增字符后旧子集不再覆盖
            (proj / "film.json").write_text(json.dumps(
                {"meta": {"titleZh": "极光鲸"}}, ensure_ascii=False), encoding="utf-8")
            problems = cn.check_font_files(proj, cn.collect_charset(proj))
            self.assertTrue(problems)


class TestNormalizeWords(unittest.TestCase):
    def test_negative_first_word_clamped(self):
        # ASR 首词 -0.6（静默垫偏移）须钳到 0，其余词不动
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "words.json"
            p.write_text(json.dumps({"L01": [["The", -0.6, 0.04], ["light", 0.04, 0.24]]}),
                         encoding="utf-8")
            self.assertTrue(cn.normalize_words_file(p))
            words = json.loads(p.read_text(encoding="utf-8"))
            self.assertEqual(words["L01"], [["The", 0.0, 0.04], ["light", 0.04, 0.24]])
            self.assertFalse(cn.normalize_words_file(p))


if __name__ == "__main__":
    unittest.main()
