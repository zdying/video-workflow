"""tools/cn.py 离线测试（python -m unittest discover -s tests -p 'test_*.py'）。

合法工程按 fail-closed 口径构造：clause 字幕 + lines.json（语速 1.12）+
wav + words.json + voice-manifest.json 哈希绑定 + 主体影像占比 + credit/source。
绕过探针：无 words、无 clause、voicePlaceholder、--no-asr、lib 缺失、
陈旧 words 遮蔽、wav 比 words 新、手改 words、starts 重叠、语速越界，
每条都必须非零退出。
"""
import contextlib
import hashlib
import io
import importlib.util
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import unittest
import wave
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
CN = SKILL / "tools" / "cn.py"
TIMEOUT = 60
spec = importlib.util.spec_from_file_location("cn", CN)
cn = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cn)
import voice_config  # noqa: E402  （cn.py 已把 tools/ 放进 sys.path）


def run_cn(*args, env=None):
    e = dict(os.environ); e.update(env or {})
    return subprocess.run([sys.executable, str(CN), *map(str, args)],
                          capture_output=True, text=True, timeout=TIMEOUT, env=e)


_THEME = None


def valid_film():
    global _THEME
    if _THEME is None:
        _THEME = cn.default_theme({})  # theme 必填，整份副本单一来源 packs
    return {
        "version": 1,
        "theme": json.loads(json.dumps(_THEME)),
        "meta": {"titleZh": "月球背面", "titleEn": "The Far Side of the Moon",
                 "bugZh": "月球", "dur": 12, "fps": 30,
                 "width": 1920, "height": 1080},
        "shots": [
            {"id": "s1", "a": 0, "b": 3, "type": "footage", "asset": "assets/moon",
             "credit": "NASA · 公共领域"},
            {"id": "s2", "a": 3, "b": 6, "type": "footage", "asset": "assets/luna",
             "credit": "NASA · 公共领域"},
            {"id": "s3", "a": 6, "b": 9, "type": "photo", "asset": "assets/luna3.jpg",
             "credit": "NASA · 公共领域", "params": {"zoom": [1.0, 1.08]}},
            {"id": "s4", "a": 9, "b": 12, "type": "ledger", "source": "NASA · 1959"},
        ],
        "captions": [
            {"id": "c1", "clause": {"line": "L01", "startWord": 0, "endWord": 4},
             "zh": "月球的另一面，{从不朝向}地球", "en": "The far side never faces Earth."},
            {"id": "c2", "clause": {"line": "L02", "startWord": 0, "endWord": 6},
             "zh": "一九五九年，{月球三号}绕到背后", "en": "In 1959, Luna 3 swung behind it."},
            {"id": "c3", "clause": {"line": "L03", "startWord": 0, "endWord": 5},
             "zh": "人类第一次，看见{背面}", "en": "Humans saw the far side first."},
        ],
        "music": {"bpm": 120, "instruments": ["marimba"],
                  "foley": [{"t": 0.5, "type": "rattle"}], "thin": [[9, 10.5]]},
        "voice": {"starts": {"L01": 0.5, "L02": 5.5, "L03": 9.7}},
    }


LINES = [
    {"id": "L01", "voice": "bm_george", "speed": 1.12, "text": "The far side never faces Earth."},
    {"id": "L02", "voice": "bm_george", "speed": 1.12, "text": "In nineteen fifty-nine, Luna three swung behind it."},
    {"id": "L03", "voice": "bm_george", "speed": 1.12, "text": "Humans saw the far side first."},
]
WORDS = {
    "L01": [["The", 0.0, 0.7], ["far", 0.7, 1.4], ["side", 1.4, 2.1], ["never", 2.1, 2.8], ["faces", 2.8, 3.5]],
    # en 的 Earth 在 L01 句尾由 c1 锚到 faces 为止会缺词——见下方修正：L01 实际 6 词
    "L02": [["In", 0.0, 0.5], ["1959", 0.5, 1.0], ["Luna", 1.0, 1.5], ["3", 1.5, 2.0],
            ["swung", 2.0, 2.5], ["behind", 2.5, 3.0], ["it", 3.0, 3.5]],
    "L03": [["Humans", 0.0, 0.3], ["saw", 0.3, 0.6], ["the", 0.6, 0.9],
            ["far", 0.9, 1.2], ["side", 1.2, 1.5], ["first", 1.5, 1.8]],
}
WORDS["L01"] = [["The", 0.0, 0.6], ["far", 0.6, 1.2], ["side", 1.2, 1.8],
                ["never", 1.8, 2.4], ["faces", 2.4, 3.0], ["Earth", 3.0, 3.5]]
WAV_DURS = {"L01": 3.6, "L02": 3.6, "L03": 2.0}


def write_wav(path, dur, freq=220):
    path.parent.mkdir(parents=True, exist_ok=True)
    sr = 24000
    frames = b"".join(struct.pack("<h", int(8000 * ((i * freq // sr) % 2 * 2 - 1)))
                       for i in range(int(dur * sr)))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(frames)


def write_manifest(root):
    vo = root / "audio/vo"
    manifest = {
        "version": 1,
        "linesSha256": hashlib.sha256((root / "audio/lines.json").read_bytes()).hexdigest(),
        "wordsSha256": hashlib.sha256((vo / "words.json").read_bytes()).hexdigest(),
        "wavs": {lid: {"sha256": hashlib.sha256((vo / f"{lid}.wav").read_bytes()).hexdigest()}
                 for lid in WAV_DURS},
    }
    (vo / "voice-manifest.json").write_text(json.dumps(manifest), encoding="utf-8")


def write_project(root: Path, film=None) -> Path:
    film = film if film is not None else valid_film()
    # c1 锚 L01 全部 6 词
    if film["captions"] and film["captions"][0].get("clause"):
        film["captions"][0]["clause"]["endWord"] = 5
    (root / "audio/vo").mkdir(parents=True, exist_ok=True)
    (root / "assets").mkdir(parents=True, exist_ok=True)
    for prefix in ("moon", "luna"):
        for i in range(1, 91):  # 3s × 30fps 帧序列
            (root / f"assets/{prefix}_{i:03d}.jpg").write_bytes(b"\xff\xd8\xff\xd9")
    (root / "assets/luna3.jpg").write_bytes(b"\xff\xd8\xff\xd9")
    (root / "film.json").write_text(json.dumps(film, ensure_ascii=False), encoding="utf-8")
    (root / "audio/lines.json").write_text(json.dumps(LINES, ensure_ascii=False), encoding="utf-8")
    for lid, dur in WAV_DURS.items():
        write_wav(root / f"audio/vo/{lid}.wav", dur)
    (root / "audio/vo/words.json").write_text(json.dumps(WORDS), encoding="utf-8")
    write_manifest(root)
    (root / "index.html").write_text("<html></html>", encoding="utf-8")
    (root / "main.js").write_text("window.READY=true;", encoding="utf-8")
    return root


class TestCnExists(unittest.TestCase):
    def test_cn_py_exists(self):
        self.assertTrue(CN.is_file(), "tools/cn.py 不存在")


@unittest.skipUnless(CN.is_file(), "tools/cn.py 尚未就绪")
class TestCnCli(unittest.TestCase):
    def test_help_lists_subcommands(self):
        r = run_cn("--help")
        out = r.stdout + r.stderr
        for cmd in ("new", "validate", "check", "render", "cover", "srt"):
            self.assertIn(cmd, out)

    def test_unknown_subcommand_fails(self):
        self.assertNotEqual(run_cn("frobnicate").returncode, 0)

    def test_new_creates_project(self):
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / "demo-film"
            r = run_cn("new", proj)
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            film = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            self.assertEqual((film["meta"]["width"], film["meta"]["height"], film["meta"]["fps"]),
                             (1920, 1080, 30))
            # 主题默认单一来源 packs：模板不存副本，new 注入的与 packs 逐字段一致
            tpl = json.loads((SKILL / "template/film.json").read_text(encoding="utf-8"))
            self.assertNotIn("theme", tpl)
            theme = {k: v for k, v in film["theme"].items() if k != "_comment"}
            self.assertEqual(theme, cn.default_theme(film["meta"]))
            # 编辑器从第 1 步：新工程自带文稿源、配音选择、stage=1
            self.assertEqual(film["meta"]["stage"], 1)
            self.assertTrue(film["script"]["lines"])
            self.assertEqual(film["script"]["bugZh"], film["meta"]["bugZh"])
            # 配音默认（含停顿区间）单一来源 voice_config，new 整份注入
            self.assertEqual(film["voice"]["config"],
                             voice_config.default_voice_config())

    def test_template_with_voice_artifacts_validates(self):
        """模板原样 + 合法配音产物（wav/words/manifest）+ 占位帧文件，validate 必须通过。

        回归：模板 S01 params.en 曾与首条字幕 C01 同屏重叠，过不了自家校验。
        """
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / "film"
            r0 = run_cn("new", proj)  # new 从模板建工程并注入 theme 整份副本
            self.assertEqual(r0.returncode, 0, f"{r0.stdout}\n{r0.stderr}")
            film = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            lines = json.loads((proj / "audio/lines.json").read_text(encoding="utf-8"))
            words, wavs = {}, {}
            for line in lines:
                # 按真实 ASR 切分造词表：one-line 拆 two tokens、three hundred 识别为 300 一 token
                text = line["text"].replace("one-line", "one -line").replace("three hundred", "300")
                toks = text.replace(":", " ").replace(".", " ").split()
                words[line["id"]] = [[t, round(i * 0.25, 2), round(i * 0.25 + 0.3, 2)]
                                     for i, t in enumerate(toks)]
                dur = len(toks) * 0.25 + 0.2
                write_wav(proj / f"audio/vo/{line['id']}.wav", dur)
                wavs[line["id"]] = {"sha256": hashlib.sha256(
                    (proj / f"audio/vo/{line['id']}.wav").read_bytes()).hexdigest()}
            (proj / "audio/vo/words.json").write_text(json.dumps(words), encoding="utf-8")
            manifest = {"version": 1,
                        "linesSha256": hashlib.sha256(
                            (proj / "audio/lines.json").read_bytes()).hexdigest(),
                        "wordsSha256": hashlib.sha256(
                            (proj / "audio/vo/words.json").read_bytes()).hexdigest(),
                        "wavs": wavs}
            (proj / "audio/vo/voice-manifest.json").write_text(
                json.dumps(manifest), encoding="utf-8")
            for shot in film["shots"]:
                pattern = (shot.get("params") or {}).get("pattern")
                count = ((shot.get("params") or {}).get("frames")
                         or (shot.get("params") or {}).get("bgFrames") or 0)
                if pattern and count:
                    for i in range(1, count + 1):
                        f = proj / pattern.replace("{i:03d}", f"{i:03d}")
                        f.parent.mkdir(parents=True, exist_ok=True)
                        f.write_bytes(b"\xff\xd8\xff\xd9")
            r = run_cn("validate", proj)
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            compiled = json.loads((proj / "film.compiled.json").read_text(encoding="utf-8"))
            self.assertEqual(len(compiled["captions"]), len(film["captions"]))

    def test_validate_valid_project_compiles(self):
        """合法工程（clause+words+manifest）validate 通过并产 film.compiled.json。"""
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            r = run_cn("validate", proj)
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            compiled = json.loads((proj / "film.compiled.json").read_text(encoding="utf-8"))
            self.assertEqual(len(compiled["captions"]), 3)
            for cap in compiled["captions"]:
                self.assertIn("t0", cap); self.assertIn("t1", cap); self.assertIn("clause", cap)
            self.assertAlmostEqual(compiled["captions"][0]["t0"], 0.3, places=2)

    def test_srt_from_compiled_count_matches(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            r = run_cn("srt", proj)
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            srt = (proj / "out/subtitles.srt").read_text(encoding="utf-8")
            self.assertEqual(srt.count("-->"), 3)

    def test_validate_invalid_project_fails(self):
        film = valid_film()
        film["shots"][1]["a"] = 2.5
        film["captions"][0]["zh"] = "{月球}的另一面|{从不朝向}地球"
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td), film)
            r = run_cn("validate", proj)
            self.assertNotEqual(r.returncode, 0)
            self.assertTrue((r.stdout + r.stderr).strip())
            self.assertFalse((proj / "film.compiled.json").exists(),
                             "校验失败不许留陈旧 compiled")

    def test_validate_missing_project_fails(self):
        with tempfile.TemporaryDirectory() as td:
            self.assertNotEqual(run_cn("validate", Path(td) / "nope").returncode, 0)


class TestBypassProbes(unittest.TestCase):
    """审计 S1–S7/S9 绕过探针：每条都必须失败。"""

    def _validate(self, td, mutate=None, film=None):
        proj = write_project(Path(td), film)
        if mutate:
            mutate(proj)
        return run_cn("validate", proj), proj

    def test_no_words_fails(self):
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, lambda p: (p / "audio/vo/words.json").unlink())
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("words", r.stdout + r.stderr)

    def test_clause_only_no_words_no_silent_drop(self):
        # clause-only + 删 words：validate/srt/storyboard 全失败，不产空 srt
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            (proj / "audio/vo/words.json").unlink()
            for cmd in ("validate", "srt", "storyboard", "render", "cover"):
                r = run_cn(cmd, proj)
                self.assertNotEqual(r.returncode, 0, cmd)
            self.assertFalse((proj / "out/subtitles.srt").exists())

    def test_no_clause_handwritten_fails(self):
        film = valid_film()
        film["captions"][0] = {"id": "c1", "t0": 0.3, "t1": 4.4,
                               "zh": "月球的另一面，{从不朝向}地球",
                               "en": "The far side never faces Earth."}
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, film=film)
            self.assertNotEqual(r.returncode, 0)

    def test_handwritten_mismatch_fails(self):
        film = valid_film()
        film["captions"][0]["t0"] = 2.0  # 与编译 0.3 差 >0.15
        film["captions"][0]["t1"] = 4.4
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, film=film)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("手写", r.stdout + r.stderr)

    def test_voice_placeholder_fails_everywhere(self):
        film = valid_film(); film["meta"]["voicePlaceholder"] = True
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td), film)
            for cmd in ("validate", "render", "storyboard", "cover", "srt"):
                self.assertNotEqual(run_cn(cmd, proj).returncode, 0, cmd)

    def test_no_asr_flag_fails(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            r = run_cn("voice", proj, "--no-asr")
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("no-asr", r.stdout + r.stderr)

    def test_lib_missing_hard_fails_no_fallback(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            fake_skill = Path(td) / "fake-skill"
            (fake_skill / "tools").mkdir(parents=True)
            r = run_cn("validate", proj, env={"CN_SKILL": str(fake_skill)})
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("timeline.mjs", r.stdout + r.stderr)

    def test_stale_legacy_words_ignored(self):
        # 旧位置 audio/words.json 不再读取：残留文件不遮蔽 ASR 产物，validate 照常通过
        def mutate(p):
            (p / "audio/words.json").write_text(json.dumps({"L01": []}), encoding="utf-8")
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, mutate)
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")

    def test_wav_newer_than_words_fails(self):
        def mutate(p):
            future = time.time() + 100
            os.utime(p / "audio/vo/L01.wav", (future, future))
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, mutate)
            self.assertNotEqual(r.returncode, 0)

    def test_hand_edited_words_fails_manifest(self):
        def mutate(p):
            words = json.loads((p / "audio/vo/words.json").read_text())
            words["L01"][0][1] = 0.1
            (p / "audio/vo/words.json").write_text(json.dumps(words), encoding="utf-8")
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, mutate)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("哈希", r.stdout + r.stderr)

    def test_missing_manifest_fails(self):
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, lambda p: (p / "audio/vo/voice-manifest.json").unlink())
            self.assertNotEqual(r.returncode, 0)

    def test_starts_overlap_fails(self):
        film = valid_film(); film["voice"]["starts"]["L02"] = 2.0  # 与 L01 口播重叠
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, film=film)
            self.assertNotEqual(r.returncode, 0)

    def test_speed_out_of_range_fails(self):
        def mutate(p):
            lines = json.loads((p / "audio/lines.json").read_text())
            lines[0]["speed"] = 0.92
            (p / "audio/lines.json").write_text(json.dumps(lines), encoding="utf-8")
            write_manifest(p)  # 哈希更新后仍须被语速硬校验拦下
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, mutate)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("语速", r.stdout + r.stderr)

    def test_params_asset_missing_fails(self):
        film = valid_film()
        film["shots"][2]["params"]["bgAsset"] = "assets/no-such-bg.jpg"
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, film=film)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("bgAsset", r.stdout + r.stderr)

    def test_uncovered_voice_words_fail(self):
        film = valid_film()
        film["captions"] = film["captions"][:1]  # L02/L03 口播无字幕
        with tempfile.TemporaryDirectory() as td:
            r, _ = self._validate(td, film=film)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("覆盖", r.stdout + r.stderr)


@unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
class TestCheckAndCover(unittest.TestCase):
    def _make_mp4(self, path, dur=12, silent=True, black=False):
        path.parent.mkdir(parents=True, exist_ok=True)
        color = "black" if black else "0x334455"
        audio = ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"] if silent else \
            ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000"]
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error",
                        "-f", "lavfi", "-i", f"color=c={color}:s=320x180:r=30:d={dur}",
                        *audio, "-t", str(dur), "-c:v", "libx264", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", "-shortest", str(path)],
                       check=True, capture_output=True, timeout=120)

    def test_check_issues_nonzero(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            self._make_mp4(proj / "out/film.mp4", silent=True, black=True)
            r = run_cn("check", proj)
            self.assertNotEqual(r.returncode, 0, "黑帧+静默 check 必须非零")
            report = json.loads((proj / "out/check-report.json").read_text(encoding="utf-8"))
            self.assertFalse(report["ok"])
            self.assertTrue(report["issues"])

    def test_check_no_film_fails(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            r = run_cn("check", proj)
            self.assertNotEqual(r.returncode, 0)

    def test_check_selects_by_version_and_meta_dur_not_mtime(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            self._make_mp4(proj / "out/film.mp4", dur=12)
            self._make_mp4(proj / "out/film-v2.mp4", dur=5)   # 版本高但时长不符 meta
            future = time.time() + 1000
            os.utime(proj / "out/film-v2.mp4", (future, future))  # mtime 最新也不选它
            film = cn.load_film(proj)
            picked = cn.select_check_file(proj, film)
            self.assertEqual(picked.name, "film.mp4")
            # 指定文件就用指定文件
            picked2 = cn.select_check_file(proj, film, file="out/film-v2.mp4")
            self.assertEqual(picked2.name, "film-v2.mp4")

    def test_cover_default_is_original_frame_no_overlay(self):
        """首页即封面：直接产出原帧、不叠标题（overlayTitle 旧路径已删）。"""
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            frame = proj / "frame.jpg"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                            "-i", "color=c=0x223344:s=1920x1080", "-frames:v", "1", str(frame)],
                           check=True, capture_output=True, timeout=60)
            dest = cn.make_cover(frame, valid_film(), proj / "out/poster.jpg")
            self.assertEqual(dest.read_bytes(), frame.read_bytes(),
                             "默认封面须为原帧字节一致，不叠标题")
            film = valid_film()
            film["meta"]["cover"] = {"at": 1.0, "overlayTitle": True}
            dest2 = cn.make_cover(frame, film, proj / "out/poster-overlay.jpg")
            self.assertEqual(dest2.read_bytes(), frame.read_bytes(),
                             "overlayTitle 已删除：make_cover 永远只产原帧")

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "需要 ffmpeg")
    def test_cover_set_three_ratios_and_crop_position(self):
        """cover 读 meta.cover.ratios 产三比例；裁切位置与 ratios 一致，无 ratios 居中。"""
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            frame = proj / "frame.jpg"  # 左红右蓝，裁切位置可由颜色判定
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                            "-i", "color=c=red:s=960x1080", "-f", "lavfi",
                            "-i", "color=c=blue:s=960x1080", "-filter_complex",
                            "hstack", "-frames:v", "1", str(frame)],
                           check=True, capture_output=True, timeout=60)

            def dims(p):
                out = subprocess.run(
                    ["ffprobe", "-v", "error", "-select_streams", "v:0",
                     "-show_entries", "stream=width,height", "-of", "csv=p=0", str(p)],
                    capture_output=True, text=True, check=True).stdout.strip()
                return tuple(int(v) for v in out.split(","))

            def mean_rgb(p):
                raw = subprocess.run(
                    ["ffmpeg", "-v", "error", "-i", str(p), "-vf", "scale=1:1",
                     "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                    capture_output=True, check=True).stdout
                return raw[0], raw[2]  # R, B

            film = valid_film()
            film["meta"]["cover"] = {"at": 1.0, "ratios": {
                "ratio34": {"cropX": 1, "cropY": 0, "cropScale": 1}}}  # 贴右裁，应全蓝
            dests = cn.make_cover_set(frame, film, proj / "out/poster.jpg")
            self.assertEqual([d.name for d in dests],
                             ["poster.jpg", "poster-4x3.jpg", "poster-3x4.jpg"])
            self.assertEqual([dims(d) for d in dests],
                             [(1920, 1080), (1440, 1080), (1080, 1440)])
            r, b = mean_rgb(dests[2])
            self.assertGreater(b, 150)
            self.assertLess(r, 80)
            # 无 ratios：4:3 居中裁切（红蓝各半，均值居中）
            dests2 = cn.make_cover_set(frame, valid_film(), proj / "out2/poster.jpg")
            r, b = mean_rgb(dests2[1])
            self.assertGreater(r, 80)
            self.assertGreater(b, 80)
            # 裁切窗几何与编辑器语义一致
            self.assertEqual(cn.cover_crop_box(None, 3, 4), (810, 1080, 555, 0))
            self.assertEqual(cn.cover_crop_box(
                {"cropX": 0, "cropY": 0, "cropScale": 2}, 16, 9), (960, 540, 0, 0))

    def test_fingerprint_changes_with_frame_font_timeline(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            film = valid_film()
            fp1 = cn.fingerprint(proj, film, 0, 3)
            (proj / "assets/moon_001.jpg").write_bytes(b"\xff\xd8\xff\xd9" * 10)
            fp2 = cn.fingerprint(proj, film, 0, 3)
            self.assertNotEqual(fp1, fp2, "换帧须换指纹")
            (proj / "fonts").mkdir(exist_ok=True)
            (proj / "fonts/sc900.woff2").write_bytes(b"font-a")
            fp3 = cn.fingerprint(proj, film, 0, 3)
            self.assertNotEqual(fp2, fp3, "加字体须换指纹")
            (proj / "fonts/sc900.woff2").write_bytes(b"font-b")
            self.assertNotEqual(fp3, cn.fingerprint(proj, film, 0, 3), "换字体须换指纹")


if __name__ == "__main__":
    unittest.main()


class TestGatesAndMux(unittest.TestCase):
    def test_render_storyboard_cover_require_fonts(self):
        """validate 通过但无字体产物：render（含 --low）/storyboard/cover 在渲染前被拦。"""
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            for argv in (("render",), ("render", "--low"), ("storyboard",), ("cover",)):
                r = run_cn(argv[0], proj, *argv[1:])
                self.assertNotEqual(r.returncode, 0, argv)
                self.assertIn("字体", r.stdout + r.stderr, argv)

    def test_empty_captions_storyboard_fails(self):
        film = valid_film(); film["captions"] = []
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td), film)
            self.assertNotEqual(run_cn("storyboard", proj).returncode, 0)
            self.assertNotEqual(run_cn("validate", proj).returncode, 0)

    def test_lib_broken_hard_fails(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            fake = Path(td) / "fake-skill"
            (fake / "lib").mkdir(parents=True)
            (fake / "lib/timeline.mjs").write_text("this is not js {{{", encoding="utf-8")
            r = run_cn("validate", proj, env={"CN_SKILL": str(fake)})
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("不回退", r.stdout + r.stderr)

    def test_no_all_or_sample_command(self):
        # 绕关口入口已删：all/sample 不是子命令，--help 里也不出现
        for cmd in ("all", "sample"):
            r = run_cn(cmd, Path("."))
            self.assertNotEqual(r.returncode, 0, cmd)
        help_out = subprocess.run(
            [sys.executable, str(CN), "--help"],
            capture_output=True, text=True).stdout
        self.assertNotIn("sample", help_out)
        self.assertIn("--low", subprocess.run(
            [sys.executable, str(CN), "render", "--help"],
            capture_output=True, text=True).stdout)

    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
    def test_silent_mix_no_output(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            (proj / "audio/mix.py").write_text(
                "import wave\n"
                "w=wave.open('out/mix.wav','wb');w.setnchannels(2);w.setsampwidth(2);"
                "w.setframerate(48000);w.writeframes(b'\\x00\\x00'*48000*2);w.close()\n",
                encoding="utf-8")
            (proj / "out").mkdir(exist_ok=True)
            video = proj / "out/video.mp4"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                            "-i", "color=c=0x334455:s=320x180:r=30:d=2",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video)],
                           check=True, capture_output=True, timeout=60)
            final = proj / "out/film.mp4"
            with self.assertRaises(cn.StepError) as ctx:
                cn.mix_and_mux(proj, valid_film(), video, final, "render")
            self.assertIn("静默", str(ctx.exception))
            self.assertFalse(final.exists(), "静默音频不出片")

    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
    def test_mux_loudness_over_target_nonzero_and_removed(self):
        from unittest import mock
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            (proj / "out").mkdir(exist_ok=True)
            (proj / "audio/mix.py").write_text("# dummy\n", encoding="utf-8")
            # 混音本身有声（过静默门），但 mux 产物响度远离 -14 → 删成片报错
            write_wav(proj / "out/mix.wav", 2.0)
            final = proj / "out/film.mp4"
            def fake_run(cmd, step, **kw):
                if "mix.py" in str(cmd[1] if len(cmd) > 1 else ""):
                    return None
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                                "-i", "color=c=0x334455:s=320x180:r=30:d=2",
                                "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
                                "-filter_complex", "[1:a]volume=0.001[a]",
                                "-map", "0:v", "-map", "[a]", "-t", "2",
                                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
                                str(final)], check=True, capture_output=True, timeout=60)
            with mock.patch.object(cn, "run", side_effect=fake_run):
                with self.assertRaises(cn.StepError) as ctx:
                    cn.mix_and_mux(proj, valid_film(), proj / "out/video.mp4", final, "render")
            self.assertIn("响度超标", str(ctx.exception))
            self.assertFalse(final.exists())

    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
    def test_check_duration_mismatch_issue(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            out = proj / "out"; out.mkdir(exist_ok=True)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                            "-i", "color=c=0x334455:s=320x180:r=30:d=5",
                            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
                            "-t", "5", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-shortest", str(out / "film.mp4")],
                           check=True, capture_output=True, timeout=60)
            r = run_cn("check", proj, "--file", "out/film.mp4")
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("时长", r.stdout + r.stderr)


def make_video(path, vf, dur=1.0, audio=True):
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
           "-i", f"color=c=0x808080:s=320x180:r=30:d={dur}"]
    if audio:
        cmd += ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000"]
    if vf:
        cmd += ["-vf", vf]
    cmd += ["-t", str(dur), "-c:v", "libx264", "-pix_fmt", "yuv420p"]
    if audio:
        cmd += ["-c:a", "aac", "-shortest"]
    cmd += [str(path)]
    subprocess.run(cmd, check=True, capture_output=True, timeout=60)


class TestBlackFlickerPauseTiming(unittest.TestCase):
    def test_pause_range_targets_distinct_and_beat(self):
        # 默认两档区间补足（数值单一来源 voice_config）；各处不同；已有长间隔保留
        ids = [f"L{i:02d}" for i in range(1, 21)]
        starts = {lid: i * 1.2 for i, lid in enumerate(ids)}
        starts["L10"] += 1.0  # 人为长间隔（约 1.2s），后续整体顺延
        for lid in ids[10:]:
            starts[lid] += 1.0
        bounds = {k: (0.0, 1.0) for k in ids}
        new, adj, gaps = cn.apply_sentence_pauses(starts, bounds, ids,
                                                  beat_ids=["L20"])
        defaults = voice_config.default_voice_config()
        for g in gaps:
            lo, hi = defaults["pauseBeat"] if g["kind"] == "beat" else defaults["pauseNormal"]
            self.assertTrue(lo <= g["target_s"] <= hi, g)
            self.assertGreaterEqual(g["result_gap_s"], min(g["target_s"], g["gap_s"]))
        results = [g["result_gap_s"] for g in gaps if g["added_s"] > 0]
        self.assertEqual(len(results), len(set(results)))  # 每处不同
        long_gap = next(g for g in gaps if g["before"] == "L10")
        self.assertEqual(long_gap["added_s"], 0.0)  # 长间隔不压缩
        self.assertGreater(long_gap["result_gap_s"], defaults["pauseNormal"][1])
        # 确定性：同输入重跑结果一致
        again, _, gaps2 = cn.apply_sentence_pauses(starts, bounds, ids,
                                                   beat_ids=["L20"])
        self.assertEqual((new, gaps), (again, gaps2))

    def test_dotted_abbrev_warns_without_blocking(self):
        lines = [
            {"id": "L01", "text": "AI is taking jobs, said MIT."},
            {"id": "L02", "text": "Generative A.I. and Chat G.P.T. changed writing."},
            {"id": "L03", "text": "M.I.T. ran the experiment in the U.S."},
        ]
        self.assertEqual(cn.dotted_abbrev_hits(lines),
                         [("L02", ["A.I.", "G.P.T."]), ("L03", ["M.I.T.", "U.S."])])
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            hits = cn.warn_dotted_abbreviations(lines)  # 只警告、不抛错不阻断
        self.assertEqual(len(hits), 2)
        out = err.getvalue()
        self.assertIn("警告", out)
        self.assertIn("L02", out)
        self.assertIn("「A.I.」", out)
        self.assertIn("改成「AI」", out)
        self.assertIn("改成「GPT」", out)
        # 按读音写的缩写不误报
        self.assertEqual(cn.dotted_abbrev_hits(
            [{"id": "L01", "text": "AI, MIT and ChatGPT."}]), [])

    def test_pause_legacy_params_deleted(self):
        # 旧停顿参数已删除：函数不再接受 threshold/add
        starts = {"L01": 0.0, "L02": 1.5}
        bounds = {k: (0.0, 1.0) for k in starts}
        with self.assertRaises(TypeError):
            cn.apply_sentence_pauses(starts, bounds, list(starts),
                                     threshold=0.5, add=0.15)

    def test_pause_custom_ranges_and_invalid(self):
        ids = [f"L{i:02d}" for i in range(1, 13)]
        starts = {lid: i * 1.1 for i, lid in enumerate(ids)}
        bounds = {k: (0.0, 1.0) for k in ids}
        _, _, gaps = cn.apply_sentence_pauses(
            starts, bounds, ids, beat_ids=["L12"],
            normal_range=[0.5, 0.7], beat_range=[0.9, 1.1])
        for g in gaps:
            lo, hi = (0.9, 1.1) if g["kind"] == "beat" else (0.5, 0.7)
            self.assertTrue(lo <= g["target_s"] <= hi, g)
            self.assertTrue(lo <= g["result_gap_s"] <= hi, g)
        for bad in ([0.7, 0.5], [0.5, 0.5], [0.05, 0.5], [0.5, 1.6],
                    [0.5], "0.5-0.7", [0.5, "x"], [True, 0.7]):
            with self.assertRaises(ValueError, msg=repr(bad)):
                cn.apply_sentence_pauses(starts, bounds, ids, normal_range=bad)
            with self.assertRaises(ValueError, msg=repr(bad)):
                cn.apply_sentence_pauses(starts, bounds, ids, beat_range=bad)

    def test_pause_apply_idempotent_and_param_change(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            film = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            film["meta"]["dur"] = 30
            film["voice"]["starts"] = {"L01": 0.0, "L02": 4.0, "L03": 8.0}
            (proj / "film.json").write_text(json.dumps(film), encoding="utf-8")
            lines = json.loads((proj / "audio/lines.json").read_text(encoding="utf-8"))
            words = json.loads((proj / "audio/vo/words.json").read_text(encoding="utf-8"))
            # 新规则：L02 普通档、L03 片尾 beat 档，间隔补足到各自目标
            applied = cn.apply_voice_pauses(proj, lines, words)
            self.assertEqual(applied["normalRange"],
                             voice_config.default_voice_config()["pauseNormal"])
            self.assertNotIn("mode", applied)
            self.assertEqual(applied["beatIds"], ["L03"])
            defaults = voice_config.default_voice_config()
            for g in applied["gaps"]:
                lo, hi = defaults["pauseBeat"] if g["kind"] == "beat" else defaults["pauseNormal"]
                self.assertTrue(lo <= g["result_gap_s"] <= hi, g)
            once = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            cn.apply_voice_pauses(proj, lines, words)  # 重跑不叠加
            twice = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            self.assertEqual(twice["voice"]["starts"], once["voice"]["starts"])
            # 工程 config 改区间：重跑按新区间重算（从 baseStarts，不叠加）
            film_c = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            film_c["voice"]["config"] = {**voice_config.default_voice_config(),
                                         "pauseNormal": [0.5, 0.7],
                                         "pauseBeat": [0.9, 1.1]}
            (proj / "film.json").write_text(json.dumps(film_c), encoding="utf-8")
            applied = cn.apply_voice_pauses(proj, lines, words)
            self.assertEqual(applied["normalRange"], [0.5, 0.7])
            self.assertEqual(applied["beatRange"], [0.9, 1.1])
            for g in applied["gaps"]:
                lo, hi = (0.9, 1.1) if g["kind"] == "beat" else (0.5, 0.7)
                self.assertTrue(lo <= g["result_gap_s"] <= hi, g)
            # 非法区间：cmd_voice 生成前拦下
            film_c["voice"]["config"]["pauseNormal"] = [0.7, 0.5]
            (proj / "film.json").write_text(json.dumps(film_c), encoding="utf-8")
            with self.assertRaises(cn.StepError) as cm:
                cn.cmd_voice(proj)
            self.assertIn("停顿区间非法", str(cm.exception))
            with self.assertRaises(cn.StepError):
                cn.apply_voice_pauses(proj, lines, words)
            # 旧 film.voice.pause 已删除：出现即报错说清改法
            film2 = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            film2["voice"]["config"] = voice_config.default_voice_config()
            film2["voice"]["pause"] = {"threshold": 0.5, "add": 0.15}
            (proj / "film.json").write_text(json.dumps(film2), encoding="utf-8")
            with self.assertRaises(cn.StepError) as cm:
                cn.apply_voice_pauses(proj, lines, words)
            self.assertIn("voice.pause 已删除", str(cm.exception))

    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
    def test_one_black_frame_detected_dark_scene_not(self):
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            make_video(td / "one.mp4",
                       "drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='eq(n,15)'")
            bad, _ = cn.detect_black_frames(cn.frame_luma_series(td / "one.mp4"))
            self.assertEqual(len(bad), 1)
            self.assertAlmostEqual(bad[0]["t"], 0.5, places=2)
            # 暗场景：深蓝底 + 亮点（星空类）不误报
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                            "-i", "color=c=0x0a1020:s=320x180:r=30:d=1",
                            "-vf", "drawbox=x=10:y=10:w=2:h=2:color=white:t=fill,"
                                   "drawbox=x=100:y=50:w=3:h=3:color=0x8899bb:t=fill",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p",
                            str(td / "dark.mp4")],
                           check=True, capture_output=True, timeout=60)
            bad, _ = cn.detect_black_frames(cn.frame_luma_series(td / "dark.mp4"))
            self.assertEqual(bad, [])
            # 声明区间放行
            frames = cn.frame_luma_series(td / "one.mp4")
            bad, declared = cn.detect_black_frames(
                frames, [{"a": 0.5, "b": 0.6, "reason": "有意黑场"}])
            self.assertEqual((bad, declared), ([], 1))

    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
    def test_declared_range_format_validated(self):
        film = valid_film(); film["blackFrames"] = [{"a": 1, "b": 0.5}]
        with self.assertRaises(cn.StepError):
            cn.declared_ranges(film, "blackFrames")

    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
    def test_flicker_detected_normal_motion_not(self):
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            # 曝光振荡：亮度逐帧交替 ±
            make_video(td / "flick.mp4",
                       "eq=brightness='if(mod(n,2),0.06,-0.06)':eval=frame", dur=2.0)
            events = cn.detect_flicker(cn.frame_luma_series(td / "flick.mp4"))
            self.assertTrue(events, "交替亮度应检出闪烁")
            # 正常动态：运动图案（testsrc2）整幅均值不反向跳回
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                            "-i", "testsrc2=s=320x180:r=30:d=2",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p",
                            str(td / "move.mp4")],
                           check=True, capture_output=True, timeout=60)
            self.assertEqual(cn.detect_flicker(cn.frame_luma_series(td / "move.mp4")), [])
            # 切镜式持续跳变不算闪烁
            make_video(td / "cut.mp4",
                       "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='gte(n,30)'",
                       dur=2.0)
            self.assertEqual(cn.detect_flicker(cn.frame_luma_series(td / "cut.mp4")), [])

    def test_luma_spike_strong_flash_caught_normal_cut_not(self):
        def frames(ys):
            return [{"frame": i, "t": i / 30, "yavg": float(y), "ymax": 255.0}
                    for i, y in enumerate(ys)]
        # 旧式强白闪：暗场 19 -> 133 -> 39，单帧跳变后迅速回落基线，须拦
        strong = frames([19] * 10 + [133, 39, 30] + [30] * 10)
        events = cn.detect_luma_spikes(strong)
        self.assertEqual(len(events), 1, events)
        self.assertGreaterEqual(events[0]["jump"], cn.LUMA_SPIKE_MIN_JUMP)
        # 设计白闪（不透明度 ≤0.30）：暗场跳变约 ≤65，不触发尖峰阈值
        designed = frames([19] * 10 + [80, 45, 30] + [30] * 10)
        self.assertEqual(cn.detect_luma_spikes(designed), [])
        # 正常切镜：暗 -> 亮持续变化不回基线，跳变再大不误报
        cut = frames([19] * 10 + [180] * 15)
        self.assertEqual(cn.detect_luma_spikes(cut), [])
        # 亮 -> 暗持续切镜同样不误报
        cut_down = frames([200] * 10 + [25] * 15)
        self.assertEqual(cn.detect_luma_spikes(cut_down), [])
        # 有意强闪声明 flickerAllow 放行
        allow = [{"a": 0.3, "b": 0.5, "reason": "有意闪电"}]
        self.assertEqual(cn.detect_luma_spikes(strong, allow=allow), [])

    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg")
    def test_check_one_black_frame_nonzero_and_report_fields(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            film = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            film["meta"]["dur"] = 2
            (proj / "film.json").write_text(json.dumps(film), encoding="utf-8")
            (proj / "out").mkdir(exist_ok=True)
            make_video(proj / "out/film.mp4",
                       "drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='eq(n,30)'",
                       dur=2.0)
            r = run_cn("check", proj, "--file", "out/film.mp4")
            self.assertNotEqual(r.returncode, 0)
            report = json.loads((proj / "out/check-report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["black_frame_count"], 1)
            self.assertEqual(report["frames_checked"], 60)
            self.assertIn("flicker", report)

    def test_timing_log_written_and_exit_code_kept(self):
        with tempfile.TemporaryDirectory() as td:
            proj = write_project(Path(td))
            r = run_cn("validate", proj)
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            lines = (proj / "out/timing-log.jsonl").read_text(encoding="utf-8").strip().splitlines()
            rec = json.loads(lines[-1])
            self.assertEqual(rec["command"], "validate")
            self.assertEqual(rec["status"], "ok")
            self.assertEqual(rec["exit_code"], 0)
            self.assertGreaterEqual(rec["duration_s"], 0)
            self.assertTrue(rec["substeps"], "应有子步骤计时")
            r2 = run_cn("check", proj)  # 无成片失败，退出码与日志都保留
            self.assertNotEqual(r2.returncode, 0)
            rec2 = json.loads((proj / "out/timing-log.jsonl")
                              .read_text(encoding="utf-8").strip().splitlines()[-1])
            self.assertEqual((rec2["command"], rec2["status"], rec2["exit_code"]),
                             ("check", "failed", 1))


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "需要 ffmpeg/ffprobe")
class TestMaterialSegments(unittest.TestCase):
    """素材选段：contact 三帧初筛、scan 动态扫描、segments 精确切割与硬校验。"""

    def _project(self, td):
        proj = Path(td)
        (proj / "raw").mkdir(parents=True)
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
             "-i", "testsrc2=size=1280x720:rate=30:duration=6",
             "-c:v", "libx264", "-pix_fmt", "yuv420p", str(proj / "raw/source.mp4")],
            check=True, timeout=TIMEOUT)
        return proj

    def _manifest(self, proj, segments):
        (proj / "segments.json").write_text(json.dumps(
            {"version": 1, "fps": 30, "size": [1920, 1080], "segments": segments}),
            encoding="utf-8")

    def test_scan_and_segments_cut_exact_frames(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(td)
            r = run_cn("scan", proj, "raw/source.mp4", "--frames", "6")
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            sheet = proj / "out/scans/source-scan.jpg"
            self.assertTrue(sheet.exists())
            meta = cn.probe_media(sheet, "test")
            self.assertEqual((meta["width"], meta["height"]), (1920, 540))

            self._manifest(proj, [{
                "id": "s01", "shot": "S01", "source": "raw/source.mp4",
                "in": 1, "dur": 2, "range": [0.5, 4], "forbidden": [[4, 6]],
                "crop": [1280, 720, 0, 0], "out": "frames/s01",
                "composition": "河道/全景/居中",
            }])
            r = run_cn("segments", proj)
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            frames = sorted((proj / "frames/s01").glob("f_*.jpg"))
            self.assertEqual(len(frames), 60)
            first = cn.probe_media(frames[0], "test")
            self.assertEqual((first["width"], first["height"]), (1920, 1080))
            report = json.loads((proj / "out/segments-report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["segments"][0]["frames"], 60)
            self.assertEqual(report["segments"][0]["upscale"], 1.5)

    def test_contact_video_three_frames_photo_one_frame(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(td)
            shutil.copy(proj / "raw/source.mp4", proj / "raw/source2.mp4")
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                 "-i", "color=c=red:size=1280x720", "-frames:v", "1",
                 str(proj / "raw/photo.jpg")],
                check=True, timeout=TIMEOUT)
            r = run_cn("contact", proj, "raw/source.mp4", "raw/source2.mp4",
                       "raw/photo.jpg")
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            self.assertIn("3 件、7 格", r.stdout + r.stderr)
            meta = cn.probe_media(proj / "out/contact-sheet.jpg", "test")
            self.assertEqual((meta["width"], meta["height"]), (2880, 540))

    def test_scan_plan_dynamic_intervals_and_sheets(self):
        cases = [
            (60, 20, 3.0, 1),
            (120, 40, 3.0, 2),
            (300, 60, 5.0, 3),
            (600, 60, 10.0, 3),
            (1800, 120, 15.0, 5),
        ]
        for duration, count, interval, sheets in cases:
            plan = cn.scan_plan(duration)
            self.assertEqual(plan["count"], count)
            self.assertAlmostEqual(plan["interval"], interval)
            self.assertEqual(plan["sheets"], sheets)

    def test_scan_long_video_splits_sheets_and_range_interval(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(td)
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                 "-i", "testsrc2=size=320x180:rate=1:duration=119",
                 "-c:v", "libx264", "-pix_fmt", "yuv420p",
                 str(proj / "raw/long.mp4")],
                check=True, timeout=TIMEOUT)
            r = run_cn("scan", proj, "raw/long.mp4")
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            self.assertIn("40 帧", r.stdout + r.stderr)
            self.assertIn("2 张", r.stdout + r.stderr)
            first = cn.probe_media(proj / "out/scans/long-scan-01.jpg", "test")
            second = cn.probe_media(proj / "out/scans/long-scan-02.jpg", "test")
            self.assertEqual((first["width"], first["height"]), (1920, 1620))
            self.assertEqual((second["width"], second["height"]), (1920, 1080))

            r = run_cn("scan", proj, "raw/source.mp4", "--start", "1",
                       "--end", "5", "--interval", "0.5")
            self.assertEqual(r.returncode, 0, f"{r.stdout}\n{r.stderr}")
            self.assertIn("扫描 1.0–5.0s，8 帧", r.stdout + r.stderr)
            meta = cn.probe_media(proj / "out/scans/source-scan.jpg", "test")
            self.assertEqual((meta["width"], meta["height"]), (1920, 540))

    def test_segments_reject_forbidden_upscale_overlap_and_overuse(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(td)
            base = {"id": "s01", "source": "raw/source.mp4", "in": 1, "dur": 2,
                    "out": "frames/s01", "composition": "河道/全景/居中"}
            cases = [
                ([dict(base, forbidden=[[2.5, 4]])], "禁用段"),
                ([dict(base, crop=[1024, 576, 0, 0])], "放大"),
                ([base, dict(base, id="s02", **{"in": 2}, out="frames/s02")], "时间重叠"),
                # 同源第二次同 crop = 同构图重复硬拦（须换源段并换裁切）
                ([dict(base, crop=[1280, 720, 0, 0]),
                  dict(base, id="s02", **{"in": 3.5}, crop=[1280, 720, 0, 0],
                       composition="河道/全景/左裁",
                       out="frames/s02")], "裁切构图相同"),
                # composition 标识重复硬拦
                ([dict(base, crop=[1280, 720, 0, 0], composition="河道/全景/居中"),
                  dict(base, id="s02", **{"in": 3.5}, crop=[1152, 648, 64, 36],
                       upscaleLimit=2, composition="河道/全景/居中",
                       out="frames/s02")], "构图「河道/全景/居中」"),
            ]
            for segments, needle in cases:
                self._manifest(proj, segments)
                with self.assertRaises(cn.StepError) as cm:
                    cn.load_segments_manifest(proj, require_nonempty=True)
                self.assertIn(needle, str(cm.exception))
            # 同源超 5 处是风格参考只警告，不再硬拦（源段不重叠、裁切构图各不同）
            self._manifest(proj, [dict(base, id=f"s{i:02d}", **{"in": i * 0.9}, dur=0.8,
                                        crop=[1152, 648, (i % 3) * 64, (i // 3) * 36],
                                        upscaleLimit=2, composition=f"构图{i}",
                                        out=f"frames/s{i:02d}") for i in range(6)])
            manifest = cn.load_segments_manifest(proj, require_nonempty=True)
            self.assertEqual(len(manifest["segments"]), 6)

    def test_segments_photo_upscale_capped_at_1x(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(td)
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
                 "-i", "color=c=red:size=1280x720", "-frames:v", "1",
                 str(proj / "raw/photo.jpg")],
                check=True, timeout=TIMEOUT)
            dur = cn.probe_media(proj / "raw/photo.jpg", "test")["duration"]
            seg = {"id": "p01", "source": "raw/photo.jpg", "in": 0,
                   "dur": min(0.03, dur), "crop": [1280, 720, 0, 0],
                   "out": "frames/p01", "composition": "照片/全景/居中"}
            # 默认即 1:1 上限：1280→1920 放大被拦
            self._manifest(proj, [seg])
            with self.assertRaises(cn.StepError) as cm:
                cn.load_segments_manifest(proj, require_nonempty=True)
            self.assertIn("超过上限 1.00×", str(cm.exception))
            # 显式 upscaleLimit 也不能放宽照片
            self._manifest(proj, [dict(seg, upscaleLimit=1.5)])
            with self.assertRaises(cn.StepError) as cm:
                cn.load_segments_manifest(proj, require_nonempty=True)
            self.assertIn("照片上限 1:1", str(cm.exception))

    def test_contact_over_twenty_fails_before_reading_files(self):
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td)
            r = run_cn("contact", proj, *[f"raw/{i}.mp4" for i in range(21)])
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("上限 20", r.stdout + r.stderr)

    def test_contact_over_thirty_six_cells_fails(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(td)
            r = run_cn("contact", proj, *(["raw/source.mp4"] * 13))
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("39 格", r.stdout + r.stderr)
            self.assertIn("上限 36 格", r.stdout + r.stderr)

    def test_validate_manifest_check_requires_cut_frames(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._project(td)
            self._manifest(proj, [{
                "id": "s01", "shot": "S01", "source": "raw/source.mp4",
                "in": 1, "dur": 2, "out": "frames/s01",
                "composition": "河道/全景/居中",
            }])
            film = {"shots": [{"id": "S01", "a": 0, "b": 2,
                               "params": {"frames": 60,
                                          "compositionKey": "河道/全景/居中"}}]}
            errors = cn.check_segments_manifest(proj, film)
            self.assertTrue(any("实际 0 帧" in e for e in errors), errors)
