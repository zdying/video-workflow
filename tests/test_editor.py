"""tools/editor.py 测试：diff/待重做规则、editor-data 生成、保存写回、本地服务。

离线运行：临时工程无真实素材（无图片引用时不跑 ffmpeg 代理）。
"""
import copy
import shutil
import json
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import wave
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL / "tools"))
import editor  # noqa: E402
import voice_config  # noqa: E402


def make_project(root):
    proj = Path(root) / "film"
    proj.mkdir(parents=True)
    film = {
        "version": 1,
        "meta": {"titleZh": "测试片", "titleEn": "Test", "bugZh": "示例",
                 "bugTopicZh": "测试片", "dur": 6, "fps": 30, "stage": 1,
                 "width": 1920, "height": 1080, "cover": {"at": 1.2}},
        "shots": [
            {"id": "S01", "a": 0, "b": 3, "type": "hook", "credit": "示意",
             "source": "示例", "params": {"value": 30, "subject": "少了三成"}},
            {"id": "S02", "a": 3, "b": 6, "type": "end", "params": {}},
        ],
        "captions": [
            {"id": "C01", "clause": {"line": "L01", "startWord": 0, "endWord": 3},
             "zh": "这条河，少了{三成水}", "en": "Lost 30%.", "t0": 0, "t1": 2.9},
            {"id": "C02", "clause": {"line": "L02", "startWord": 0, "endWord": 3},
             "zh": "河道{窄了一半}", "en": "Half as wide.", "t0": 3, "t1": 5.8},
        ],
        "visualPlan": {"groups": [
            {"title": "开场", "claim": "水量减少", "visual": "具体河段实拍",
             "grade": "B", "route": "实拍", "planClips": 1, "planSeconds": 6}]},
        "script": {"titleZh": "测试片", "titleEn": "Test", "bugZh": "示例",
                   "bugTopicZh": "测试片",
                   "lines": [{"id": "L01", "zh": "第一行。", "en": "Line one."},
                             {"id": "L02", "zh": "第二行。", "en": "Line two."}]},
        "voice": {"config": {"voice": "bm_george", "speed": 1.12, "lang": "en-gb"},
                  "starts": {"L01": 0.1, "L02": 3.1}},
        "music": {"bpm": 120},
    }
    # theme 必填：从 lib/packs.mjs 默认包整份复制（单一来源，不在测试里抄数值）
    out = subprocess.run(
        ["node", "--input-type=module", "-e",
         "import {PACKS,DEFAULT_PACK,defaultTheme} from './lib/packs.mjs';"
         "console.log(JSON.stringify(defaultTheme(PACKS[DEFAULT_PACK])))"],
        cwd=SKILL, capture_output=True, text=True, check=True)
    film["theme"] = json.loads(out.stdout.strip().splitlines()[-1])
    (proj / "film.json").write_text(json.dumps(film, ensure_ascii=False), encoding="utf-8")
    return proj


class TestDiffRedo(unittest.TestCase):
    def test_caption_text_change_needs_voice(self):
        changes, todo = editor.build_changes(
            {"captions": [{"zh": "遮住屏幕，{没用}"}]},
            {"captions": [{"zh": "遮住屏幕，{真没用}"}]})
        self.assertEqual(len(changes), 1)
        self.assertIn("重配音第 1 句", todo)
        self.assertIn("第 1 条字幕中文改了", changes[0]["description"])

    def test_highlight_only_rerenders(self):
        _, todo = editor.build_changes(
            {"captions": [{"zh": "遮住屏幕，{没用}"}]},
            {"captions": [{"zh": "遮住{屏幕}，没用"}]})
        self.assertEqual(todo, ["只重渲字幕（仅标点/高亮变化）"])

    def test_theme_and_cover_and_asset_rules(self):
        base = {"theme": {"caption": {"enSize": 44, "chunkGap": 10},
                          "colors": {"dim": "rgba(247,245,239,.74)"}},
                "cover": {"ratio34": {"cropScale": 1}},
                "shots": [{"id": "S02", "params": {"asset": "a.jpg"}}]}
        new = copy.deepcopy(base)
        new["theme"]["caption"]["enSize"] = 48
        new["theme"]["caption"]["chunkGap"] = 14
        new["theme"]["colors"]["dim"] = "rgba(255,0,0,.74)"
        new["cover"]["ratio34"]["cropScale"] = 1.2
        new["shots"][0]["params"]["asset"] = "b.jpg"
        changes, todo = editor.build_changes(base, new)
        self.assertEqual(len(changes), 5)
        descs = [c["description"] for c in changes]
        self.assertIn("英文字号 44 → 48", descs)
        self.assertIn("分句间距 10 → 14", descs)
        self.assertTrue(any(d.startswith("次级文字色") for d in descs), descs)
        self.assertIn("只重产封面", todo)
        self.assertTrue(any("权利" in t for t in todo))


class TestSaveRoundTrip(unittest.TestCase):
    def test_prepare_and_save(self):
        with tempfile.TemporaryDirectory() as td:
            proj = make_project(td)
            data = editor.prepare_editor(proj, SKILL)
            self.assertEqual(data["captions"][0]["zh"], "这条河，少了{三成水}")
            self.assertEqual(data["captions"][0]["t0"], 0)
            self.assertIn("enSize", data["theme"]["caption"])  # theme 整份副本随工程走
            self.assertFalse(data["hasAudio"])

            edited = {k: copy.deepcopy(data[k])
                      for k in ("meta", "shots", "captions", "theme", "cover")}
            edited["captions"][0]["zh"] = "这条河，少了{四成水}"
            edited["theme"]["caption"]["enSize"] = 48
            edited["cover"]["ratio34"]["cropScale"] = 1.2
            doc = editor.apply_save(proj, SKILL, {"project": edited, "changes": []})
            self.assertEqual(len(doc["changes"]), 3)
            self.assertIn("重配音第 1 句", doc["todo"])

            film = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            self.assertEqual(film["captions"][0]["zh"], "这条河，少了{四成水}")
            self.assertEqual(film["captions"][0]["clause"]["line"], "L01")  # clause 保留
            self.assertEqual(film["theme"]["caption"]["enSize"], 48)
            self.assertEqual(film["meta"]["cover"]["ratios"]["ratio34"]["cropScale"], 1.2)
            self.assertEqual(film["meta"]["cover"]["at"], 1.2)
            changes_doc = json.loads((proj / "CHANGES.json").read_text(encoding="utf-8"))
            self.assertEqual(len(changes_doc["changes"]), 3)

            # 基线已刷新：原样再保存零改动
            data2 = json.loads((proj / ".editor" / "editor-data.json").read_text(encoding="utf-8"))
            again = {k: data2[k] for k in ("meta", "shots", "captions", "theme", "cover")}
            doc2 = editor.apply_save(proj, SKILL, {"project": again})
            self.assertEqual(doc2["changes"], [])

            # film.json 被外部改过 → 冲突拒绝覆盖
            film["meta"]["titleZh"] = "别人改的"
            (proj / "film.json").write_text(json.dumps(film, ensure_ascii=False),
                                            encoding="utf-8")
            with self.assertRaises(editor.SaveConflict):
                editor.apply_save(proj, SKILL, {"project": again})

    def test_save_validation_double_highlight_single_chunk_and_reject(self):
        with tempfile.TemporaryDirectory() as td:
            proj = make_project(td)
            data = editor.prepare_editor(proj, SKILL)
            edited = {k: copy.deepcopy(data[k])
                      for k in ("meta", "shots", "captions", "theme", "cover")}
            # 双高亮 + 单语块（无标点整句一块）保存通过
            edited["captions"][0]["zh"] = "{这条河}少了{三成水}"
            editor.apply_save(proj, SKILL, {"project": edited})
            film = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            self.assertEqual(film["captions"][0]["zh"], "{这条河}少了{三成水}")

            # 无高亮保存被拒，film.json 不写、CHANGES 不刷新
            before = (proj / "film.json").read_text(encoding="utf-8")
            changes_before = (proj / "CHANGES.json").read_text(encoding="utf-8")
            data2 = json.loads((proj / ".editor" / "editor-data.json")
                               .read_text(encoding="utf-8"))
            bad = {k: copy.deepcopy(data2[k])
                   for k in ("meta", "shots", "captions", "theme", "cover")}
            bad["captions"][0]["zh"] = "这条河，少了三成水"
            with self.assertRaises(ValueError) as cm:
                editor.apply_save(proj, SKILL, {"project": bad})
            self.assertIn("无关键词高亮", str(cm.exception))
            self.assertEqual((proj / "film.json").read_text(encoding="utf-8"), before)
            self.assertEqual((proj / "CHANGES.json").read_text(encoding="utf-8"),
                             changes_before)

            # 主题缺字段同样被拒
            bad2 = copy.deepcopy(bad)
            bad2["captions"][0]["zh"] = "{这条河}少了{三成水}"
            del bad2["theme"]["caption"]["enSize"]
            with self.assertRaises(ValueError):
                editor.apply_save(proj, SKILL, {"project": bad2})
            self.assertEqual((proj / "film.json").read_text(encoding="utf-8"), before)


class TestEditorPack(unittest.TestCase):
    @unittest.skipUnless(shutil.which("ffmpeg"), "需要 ffmpeg 生成代理帧/混音")
    def test_pack_contents_and_incremental(self):
        with tempfile.TemporaryDirectory() as td:
            proj = make_project(td)
            (proj / "custom.js").write_text("export function register() {}\n",
                                            encoding="utf-8")
            (proj / "fonts").mkdir()
            (proj / "fonts" / "sc900.woff2").write_bytes(b"fake-font")
            (proj / "assets").mkdir()
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi",
                            "-i", "color=c=red:s=64x36", "-frames:v", "1",
                            str(proj / "assets" / "pic.jpg")],
                           check=True, capture_output=True)
            film = json.loads((proj / "film.json").read_text(encoding="utf-8"))
            film["shots"][0]["params"]["asset"] = "assets/pic.jpg"
            (proj / "film.json").write_text(json.dumps(film, ensure_ascii=False),
                                            encoding="utf-8")
            (proj / "out").mkdir()
            with wave.open(str(proj / "out" / "mix.wav"), "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
                w.writeframes(b"\x00\x00" * 800)

            manifest = editor.cmd_editor_pack(proj, SKILL)
            pack = proj / ".editor" / "space-pack"
            for rel in ("project.json", "manifest.json", "mix.mp3", "custom.js",
                        "fonts/sc900.woff2", "proxy/assets/pic.jpg"):
                self.assertTrue((pack / rel).is_file(), rel)
            project = json.loads((pack / "project.json").read_text(encoding="utf-8"))
            self.assertEqual(project["meta"]["titleZh"], "测试片")
            self.assertEqual(project["shots"][0]["params"]["asset"], "assets/pic.jpg")
            self.assertEqual(project["captions"][0]["t0"], 0)  # 字幕时码齐全
            self.assertIn("enSize", project["theme"]["caption"])
            self.assertIn("ratio34", project["cover"])
            self.assertEqual(manifest["titleZh"], "测试片")
            self.assertEqual(manifest["shotCount"], 2)
            self.assertEqual(manifest["durationSec"], 6)
            self.assertTrue(manifest["hasAudio"] and manifest["hasCustom"])
            # 空间装载后同样能改文稿选配音：包内带 script/voiceConfig/stage
            self.assertTrue(manifest["hasScript"])
            self.assertTrue(manifest["hasVisualPlan"])
            self.assertEqual(project["visualPlan"]["groups"][0]["grade"], "B")
            self.assertEqual(manifest["stage"], 1)
            self.assertEqual(project["script"]["lines"][0]["id"], "L01")
            self.assertEqual(project["voiceConfig"]["voice"], "bm_george")
            # editor-pack 自动含停顿区间（旧工程缺字段打包时补默认）
            self.assertEqual(project["voiceConfig"]["pauseNormal"],
                             voice_config.default_voice_config()["pauseNormal"])
            self.assertEqual(manifest["voiceConfig"]["pauseBeat"],
                             voice_config.default_voice_config()["pauseBeat"])
            self.assertEqual(project["stage"], 1)
            self.assertEqual(manifest["proxyCount"], 1)
            self.assertTrue(manifest["generatedAt"])
            for rel in manifest["files"]:
                self.assertTrue((pack / rel).is_file(), rel)

            # 增量：再打包不重抄已有文件
            before = {rel: (pack / rel).stat().st_mtime_ns
                      for rel in ("proxy/assets/pic.jpg", "fonts/sc900.woff2",
                                  "custom.js", "mix.mp3")}
            editor.cmd_editor_pack(proj, SKILL)
            for rel, mtime in before.items():
                self.assertEqual((pack / rel).stat().st_mtime_ns, mtime, rel)

            # 源 custom.js 删除后包内同步清掉，manifest 如实标注
            (proj / "custom.js").unlink()
            manifest = editor.cmd_editor_pack(proj, SKILL)
            self.assertFalse(manifest["hasCustom"])
            self.assertFalse((pack / "custom.js").exists())

    def test_pack_cli_wired(self):
        with tempfile.TemporaryDirectory() as td:
            proj = make_project(td)
            r = subprocess.run([sys.executable, str(SKILL / "tools" / "cn.py"),
                                "editor-pack", str(proj)],
                               capture_output=True, text=True, timeout=60)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("装载包已生成", r.stdout)
            self.assertTrue((proj / ".editor" / "space-pack" / "manifest.json").exists())


class TestServer(unittest.TestCase):
    def test_get_and_post(self):
        with tempfile.TemporaryDirectory() as td:
            proj = make_project(td)
            editor.prepare_editor(proj, SKILL)
            server = editor.make_server(proj, SKILL, 0)
            port = server.server_address[1]
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                def get(path):
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}",
                                                timeout=5) as r:
                        return r.status, r.read().decode("utf-8", "replace")
                status, html = get("/")
                self.assertEqual(status, 200)
                self.assertIn("字幕新闻编辑器", html)
                status, js = get("/editor/editor.js")
                self.assertIn("createEngine", js)
                status, lib = get("/lib/caption-news.js")
                self.assertIn("createEngine", lib)
                status, raw = get("/project/.editor/editor-data.json")
                data = json.loads(raw)
                edited = {k: data[k] for k in ("meta", "shots", "captions", "theme", "cover")}
                edited["shots"][0]["params"]["value"] = 40
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}/api/save",
                    data=json.dumps({"project": edited, "changes": []}).encode(),
                    headers={"Content-Type": "application/json"}, method="POST")
                with urllib.request.urlopen(req, timeout=5) as r:
                    body = json.loads(r.read())
                self.assertTrue(body["ok"])
                self.assertEqual(len(body["changes"]), 1)
                self.assertEqual(body["todo"], ["只重渲镜头 S01"])
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    get("/project/../tools/cn.py")
                self.assertIn(ctx.exception.code, (403, 404))
            finally:
                server.shutdown()
                server.server_close()


class TestRender(unittest.TestCase):
    def run_server(self, runner):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        proj = make_project(td.name)
        editor.prepare_editor(proj, SKILL)
        server = editor.make_server(proj, SKILL, 0, render_runner=runner)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return proj, server.server_address[1]

    @staticmethod
    def request(port, path, method="GET"):
        req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def wait_state(self, port, want):
        deadline = time.time() + 5
        body = {}
        while time.time() < deadline:
            _, body = self.request(port, "/api/render")
            if body.get("state") == want:
                return body
            time.sleep(0.05)
        self.fail(f"渲染状态没到 {want}，最后是 {body}")

    def test_render_done_and_single_flight(self):
        def fake_runner(proj, skill, log_path):
            Path(log_path).parent.mkdir(parents=True, exist_ok=True)
            Path(log_path).write_text("fake render ok\n", encoding="utf-8")
            time.sleep(0.4)
            return "film.mp4"

        proj, port = self.run_server(fake_runner)
        status, body = self.request(port, "/api/render")
        self.assertEqual((status, body["state"]), (200, "idle"))
        status, body = self.request(port, "/api/render", method="POST")
        self.assertEqual((status, body["state"]), (202, "running"))
        self.assertTrue(body["startedAt"])
        status, body = self.request(port, "/api/render", method="POST")
        self.assertEqual(status, 409)  # 单飞：渲染中再 POST 拒绝
        self.assertEqual(body["state"], "running")
        body = self.wait_state(port, "done")
        self.assertEqual(body["output"], "film.mp4")
        self.assertIsNone(body["error"])
        self.assertTrue(body["finishedAt"])
        self.assertTrue((proj / ".editor" / "render.log").exists())

    def test_render_error_has_summary(self):
        def failing_runner(proj, skill, log_path):
            Path(log_path).parent.mkdir(parents=True, exist_ok=True)
            Path(log_path).write_text("line1\nboom: 素材缺失\n", encoding="utf-8")
            raise RuntimeError("渲染失败（退出码 1），详见 .editor/render.log")

        _, port = self.run_server(failing_runner)
        status, _ = self.request(port, "/api/render", method="POST")
        self.assertEqual(status, 202)
        body = self.wait_state(port, "error")
        self.assertIn("渲染失败（退出码 1）", body["error"])
        self.assertIn("boom: 素材缺失", body["error"])  # 日志尾部摘要
        self.assertIsNone(body["output"])


if __name__ == "__main__":
    unittest.main()


def full_edited(data):
    return {k: copy.deepcopy(data[k]) for k in
            ("meta", "script", "voiceConfig", "shots", "captions", "theme", "cover")}


class TestScriptVoice(unittest.TestCase):
    """编辑器从第 1 步：文稿/配音页数据、保存、清单、校验；旧工程兼容。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.proj = make_project(self.root)
        self.data = editor.prepare_editor(self.proj, SKILL)

    def tearDown(self):
        self.tmp.cleanup()

    def test_data_has_script_voice_stage(self):
        self.assertEqual(self.data["stage"], 1)
        self.assertEqual(len(self.data["script"]["lines"]), 2)
        self.assertEqual(self.data["voiceConfig"]["voice"], "bm_george")
        # 旧工程 config 无停顿字段：编辑器数据补默认显示，默认值单一来源
        defaults = voice_config.default_voice_config()
        self.assertEqual(self.data["voiceConfig"]["pauseNormal"], defaults["pauseNormal"])
        self.assertEqual(self.data["voiceConfig"]["pauseBeat"], defaults["pauseBeat"])
        self.assertEqual(self.data["voiceDefaults"], defaults)

    def test_save_line_bug_voice_todos(self):
        edited = full_edited(self.data)
        edited["script"]["lines"][0]["zh"] = "改过的第一行。"
        edited["script"]["bugZh"] = "新栏目"
        edited["voiceConfig"] = {"voice": "bf_emma", "speed": 1.15, "lang": "en-gb"}
        changes = editor.apply_save(self.proj, SKILL, {"project": edited})
        todo = changes["todo"]
        self.assertTrue(any("事实复核文稿第 1 行" in t for t in todo), todo)
        self.assertTrue(any("重新派生字幕" in t for t in todo), todo)
        self.assertTrue(any("重配音第 1 行" in t for t in todo), todo)
        self.assertTrue(any("全片重配音" in t for t in todo), todo)
        self.assertTrue(any("首页与封面重渲" in t for t in todo), todo)
        film = json.loads((self.proj / "film.json").read_text(encoding="utf-8"))
        self.assertEqual(film["script"]["lines"][0]["zh"], "改过的第一行。")
        self.assertEqual(film["meta"]["bugZh"], "新栏目")  # 角标同步 meta
        self.assertEqual(film["voice"]["config"]["voice"], "bf_emma")
        self.assertEqual(film["voice"]["starts"], {"L01": 0.1, "L02": 3.1})  # 不丢时码

    def test_import_three_paragraphs_full_fact_check_first(self):
        edited = full_edited(self.data)
        edited["script"]["lines"] = [
            {"id": f"L0{i + 1}", "zh": zh, "en": ""}
            for i, zh in enumerate(["新文稿第一段。", "第二段。", "第三段。"])]
        changes = editor.apply_save(self.proj, SKILL, {"project": edited})
        self.assertTrue(changes["todo"][0].startswith("全文事实核查"), changes["todo"])

    def test_pause_range_save_todo_and_write_full(self):
        edited = full_edited(self.data)
        edited["voiceConfig"]["pauseNormal"] = [0.5, 0.7]
        edited["voiceConfig"]["pauseBeat"] = [0.9, 1.1]
        changes = editor.apply_save(self.proj, SKILL, {"project": edited})
        descs = [c["description"] for c in changes["changes"]]
        self.assertTrue(any("普通句间隔" in d and "0.5–0.7 秒" in d for d in descs), descs)
        self.assertTrue(any("段落转折间隔" in d and "0.9–1.1 秒" in d for d in descs), descs)
        self.assertTrue(any("重拼配音时码" in t and "不重录" in t
                            for t in changes["todo"]), changes["todo"])
        self.assertTrue(any("时码重编译" in t for t in changes["todo"]))
        self.assertFalse(any("全片重配音" in t for t in changes["todo"]), changes["todo"])
        film = json.loads((self.proj / "film.json").read_text(encoding="utf-8"))
        self.assertEqual(film["voice"]["config"]["pauseNormal"], [0.5, 0.7])
        self.assertEqual(film["voice"]["config"]["pauseBeat"], [0.9, 1.1])

    def test_pause_range_missing_saved_full_without_spurious_change(self):
        # 旧客户端不送停顿字段：保存写全默认，但不算用户改动
        edited = full_edited(self.data)
        edited["voiceConfig"] = {"voice": "bf_emma", "speed": 1.15, "lang": "en-gb"}
        changes = editor.apply_save(self.proj, SKILL, {"project": edited})
        paths = [c["path"] for c in changes["changes"]]
        self.assertNotIn("voiceConfig.pauseNormal", paths)
        self.assertNotIn("voiceConfig.pauseBeat", paths)
        film = json.loads((self.proj / "film.json").read_text(encoding="utf-8"))
        defaults = voice_config.default_voice_config()
        self.assertEqual(film["voice"]["config"]["pauseNormal"], defaults["pauseNormal"])
        self.assertEqual(film["voice"]["config"]["pauseBeat"], defaults["pauseBeat"])

    def test_invalid_script_voice_rejected_no_write(self):
        before = (self.proj / "film.json").read_bytes()
        for mutate in (
                lambda e: e["script"]["lines"].append(
                    {"id": "L01", "zh": "重复行号。", "en": ""}),
                lambda e: e["script"]["lines"][0].update(zh="  "),
                lambda e: e["voiceConfig"].update(speed=1.5),
                lambda e: e["voiceConfig"].update(voice="not_a_voice"),
                lambda e: e["voiceConfig"].update(lang="fr"),
                lambda e: e["voiceConfig"].update(pauseNormal=[0.7, 0.5]),
                lambda e: e["voiceConfig"].update(pauseNormal=[0.05, 0.5]),
                lambda e: e["voiceConfig"].update(pauseBeat=[0.9, 1.6]),
                lambda e: e["voiceConfig"].update(pauseBeat=[0.9])):
            edited = full_edited(self.data)
            mutate(edited)
            with self.assertRaises(ValueError):
                editor.apply_save(self.proj, SKILL, {"project": edited})
        self.assertEqual((self.proj / "film.json").read_bytes(), before)

    def test_old_project_without_script(self):
        film = json.loads((self.proj / "film.json").read_text(encoding="utf-8"))
        film.pop("script"); film["meta"].pop("stage"); film["voice"].pop("config")
        (self.proj / "film.json").write_text(json.dumps(film, ensure_ascii=False),
                                             encoding="utf-8")
        data = editor.prepare_editor(self.proj, SKILL)
        self.assertIsNone(data["script"])
        self.assertIsNone(data["voiceConfig"])
        self.assertIsNone(data["stage"])
        edited = {k: copy.deepcopy(data[k]) for k in
                  ("meta", "shots", "captions", "theme", "cover")}
        edited["captions"][0]["zh"] = "旧工程，{照常改}"
        changes = editor.apply_save(self.proj, SKILL, {"project": edited})
        self.assertEqual(len(changes["changes"]), 1)

    def test_voice_preview_endpoint_and_validation(self):
        def fake_runner(proj, skill, cfg, text, out_wav):
            out_wav.parent.mkdir(parents=True, exist_ok=True)
            out_wav.write_bytes(b"RIFFfake")
        server = editor.make_server(self.proj, SKILL, 0,
                                    voice_preview_runner=fake_runner)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            body = json.dumps({"voiceConfig": {"voice": "bm_george",
                                               "speed": 1.12, "lang": "en-gb"},
                               "text": "Hello."}).encode()
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/voice-preview", data=body,
                headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=5) as r:
                self.assertEqual(r.headers.get_content_type(), "audio/wav")
                self.assertEqual(r.read(), b"RIFFfake")
        finally:
            server.shutdown(); server.server_close()
        with self.assertRaises(ValueError):
            editor.run_voice_preview(
                self.proj, SKILL, {"voice": "evil; rm", "speed": 1.12,
                                   "lang": "en-gb"}, "hi", self.root / "x.wav")
