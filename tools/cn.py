#!/usr/bin/env python3
"""cn.py — caption-news 一条命令 CLI（Python 标准库优先）。

子命令:
  new <dir>            从 template/ 复制新片工程（不覆盖已有非空目录）
  validate <project>   fail-closed 校验：lib/timeline.mjs validateFilm + compileCaptions
                       编译 + 词级时码审计（覆盖率/en 对应/停留）+ 配音产物新鲜度
                       （lines/starts/wav/words/manifest 哈希）+ 素材存在性。
                       成功写 <project>/film.compiled.json（编译后 film，见下）。
  fonts <project>      扫描全部文本生成字体子集清单，下载 OFL 子集并做 cmap 缺字校验
  voice <project>      调用 core/tts 生成配音 + ASR 词级时码，写 voice-manifest.json
                       （wav/words/lines 哈希绑定；--no-asr 已禁用，传了直接报错）
  storyboard <project> 先 validate+fonts，再每镜中点帧拼总览图
  render <project>     分段渲染（指纹缓存）+ 混音 + mux + srt + 封面三比例；
                       --low 渲 640×360 低清全片（整片时长，不截段）
  cover <project>      单独产封面三比例 out/poster.jpg + poster-4x3.jpg + poster-3x4.jpg
                       （首页完成帧，meta.cover.at 指定时刻，meta.cover.ratios 定裁切）
  srt <project>        由编译字幕产 srt（条数与 captions 一致性校验）
  check <project>      逐秒帧/逐帧纯黑/闪烁/静默/响度/时长检测；有 issues 非零退出
  flicker <project>    素材帧间亮度跳变（闪烁）检测；--file 指定素材，
                       未指定时扫镜头表引用的视频素材；检出非零退出
  contact <project>    候选素材拼图初筛（视频每件 3 帧、照片 1 帧，单张最多 36 格）
  scan <project>       入选视频动态间隔时间扫描图（带源时间标记，长视频自动拆多张）
  segments <project>   按 segments.json 精确入点/时长/裁切切割帧序列
  editor <project>     启动本地编辑器（默认路径，任何 Agent 本地可跑；浏览器
                       改字幕/主题/镜头参数，保存写回 film.json 并生成
                       CHANGES.json，含渲染全清按钮）
  editor-pack <project> 可选：打包 Muse 空间装载包到 .editor/space-pack/
                       （仅 Muse 环境：project.json+代理帧+mix.mp3+字体
                       +custom.js+manifest.json；不是本地使用的前置）

fail-closed 原则：lib/timeline.mjs 缺失/调用失败硬报错，绝不回退弱校验；
无 words、无 clause、voicePlaceholder、--no-asr 在 validate/render/
storyboard/cover/srt 全部硬报错；删 words.json 绕不过审计。没有一键全流程
命令：五步与关口按 SKILL.md 逐步走，低清审过才渲全清。

编译产物接口约定（供 template/main.js 对齐）：
  cn.py 在 validate 成功后写 <project>/film.compiled.json = 源 film.json 的
  完整副本，仅 captions 换成 compileCaptions 编译结果（带 t0/t1，保留 clause），
  并加 _compiled:{by,wordsSha256} 元信息。渲染/分镜/封面时 cn.py 传
  ?film=film.compiled.json 给页面；main.js 应支持 ?film=<相对路径> 且默认
  film.compiled.json（不存在报错、不回退 film.json，源 film.json 只留 clause）。
  手写 t0/t1 与编译值偏差超容差时 validate 直接报错。

路径以技能目录为根（本文件上两级），不依赖技能外目录。
环境变量: CN_SKILL 覆盖技能目录; CN_PY 指定带 numpy/soundfile 的 python（配音/混音用）;
          CN_RENDERER=native|chrome 选渲染器（默认原生画布，Chrome 保留回退；
          原生依赖未装时自动用 Chrome 并明说）;
          CN_WORKERS/WORKERS 渲染并行数（原生默认按有效核数与可用内存自动定、
          上限 4；Chrome 默认 1，多浏览器在本机实测会丢素材帧）。
失败时非零退出并说明哪一步失败。
"""
import argparse, concurrent.futures, contextlib, copy, datetime, hashlib, json, math, os, re, shutil, subprocess, sys, tempfile, time
import urllib.parse, urllib.request, wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from voice_config import default_voice_config, pause_ranges  # noqa: E402

SKILL = Path(os.environ.get("CN_SKILL") or Path(__file__).resolve().parent.parent)
FONT_FACES = [  # 与字体清单 一致（OFL）；源字体全量在 assets/fonts/
    # （scripts/resources.sh 一次下载），子集本地生成，不再每支联网下载。
    # (源字体文件, 字重, 子集文件名)
    ("NotoSansSC-wght.ttf", 900, "sc900.woff2"),
    ("NotoSansSC-wght.ttf", 500, "sc500.woff2"),
    ("InterTight-wght.ttf", 800, "it800.woff2"),
    ("InterTight-wght.ttf", 500, "it500.woff2"),
    ("InterTight-Italic-wght.ttf", 600, "it600i.woff2"),
]
FONT_EXTRA = "0123456789%+·—–−≈×“”…，。：；？！、（）《》「」"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
ASSET_KEYS = {"asset", "frames", "bgAsset", "bgFrames", "sunAsset", "earthAsset",
              "image", "photo", "src", "still", "poster"}
COMPILED_NAME = "film.compiled.json"
# 配音句间停顿默认区间与校验在 tools/voice_config.py（单一来源）；
# 每支片可在 film.voice.config 里改，编辑器配音页可调。
# 逐帧纯黑判定（signalstats 亮度 0–255，有限范围黑=16、全范围黑=0）：
# 整幅纯黑 YAVG≤20 且 YMAX≤24；暗场景（星空/夜景）有亮点或底亮，
# YMAX 或 YAVG 明显更高，不误报。有意黑场须 film.blackFrames 显式声明。
BLACK_YAVG_MAX = 20.0
BLACK_YMAX_MAX = 24.0
# 闪烁判定：整幅平均亮度短时跳变后反向跳回（曝光振荡），两腿均在
# 10–45（0–255）之间，反转间隔 ≤4 帧；持续变化（切镜/渐变/主体运动）
# 不算，见 detect_flicker。设计白闪不透明度上限读包 grade.flash.alphaMax，
# 暗场整幅跳变约 ≤65，落在闪烁带之上、尖峰阈值之下，不误报。
FLICKER_MIN_JUMP = 10.0
FLICKER_MAX_JUMP = 45.0
FLICKER_MAX_RETURN_FRAMES = 4
# 转场亮度尖峰判定：单帧整幅跳变 ≥75 后 ≤4 帧内回到跳变前基线附近
# （±25）即故障式强闪（旧式 0.9 不透明度白闪暗场跳变 >90）。正常切镜
# 跳变再大也是持续变化、不回基线，不误报；白闪转场不再无条件排除。
# 有意强闪（闪电/频闪）用 film.flickerAllow 声明放行。
LUMA_SPIKE_MIN_JUMP = 75.0
LUMA_SPIKE_RETURN_TOL = 25.0
LUMA_SPIKE_MAX_RETURN_FRAMES = 4
# 静默检测阈值（第 5 步文档出处）：低于此电平持续够久进 issues
SILENCE_NOISE_DB = -45
SILENCE_MIN_S = 0.6


class StepError(Exception):
    def __init__(self, step, msg):
        super().__init__(msg); self.step = step


def log(step, msg): print(f"[{step}] {msg}", flush=True)


# ---------------------------------------------------------------- 计时
# 每次 cn.py 调用自动记时：子命令总耗时 + 子步骤（外部命令与显式阶段），
# 追加写 <project>/out/timing-log.jsonl（一行一条 JSON）。不改变命令接口
# 与退出码；写日志失败只警告，不影响制作结果。
_TIMING = {"t0": None, "substeps": []}


def _timing_record(name, started, dur):
    if _TIMING["t0"] is None:
        return
    _TIMING["substeps"].append({
        "name": name,
        "offset_s": round(started - _TIMING["t0"], 3),
        "duration_s": round(dur, 3),
    })


@contextlib.contextmanager
def timing_step(name):
    started = time.monotonic()
    try:
        yield
    finally:
        _timing_record(name, started, time.monotonic() - started)


def write_timing_log(proj, command, argv, started_wall, started_mono, status, exit_code):
    """追加一条计时记录到 <proj>/out/timing-log.jsonl；失败只警告。"""
    try:
        out = Path(proj) / "out"
        out.mkdir(parents=True, exist_ok=True)
        rec = {
            "command": command,
            "argv": [str(a) for a in argv],
            "started_at": started_wall.isoformat(timespec="seconds"),
            "ended_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
            "duration_s": round(time.monotonic() - started_mono, 3),
            "status": status,
            "exit_code": exit_code,
            "substeps": _TIMING["substeps"],
        }
        with open(out / "timing-log.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        log("timing", f"{command} 耗时 {rec['duration_s']}s（{status}），"
                      f"记录 → {out / 'timing-log.jsonl'}")
        return rec
    except Exception as ex:  # 计时不许拖垮制作命令
        print(f"[timing] 警告: 计时日志写入失败（不影响命令结果）: {ex}", file=sys.stderr)
        return None


def run(cmd, step, cwd=None, env=None, capture=False):
    """外部命令默认静默：输出落临时日志文件不刷屏，成功丢弃，
    失败只回最后 30 行。capture=True 时把输出收进返回值（r.stdout）。"""
    e = dict(os.environ); e.update(env or {})
    e.setdefault("LIB", str(SKILL)); e.setdefault("CN_SKILL", str(SKILL))
    started = time.monotonic()
    logf = None
    try:
        if capture:
            r = subprocess.run([str(c) for c in cmd], cwd=cwd, env=e,
                               capture_output=True, text=True)
            out = (r.stderr or "") + (r.stdout or "")
        else:
            logf = tempfile.NamedTemporaryFile(
                "w+", prefix=f"cn-{step}-", suffix=".log", delete=False)
            r = subprocess.run([str(c) for c in cmd], cwd=cwd, env=e,
                               stdout=logf, stderr=subprocess.STDOUT, text=True)
            logf.flush(); logf.seek(0); out = logf.read()
    finally:
        _timing_record(f"{step}:{Path(str(cmd[0])).name}", started,
                       time.monotonic() - started)
        if logf:
            logf.close(); os.unlink(logf.name)
    if r.returncode != 0:
        tail = out.strip().splitlines()[-30:]
        raise StepError(step, f"命令失败（exit {r.returncode}）: {' '.join(str(c) for c in cmd)}"
                        + ("\n日志尾部:\n" + "\n".join(tail) if tail else ""))
    return r


def py_bin():
    for c in [os.environ.get("CN_PY"), SKILL / ".venv/bin/python", sys.executable]:
        if c and Path(c).exists():
            return str(c)
    return sys.executable


def load_film(proj):
    p = proj / "film.json"
    if not p.exists():
        raise StepError("load", f"找不到 {p}（工程目录应含 film.json，可用 cn.py new <dir> 创建）")
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as ex:
        raise StepError("load", f"film.json 不是合法 JSON: {ex}")


def versioned(path: Path) -> Path:
    """产物不覆盖：foo.mp4 → foo-v2.mp4 → foo-v3.mp4 …"""
    if not path.exists():
        return path
    for i in range(2, 1000):
        cand = path.with_name(f"{path.stem}-v{i}{path.suffix}")
        if not cand.exists():
            return cand
    return path.with_name(f"{path.stem}-{int(time.time())}{path.suffix}")


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def atomic_write_text(p: Path, text: str):
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(p)


def atomic_write_json(p: Path, obj):
    atomic_write_text(p, json.dumps(obj, ensure_ascii=False, indent=1) + "\n")


# ---------------------------------------------------------------- 配音产物
def load_lines(proj, step="voice"):
    """audio/lines.json 必填；语速 0.95–1.25 硬校验（默认 1.12，单片可调），id 唯一、text 非空。"""
    lines_p = proj / "audio/lines.json"
    if not lines_p.exists():
        raise StepError(step, f"找不到 {lines_p}（配音行必填，先写 lines.json 再跑 cn.py voice）")
    try:
        lines = json.loads(lines_p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as ex:
        raise StepError(step, f"audio/lines.json 不是合法 JSON: {ex}")
    if not isinstance(lines, list) or not lines:
        raise StepError(step, "audio/lines.json 必须是非空数组 [{id,text,speed,voice}]")
    seen = set()
    for l in lines:
        if not isinstance(l, dict) or not l.get("id") or not str(l.get("text", "")).strip():
            raise StepError(step, f"lines.json 行非法（须含 id 与 text）: {l}")
        if l["id"] in seen:
            raise StepError(step, f"lines.json id 重复: {l['id']}")
        seen.add(l["id"])
        if l.get("pauseBefore") not in (None, "beat", "normal"):
            raise StepError(step, f"配音行 {l['id']} pauseBefore={l.get('pauseBefore')!r} 非法"
                            "（只许 'beat' 段落/转折长停顿或 'normal' 普通停顿）")
        sp = l.get("speed")
        if not isinstance(sp, (int, float)) or not (0.95 <= sp <= 1.25):
            raise StepError(step, f"配音行 {l['id']} 语速 speed={sp} 不在区间 0.95–1.25（lines.json 须显式写 speed）")
    return lines


DOTTED_ABBREV_RE = re.compile(r"\b[A-Z](?:\.[A-Z])+\.?(?![A-Za-z])")


def dotted_abbrev_hits(lines):
    """lines 文本里的带点缩写（A.I.、M.I.T.、Chat G.P.T.）：TTS 会逐字母停顿读。
    返回 [(行 id, [命中词...]), ...]，无命中返回 []。"""
    hits = []
    for l in lines:
        found = DOTTED_ABBREV_RE.findall(str(l.get("text", "")))
        if found:
            hits.append((l.get("id"), found))
    return hits


def warn_dotted_abbreviations(lines):
    """生成前警告带点缩写（不阻断：用户可能有意逐字母读）。返回命中清单。"""
    hits = dotted_abbrev_hits(lines)
    for lid, found in hits:
        for tok in found:
            print(f"⚠️ [voice] 警告：配音行 {lid} 有带点缩写「{tok}」，"
                  f"TTS 会逐字母停顿读；按读音写应改成「{tok.replace('.', '')}」"
                  "（如 AI、MIT、ChatGPT）。确认有意逐字母读可忽略，继续生成。",
                  file=sys.stderr, flush=True)
    return hits


def wav_duration(p: Path):
    try:
        with wave.open(str(p), "rb") as w:
            return w.getnframes() / w.getframerate()
    except Exception:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", str(p)], capture_output=True, text=True)
        try:
            return float(r.stdout.strip())
        except Exception:
            return None


def discover_words(proj, step="validate"):
    """词级时码只认 ASR 产物 audio/vo/words.json，不读旧位置。"""
    vo_words = proj / "audio/vo/words.json"
    return vo_words if vo_words.exists() else None


def check_voice_products(proj, film, lines, step="validate"):
    """配音产物 fail-closed 核查，返回 (words_data, starts)。
    核：voicePlaceholder、starts 与 lines 集合/顺序/重叠/片长、wav 存在、
    words 存在且逐行非空有序不超 wav、words/wav 新鲜度（mtime + manifest 哈希绑定）。
    manifest 由 cn.py voice 在 ASR 后写入；缺失或哈希不符一律报错重跑 voice，
    手改 words.json / 换 wav / 改 lines 都绕不过。"""
    meta = film.get("meta") or {}
    if meta.get("voicePlaceholder"):
        raise StepError(step, "meta.voicePlaceholder=true：占位配音不许校验/渲染/交付，"
                        "删标记并跑 cn.py voice 生成真配音+ASR")
    dur = meta.get("dur")
    voice = film.get("voice") or {}
    starts = voice.get("starts")
    if not isinstance(starts, dict) or not starts:
        raise StepError(step, "film.voice.starts 缺失（配音行混音起点必填，mix.py 与字幕编译共用同一来源）")
    line_ids = [l["id"] for l in lines]
    if set(starts) != set(line_ids):
        raise StepError(step, f"film.voice.starts 行集合 {sorted(starts)} 与 audio/lines.json {line_ids} 不一致"
                        "（starts 须与实际混音行一一对应，不多不少）")
    if voice.get("pause") is not None:
        raise StepError(step, "film.voice.pause 已删除：句间停顿只走现行区间规则（见第 2 步），删掉该字段重跑 cn.py voice")
    if voice.get("noCaption") is not None:
        raise StepError(step, "film.voice.noCaption 已合并进 noCaptionLines（一字段两种条目），改名后重跑 validate")
    vo = proj / "audio/vo"
    wav_durs, full_wav_durs = {}, {}
    prev_end, prev_id = 0.0, None
    for lid in line_ids:
        st = starts[lid]
        if not isinstance(st, (int, float)) or st < 0:
            raise StepError(step, f"voice.starts[{lid}]={st} 非法（须为 ≥0 的秒数）")
        wav = vo / f"{lid}.wav"
        if not wav.exists() or wav.stat().st_size == 0:
            raise StepError(step, f"配音文件缺失: {wav}（先跑 cn.py voice）")
        d = wav_duration(wav)
        if not d or d <= 0:
            raise StepError(step, f"配音文件读不出时长（损坏？）: {wav}")
        # 样片截断：film.voice.clips={lineId: 秒} 声明该行只用前 N 秒（混音须同样截断），
        # 截断点后口播词须用 voice.noCaptionLines 明确标记，否则覆盖率审计报错。
        clip = (voice.get("clips") or {}).get(lid)
        if clip is not None:
            if not isinstance(clip, (int, float)) or clip <= 0 or clip > d + 0.05:
                raise StepError(step, f"voice.clips[{lid}]={clip} 非法（须为 0<秒≤wav 时长 {d:.2f}）")
            d = float(clip)
        wav_durs[lid] = d
        full_wav_durs[lid] = wav_duration(wav)
        if prev_id is not None and st < prev_end - 0.05:
            raise StepError(step, f"voice.starts 偏移导致口播重叠：{lid} 起点 {st}s 早于 {prev_id} 结束 {prev_end:.2f}s"
                            "（starts 须与实际混音起点一致、逐行不重叠）")
        if isinstance(dur, (int, float)) and st + d > dur + 0.05:
            raise StepError(step, f"配音行 {lid} 起点 {st}s + 时长 {d:.2f}s 超出片长 {dur}s")
        prev_end, prev_id = st + d, lid
    words_path = discover_words(proj, step)
    if words_path is None:
        raise StepError(step, "无词级时码 audio/vo/words.json：clause 字幕无法编译/审计，"
                        "先跑 cn.py voice（ASR 产出 words.json），不许无审计渲染")
    try:
        words = json.loads(words_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as ex:
        raise StepError(step, f"{words_path} 不是合法 JSON: {ex}")
    if not isinstance(words, dict) or not words:
        raise StepError(step, f"{words_path} 必须是 {{lineId: [[word,start,end],...]}} 非空对象")
    if set(words) != set(line_ids):
        raise StepError(step, f"words.json 行集合 {sorted(words)} 与 lines.json {line_ids} 不一致（重跑 cn.py voice ASR）")
    for lid in line_ids:
        ws = words[lid]
        if not isinstance(ws, list) or not ws:
            raise StepError(step, f"words.json 行 {lid} 为空（ASR 未产出词级时码，重跑 cn.py voice）")
        prev_s = -1.0
        for w in ws:
            if isinstance(w, (list, tuple)) and len(w) >= 3:
                text, s, e = w[0], w[1], w[2]
            elif isinstance(w, dict):
                text = w.get("word") or w.get("text") or ""
                s = w.get("start", w.get("t0")); e = w.get("end", w.get("t1"))
            else:
                raise StepError(step, f"words.json 行 {lid} 词条非法: {w}")
            if not str(text).strip() or not isinstance(s, (int, float)) or not isinstance(e, (int, float)) \
                    or s < -0.01 or e <= s:
                raise StepError(step, f"words.json 行 {lid} 词条非法: {w}")
            if s < prev_s - 0.01:
                raise StepError(step, f"words.json 行 {lid} 词时码倒退: {w}")
            if e > full_wav_durs[lid] + 0.25:  # 截断行 words 可超出 clips（noCaptionLines 标记段）
                raise StepError(step, f"words.json 行 {lid} 词结束 {e}s 超出 wav 时长 {full_wav_durs[lid]:.2f}s"
                                "（words 与 wav 不是同一版配音，重跑 cn.py voice ASR）")
            prev_s = s
        # 新鲜度：wav 比 words 新 → words 是旧配音的时码
        wav = vo / f"{lid}.wav"
        if wav.stat().st_mtime > words_path.stat().st_mtime + 1.0:
            raise StepError(step, f"配音 {wav.name} 比词级时码 {words_path.name} 新：words 已陈旧，"
                            "重跑 cn.py voice 做 ASR 刷新 words.json")
    # manifest 哈希绑定（cn.py voice 写入；缺失/不符 = 产物来源不可核）
    manifest_p = vo / "voice-manifest.json"
    if not manifest_p.exists():
        raise StepError(step, "缺 audio/vo/voice-manifest.json（words/wav/lines 哈希绑定记录）："
                        "跑一次 cn.py voice（复用现有 wav，只重跑 ASR 并写 manifest）后才可校验/渲染")
    try:
        manifest = json.loads(manifest_p.read_text(encoding="utf-8"))
    except Exception:
        raise StepError(step, "audio/vo/voice-manifest.json 损坏，重跑 cn.py voice")
    if manifest.get("wordsSha256") != sha256_file(words_path):
        raise StepError(step, "words.json 与 voice-manifest 哈希不符（被手改或已陈旧），重跑 cn.py voice ASR")
    if manifest.get("linesSha256") != sha256_file(proj / "audio/lines.json"):
        raise StepError(step, "audio/lines.json 与 voice-manifest 哈希不符（配音稿已改），重跑 cn.py voice")
    for lid in line_ids:
        rec = (manifest.get("wavs") or {}).get(lid) or {}
        if rec.get("sha256") != sha256_file(vo / f"{lid}.wav"):
            raise StepError(step, f"配音 {lid}.wav 与 voice-manifest 哈希不符（换过 wav），重跑 cn.py voice ASR")
    # 无字幕标记合法性
    voice = film.get("voice") or {}
    for item in voice.get("noCaptionLines") or []:
        if isinstance(item, str):
            if item not in line_ids:
                raise StepError(step, f"film.voice.noCaptionLines 含未知配音行 {item}")
        elif not isinstance(item, dict) or item.get("line") not in line_ids \
                or not isinstance(item.get("startWord"), int) or not isinstance(item.get("endWord"), int) \
                or not (0 <= item["startWord"] <= item["endWord"] < len(words[item["line"]])):
            raise StepError(step, f"film.voice.noCaptionLines 标记非法: {item}（须 lineId 字符串或 {{line,startWord,endWord}} 且下标在该行词表内）")
    return words, starts


# ---------------------------------------------------------------- timeline 桥
def timeline_bridge(film, words, starts, lines=None):
    """调用 lib/timeline.mjs 做 compileCaptions + validateFilm(编译后) + 词级审计。
    lib 缺失/Node 失败硬报错——绝不回退内置弱校验（审计 S6）。"""
    lib = SKILL / "lib/timeline.mjs"
    if not lib.exists():
        raise StepError("validate", f"lib/timeline.mjs 缺失（{lib}）：校验库不在位不许降级校验，"
                        "先确认技能目录完整（CN_SKILL 是否指向技能根）")
    voice = film.get("voice") or {}
    payload = {
        "film": film, "words": words, "starts": starts,
        "opts": {
            "dur": (film.get("meta") or {}).get("dur"),
            "noCaptionLines": [x for x in (voice.get("noCaptionLines") or []) if isinstance(x, str)],
            "noCaptionRanges": [x for x in (voice.get("noCaptionLines") or []) if isinstance(x, dict)],
            "shots": film.get("shots") or [],
            "theme": film.get("theme"),
            "asrLines": {ln["id"]: ln["asr"] for ln in (lines or [])
                         if isinstance(ln, dict) and ln.get("id") and ln.get("asr")},
            "lineTexts": {ln["id"]: ln["text"] for ln in (lines or [])
                          if isinstance(ln, dict) and ln.get("id") and ln.get("text")},
        },
    }
    script = (
        f"import {{validateFilm, compileCaptions, captionTimingErrors}} from {json.dumps(lib.as_uri())};"
        "let data='';process.stdin.on('data',c=>data+=c).on('end',()=>{"
        "const {film,words,starts,opts}=JSON.parse(data);"
        "let compiled=null,compileError=null;"
        "try{compiled=compileCaptions(film,{lines:words,starts});}"
        "catch(e){compileError=String(e.message||e);}"
        "const target=compiled?{...film,captions:compiled}:film;"
        "const v=validateFilm(target);"
        "const timingWarnings=[];"
        "const timing=compiled?captionTimingErrors(compiled,{lines:words,starts},{...opts,warnings:timingWarnings}):[];"
        "console.log(JSON.stringify({validate:v,compiledCaptions:compiled,"
        "compileError,timingErrors:timing,timingWarnings}));});"
    )
    started = time.monotonic()
    r = subprocess.run(["node", "--input-type=module", "-e", script],
                       input=json.dumps(payload, ensure_ascii=False),
                       capture_output=True, text=True)
    _timing_record("validate:timeline", started, time.monotonic() - started)
    if r.returncode != 0:
        raise StepError("validate", "lib/timeline.mjs 调用失败（不回退弱校验）: "
                        + (r.stderr or r.stdout).strip()[:500])
    try:
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        raise StepError("validate", "lib/timeline.mjs 输出解析失败（不回退弱校验）: "
                        + r.stdout.strip()[:300])


def collect_asset_refs(shot):
    """与 lib/timeline.mjs collectAssetRefs 同口径：顶层 + params 任意层级素材引用。"""
    refs = []
    def walk(node, path):
        if not isinstance(node, dict):
            return
        for k, v in node.items():
            p = f"{path}.{k}" if path else k
            if k in ASSET_KEYS and isinstance(v, str) and v.strip():
                refs.append((k, v, p))
            elif isinstance(v, dict):
                walk(v, p)
            elif isinstance(v, list):
                for i, item in enumerate(v):
                    walk(item, f"{p}[{i}]")
    walk(shot, "")
    return refs


def check_assets_exist(proj, film):
    """params 内素材存在性全查（顶层 asset + bgAsset/frames/panels/pattern 帧序列）。
    返回 errors 列表。远程 URL 素材不许（须下载到本地登记授权后引用）。"""
    errors = []
    fps = (film.get("meta") or {}).get("fps", 30)
    for shot in film.get("shots", []) or []:
        sid = shot.get("id", "?")
        params = shot.get("params") or {}
        pattern = params.get("pattern")
        for key, value, path in collect_asset_refs(shot):
            if re.match(r"https?://", value) or value.startswith("data:"):
                errors.append(f"镜头 {sid} {path} 是远程素材 {value}：须下载到工程本地并登记授权后引用")
                continue
            p = proj / value
            if p.is_file() and p.stat().st_size > 0:
                continue
            # 目录本身不是素材：帧序列前缀按帧文件核（asset=assets/moon 须有 moon_001.jpg…）
            # 帧序列：pattern 模板或默认 {asset}_{i:03d}.jpg
            def frame_path(i):
                if pattern:
                    rel = pattern.replace("{asset}", value)
                    rel = re.sub(r"\{i:0(\d+)d\}", lambda m: str(i).zfill(int(m.group(1))), rel)
                    rel = rel.replace("{i}", str(i))
                    return proj / rel
                return proj / f"{value}_{i:03d}.jpg"
            if frame_path(1).exists():
                # 顶层 footage/custom 帧序列须覆盖整镜帧数（30fps prep 约定）
                if key in ("asset", "frames", "bgFrames") and path.count(".") == 0 or \
                        (key in ("frames", "bgFrames") and path == f"params.{key}"):
                    a, b = shot.get("a"), shot.get("b")
                    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
                        expected = int(round((b - a) * fps))
                        missing = [i for i in range(1, expected + 1) if not frame_path(i).exists()]
                        if missing:
                            errors.append(f"镜头 {sid} {path} 帧序列缺帧：应有 {expected} 帧"
                                          f"（{b - a:.1f}s×{fps}fps），缺第 {missing[:5]} 帧等共 {len(missing)} 帧")
                continue
            errors.append(f"镜头 {sid} {path} 素材不存在: {value}（文件/目录/帧序列 {frame_path(1).name} 均无）")
    return errors


def cmd_validate(proj, film=None):
    """fail-closed 全校验。成功写 film.compiled.json 并返回结果 dict
    （含 compiled_film/compiled_captions 供 render/storyboard/srt/cover 共用）；
    失败删陈旧 film.compiled.json 并抛 StepError。"""
    film = film if film is not None else load_film(proj)
    compiled_p = proj / COMPILED_NAME
    try:
        lines = load_lines(proj, step="validate")
        words, starts = check_voice_products(proj, film, lines, step="validate")
        bridge = timeline_bridge(film, words, starts, lines)
        result = bridge["validate"]
        errors = list(result.get("errors", []))
        if bridge.get("compileError"):
            errors.insert(0, bridge["compileError"])
        errors.extend(bridge.get("timingErrors", []))
        errors.extend(check_assets_exist(proj, film))
        errors.extend(check_segments_manifest(proj, film))
        warnings = list(result.get("warnings", [])) + list(bridge.get("timingWarnings", []))
        compiled_caps = bridge.get("compiledCaptions")
        for cap in compiled_caps or []:
            if cap.get("dwellException"):
                warnings.append(f"字幕 {cap.get('id')} 停留例外：短分句/连续口播/镜头切点钳制封顶"
                                f"（{cap.get('t0')}–{cap.get('t1')}s），分句对齐优先")
        for w in warnings:
            log("validate", f"warning: {w}")
        for e in errors:
            log("validate", f"error: {e}")
        ok = not errors and compiled_caps is not None
        log("validate", f"{'通过' if ok else '未通过'}（lib/timeline.mjs 编译+审计，"
                        f"{len(errors)} errors / {len(warnings)} warnings）")
        if not ok:
            raise StepError("validate", "film.json 校验未通过，见上方 error（fail-closed，不出片）")
        compiled_film = copy.deepcopy(film)
        compiled_film["captions"] = compiled_caps
        words_path = discover_words(proj, "validate")
        compiled_film["_compiled"] = {
            "by": "tools/cn.py validate（lib/timeline.mjs compileCaptions）",
            "wordsSha256": sha256_file(words_path) if words_path else None,
            "captionCount": len(compiled_caps),
        }
        atomic_write_json(compiled_p, compiled_film)
        return {"ok": True, "errors": [], "warnings": warnings,
                "stats": result.get("stats", {}),
                "compiled_film": compiled_film, "compiled_captions": compiled_caps}
    except StepError:
        compiled_p.unlink(missing_ok=True)
        raise



# ---------------------------------------------------------------- new
def default_theme(meta):
    """主题默认整份副本：唯一来源 lib/packs.mjs（包 caption.params + THEME_COLORS）。"""
    script = (
        "import {resolvePack, defaultTheme} from './lib/packs.mjs';"
        f"const meta={json.dumps(meta or {}, ensure_ascii=False)};"
        "const r=resolvePack(meta,{});"
        "if(r.error){console.error(r.error);process.exit(1)}"
        "console.log(JSON.stringify(defaultTheme(r.pack)))"
    )
    r = subprocess.run(["node", "--input-type=module", "-e", script],
                       cwd=SKILL, capture_output=True, text=True, timeout=30)
    if r.returncode != 0:
        raise StepError("new", f"读主题默认失败（lib/packs.mjs）：{r.stderr.strip()[-300:]}")
    return json.loads(r.stdout.strip().splitlines()[-1])


def cmd_new(dest):
    dest = Path(dest).expanduser()
    if dest.exists() and any(dest.iterdir()):
        raise StepError("new", f"{dest} 已存在且非空，不覆盖")
    tpl = SKILL / "template"
    if not tpl.exists():
        raise StepError("new", f"模板不存在: {tpl}")
    shutil.copytree(tpl, dest, dirs_exist_ok=True)
    # 模板不存 theme 副本：建片时从 packs 默认整份注入，之后片内副本权威
    film_path = dest / "film.json"
    film = json.loads(film_path.read_text(encoding="utf-8"))
    theme = {"_comment": "主题配置整份副本：cn.py new 时从 lib/packs.mjs 全局默认复制，"
                         "渲染/校验只读这份，直接改这里（字号/间距/坐标/颜色）。"
                         "改全局默认改 packs，只影响以后新建的片。字段须完整，缺字段/类型错校验报错。",
             **default_theme(film.get("meta"))}
    film = {k: v for k, v in film.items() if k != "theme"}
    film = {k: v for item in film.items()
            for k, v in ([item, ("theme", theme)] if item[0] == "meta" else [item])}
    # 配音默认选择（含停顿区间）同样建片时注入，单一来源 tools/voice_config.py
    voice = film.get("voice") if isinstance(film.get("voice"), dict) else {}
    cfg = voice.get("config") if isinstance(voice.get("config"), dict) else {}
    voice["config"] = {**default_voice_config(), **cfg}
    film["voice"] = voice
    atomic_write_json(film_path, film)
    bs = dest / "build.sh"
    if bs.exists():
        bs.write_text(bs.read_text(encoding="utf-8").replace("__CN_SKILL__", str(SKILL)), encoding="utf-8")
        bs.chmod(0o755)
    log("new", f"已创建工程 {dest}（技能目录已写入 build.sh；编辑器从第 1 步可用：本地 cn.py editor {dest} 改文稿/选配音，Muse 环境用 editor-pack 装空间；下一步按 SKILL.md 五步走）")
    return dest


# ---------------------------------------------------------------- fonts
def collect_charset(proj):
    """字体子集字符集：film.json + lines.json 全文；main.js/custom.js 与
    lib/caption-news.js 只扫字符串字面量（硬编码文案入子集，注释/代码不入）。"""
    chars = set(FONT_EXTRA)
    for name in ("film.json", "audio/lines.json"):
        p = proj / name
        if p.exists():
            chars.update(ch for ch in p.read_text(encoding="utf-8", errors="ignore") if ord(ch) >= 0x20)
    lit_re = re.compile(r"'(?:\\.|[^'\\\n])*'|\"(?:\\.|[^\"\\\n])*\"|`(?:\\.|[^`\\])*`")
    for p in (proj / "main.js", proj / "custom.js", SKILL / "lib/caption-news.js"):
        if p.exists():
            text = p.read_text(encoding="utf-8", errors="ignore")
            for m in lit_re.finditer(text):
                chars.update(ch for ch in m.group(0)[1:-1] if ord(ch) >= 0x20)
    return "".join(sorted(chars))


def font_cmap_chars(path):
    """用 fontTools 解析字体 cmap 返回码点集合；无 fontTools 返回 None（走清单+文件头校验）。"""
    try:
        from fontTools.ttLib import TTFont
    except Exception:
        return None
    font = TTFont(str(path), lazy=True)
    try:
        cmap = font.getBestCmap()
        return set(cmap.keys()) if cmap else set()
    finally:
        font.close()


def check_font_files(proj, charset, step="fonts"):
    """字体产物核查：文件存在、manifest 哈希相符、charset 被覆盖、cmap 缺字为 0。
    返回问题列表（空=通过）。无 fontTools 时退化为文件头（wOF2/TTF/OTF 魔数）+
    manifest charset/sha 校验，并在日志明示（不假装做了 cmap）。"""
    problems = []
    fdir = proj / "fonts"
    manifest_p = fdir / "fonts-manifest.json"
    manifest = {}
    if manifest_p.exists():
        try:
            manifest = json.loads(manifest_p.read_text(encoding="utf-8"))
        except Exception:
            problems.append("fonts/fonts-manifest.json 损坏")
    else:
        problems.append("缺 fonts/fonts-manifest.json（先跑 cn.py fonts）")
    if not set(charset) <= set(manifest.get("charset", "")):
        missing = sorted(set(charset) - set(manifest.get("charset", "")))
        problems.append(f"字体子集 charset 未覆盖全部文本，缺 {len(missing)} 字（如 {''.join(missing[:10])}），重跑 cn.py fonts")
    cmap_checked = False
    for _, _, fname in FONT_FACES:
        p = fdir / fname
        if not p.exists() or p.stat().st_size == 0:
            problems.append(f"字体文件缺失/为空: fonts/{fname}")
            continue
        rec = (manifest.get("files") or {}).get(fname) or {}
        if rec.get("sha256") and rec["sha256"] != sha256_file(p):
            problems.append(f"字体文件 fonts/{fname} 与 manifest 哈希不符（损坏/被换），重跑 cn.py fonts")
            continue
        try:
            cmap = font_cmap_chars(p)
        except Exception as ex:
            problems.append(f"字体文件 fonts/{fname} cmap 解析失败（损坏的 woff2/ttf）: {ex}")
            continue
        if cmap is None:
            head = p.read_bytes()[:4]
            if head not in (b"wOF2", b"wOFF", b"\x00\x01\x00\x00", b"OTTO", b"true", b"ttcf"):
                problems.append(f"字体文件 fonts/{fname} 文件头非法: {head!r}（不是 woff2/ttf/otf）")
        else:
            cmap_checked = True
            # 按字体职责校验：Noto Sans SC 面覆盖全部文本；Inter Tight 面只覆盖
            # 拉丁/数字/西文符号（CJK 与全角标点由 SC 面承担，浏览器按字回退）。
            required = charset if fname.startswith("sc") else \
                "".join(ch for ch in charset if ord(ch) < 0x3000)
            missing = [ch for ch in required if ord(ch) not in cmap]
            if missing:
                problems.append(f"字体 fonts/{fname} cmap 缺字 {len(missing)} 个（如 {''.join(missing[:10])}），重跑 cn.py fonts")
    if not cmap_checked and not problems:
        log(step, "警告: 当前 python 无 fontTools，字体只做了 manifest charset+sha256+文件头校验，未做 cmap 缺字校验")
    return problems


def require_fonts(proj, step):
    """render/storyboard/cover 前置：字体产物存在、新鲜（charset 覆盖当前文本）、cmap 缺字 0。"""
    charset = collect_charset(proj)
    problems = check_font_files(proj, charset, step=step)
    if problems:
        raise StepError(step, "字体产物不合格，不许回退系统字体渲染：\n" + "\n".join(problems)
                        + f"\n先跑 cn.py fonts {proj}")
    log(step, f"字体子集核查通过（{len(charset)} 字，缺字 0）")


def cmd_fonts(proj, force=False):
    charset = collect_charset(proj)
    fdir = proj / "fonts"; fdir.mkdir(exist_ok=True)
    (fdir / "charset.txt").write_text(charset, encoding="utf-8")
    manifest_p = fdir / "fonts-manifest.json"
    if not force and not check_font_files(proj, charset, step="fonts"):
        log("fonts", f"已有子集覆盖全部 {len(charset)} 字，cmap 缺字 0（清单 fonts/fonts-manifest.json）")
        return {"chars": len(charset), "missing": 0, "fetched": False}
    # 子集从技能共享全量源字体本地生成（assets/fonts，scripts/resources.sh
    # 一次下载），不再每支联网下载。
    src_dir = SKILL / "assets" / "fonts"
    missing_src = [s for s, _, _ in FONT_FACES if not (src_dir / s).is_file()]
    if missing_src:
        raise StepError("fonts", f"全量源字体缺失: {sorted(set(missing_src))}（{src_dir}）。"
                        "先跑 sh scripts/resources.sh 一次性下载公共资源。"
                        "未假装成功：不许回退系统字体渲染。")
    try:
        from fontTools import subset as ft_subset
        from fontTools.ttLib import TTFont
        from fontTools.varLib.instancer import instantiateVariableFont
    except ImportError as ex:
        raise StepError("fonts", f"fontTools 不可用，无法本地生成子集: {ex}。"
                        "先跑 sh scripts/resources.sh 安装依赖。")
    fetched = {}
    unicodes = sorted({ord(c) for c in charset})
    for src_name, weight, fname in FONT_FACES:
        font = TTFont(str(src_dir / src_name))
        if "fvar" in font:
            instantiateVariableFont(font, {"wght": weight}, inplace=True)
        opts = ft_subset.Options(flavor="woff2", layout_features="*",
                                 name_IDs="*", notdef_outline=True)
        ss = ft_subset.Subsetter(options=opts)
        ss.populate(unicodes=unicodes)
        ss.subset(font)
        font.flavor = "woff2"
        font.save(str(fdir / fname))
        font.close()
        data = (fdir / fname).read_bytes()
        fetched[fname] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        log("fonts", f"{fname} {len(data)} bytes（本地子集自 {src_name} wght={weight}）")
    for name in ("notosanssc", "intertight"):
        lic = src_dir / f"OFL-{name}.txt"
        if lic.is_file():
            (fdir / f"OFL-{name}.txt").write_bytes(lic.read_bytes())
    atomic_write_json(manifest_p,
                      {"charset": charset, "chars": len(charset), "missing": 0, "files": fetched,
                       "source": "本地子集自 assets/fonts 全量源字体（OFL，见 OFL-*.txt）"})
    problems = check_font_files(proj, charset, step="fonts")
    if problems:
        raise StepError("fonts", "子集生成后字体核查未通过：\n" + "\n".join(problems))
    log("fonts", f"子集完成: {len(charset)} 字，cmap 缺字 0")
    return {"chars": len(charset), "missing": 0, "fetched": True}


# ---------------------------------------------------------------- voice
def normalize_words_file(words_p):
    """ASR 首词 start 可能为 -0.6（Whisper 把首词贴到 0.6s 静默垫起点，减垫后为负）。

    真实开口在 wav 起点附近，负时码会让首条字幕提前约 0.6s 且过不了校验；
    写 manifest 前钳制到 >=0（只动负值，不平移其余词）。"""
    words = json.loads(Path(words_p).read_text(encoding="utf-8"))
    changed = False
    for ws in words.values():
        for w in ws:
            if isinstance(w, list) and len(w) >= 3:
                s, e = max(0.0, float(w[1])), max(0.0, float(w[2]))
                if e <= s:
                    e = s + 0.01
                if (s, e) != (w[1], w[2]):
                    w[1], w[2] = round(s, 3), round(e, 3)
                    changed = True
    if changed:
        atomic_write_json(Path(words_p), words)
    return changed


def _voice_pause_ranges(film):
    voice = (film or {}).get("voice") or {}
    if not isinstance(voice, dict):
        raise StepError("voice", "film.voice 必须是对象，配音选择写在 voice.config")
    try:
        return pause_ranges(voice.get("config"))
    except ValueError as e:
        raise StepError("voice", f"配音停顿区间非法，未生成：{e}（在编辑器配音页改，或改 film.voice.config）")


def pause_target_s(line_id, beat=False, ranges=None):
    """句间停顿目标间隔：区间内按行 id 哈希确定性伪随机取值（同工程重跑
    一致、各处不同，不用真随机；默认区间见 tools/voice_config.py）。"""
    normal, beat_range = ranges or pause_ranges()
    lo, hi = beat_range if beat else normal
    u = int(hashlib.sha256(f"{line_id}|{'beat' if beat else 'normal'}".encode())
            .hexdigest()[:8], 16) / 0xFFFFFFFF
    return round(lo + (hi - lo) * u, 3)


def apply_sentence_pauses(starts, bounds, line_ids, beat_ids=None,
                          normal_range=None, beat_range=None):
    """句间停顿规则（纯函数）：相邻配音行可听间隔（上一行末词结束 →
    下一行首词开口，含 starts）补足到该行目标间隔，只后移 starts；
    已有间隔 ≥ 目标（含超过区间上限）保留不动、不压缩。beat_ids 中的行
    用 beat 档目标。返回 (新 starts, adjustments, gaps)：adjustments
    只含实际后移处，gaps 含每处目标间隔与实际补量。"""
    cfg = {}
    if normal_range is not None:
        cfg["pauseNormal"] = normal_range
    if beat_range is not None:
        cfg["pauseBeat"] = beat_range
    ranges = pause_ranges(cfg)
    beat_ids = set(beat_ids or ())
    used_targets = set()
    new_starts, adjustments, gaps, shift = {}, [], [], 0.0
    prev_id = prev_end = None
    for lid in line_ids:
        first, last = bounds[lid]
        if prev_id is not None:
            gap = (starts[lid] + shift + first) - prev_end
            kind = "beat" if lid in beat_ids else "normal"
            target = pause_target_s(lid, beat=lid in beat_ids, ranges=ranges)
            lo, hi = ranges[1] if lid in beat_ids else ranges[0]
            tries = 0
            while target in used_targets and tries < 100:  # 撞值确定性微调，保证每处不同
                step = min(0.011, (hi - lo) / 2)
                target = round(lo + (target - lo + step) % (hi - lo), 3)
                tries += 1
            used_targets.add(target)
            added = round(target - gap, 6) if gap < target - 1e-9 else 0.0
            if added > 0:
                shift = round(shift + added, 6)
                adjustments.append({"after": prev_id, "before": lid, "kind": kind,
                                    "target_s": target, "gap_s": round(gap, 3),
                                    "added_s": round(added, 3),
                                    "result_gap_s": round(gap + added, 3)})
            gaps.append({"after": prev_id, "before": lid, "kind": kind,
                         "target_s": target, "gap_s": round(gap, 3),
                         "added_s": round(added, 3),
                         "result_gap_s": round(gap + added, 3)})
        new_starts[lid] = round(starts[lid] + shift, 3)
        prev_id, prev_end = lid, new_starts[lid] + last
    return new_starts, adjustments, gaps


def apply_voice_pauses(proj, lines, words):
    """按停顿规则平移 film.voice.starts 并写回 film.json（幂等）。

    普通句与 beat 句两档区间读 film.voice.config（缺字段用默认，区间内按行 id 确定性取值）。
    beat 句 = lines.json 标 pauseBefore:'beat' 的行（段落转换/转折句）
    加片尾最后一行（结论句，标 pauseBefore:'normal' 可取消）。
    应用记录写 voice.pauseApplied（含 baseStarts 与每处 gaps）：starts 未被
    手改时重跑不重复叠加；规则/参数变化时从 baseStarts 重算；starts 被
    手改则以手改值为新基准。平移后超出片长报错且不写回。"""
    film_p = proj / "film.json"
    if not film_p.exists():
        log("voice", "无 film.json，跳过句间停顿平移（starts 就绪后重跑 voice 生效）")
        return None
    film = load_film(proj)
    normal_range, beat_range = _voice_pause_ranges(film)
    voice = film.get("voice") or {}
    starts = voice.get("starts")
    line_ids = [l["id"] for l in lines]
    if not isinstance(starts, dict) or set(starts) != set(line_ids):
        log("voice", "警告: film.voice.starts 缺失或与 lines 不一致，跳过句间停顿平移"
                     "（填好 starts 后重跑 cn.py voice）")
        return None
    if voice.get("pause") is not None:
        raise StepError("voice", "film.voice.pause 已删除：删掉该字段，停顿只走现行区间规则（见第 2 步）")
    beat_ids = []
    for i, l in enumerate(lines):
        pb = l.get("pauseBefore")
        if pb not in (None, "beat", "normal"):
            raise StepError("voice", f"配音行 {l['id']} pauseBefore={pb!r} 非法"
                            "（只许 'beat' 或 'normal'）")
        if pb == "beat" or (i == len(lines) - 1 and i > 0 and pb != "normal"):
            beat_ids.append(l["id"])
    bounds = {}
    for lid in line_ids:
        ws = words.get(lid) or []
        if ws:
            bounds[lid] = (float(ws[0][1]), float(ws[-1][2]))
        else:
            bounds[lid] = (0.0, wav_duration(proj / f"audio/vo/{lid}.wav") or 0.0)
    applied = voice.get("pauseApplied") or {}
    if applied.get("starts") == starts and applied.get("beatIds") == beat_ids \
            and applied.get("normalRange") == list(normal_range) \
            and applied.get("beatRange") == list(beat_range):
        log("voice", "句间停顿已应用，starts 未变，不重复叠加")
        return applied
    base = applied.get("baseStarts") if applied.get("starts") == starts else starts
    if not isinstance(base, dict) or set(base) != set(line_ids):
        base = starts
    new_starts, adjustments, gaps = apply_sentence_pauses(
        base, bounds, line_ids, beat_ids=beat_ids,
        normal_range=normal_range, beat_range=beat_range)
    dur = (film.get("meta") or {}).get("dur")
    if isinstance(dur, (int, float)):
        for lid in line_ids:
            end = new_starts[lid] + (wav_duration(proj / f"audio/vo/{lid}.wav") or 0)
            if end > dur + 0.05:
                raise StepError("voice", f"句间停顿平移后配音行 {lid} 结束 {end:.2f}s 超出片长 {dur}s，"
                                "未写回 starts：调片长/starts 后重跑（片长按自然配音走，不删停顿凑时长）")
    voice["starts"] = new_starts
    voice["pauseApplied"] = {"normalRange": list(normal_range),
                             "beatRange": list(beat_range), "beatIds": beat_ids,
                             "baseStarts": base, "starts": new_starts,
                             "adjustments": adjustments, "gaps": gaps}
    film["voice"] = voice
    atomic_write_json(film_p, film)
    log("voice", f"句间停顿：普通句补足 {normal_range[0]}–{normal_range[1]}s、"
                 f"beat 句 {beat_range[0]}–{beat_range[1]}s"
                 f"（beat 行 {beat_ids or '无'}），共后移 {len(adjustments)} 处，"
                 "starts 已平移写回 film.json")
    return voice["pauseApplied"]


def cmd_voice(proj, force=False, asr=True):
    """生成配音并 ASR 转写核对：产出 audio/vo/<id>.wav + dur.json + words.json，
    并写 voice-manifest.json 绑定 wav/words/lines 哈希（validate 据此核新鲜度）。
    --no-asr 已禁用：无词级时码不许进入校验/渲染。"""
    if not asr:
        raise StepError("voice", "--no-asr 已禁用：无 ASR 词级时码字幕无法编译/审计（fail-closed），去掉该参数重跑")
    film_p = proj / "film.json"
    if film_p.exists():
        film = load_film(proj)
        if (film.get("meta") or {}).get("voicePlaceholder"):
            raise StepError("voice", "meta.voicePlaceholder=true：占位标记与真配音互斥，先删标记再跑 voice")
        _voice_pause_ranges(film)  # 停顿区间非法先拦下，不生成配音才发现
    lines = load_lines(proj, step="voice")
    warn_dotted_abbreviations(lines)
    lines_p = proj / "audio/lines.json"
    vo = proj / "audio/vo"; vo.mkdir(parents=True, exist_ok=True)
    missing = [l["id"] for l in lines if not (vo / f"{l['id']}.wav").exists()]
    generated = False
    if missing or force:
        tts = SKILL / "core/tts/tts.py"
        model = SKILL / "core/tts/kokoro-v1.0.onnx"
        if not tts.exists() or not model.exists():
            raise StepError("voice", f"配音工具/模型缺失（tts.py={'有' if tts.exists() else '无'}, "
                            f"kokoro 模型={'有' if model.exists() else '无'}，位于 {SKILL}/core/tts/）。"
                            f"先跑技能安装: sh {SKILL}/scripts/setup.sh deps voice（下载模型约 350MB），再重跑。")
        run([py_bin(), tts, lines_p, vo], "voice")
        generated = True
        still = [l["id"] for l in lines if not (vo / f"{l['id']}.wav").exists()]
        if still:
            raise StepError("voice", f"配音未生成: {still}")
        log("voice", f"配音完成 {len(lines)} 行 → audio/vo/")
    else:
        log("voice", f"audio/vo 已有全部 {len(lines)} 行配音，复用原文件（--force 用同一音色重生成）")
    asr_py = SKILL / "core/tts/asr_check.py"
    if not asr_py.exists():
        raise StepError("voice", f"转写核对工具缺失: {asr_py}")
    r = subprocess.run([py_bin(), str(asr_py), str(lines_p), str(vo)],
                       capture_output=True, text=True)
    for ln in (r.stdout or "").strip().splitlines():
        log("voice", ln)
    if r.returncode == 2:
        raise StepError("voice", "转写核对跑不起来（Whisper 模型缺失/下载失败）: "
                        + (r.stderr or "").strip()[-400:])
    if r.returncode != 0:
        raise StepError("voice", "转写核对未通过：有误读行（见上方 DIFF），改 lines.json 拼写或 asr 字段后 --force 重生成")
    words_p = vo / "words.json"
    if not words_p.exists():
        raise StepError("voice", "转写核对未产出 audio/vo/words.json（词级时码）")
    normalize_words_file(words_p)
    with timing_step("voice:pauses"):
        apply_voice_pauses(proj, lines,
                           json.loads(words_p.read_text(encoding="utf-8")))
    manifest = {
        "version": 1,
        "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "linesSha256": sha256_file(lines_p),
        "wordsSha256": sha256_file(words_p),
        "wavs": {l["id"]: {"sha256": sha256_file(vo / f"{l['id']}.wav"),
                           "bytes": (vo / f"{l['id']}.wav").stat().st_size,
                           "dur": wav_duration(vo / f"{l['id']}.wav")} for l in lines},
    }
    atomic_write_json(vo / "voice-manifest.json", manifest)
    log("voice", "转写核对通过，词级时码 → audio/vo/words.json，哈希绑定 → audio/vo/voice-manifest.json")
    return {"lines": len(lines), "generated": generated}


# ---------------------------------------------------------------- render helpers
def require_core(step, *names):
    for n in names:
        if not (SKILL / "core/render" / n).exists():
            raise StepError(step, f"core/render/{n} 缺失（技能目录 {SKILL}）。先跑 sh {SKILL}/scripts/setup.sh deps，"
                            "或确认 core/ 完整。未回退到技能外目录。")


def require_page(proj, step):
    for name in ("index.html", "main.js"):
        if not (proj / name).exists():
            raise StepError(step, f"工程缺 {name}（页面入口必填，模板工程应含）")


def _hash_path_into(h, p: Path):
    if p.is_dir():
        for f in sorted(p.rglob("*")):
            if f.is_file():
                h.update(str(f.relative_to(p)).encode())
                h.update(f"{f.stat().st_size}:{f.stat().st_mtime_ns}".encode())
    elif p.is_file():
        h.update(str(p.stat().st_size).encode())
        if p.stat().st_size <= 64 * 1024 * 1024:
            h.update(hashlib.sha256(p.read_bytes()).digest())
        else:
            h.update(str(p.stat().st_mtime_ns).encode())


def fingerprint(proj, film, a, b):
    """分段缓存指纹：镜头/编译字幕/meta/theme + params 素材（含帧序列文件清单）+
    fonts + main/custom/index + lib/caption-news.js + lib/timeline.mjs + lib/packs.mjs + lib/effects.mjs
    + core/render/native.mjs + core/render/video.mjs（编码参数变不命中旧段）。
    换帧/换字体/换校验库都不会命中旧画面。帧序列用文件名+大小+mtime 入指纹
    （全量内容哈希对长帧序列太贵；单文件素材 ≤64MB 用内容哈希）。"""
    h = hashlib.sha256()
    seg_shots = [s for s in film.get("shots", []) if s["b"] > a and s["a"] < b]
    seg = {"meta": film.get("meta"), "theme": film.get("theme"), "shots": seg_shots,
           "captions": [c for c in film.get("captions", []) if c.get("t1", 0) > a and c.get("t0", 0) < b],
           "range": [a, b]}
    h.update(json.dumps(seg, ensure_ascii=False, sort_keys=True).encode())
    for s in seg_shots:
        for _key, value, _path in collect_asset_refs(s):
            h.update(value.encode())
            p = proj / value
            if p.exists():
                _hash_path_into(h, p)
            else:  # 帧序列前缀：帧文件清单入指纹
                frames = sorted(proj.glob(value + "_*.jpg")) + sorted(proj.glob(value + "_*.png"))
                for f in frames:
                    h.update(f.name.encode())
                    h.update(f"{f.stat().st_size}:{f.stat().st_mtime_ns}".encode())
    for rel in ("main.js", "custom.js", "index.html"):
        p = proj / rel
        if p.exists():
            h.update(hashlib.sha256(p.read_bytes()).digest())
    fdir = proj / "fonts"
    if fdir.exists():
        for f in sorted(fdir.iterdir()):
            if f.is_file():
                h.update(f.name.encode())
                h.update(hashlib.sha256(f.read_bytes()).digest())
    for lib_rel in ("lib/caption-news.js", "lib/timeline.mjs", "lib/packs.mjs", "lib/effects.mjs",
                    "core/render/native.mjs", "core/render/video.mjs"):
        p = SKILL / lib_rel
        if p.exists():
            h.update(hashlib.sha256(p.read_bytes()).digest())
    return h.hexdigest()[:16]


_RENDERER = None


def renderer(step="render"):
    """渲染器选择：默认原生画布（native.mjs），Chrome（video.mjs）保留回退。
    CN_RENDERER=native|chrome 显式指定；原生依赖未装时自动用 Chrome 并明说，
    不静默切换。结果缓存，整个命令只判定一次。"""
    global _RENDERER
    if _RENDERER:
        return _RENDERER
    want = (os.environ.get("CN_RENDERER") or "").strip().lower()
    if want and want not in ("native", "chrome"):
        raise StepError(step, f"CN_RENDERER={want} 不认识，只支持 native|chrome")
    native_ready = (SKILL / "node_modules/@napi-rs/canvas").exists()
    if want == "native" and not native_ready:
        raise StepError(step, "CN_RENDERER=native 但 @napi-rs/canvas 未安装："
                              f"先跑 sh {SKILL}/scripts/setup.sh deps")
    if want:
        _RENDERER = want
    elif native_ready:
        _RENDERER = "native"
    else:
        _RENDERER = "chrome"
        log(step, "原生渲染依赖 @napi-rs/canvas 未安装，本次用 Chrome 渲染"
                  f"（装依赖：sh {SKILL}/scripts/setup.sh deps）")
    return _RENDERER


def render_workers(step="render"):
    """并行数：CN_WORKERS/WORKERS 显式指定优先。原生默认自动：每个进程
    含画布光栅化 + x264 编码，约占 2 核、峰值约 0.75GB，按有效核数（cgroup
    配额/亲和性/总核数取最小可知值）与可用内存定，上限 4。Chrome 多浏览器
    在小机器实测丢素材帧，默认 1，只认显式指定。"""
    env = os.environ.get("CN_WORKERS") or os.environ.get("WORKERS")
    if env:
        try:
            w = int(env)
        except ValueError:
            raise StepError(step, f"并行数 {env!r} 不是整数")
        if w < 1:
            raise StepError(step, f"并行数须 ≥1（收到 {w}）")
        return w
    if renderer(step) != "native":
        return 1
    eff = None
    try:  # cgroup v2 配额：cpu.max = "quota period" 或 "max period"
        quota, period = Path("/sys/fs/cgroup/cpu.max").read_text().split()
        if quota != "max":
            eff = int(quota) / int(period)
    except Exception:
        pass
    try:
        aff = len(os.sched_getaffinity(0))
        eff = aff if eff is None else min(eff, aff)
    except Exception:
        eff = eff or (os.cpu_count() or 1)
    w = max(1, min(4, int(eff // 2)))
    try:  # 内存护栏：每进程峰值约 0.75GB（Node 约 0.45 + ffmpeg 约 0.3）
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                avail_gb = int(line.split()[1]) / 1048576
                w = max(1, min(w, int(avail_gb // 0.75)))
                break
    except Exception:
        pass
    return w


def render_range(proj, film, a, b, out_mp4, step, size=None, workers=1):
    """渲染 [a,b) 秒画面（无声）到 out_mp4。原生与 Chrome 同一参数契约：
    --q t0/t1/film 分段。workers>1 只用于整片单区间（低清）时进程内分片；
    分段渲染的并行在 cmd_render 段间做，每段 workers=1。"""
    script = "native.mjs" if renderer(step) == "native" else "video.mjs"
    require_core(step, script)
    fps = (film.get("meta") or {}).get("fps", 30)
    def _cmd(w):
        c = ["node", SKILL / "core/render" / script, proj, "--fps", fps,
             "--workers", w,
             "--q", f"t0={a}&t1={b}&film={COMPILED_NAME}", "--out", out_mp4]
        if size: c += ["--size", size]
        return c
    try:
        run(_cmd(workers), step, cwd=SKILL)
    except StepError:
        # 多进程在部分机器上崩溃/丢帧：自动降级单进程重试一次
        if int(workers) == 1:
            raise
        log(step, f"渲染 workers={workers} 失败，自动降级 workers=1 重试")
        run(_cmd(1), step, cwd=SKILL)


def write_srt(proj, compiled_film, dest):
    """由编译字幕产 srt；条数必须与 captions 一致，每条须有 t0/t1/en，否则报错不出空 srt。"""
    caps = compiled_film.get("captions", [])
    if not caps:
        raise StepError("srt", "captions 为空，不产空 srt")
    for c in caps:
        if not isinstance(c.get("t0"), (int, float)) or not isinstance(c.get("t1"), (int, float)):
            raise StepError("srt", f"字幕 {c.get('id')} 无编译 t0/t1（clause-only 不许产 srt，先 validate 编译）")
        if not str(c.get("en", "")).strip():
            raise StepError("srt", f"字幕 {c.get('id')} 缺 en，不产缺行 srt")
    def ts(x):
        ms = int(round(x * 1000)); return f"{ms//3600000:02d}:{ms//60000%60:02d}:{ms//1000%60:02d},{ms%1000:03d}"
    lines = []
    ordered = sorted(caps, key=lambda c: c["t0"])
    for i, c in enumerate(ordered, 1):
        zh = re.sub(r"[|{}]", "", c.get("zh", ""))
        lines += [str(i), f"{ts(c['t0'])} --> {ts(c['t1'])}", zh, c.get("en", ""), ""]
    if len(ordered) != len(caps):
        raise StepError("srt", f"srt 条数 {len(ordered)} 与 captions {len(caps)} 不一致")
    dest.parent.mkdir(parents=True, exist_ok=True)
    atomic_write_text(dest, "\n".join(lines))
    return dest


def cmd_srt(proj, out=None):
    result = cmd_validate(proj)
    dest = Path(out).expanduser() if out else proj / "out/subtitles.srt"
    if not dest.is_absolute():
        dest = proj / dest
    write_srt(proj, result["compiled_film"], dest)
    log("srt", f"完成: {dest}（{len(result['compiled_captions'])} 条，与 captions 一致）")
    return dest


def ffprobe_dur(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                        "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    try: return float(r.stdout.strip())
    except Exception: return 0.0


def ffmpeg_stderr(args):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", *args],
                       capture_output=True, text=True)
    return r.stderr


def audio_measure(path):
    """ebur128 测响度/真峰值 + volumedetect 最大电平。测不出返回 None 字段。"""
    loud_log = ffmpeg_stderr(["-i", str(path), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"])
    def grab(pat):
        m = re.findall(pat, loud_log)
        return float(m[-1]) if m else None
    vol_log = ffmpeg_stderr(["-i", str(path), "-vn", "-af", "volumedetect", "-f", "null", "-"])
    mv = re.findall(r"max_volume:\s+(-?[\d.]+) dB", vol_log)
    return {"integrated_lufs": grab(r"I:\s+(-?[\d.]+) LUFS"),
            "lra_lu": grab(r"LRA:\s+([\d.]+) LU"),
            "true_peak_dbtp": grab(r"Peak:\s+(-?[\d.]+) dBFS"),
            "max_volume_db": float(mv[-1]) if mv else None}


def mix_and_mux(proj, film, video_mp4, final_mp4, step, enforce_loudness=True):
    """混音 + mux。静默/近静默混音不出片；mux 缺失不回退单遍 loudnorm；
    成片响度偏离 -14±1 LUFS 或真峰值 >-1 dBTP 时删成片并非零退出。"""
    mix_py = proj / "audio/mix.py"
    if not mix_py.exists():
        raise StepError(step, f"找不到 {mix_py}（模板应含混音脚本）")
    run([py_bin(), mix_py], step, cwd=proj)
    mix_wav = proj / "out/mix.wav"
    if not mix_wav.exists() or mix_wav.stat().st_size == 0:
        raise StepError(step, "混音未产出 out/mix.wav")
    meas = audio_measure(mix_wav)
    if meas["max_volume_db"] is None or meas["max_volume_db"] < -50 or \
            (meas["integrated_lufs"] is not None and meas["integrated_lufs"] < -50):
        raise StepError(step, f"混音近乎静默（max_volume={meas['max_volume_db']} dB, "
                        f"I={meas['integrated_lufs']} LUFS），不出片：查配音/配乐是否进了混音")
    fps = (film.get("meta") or {}).get("fps", 30)
    mux = SKILL / "core/render/mux.sh"
    if not mux.exists():
        raise StepError(step, "core/render/mux.sh 缺失：不回退单遍 loudnorm 弱路径，先确认 core/ 复制完整")
    run(["sh", mux, video_mp4, mix_wav, final_mp4, fps, 1], step, cwd=SKILL)
    if not final_mp4.exists() or final_mp4.stat().st_size == 0:
        raise StepError(step, f"mux 未产出 {final_mp4}")
    final_meas = audio_measure(final_mp4)
    log(step, f"成片响度 {final_meas['integrated_lufs']} LUFS / 真峰值 {final_meas['true_peak_dbtp']} dBTP"
              "（目标 -14±1 LUFS、≤-1 dBTP）")
    if enforce_loudness:
        bad = []
        if final_meas["integrated_lufs"] is None or not (-15 <= final_meas["integrated_lufs"] <= -13):
            bad.append(f"响度 {final_meas['integrated_lufs']} LUFS 偏离 -14±1")
        if final_meas["true_peak_dbtp"] is None or final_meas["true_peak_dbtp"] > -1:
            bad.append(f"真峰值 {final_meas['true_peak_dbtp']} dBTP > -1")
        if bad:
            final_mp4.unlink(missing_ok=True)
            raise StepError(step, "mux 响度超标，已删成片不出片：" + "；".join(bad))
    return final_mp4


def cmd_render(proj, low=False):
    """全清分段渲染；low=True 渲 640×360 低清全片（整片时长，不截段）。"""
    step = "render"
    result = cmd_validate(proj)          # 编译+审计+配音产物，fail-closed
    require_fonts(proj, step)
    require_page(proj, step)
    film = result["compiled_film"]
    compiled = result["compiled_film"]
    dur = float((film.get("meta") or {}).get("dur") or 0)
    end = dur
    out = proj / "out"; out.mkdir(exist_ok=True)
    cache = out / ".cache"; cache.mkdir(exist_ok=True)
    if low:
        ranges = [(0.0, end)]
    else:
        ranges = [(float(s["a"]), float(s["b"])) for s in film.get("shots", [])]
        if not ranges:
            raise StepError(step, "shots 为空")
    # 分段缓存按渲染器分开：两版像素有细微差，不在一支片里混段
    rtag = renderer(step)
    workers = render_workers(step)
    log(step, f"渲染器 {rtag}，并行 {workers}")
    segs = [None] * len(ranges)
    todo = []
    for i, (a, b) in enumerate(ranges):
        fp = fingerprint(proj, compiled, a, b)
        seg = cache / f"seg-{a:.2f}-{b:.2f}-{'640x360' if low else 'full'}-{rtag}-{fp}.mp4"
        segs[i] = seg
        if seg.exists() and seg.stat().st_size > 0:
            log(step, f"缓存命中 {a:.2f}-{b:.2f}s ({fp})")
        else:
            todo.append((a, b, fp, seg))

    def _render_one(item):
        a, b, fp, seg = item
        tmp = cache / f".tmp-{a:.2f}-{b:.2f}-{fp}.mp4"
        with timing_step(f"{step}:segment {a:.2f}-{b:.2f}s"):
            # 低清是整片单区间：并行在渲染进程内分片；全清分段：段间并行
            render_range(proj, compiled, a, b, tmp, step,
                         size="640x360" if low else None,
                         workers=workers if low else 1)
        tmp.rename(seg)
        log(step, f"已渲染 {a:.2f}-{b:.2f}s ({fp})")

    if low or workers == 1 or len(todo) <= 1:
        for item in todo:
            _render_one(item)
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(_render_one, item) for item in todo]
            for fut in concurrent.futures.as_completed(futures):
                fut.result()  # 任一段失败整命令失败，已渲段留缓存可续跑
    stamp = time.strftime("%Y%m%d-%H%M%S")
    base = "low" if low else "film"
    video_mp4 = out / f".{base}-video-{stamp}.mp4"
    if len(segs) == 1:
        shutil.copyfile(segs[0], video_mp4)
    else:
        lst = cache / f"concat-{stamp}.txt"
        lst.write_text("\n".join(f"file '{s}'" for s in segs), encoding="utf-8")
        run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
             "-i", lst, "-c", "copy", video_mp4], step)
    final = versioned(out / f"{base}.mp4")
    try:
        with timing_step(f"{step}:mix+mux"):
            mix_and_mux(proj, compiled, video_mp4, final, step,
                        enforce_loudness=not low)
    finally:
        video_mp4.unlink(missing_ok=True)
    srt = write_srt(proj, compiled, final.with_suffix(".srt"))
    cover = None
    if not low:
        cover = cover_from_final(proj, compiled, final)
    log(step, f"完成: {final}（字幕 {srt}" + (f"，封面三比例 {cover} 等" if cover else "") + "）")
    return final


# ---------------------------------------------------------------- storyboard / cover
def find_font():
    for p in ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
              "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
              "/System/Library/Fonts/PingFang.ttc",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if Path(p).exists():
            return p
    return None


def tile_images(images, dest, cols, step, labels=None, cell_w=480, label_pos="top"):
    """ffmpeg 拼图；labels 与 images 等长时在每格左上角标注。"""
    if not images:
        raise StepError(step, "没有可拼的帧")
    rows = (len(images) + cols - 1) // cols
    cell_h = cell_w * 9 // 16
    try:
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height", "-of", "csv=p=0", str(images[0])],
            capture_output=True, text=True, timeout=30)
        iw, ih = (int(x) for x in probe.stdout.strip().split(",")[:2])
        if iw > 0 and ih > 0:
            cell_h = max(2, round(cell_w * ih / iw / 2) * 2)
    except Exception:
        pass
    inputs, filters = [], []
    font = find_font()
    for i, img in enumerate(images):
        inputs += ["-i", str(img)]
        f = f"[{i}:v]scale={cell_w}:{cell_h}"
        if labels and font:
            txt = (labels[i].replace("\\", "").replace(":", "\\:")
                   .replace("'", ""))
            pos = "x=8:y=h-text_h-8" if label_pos == "bottom" else "x=w-text_w-8:y=8"
            f += (f",drawtext=fontfile='{font}':text='{txt}':expansion=none:{pos}:fontsize=22:"
                  f"fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6")
        filters.append(f + f"[v{i}]")
    total = rows * cols
    for i in range(len(images), total):
        inputs += ["-f", "lavfi", "-i", f"color=c=black:s={cell_w}x{cell_h}"]
        filters.append(f"[{i}:v]scale={cell_w}:{cell_h}[v{i}]")
    layout = "|".join(f"{(i % cols) * cell_w}_{(i // cols) * cell_h}" for i in range(total))
    filters.append("".join(f"[v{i}]" for i in range(total)) +
                   f"xstack=inputs={total}:layout={layout}:fill=black[out]")
    run(["ffmpeg", "-y", "-loglevel", "error", *inputs,
         "-filter_complex", ";".join(filters), "-map", "[out]", "-frames:v", "1", dest], step)
    return dest


def cmd_storyboard(proj):
    result = cmd_validate(proj)          # 先 validate（编译+审计），不过不分镜
    require_fonts(proj, "storyboard")
    require_page(proj, "storyboard")
    film = result["compiled_film"]
    still = "native-still.mjs" if renderer("storyboard") == "native" else "still.mjs"
    require_core("storyboard", still)
    shots = film.get("shots", [])
    if not shots:
        raise StepError("storyboard", "shots 为空")
    out = proj / "out/storyboard"; out.mkdir(parents=True, exist_ok=True)
    mids = [f"{(s['a'] + s['b']) / 2:.2f}" for s in shots]
    run(["node", SKILL / "core/render" / still, proj, *mids,
         "--q", f"film={COMPILED_NAME}",
         "--prefix", "shot_", "--out", out], "storyboard", cwd=SKILL)
    imgs, labels = [], []
    for s, m in zip(shots, mids):
        p = out / f"shot_{m}.jpg"
        if not p.exists():
            raise StepError("storyboard", f"中点帧未生成: {p}")
        imgs.append(p)
        name = (s.get("params") or {}).get("titleZh") or s.get("type", "")
        labels.append(f"{s['id']} {name} {s['a']:.1f}-{s['b']:.1f}s")
    dest = versioned(proj / "out/storyboard.jpg")
    tile_images(imgs, dest, cols=3 if len(imgs) > 4 else 2, step="storyboard", labels=labels)
    log("storyboard", f"总览图: {dest}（{len(imgs)} 镜）")
    return dest


def make_cover(frame_jpg, film, dest, step="cover"):
    """首页即封面：直接产出指定时刻原帧，不叠标题。"""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if Path(frame_jpg).resolve() != Path(dest).resolve():
        shutil.copyfile(frame_jpg, dest)
    if not dest.exists() or dest.stat().st_size == 0:
        raise StepError(step, f"封面未产出: {dest}")
    return dest


# 封面三比例：编辑器 meta.cover.ratios 的裁切语义与 editor.js drawCoverCrop 一致——
# 基础裁切窗为全帧内最大同比例矩形，cropScale 缩小裁切窗（1–2.5），
# cropX/cropY 是裁切窗左上角占全帧宽/高的比例（钳制在帧内）；无 ratios 时居中。
COVER_RATIOS = [("ratio169", "", 16, 9, 1920, 1080),
                ("ratio43", "-4x3", 4, 3, 1440, 1080),
                ("ratio34", "-3x4", 3, 4, 1080, 1440)]


def cover_crop_box(cfg, rw, rh, width=1920, height=1080):
    """返回 (crop_w, crop_h, x, y) 源像素裁切窗。cfg=None 居中。"""
    base_w = min(width, height * rw / rh)
    base_h = base_w * rh / rw
    if cfg is None:
        scale, x, y = 1.0, None, None
    else:
        if not isinstance(cfg, dict):
            raise StepError("cover", f"meta.cover.ratios 配置须为对象，收到 {cfg!r}")
        scale = cfg.get("cropScale", 1)
        x, y = cfg.get("cropX", 0), cfg.get("cropY", 0)
        if not all(isinstance(v, (int, float)) for v in (scale, x, y)) \
                or not 1 <= scale <= 2.5:
            raise StepError("cover", f"meta.cover.ratios 裁切非法（cropScale 须 1–2.5、"
                                     f"cropX/cropY 须数字）：{cfg}")
    crop_w, crop_h = base_w / scale, base_h / scale
    sx = (width - crop_w) / 2 if x is None else min(max(x * width, 0), width - crop_w)
    sy = (height - crop_h) / 2 if y is None else min(max(y * height, 0), height - crop_h)
    return (max(2, round(crop_w)), max(2, round(crop_h)),
            round(sx), round(sy))


def make_cover_set(frame_jpg, film, dest169, step="cover", version_siblings=True):
    """首页帧产三比例封面：dest169（16:9）+ 同名 -4x3 / -3x4。
    裁切读 meta.cover.ratios（编辑器保存的），无则居中裁切。返回三张路径。"""
    dest169 = Path(dest169)
    ratios = ((film.get("meta") or {}).get("cover") or {}).get("ratios")
    if ratios is not None and not isinstance(ratios, dict):
        raise StepError(step, "meta.cover.ratios 须为对象 {ratio169|ratio43|ratio34:{cropX,cropY,cropScale}}")
    dest169.parent.mkdir(parents=True, exist_ok=True)
    full = dest169.with_name(f".{dest169.stem}-full.jpg")
    try:
        make_cover(frame_jpg, film, full, step=step)
        dests = []
        for key, suffix, rw, rh, px_w, px_h in COVER_RATIOS:
            if not suffix:
                dest = dest169
            else:  # poster-v3.jpg → poster-4x3-v3.jpg，版本后缀保持在最后
                m = re.fullmatch(r"(.*?)(?:-v(\d+))?", dest169.stem)
                dest = dest169.with_name(
                    f"{m.group(1)}{suffix}" + (f"-v{m.group(2)}" if m.group(2) else "")
                    + dest169.suffix)
            if suffix and version_siblings:
                dest = versioned(dest)
            cw, ch, cx, cy = cover_crop_box((ratios or {}).get(key), rw, rh)
            run(["ffmpeg", "-y", "-loglevel", "error", "-i", full,
                 "-vf", f"crop={cw}:{ch}:{cx}:{cy},scale={px_w}:{px_h}",
                 "-frames:v", "1", "-q:v", "2", dest], step)
            if not dest.exists() or dest.stat().st_size == 0:
                raise StepError(step, f"封面未产出: {dest}")
            dests.append(dest)
        return dests
    finally:
        full.unlink(missing_ok=True)


def cover_at(film, at=None):
    meta = film.get("meta") or {}
    if at is not None:
        return float(at)
    cover_opts = meta.get("cover") or {}
    if isinstance(cover_opts.get("at"), (int, float)):
        return float(cover_opts["at"])
    return min(1.0, float(meta.get("dur") or 10) * 0.1)


def cover_from_final(proj, film, final_mp4):
    at = cover_at(film)
    frame = proj / "out/.cover-frame.jpg"
    run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{at:.2f}", "-i", final_mp4,
         "-frames:v", "1", "-q:v", "2", frame], "cover")
    dest = versioned(proj / "out/poster.jpg")
    try:
        return make_cover_set(frame, film, dest, step="cover")[0]
    finally:
        frame.unlink(missing_ok=True)


def cmd_cover(proj, at=None, out=None):
    result = cmd_validate(proj)
    require_fonts(proj, "cover")
    require_page(proj, "cover")
    film = result["compiled_film"]
    still = "native-still.mjs" if renderer("cover") == "native" else "still.mjs"
    require_core("cover", still)
    t = cover_at(result["compiled_film"], at)
    outdir = proj / "out"; outdir.mkdir(exist_ok=True)
    run(["node", SKILL / "core/render" / still, proj, f"{t:.2f}",
         "--q", f"film={COMPILED_NAME}",
         "--prefix", "cover_", "--out", outdir], "cover", cwd=SKILL)
    frame = outdir / f"cover_{t:.2f}.jpg"
    if not frame.exists():
        raise StepError("cover", f"封面帧未生成: {frame}")
    dest = Path(out).expanduser() if out else versioned(outdir / "poster.jpg")
    if not dest.is_absolute():
        dest = proj / dest
    dests = make_cover_set(frame, result["compiled_film"], dest, step="cover",
                           version_siblings=out is None)
    frame.unlink(missing_ok=True)
    log("cover", f"封面三比例: {'、'.join(str(d) for d in dests)}（首页完成帧 {t:.2f}s 原帧裁切）")
    return dest


# ---------------------------------------------------------------- check
def select_check_file(proj, film, file=None):
    """选片：指定文件就用指定文件（不取 mtime 最新）；
    未指定时按版本号选最高版 film-vN.mp4，且优先时长与 meta.dur 相符者。"""
    if file:
        target = Path(file).expanduser()
        if not target.is_absolute():
            target = proj / target
        if not target.exists():
            raise StepError("check", f"待检文件不存在: {target}")
        return target
    out = proj / "out"
    cands = []
    for p in out.glob("film*.mp4"):
        m = re.fullmatch(r"film(?:-v(\d+))?\.mp4", p.name)
        if m:
            cands.append((int(m.group(1) or 1), p))
    if not cands:
        raise StepError("check", f"{out} 下没有 film.mp4/film-vN.mp4，先跑 cn.py render {proj}")
    cands.sort(key=lambda x: x[0], reverse=True)
    meta_dur = (film.get("meta") or {}).get("dur")
    if isinstance(meta_dur, (int, float)):
        for _ver, p in cands:
            if abs(ffprobe_dur(p) - meta_dur) <= 0.5:
                return p
    return cands[0][1]


def frame_luma_series(path, step="check"):
    """逐帧亮度统计：ffmpeg signalstats 逐帧 YAVG/YMAX（0–255）。
    返回 [{frame, t, yavg, ymax}]；读不出帧直接报错（不静默跳过检测）。"""
    started = time.monotonic()
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path),
                        "-vf", "signalstats,metadata=print", "-an", "-f", "null", "-"],
                       capture_output=True, text=True)
    _timing_record(f"{step}:signalstats", started, time.monotonic() - started)
    frames, cur = [], None
    for line in r.stderr.splitlines():
        m = re.search(r"frame:(\d+)\s+pts:\S+\s+pts_time:([\d.]+)", line)
        if m:
            cur = {"frame": int(m.group(1)), "t": float(m.group(2))}
            frames.append(cur)
            continue
        m = re.search(r"lavfi\.signalstats\.(YAVG|YMAX)=([\d.]+)", line)
        if m and cur is not None:
            cur[m.group(1).lower()] = float(m.group(2))
    frames = [f for f in frames if "yavg" in f and "ymax" in f]
    if not frames:
        raise StepError(step, f"逐帧亮度统计读不出帧: {path}（文件损坏或无视频轨？）"
                              + (r.stderr.strip().splitlines()[-1] if r.stderr.strip() else ""))
    return frames


def declared_ranges(film, key, step="check"):
    """显式声明区间 film[key]=[{a,b,reason}] 格式校验（黑场/闪烁放行）。
    格式非法直接报错，不静默忽略声明。"""
    raw = film.get(key)
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise StepError(step, f"film.{key} 须为 [{{a,b,reason}}] 数组")
    dur = (film.get("meta") or {}).get("dur")
    out = []
    for i, r in enumerate(raw):
        if not isinstance(r, dict) or not isinstance(r.get("a"), (int, float)) \
                or not isinstance(r.get("b"), (int, float)) or r["a"] < 0 or r["b"] <= r["a"] \
                or not str(r.get("reason", "")).strip():
            raise StepError(step, f"film.{key}[{i}] 非法: {r}（须 {{a,b,reason}}，0≤a<b，reason 必填）")
        if isinstance(dur, (int, float)) and r["b"] > dur + 0.05:
            raise StepError(step, f"film.{key}[{i}] b={r['b']} 超出片长 {dur}")
        out.append({"a": float(r["a"]), "b": float(r["b"]), "reason": str(r["reason"])})
    return out


def detect_black_frames(frames, declared=()):
    """逐帧纯黑检测：一帧即报。declared 区间 [a,b) 内的黑帧为有意黑场放行。
    返回 (未声明黑帧列表, 已声明黑帧数)。"""
    bad, declared_count = [], 0
    for f in frames:
        if f["yavg"] <= BLACK_YAVG_MAX and f["ymax"] <= BLACK_YMAX_MAX:
            if any(r["a"] - 1e-6 <= f["t"] < r["b"] - 1e-6 for r in declared):
                declared_count += 1
            else:
                bad.append({"frame": f["frame"], "t": round(f["t"], 3),
                            "yavg": f["yavg"], "ymax": f["ymax"]})
    return bad, declared_count


def detect_flicker(frames, boundaries=(), allow=()):
    """整幅闪烁检测：平均亮度跳变 ≥FLICKER_MIN_JUMP 后在 ≤4 帧内反向
    跳回 ≥同量（曝光振荡/延时闪烁）。持续变化不算：切镜（boundaries
    ±1 帧内）、渐变、主体走动、雨雪等整幅均值变化小或不反向跳回，
    不误报。allow 声明区间内的事件放行。相邻事件 0.5s 内合并。"""
    ys = [f["yavg"] for f in frames]
    events = []
    for i in range(1, len(ys)):
        jump = ys[i] - ys[i - 1]
        if not (FLICKER_MIN_JUMP <= abs(jump) <= FLICKER_MAX_JUMP):
            continue
        for j in range(i + 1, min(len(ys), i + 1 + FLICKER_MAX_RETURN_FRAMES)):
            back = ys[j] - ys[j - 1]
            if back * jump < 0 and FLICKER_MIN_JUMP <= abs(back) <= FLICKER_MAX_JUMP:
                t = frames[i]["t"]
                if any(abs(t - b) <= 0.05 or abs(frames[j]["t"] - b) <= 0.05
                       for b in boundaries):
                    break
                if any(r["a"] - 1e-6 <= t < r["b"] - 1e-6 for r in allow):
                    break
                events.append({"t": round(t, 3), "frame": frames[i]["frame"],
                               "jump": round(jump, 1), "return_t": round(frames[j]["t"], 3),
                               "return_jump": round(back, 1)})
                break
    merged = []
    for e in events:
        if merged and e["t"] - merged[-1]["t"] <= 0.5:
            merged[-1]["count"] = merged[-1].get("count", 1) + 1
            merged[-1]["last_t"] = e["t"]
        else:
            merged.append(dict(e))
    return merged


def detect_luma_spikes(frames, allow=()):
    """转场亮度尖峰检测：整幅平均亮度单帧跳变 ≥LUMA_SPIKE_MIN_JUMP 后
    ≤4 帧内回到跳变前基线 ±LUMA_SPIKE_RETURN_TOL 内，即故障式强闪
    （强白闪/曝光尖峰）。正常切镜是持续变化、不回基线，不误报；
    设计白闪（不透明度 ≤0.30）跳变约 ≤65，不触发。allow 声明区间
    （film.flickerAllow）内的事件放行。相邻事件 0.5s 内合并。"""
    ys = [f["yavg"] for f in frames]
    events = []
    for i in range(1, len(ys)):
        jump = ys[i] - ys[i - 1]
        if abs(jump) < LUMA_SPIKE_MIN_JUMP:
            continue
        base = ys[i - 1]
        for j in range(i + 1, min(len(ys), i + 1 + LUMA_SPIKE_MAX_RETURN_FRAMES)):
            if abs(ys[j] - base) <= LUMA_SPIKE_RETURN_TOL:
                t = frames[i]["t"]
                if any(r["a"] - 1e-6 <= t < r["b"] - 1e-6 for r in allow):
                    break
                events.append({"t": round(t, 3), "frame": frames[i]["frame"],
                               "jump": round(jump, 1),
                               "return_t": round(frames[j]["t"], 3),
                               "base_yavg": round(base, 1),
                               "peak_yavg": round(ys[i], 1)})
                break
    merged = []
    for e in events:
        if merged and e["t"] - merged[-1]["t"] <= 0.5:
            merged[-1]["count"] = merged[-1].get("count", 1) + 1
            merged[-1]["last_t"] = e["t"]
        else:
            merged.append(dict(e))
    return merged


def cmd_flicker(proj, file=None):
    """素材闪烁预检：--file 指定单个素材；未指定扫镜头表引用的视频素材
    （mp4/mov/webm/mkv，帧序列/图片跳过并明说）。检出闪烁非零退出。"""
    film = load_film(proj)
    targets = []
    if file:
        p = Path(file).expanduser()
        targets = [p if p.is_absolute() else proj / p]
    else:
        seen = set()
        for shot in film.get("shots", []) or []:
            for _k, value, _p in collect_asset_refs(shot):
                if re.search(r"\.(mp4|mov|webm|mkv)$", value, re.I) and value not in seen:
                    seen.add(value)
                    targets.append(proj / value)
        if not targets:
            raise StepError("flicker", "镜头表未引用视频素材（帧序列/图片无整幅闪烁问题）；"
                            "预检单个素材用 cn.py flicker <project> --file <素材路径>")
    allow = declared_ranges(film, "flickerAllow", step="flicker")
    report = []
    for target in targets:
        if not target.exists():
            raise StepError("flicker", f"素材不存在: {target}")
        frames = frame_luma_series(target, step="flicker")
        events = detect_flicker(frames, allow=allow)
        report.append({"file": str(target), "frames": len(frames), "flicker": events})
        log("flicker", f"{target.name}: {len(frames)} 帧，闪烁事件 {len(events)} 处"
                       + (f" {events}" if events else ""))
    out = proj / "out"; out.mkdir(exist_ok=True)
    (out / "flicker-report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    bad = [r for r in report if r["flicker"]]
    if bad:
        raise StepError("flicker", "素材整幅闪烁检出（选材阶段拦下，换素材或声明 flickerAllow 并写理由）: "
                        + "；".join(f"{Path(r['file']).name} {len(r['flicker'])} 处" for r in bad))
    return report


def cmd_check(proj, file=None, expect_dur=None):
    film = load_film(proj)
    out = proj / "out"; out.mkdir(exist_ok=True)
    target = select_check_file(proj, film, file)
    dur = ffprobe_dur(target)
    meta_dur = expect_dur if expect_dur is not None else (film.get("meta") or {}).get("dur")
    cdir = out / "check"; cdir.mkdir(exist_ok=True)
    for stale in list(cdir.glob("sec-*.jpg")) + list(cdir.glob("cap-*.jpg")) \
            + list(cdir.glob("per-second*.jpg")) + list(cdir.glob("captions*.jpg")):
        stale.unlink()
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", target, "-vf", "fps=1",
         str(cdir / "sec-%03d.jpg")], "check")
    secs = sorted(cdir.glob("sec-*.jpg"))
    # 逐秒拼图规格：4 列 × 5 行、单格 480×270、带时间戳，每张 20 帧
    # （2 分钟片约 6 张）；可疑帧再单独放大看原图 sec-*.jpg。
    sheets = []
    for k in range(0, len(secs), 20):
        chunk = secs[k:k + 20]
        sheets.append(tile_images(
            chunk, cdir / f"per-second-{k // 20 + 1:02d}.jpg", cols=4, step="check",
            labels=[f"{k + i}s" for i in range(len(chunk))], cell_w=480))
    sheet = sheets[0] if sheets else None
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", target,
         "-vf", "fps=1,crop=iw:ih*280/1080:0:ih*800/1080", str(cdir / "cap-%03d.jpg")], "check")
    caps = sorted(cdir.glob("cap-*.jpg"))
    # 字幕裁切保持 480 宽可读，同样每 20 条一张不缩糊
    cap_sheets = []
    for k in range(0, len(caps), 20):
        chunk = caps[k:k + 20]
        cap_sheets.append(tile_images(
            chunk, cdir / f"captions-{k // 20 + 1:02d}.jpg", cols=4, step="check",
            labels=[f"{k + i}s" for i in range(len(chunk))], cell_w=480))
    cap_sheet = cap_sheets[0] if cap_sheets else None
    # 逐帧纯黑 + 整幅闪烁 + 转场亮度尖峰（同一遍 signalstats）：一帧纯黑
    # 即报，有意黑场须 film.blackFrames 声明；闪烁切镜边界不计，白闪转场
    # 不再无条件排除——强闪由亮度尖峰检测按阈值拦。
    with timing_step("check:frames"):
        frames = frame_luma_series(target, step="check")
    black, black_declared = detect_black_frames(
        frames, declared_ranges(film, "blackFrames"))
    boundaries = [float(s[k]) for s in film.get("shots", []) or []
                  for k in ("a", "b") if isinstance(s.get(k), (int, float))]
    flicker_allow = declared_ranges(film, "flickerAllow")
    flicker = detect_flicker(frames, boundaries=boundaries,
                             allow=flicker_allow)
    luma_spikes = detect_luma_spikes(frames, allow=flicker_allow)
    sil_log = ffmpeg_stderr(["-i", str(target), "-af", f"silencedetect=noise={SILENCE_NOISE_DB}dB:d={SILENCE_MIN_S}",
                             "-vn", "-f", "null", "-"])
    silences = [{"start": float(a), "end": float(b)} for a, b in
                re.findall(r"silence_start: ([\d.]+).*?silence_end: ([\d.]+)", sil_log, re.S)]
    loud = audio_measure(target)
    issues = []
    if isinstance(meta_dur, (int, float)) and abs(dur - meta_dur) > 0.5:
        issues.append(f"时长 {dur:.2f}s 与 meta.dur {meta_dur}s 不符（检错版本或渲染截断）")
    if black:
        issues.append(f"未声明纯黑帧 {len(black)} 帧（一帧即不交付）: "
                      + ", ".join(f"{b['t']}s" for b in black[:10])
                      + ("…" if len(black) > 10 else ""))
    if flicker:
        issues.append(f"整幅闪烁 {len(flicker)} 处: "
                      + ", ".join(f"{e['t']}s" for e in flicker[:10]))
    if luma_spikes:
        issues.append(f"转场亮度尖峰 {len(luma_spikes)} 处（单帧跳变≥{LUMA_SPIKE_MIN_JUMP:.0f} "
                      f"后迅速回落，强白闪/曝光尖峰）: "
                      + ", ".join(f"{e['t']}s 跳变{e['jump']:+.0f}" for e in luma_spikes[:10]))
    design_sil = (film.get("music") or {}).get("silences") or []
    def in_design(s):
        return any(isinstance(r, (list, tuple)) and len(r) == 2
                   and r[0] - 0.05 <= s["start"] and s["end"] <= r[1] + 0.05 for r in design_sil)
    long_sil = [s for s in silences if s["end"] - s["start"] > 1.2 and not in_design(s)]
    if long_sil: issues.append(f"长静默 {len(long_sil)} 处（>1.2s，非设计静默）")
    if loud["integrated_lufs"] is None:
        issues.append("测不出响度（无音轨或静默音频）")
    elif not (-15 <= loud["integrated_lufs"] <= -13):
        issues.append(f"响度 {loud['integrated_lufs']} LUFS 偏离 -14±1")
    if loud["true_peak_dbtp"] is None:
        issues.append("测不出真峰值（无音轨或静默音频）")
    elif loud["true_peak_dbtp"] > -1:
        issues.append(f"真峰值 {loud['true_peak_dbtp']} dBTP > -1")
    report = {"file": str(target), "duration": dur, "meta_dur": meta_dur,
              "checked_at": time.strftime("%Y-%m-%d %H:%M:%S"),
              "per_second_sheet": str(sheet) if sheet else None,
              "per_second_sheets": [str(x) for x in sheets],
              "caption_sheet": str(cap_sheet) if cap_sheet else None,
              "caption_sheets": [str(x) for x in cap_sheets],
              "frames_checked": len(frames),
              "black_frames": black, "black_frame_count": len(black),
              "black_declared_count": black_declared,
              "flicker": flicker, "flicker_count": len(flicker),
              "luma_spikes": luma_spikes, "luma_spike_count": len(luma_spikes),
              "silences": silences, "loudness": loud,
              "issues": issues, "ok": not issues}
    (out / "check-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    md = [f"# 自检报告 {target.name}", "",
          f"- 时长: {dur:.2f}s（meta.dur {meta_dur}s）；检查时间: {report['checked_at']}",
          f"- 逐秒帧拼图（4×5、480×270/格）: {[str(x) for x in sheets]}",
          f"- 字幕裁切拼图: {[str(x) for x in cap_sheets]}",
          f"- 逐帧纯黑（共查 {len(frames)} 帧，一帧即报）: {black or '无'}"
          f"（已声明黑场 {black_declared} 帧）",
          f"- 整幅闪烁: {flicker or '无'}",
          f"- 转场亮度尖峰（跳变≥{LUMA_SPIKE_MIN_JUMP:.0f} 后回落）: {luma_spikes or '无'}",
          f"- 静默段（<{SILENCE_NOISE_DB}dB, ≥{SILENCE_MIN_S}s）: {silences or '无'}",
          f"- 响度: {loud['integrated_lufs']} LUFS / LRA {loud['lra_lu']} LU / 真峰值 {loud['true_peak_dbtp']} dBTP（目标 -14±1 LUFS、≤-1 dBTP）",
          f"- 问题: {issues or '无（自动项通过；画面/字幕仍须人工看拼图）'}", ""]
    (out / "check-report.md").write_text("\n".join(md), encoding="utf-8")
    log("check", f"报告: {out}/check-report.md；问题: {issues or '无'}")
    if issues:
        raise StepError("check", "自检未通过（issues 非零退出，不交付）: " + "；".join(issues))
    return report



CONTACT_IMAGE_SUFFIXES = {
    ".avif", ".bmp", ".gif", ".jpeg", ".jpg", ".png", ".tif", ".tiff", ".webp",
}
CONTACT_MAX_FILES = 20
CONTACT_MAX_CELLS = 36
CONTACT_VIDEO_POSITIONS = (0.2, 0.5, 0.8)


def cmd_contact(proj, files, out=None, cols=6):
    """候选素材拼图初筛：视频每件抽 20%/50%/80% 三帧，照片抽一帧。

    单张最多 20 件、36 格；超过先预筛或拆张，不缩小每格硬塞。
    每格标候选编号、源时间（视频）与源分辨率。
    """
    if not files:
        raise StepError("contact", "没有候选文件（用法: cn.py contact <工程> <候选图/视频...> [--out 图] [--cols 6]）")
    if len(files) > CONTACT_MAX_FILES:
        raise StepError(
            "contact",
            f"候选 {len(files)} 件超过单张拼图上限 {CONTACT_MAX_FILES}：先用元数据预筛或拆成多张，避免缩得看不清")
    if not isinstance(cols, int) or not (1 <= cols <= 6):
        raise StepError("contact", "--cols 须为 1–6 的整数")

    candidates = []
    cell_count = 0
    for f in files:
        src = Path(f).expanduser()
        if not src.is_absolute():
            src = (Path.cwd() / src) if (Path.cwd() / src).exists() else proj / src
        if not src.exists():
            raise StepError("contact", f"候选不存在: {f}")
        meta = probe_media(src, "contact")
        is_image = src.suffix.lower() in CONTACT_IMAGE_SUFFIXES
        cell_count += 1 if is_image else len(CONTACT_VIDEO_POSITIONS)
        candidates.append((src, meta, is_image))
    if cell_count > CONTACT_MAX_CELLS:
        raise StepError(
            "contact",
            f"候选共 {cell_count} 格，超过单张拼图上限 {CONTACT_MAX_CELLS} 格"
            "（视频每件 3 格、照片每件 1 格）：先用元数据预筛或拆成多张，避免缩得看不清")

    dest = Path(out).expanduser() if out else proj / "out" / "contact-sheet.jpg"
    if not dest.is_absolute():
        dest = proj / dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmpdir = Path(tempfile.mkdtemp(prefix="cn-contact-"))
    imgs, labels = [], []
    try:
        for i, (src, meta, is_image) in enumerate(candidates):
            positions = (None,) if is_image else CONTACT_VIDEO_POSITIONS
            for j, position in enumerate(positions):
                frame = tmpdir / f"cand-{i:03d}-{j}.jpg"
                if is_image:
                    run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                         "-vf", "scale=960:-2", "-frames:v", "1", frame], "contact")
                    label = f"#{i + 1} {meta['width']}x{meta['height']}"
                else:
                    t = meta["duration"] * position
                    run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.3f}",
                         "-i", src, "-vf", "scale=960:-2", "-frames:v", "1", frame],
                        "contact")
                    label = (f"#{i + 1} {int(position * 100)}% t={t:.1f}s "
                             f"{meta['width']}x{meta['height']}")
                if not frame.exists() or frame.stat().st_size == 0:
                    raise StepError("contact", f"候选抽帧失败: {src.name}")
                imgs.append(frame)
                labels.append(label[:52])
        tile_images(imgs, dest, cols=cols, step="contact", labels=labels, cell_w=480)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    log("contact", f"候选拼图: {dest}（{len(files)} 件、{len(imgs)} 格，编号/源时间/源分辨率已标注）")
    return dest


# ---------------------------------------------------------------- 素材选段
SEGMENTS_NAME = "segments.json"


def probe_media(path, step):
    """ffprobe 读视频宽高与时长；读不出即硬报错，不猜。"""
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height,duration,avg_frame_rate",
         "-show_entries", "format=duration", "-of", "json", str(path)],
        capture_output=True, text=True, timeout=30)
    try:
        data = json.loads(r.stdout or "{}")
        stream = (data.get("streams") or [{}])[0]
        width, height = int(stream["width"]), int(stream["height"])
        duration = float(stream.get("duration") or data.get("format", {}).get("duration"))
    except Exception:
        raise StepError(step, f"读不出视频尺寸/时长: {path}")
    if width <= 0 or height <= 0 or not math.isfinite(duration) or duration <= 0:
        raise StepError(step, f"视频尺寸/时长非法: {path} ({width}x{height}, {duration}s)")
    return {"width": width, "height": height, "duration": duration,
            "avg_frame_rate": stream.get("avg_frame_rate")}


def resolve_input_path(proj, value, step):
    src = Path(value).expanduser()
    if not src.is_absolute():
        src = (Path.cwd() / src) if (Path.cwd() / src).exists() else proj / src
    src = src.resolve()
    if not src.exists():
        raise StepError(step, f"素材不存在: {value}")
    return src


SCAN_MAX_FRAMES_PER_SHEET = 24


def scan_plan(range_duration, frames=None, interval=None):
    """按扫描范围时长决定默认间隔；返回帧数、实际间隔与拼图张数。

    默认：≤2 分钟每 3 秒、≤5 分钟每 5 秒、≤15 分钟每 10 秒、
    更长每 15 秒。局部细扫可用 interval 覆盖；每张最多 24 帧，
    超过拆多张，不缩小每格。
    """
    if interval is None and frames is None:
        if range_duration <= 120:
            interval = 3.0
        elif range_duration <= 300:
            interval = 5.0
        elif range_duration <= 900:
            interval = 10.0
        else:
            interval = 15.0
    count = frames if frames is not None else max(4, math.ceil(range_duration / interval))
    return {
        "count": count,
        "interval": range_duration / count,
        "sheets": math.ceil(count / SCAN_MAX_FRAMES_PER_SHEET),
    }


def cmd_scan(proj, files, out_dir=None, frames=None, cols=4,
             start=0.0, end=None, interval=None):
    """入选视频时间扫描图：动态间隔抽帧并标源时间，供 AI 判断可用/禁用段。

    默认间隔随扫描范围时长变化；长视频拆成多张扫描图，每张最多
    24 帧、每格 480px 宽。--start/--end 限定局部范围，--interval
    指定细扫间隔，--frames 指定总帧数。AI 只读扫描图，不逐帧读源视频。
    """
    if not files:
        raise StepError(
            "scan",
            "没有入选视频（用法: cn.py scan <工程> <视频...> "
            "[--start 秒 --end 秒] [--interval 秒|--frames N] [--cols 4]）")
    if not isinstance(cols, int) or not (1 <= cols <= 6):
        raise StepError("scan", "--cols 须为 1–6 的整数")
    if frames is not None and interval is not None:
        raise StepError("scan", "--frames 与 --interval 只能选一个")
    if frames is not None and (not isinstance(frames, int) or not (4 <= frames <= 240)):
        raise StepError("scan", "--frames 须为 4–240 的整数")
    if interval is not None and (
            not isinstance(interval, (int, float)) or isinstance(interval, bool)
            or not math.isfinite(interval) or not (0.25 <= interval <= 60)):
        raise StepError("scan", "--interval 须为 0.25–60 秒")
    if (not isinstance(start, (int, float)) or isinstance(start, bool)
            or not math.isfinite(start) or start < 0):
        raise StepError("scan", "--start 须为不小于 0 的秒数")
    if end is not None and (
            not isinstance(end, (int, float)) or isinstance(end, bool)
            or not math.isfinite(end) or end <= start):
        raise StepError("scan", "--end 须大于 --start")

    dest_dir = Path(out_dir).expanduser() if out_dir else proj / "out" / "scans"
    if not dest_dir.is_absolute():
        dest_dir = proj / dest_dir
    dest_dir.mkdir(parents=True, exist_ok=True)
    outputs, used_stems = [], set()
    for value in files:
        src = resolve_input_path(proj, value, "scan")
        meta = probe_media(src, "scan")
        dur = meta["duration"]
        range_start = float(start)
        range_end = dur if end is None else float(end)
        if range_start >= dur:
            raise StepError("scan", f"--start {range_start:.1f}s 超出 {src.name} 时长 {dur:.1f}s")
        if range_end > dur + 0.05:
            raise StepError("scan", f"--end {range_end:.1f}s 超出 {src.name} 时长 {dur:.1f}s")
        range_end = min(range_end, dur)
        range_duration = range_end - range_start
        plan = scan_plan(range_duration, frames=frames, interval=interval)
        count = plan["count"]
        times = [range_start + (i + 0.5) * range_duration / count
                 for i in range(count)]

        stem = re.sub(r"[^A-Za-z0-9._-]+", "-", src.stem).strip("-") or "source"
        base_stem, suffix = stem, 2
        while stem in used_stems:
            stem = f"{base_stem}-{suffix}"
            suffix += 1
        used_stems.add(stem)

        with tempfile.TemporaryDirectory(prefix="cn-scan-") as td:
            imgs, labels = [], []
            for i, t in enumerate(times):
                frame = Path(td) / f"scan-{i:03d}.jpg"
                run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.3f}",
                     "-i", src, "-frames:v", "1", "-vf", "scale=960:-2",
                     "-q:v", "3", frame], "scan")
                if not frame.exists() or frame.stat().st_size == 0:
                    raise StepError("scan", f"{src.name} 在 {t:.1f}s 抽不到帧")
                imgs.append(frame)
                labels.append(f"t={t:.1f}s {meta['width']}x{meta['height']}")
            sheet_paths = []
            for sheet_index in range(plan["sheets"]):
                lo = sheet_index * SCAN_MAX_FRAMES_PER_SHEET
                hi = lo + SCAN_MAX_FRAMES_PER_SHEET
                if plan["sheets"] == 1:
                    name = f"{stem}-scan.jpg"
                else:
                    name = f"{stem}-scan-{sheet_index + 1:02d}.jpg"
                dest = dest_dir / name
                tile_images(imgs[lo:hi], dest, cols=cols, step="scan",
                            labels=labels[lo:hi], cell_w=480, label_pos="bottom")
                sheet_paths.append(dest)
        outputs.extend(sheet_paths)
        log("scan",
            f"{src.name}: 扫描 {range_start:.1f}–{range_end:.1f}s，{count} 帧"
            f"（约每 {plan['interval']:.1f}s 一帧，{plan['sheets']} 张）→ "
            + ", ".join(str(p) for p in sheet_paths))
    return outputs


def _is_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _range_pair(value, label, step):
    if (not isinstance(value, (list, tuple)) or len(value) != 2
            or not all(_is_number(v) for v in value) or value[0] < 0 or value[1] <= value[0]):
        raise StepError(step, f"{label} 须为 [起秒, 止秒] 且 0≤起<止，实际 {value!r}")
    return [float(value[0]), float(value[1])]


_PACK_LIMITS_CACHE = {}


def pack_validation_limits(proj, step="segments"):
    """校验阈值单一来源 lib/packs.mjs：按工程 meta.pack 读 validation.limits。"""
    meta = {}
    film_path = proj / "film.json"
    if film_path.exists():
        try:
            meta = json.loads(film_path.read_text(encoding="utf-8")).get("meta") or {}
        except (json.JSONDecodeError, AttributeError):
            meta = {}
    key = str(meta.get("pack") or "")
    if key not in _PACK_LIMITS_CACHE:
        script = (
            "import {resolvePack} from './lib/packs.mjs';"
            f"const meta={json.dumps(meta, ensure_ascii=False)};"
            "const r=resolvePack(meta,{});"
            "if(r.error){console.error(r.error);process.exit(1)}"
            "console.log(JSON.stringify(r.pack.validation.limits))"
        )
        r = subprocess.run(["node", "--input-type=module", "-e", script],
                           cwd=SKILL, capture_output=True, text=True, timeout=30)
        if r.returncode != 0:
            raise StepError(step, f"读校验阈值失败（lib/packs.mjs）：{r.stderr.strip()[-300:]}")
        _PACK_LIMITS_CACHE[key] = json.loads(r.stdout.strip().splitlines()[-1])
    return _PACK_LIMITS_CACHE[key]


PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}


def load_segments_manifest(proj, manifest=None, step="segments", require_nonempty=False):
    """读并全量校验 segments.json；返回规范化清单。

    每段必填 id/source/in/dur/composition（构图标识）；可选 shot/range/
    forbidden/crop/out/speed/upscaleLimit/note。source 与 out 必须是工程内相对路径，out 必须在
    frames/ 下。机器只校验清单自洽与硬上限，不替 AI 判断画面内容。
    """
    path = Path(manifest).expanduser() if manifest else proj / SEGMENTS_NAME
    if not path.is_absolute():
        path = proj / path
    if not path.exists():
        if require_nonempty:
            raise StepError(step, f"找不到选段清单 {path}（先写 segments.json 再切割）")
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as ex:
        raise StepError(step, f"{path.name} 不是合法 JSON: {ex}")
    if not isinstance(data, dict) or data.get("version") != 1:
        raise StepError(step, f"{path.name} 须为 version:1 的对象")
    fps = data.get("fps", 30)
    size = data.get("size", [1920, 1080])
    if not isinstance(fps, int) or not (1 <= fps <= 60):
        raise StepError(step, f"{path.name} fps 须为 1–60 整数，实际 {fps!r}")
    if (not isinstance(size, (list, tuple)) or len(size) != 2
            or not all(isinstance(v, int) and v > 0 and v % 2 == 0 for v in size)):
        raise StepError(step, f"{path.name} size 须为 [偶数宽, 偶数高]，实际 {size!r}")
    raw_segments = data.get("segments")
    if not isinstance(raw_segments, list):
        raise StepError(step, f"{path.name} segments 必须是数组")
    if require_nonempty and not raw_segments:
        raise StepError(step, f"{path.name} segments 为空，没有可切割的选段")

    proj_resolved = proj.resolve()
    normalized, seen_ids, seen_outs = [], set(), set()
    by_source = {}
    probe_cache = {}
    for idx, raw in enumerate(raw_segments):
        label = f"segments[{idx}]"
        if not isinstance(raw, dict):
            raise StepError(step, f"{label} 必须是对象")
        seg_id = str(raw.get("id") or "").strip()
        if not seg_id or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", seg_id):
            raise StepError(step, f"{label}.id 非法: {raw.get('id')!r}（用字母/数字/._-）")
        if seg_id in seen_ids:
            raise StepError(step, f"选段 id 重复: {seg_id}")
        seen_ids.add(seg_id)
        label = f"选段 {seg_id}"

        source_rel = str(raw.get("source") or "").strip()
        if not source_rel or Path(source_rel).is_absolute():
            raise StepError(step, f"{label}.source 必须是工程内相对路径，实际 {source_rel!r}")
        source = (proj / source_rel).resolve()
        if proj_resolved not in source.parents or not source.is_file():
            raise StepError(step, f"{label}.source 不存在或不在工程内: {source_rel}")
        if source not in probe_cache:
            probe_cache[source] = probe_media(source, step)
        meta = probe_cache[source]

        in_s, dur_s = raw.get("in"), raw.get("dur")
        speed = raw.get("speed", 1)
        if not _is_number(in_s) or in_s < 0:
            raise StepError(step, f"{label}.in 须为 ≥0 秒数，实际 {in_s!r}")
        if not _is_number(dur_s) or dur_s <= 0:
            raise StepError(step, f"{label}.dur 须为 >0 秒数，实际 {dur_s!r}")
        if not _is_number(speed) or not (0.25 <= speed <= 4):
            raise StepError(step, f"{label}.speed 须在 0.25–4，实际 {speed!r}")
        in_s, dur_s, speed = float(in_s), float(dur_s), float(speed)
        source_end = in_s + dur_s * speed
        if source_end > meta["duration"] + 0.05:
            raise StepError(
                step,
                f"{label} 超出源素材：in {in_s:.2f}s + dur {dur_s:.2f}s×speed {speed:g} "
                f"= {source_end:.2f}s > 源时长 {meta['duration']:.2f}s")

        approved = None
        if raw.get("range") is not None:
            approved = _range_pair(raw["range"], f"{label}.range", step)
            if in_s < approved[0] - 1e-6 or source_end > approved[1] + 1e-6:
                raise StepError(
                    step,
                    f"{label} 精确段 {in_s:.2f}–{source_end:.2f}s 不在批准可用段 "
                    f"{approved[0]:.2f}–{approved[1]:.2f}s 内；改切点或先更新 SEGMENTS.md/range 并说明")
        forbidden = []
        for j, item in enumerate(raw.get("forbidden") or []):
            pair = _range_pair(item, f"{label}.forbidden[{j}]", step)
            forbidden.append(pair)
            if in_s < pair[1] - 1e-6 and source_end > pair[0] + 1e-6:
                raise StepError(
                    step,
                    f"{label} 精确段 {in_s:.2f}–{source_end:.2f}s 与禁用段 "
                    f"{pair[0]:.2f}–{pair[1]:.2f}s 重叠")

        crop = raw.get("crop")
        if crop is None:
            crop = [meta["width"], meta["height"], 0, 0]
        if (not isinstance(crop, (list, tuple)) or len(crop) != 4
                or not all(isinstance(v, int) and v >= 0 for v in crop)
                or crop[0] <= 0 or crop[1] <= 0):
            raise StepError(step, f"{label}.crop 须为 [宽,高,x,y] 非负整数，实际 {crop!r}")
        crop = [int(v) for v in crop]
        if crop[2] + crop[0] > meta["width"] or crop[3] + crop[1] > meta["height"]:
            raise StepError(
                step,
                f"{label}.crop {crop} 超出源画面 {meta['width']}x{meta['height']}")
        target_aspect = size[0] / size[1]
        crop_aspect = crop[0] / crop[1]
        if abs(crop_aspect / target_aspect - 1) > 0.01:
            raise StepError(
                step,
                f"{label}.crop 宽高比 {crop_aspect:.3f} 与目标 {target_aspect:.3f} 不符；"
                "先定 16:9 裁切框，不许拉伸变形")
        is_photo = Path(source_rel).suffix.lower() in PHOTO_EXTS
        # 照片 ≤源图 1:1（第 3 步）：按源类型执行，upscaleLimit 不得放宽照片
        upscale_cap = 1.0 if is_photo else 2.5
        upscale_limit = raw.get("upscaleLimit", 1.0 if is_photo else 1.5)
        if not _is_number(upscale_limit) or not (1 <= upscale_limit <= upscale_cap):
            kind = "照片上限 1:1" if is_photo else "须在 1–2.5"
            raise StepError(step, f"{label}.upscaleLimit {kind}，实际 {upscale_limit!r}")
        upscale = max(size[0] / crop[0], size[1] / crop[1])
        if upscale > float(upscale_limit) + 1e-6:
            raise StepError(
                step,
                f"{label} 放大 {upscale:.2f}× 超过上限 {float(upscale_limit):.2f}×"
                f"（crop {crop[0]}x{crop[1]} → {size[0]}x{size[1]}）")

        out_rel = str(raw.get("out") or f"frames/{seg_id}").strip().strip("/")
        out_parts = Path(out_rel).parts
        if (Path(out_rel).is_absolute() or ".." in out_parts or len(out_parts) < 2
                or out_parts[0] != "frames"):
            raise StepError(step, f"{label}.out 必须是 frames/ 下的相对目录，实际 {out_rel!r}")
        if out_rel in seen_outs:
            raise StepError(step, f"选段 out 重复: {out_rel}")
        seen_outs.add(out_rel)

        composition = str(raw.get("composition") or "").strip()
        if not composition:
            raise StepError(
                step, f"{label}.composition 缺失：每段必填构图标识"
                      "（源段+裁切+主体角度，与 film.json params.compositionKey 同口径，"
                      "同构图全片最多 1 次靠它查重）")
        seg = {
            "id": seg_id,
            "shot": str(raw.get("shot") or seg_id),
            "source": source_rel,
            "source_path": source,
            "source_meta": meta,
            "in": in_s,
            "dur": dur_s,
            "speed": speed,
            "source_end": source_end,
            "range": approved,
            "forbidden": forbidden,
            "crop": crop,
            "out": out_rel,
            "upscale": upscale,
            "upscale_limit": float(upscale_limit),
            "composition": composition,
            "expected_frames": int(round(dur_s * fps)),
            "note": str(raw.get("note") or ""),
        }
        normalized.append(seg)
        by_source.setdefault(source_rel, []).append(seg)

    max_asset_uses = pack_validation_limits(proj, step)["maxAssetUses"]
    for source_rel, segs in by_source.items():
        if len(segs) > max_asset_uses:
            # 处数是风格参考只警告（validate 同口径）；源时间段重叠仍硬拦（见下）
            log(step, f"warning: 同一素材源 {source_rel} 使用 {len(segs)} 处，超过参考上限 "
                      f"{max_asset_uses} 处，交审时确认每次叙事功能不同")
        ordered = sorted(segs, key=lambda s: s["in"])
        for prev, cur in zip(ordered, ordered[1:]):
            if cur["in"] < prev["source_end"] - 1e-6:
                raise StepError(
                    step,
                    f"同一素材源 {source_rel} 的选段 {prev['id']} 与 {cur['id']} 时间重叠；"
                    "同源每次必须用不同时间段")
        # 同源第二次必须换源段并换裁切构图：crop 完全相同视为同构图重复
        for i, a in enumerate(segs):
            for b in segs[i + 1:]:
                if a["crop"] == b["crop"]:
                    raise StepError(
                        step,
                        f"同一素材源 {source_rel} 的选段 {a['id']} 与 {b['id']} 裁切构图相同 {a['crop']}；"
                        "同素材第二次必须换源段并换裁切构图（改 crop 并同步 composition 标识）")
    # 同构图全片最多 1 次：composition 标识重复硬拦（与 film.json compositionKey 同口径）
    seen_compositions = {}
    for seg in normalized:
        comp = seg["composition"]
        if comp in seen_compositions:
            raise StepError(
                step,
                f"构图「{comp}」在选段 {seen_compositions[comp]} 与 {seg['id']} 重复："
                "同素材同构图全片最多 1 次，第二次必须换源段并换裁切构图")
        seen_compositions[comp] = seg["id"]
    return {"path": path, "fps": fps, "size": [int(size[0]), int(size[1])],
            "segments": normalized}


def check_segments_manifest(proj, film=None):
    """validate 用：segments.json 非空时核清单、帧数与镜头时长/帧数一致。"""
    if not (proj / SEGMENTS_NAME).exists():
        return []
    try:
        manifest = load_segments_manifest(proj, step="validate")
    except StepError as ex:
        return [str(ex)]
    if not manifest or not manifest["segments"]:
        return []
    errors = []
    shots = {s.get("id"): s for s in (film or {}).get("shots", []) or []}
    for seg in manifest["segments"]:
        out_dir = proj / seg["out"]
        frames = sorted(out_dir.glob("f_*.jpg")) if out_dir.exists() else []
        if len(frames) != seg["expected_frames"]:
            errors.append(
                f"选段 {seg['id']} 帧序列 {seg['out']} 应有 {seg['expected_frames']} 帧，"
                f"实际 {len(frames)} 帧（先跑 cn.py segments）")
        if film is not None and seg["shot"]:
            shot = shots.get(seg["shot"])
            if shot is None:
                errors.append(f"选段 {seg['id']} 指向不存在的镜头 {seg['shot']}")
                continue
            a, b = shot.get("a"), shot.get("b")
            if _is_number(a) and _is_number(b) and abs((b - a) - seg["dur"]) > 0.04:
                errors.append(
                    f"选段 {seg['id']} dur {seg['dur']:.2f}s 与镜头 {seg['shot']} "
                    f"时长 {b - a:.2f}s 不一致")
            params = shot.get("params") or {}
            key = str(params.get("compositionKey") or "").strip()
            if key != seg["composition"]:
                errors.append(
                    f"选段 {seg['id']} composition「{seg['composition']}」与镜头 "
                    f"{seg['shot']} params.compositionKey「{key or '（缺失）'}」不一致"
                    "（同一构图两处标识须相同，同构图全片最多 1 次靠它查重）")
            if params.get("frames") is not None and params["frames"] != seg["expected_frames"]:
                errors.append(
                    f"选段 {seg['id']} 应有 {seg['expected_frames']} 帧，"
                    f"镜头 {seg['shot']} params.frames={params['frames']}")
    return errors


def cmd_segments(proj, manifest=None, only=None):
    """按 segments.json 切割帧序列；全清单先校验，再抽帧、验帧数后替换。"""
    data = load_segments_manifest(proj, manifest=manifest, step="segments",
                                  require_nonempty=True)
    fps, size = data["fps"], data["size"]
    selected = data["segments"]
    if only:
        wanted = set(only)
        unknown = wanted - {s["id"] for s in selected}
        if unknown:
            raise StepError("segments", f"--only 含未知选段: {sorted(unknown)}")
        selected = [s for s in selected if s["id"] in wanted]

    out_root = proj / "out"
    out_root.mkdir(parents=True, exist_ok=True)
    tmp_root = Path(tempfile.mkdtemp(prefix=".segments-", dir=out_root))
    prepared = []
    try:
        for seg in selected:
            tmp_out = tmp_root / seg["id"]
            tmp_out.mkdir(parents=True)
            crop = seg["crop"]
            filters = []
            if crop != [seg["source_meta"]["width"], seg["source_meta"]["height"], 0, 0]:
                filters.append(f"crop={crop[0]}:{crop[1]}:{crop[2]}:{crop[3]}")
            source_dur = seg["dur"] * seg["speed"]
            filters += [
                f"trim=duration={source_dur:.6f}",
                f"setpts=(PTS-STARTPTS)/{seg['speed']:.6f}",
                f"fps={fps}",
                f"scale={size[0]}:{size[1]}:flags=lanczos",
                "unsharp=5:5:0.45",
            ]
            run(["ffmpeg", "-y", "-loglevel", "error",
                 "-ss", f"{seg['in']:.3f}", "-i", seg["source_path"],
                 "-vf", ",".join(filters), "-frames:v", str(seg["expected_frames"]),
                 "-q:v", "3", tmp_out / "f_%03d.jpg"], "segments")
            frames = sorted(tmp_out.glob("f_*.jpg"))
            if len(frames) != seg["expected_frames"]:
                raise StepError(
                    "segments",
                    f"选段 {seg['id']} 应切 {seg['expected_frames']} 帧，实际 {len(frames)} 帧；"
                    "未替换旧帧序列")
            first = probe_media(frames[0], "segments")
            if (first["width"], first["height"]) != tuple(size):
                raise StepError(
                    "segments",
                    f"选段 {seg['id']} 首帧尺寸 {first['width']}x{first['height']}，"
                    f"应为 {size[0]}x{size[1]}；未替换旧帧序列")
            prepared.append((seg, tmp_out))

        backups = []
        try:
            for seg, tmp_out in prepared:
                dest = proj / seg["out"]
                dest.parent.mkdir(parents=True, exist_ok=True)
                backup = None
                if dest.exists():
                    backup = tmp_root / f"backup-{seg['id']}"
                    dest.replace(backup)
                backups.append((dest, backup))
                tmp_out.replace(dest)
        except Exception:
            for dest, backup in reversed(backups):
                if dest.exists():
                    shutil.rmtree(dest)
                if backup is not None and backup.exists():
                    backup.replace(dest)
            raise

        report = {
            "manifest": str(data["path"].relative_to(proj.resolve()))
            if data["path"].resolve().is_relative_to(proj.resolve()) else str(data["path"]),
            "manifestSha256": sha256_file(data["path"]),
            "fps": fps,
            "size": size,
            "segments": [{
                "id": s["id"], "shot": s["shot"], "source": s["source"],
                "in": s["in"], "dur": s["dur"], "speed": s["speed"],
                "sourceEnd": round(s["source_end"], 3), "crop": s["crop"],
                "out": s["out"], "frames": s["expected_frames"],
                "upscale": round(s["upscale"], 3), "note": s["note"],
            } for s, _ in prepared],
        }
        atomic_write_json(out_root / "segments-report.json", report)
    finally:
        shutil.rmtree(tmp_root, ignore_errors=True)
    for seg, _ in prepared:
        log("segments",
            f"{seg['id']}: {seg['source']} {seg['in']:.2f}–{seg['source_end']:.2f}s "
            f"→ {seg['out']}（{seg['expected_frames']} 帧，放大 {seg['upscale']:.2f}×）")
    return prepared


# ---------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser(prog="cn.py", description="caption-news 一条命令 CLI")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("new", "validate", "fonts", "voice", "storyboard",
                 "render", "cover", "srt", "check", "flicker", "contact", "scan", "segments", "editor", "editor-pack"):
        p = sub.add_parser(name)
        p.add_argument("project")
        if name in ("fonts", "voice"):
            p.add_argument("--force", action="store_true")
        if name == "voice":
            p.add_argument("--no-asr", action="store_true",
                           help="已禁用：无 ASR 词级时码不许校验/渲染（传了直接报错）")
        if name == "render":
            p.add_argument("--low", action="store_true",
                           help="低清全片 640×360（整片时长，canvas 按此尺寸实际绘制；审过再渲全清）")
        if name == "check":
            p.add_argument("--file", default=None)
            p.add_argument("--expect-dur", type=float, default=None)
        if name == "flicker":
            p.add_argument("--file", default=None, help="单个素材路径（相对工程或绝对）")
        if name == "cover":
            p.add_argument("--at", type=float, default=None)
            p.add_argument("--out", default=None)
        if name == "srt":
            p.add_argument("--out", default=None)
        if name == "contact":
            p.add_argument("files", nargs="*", help="候选图片/视频路径（视频每件 3 帧、照片 1 帧）")
            p.add_argument("--out", default=None)
            p.add_argument("--cols", type=int, default=6)
        if name == "scan":
            p.add_argument("files", nargs="*", help="入选视频路径")
            p.add_argument("--out-dir", default=None)
            p.add_argument("--start", type=float, default=0.0,
                           help="扫描范围起始秒（默认 0）")
            p.add_argument("--end", type=float, default=None,
                           help="扫描范围结束秒（默认视频结尾）")
            p.add_argument("--interval", type=float, default=None,
                           help="抽帧间隔秒（默认按范围时长动态决定；局部细扫可设 0.5–3）")
            p.add_argument("--frames", type=int, default=None,
                           help="每支总抽帧数（与 --interval 二选一；每张最多 24 帧）")
            p.add_argument("--cols", type=int, default=4)
        if name == "editor":
            p.add_argument("--port", type=int, default=8765, help="本地服务端口（默认 8765）")
        if name == "segments":
            p.add_argument("--manifest", default=None, help="选段清单（默认工程 segments.json）")
            p.add_argument("--only", nargs="*", default=None, help="只重切指定选段 id")
    args = ap.parse_args(argv)
    # 计时标准化：所有子命令自动记时落 out/timing-log.jsonl，退出码不变。
    started_wall = datetime.datetime.now().astimezone()
    started_mono = time.monotonic()
    _TIMING["t0"] = started_mono
    _TIMING["substeps"] = []
    proj_for_log = Path(args.project).expanduser()
    if not proj_for_log.is_absolute():
        proj_for_log = (Path.cwd() / proj_for_log)
    status, exit_code = "ok", 0
    try:
        if args.cmd == "new":
            cmd_new(args.project)
        else:
            proj = Path(args.project).expanduser().resolve()
            proj_for_log = proj
            if not proj.exists():
                raise StepError(args.cmd, f"工程目录不存在: {proj}")
            if args.cmd == "validate": cmd_validate(proj)
            elif args.cmd == "fonts": cmd_fonts(proj, args.force)
            elif args.cmd == "voice":
                cmd_voice(proj, args.force, asr=not args.no_asr)
            elif args.cmd == "storyboard": cmd_storyboard(proj)
            elif args.cmd == "render": cmd_render(proj, low=args.low)
            elif args.cmd == "cover": cmd_cover(proj, at=args.at, out=args.out)
            elif args.cmd == "srt": cmd_srt(proj, out=args.out)
            elif args.cmd == "check": cmd_check(proj, args.file, expect_dur=args.expect_dur)
            elif args.cmd == "flicker": cmd_flicker(proj, file=args.file)
            elif args.cmd == "contact": cmd_contact(proj, args.files, out=args.out, cols=args.cols)
            elif args.cmd == "scan":
                cmd_scan(proj, args.files, out_dir=args.out_dir,
                         frames=args.frames, cols=args.cols,
                         start=args.start, end=args.end, interval=args.interval)
            elif args.cmd == "segments":
                cmd_segments(proj, manifest=args.manifest, only=args.only)
            elif args.cmd in ("editor", "editor-pack"):
                sys.path.insert(0, str(Path(__file__).resolve().parent))
                import editor as editor_tool
                if args.cmd == "editor":
                    editor_tool.cmd_editor(proj, args.port, SKILL)
                else:
                    editor_tool.cmd_editor_pack(proj, SKILL)
    except StepError as e:
        print(f"失败 [{e.step}]: {e}", file=sys.stderr)
        status, exit_code = "failed", 1
    if proj_for_log.exists():
        write_timing_log(proj_for_log, args.cmd,
                         argv if argv is not None else sys.argv[1:],
                         started_wall, started_mono, status, exit_code)
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
