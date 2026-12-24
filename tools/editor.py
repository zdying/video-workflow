#!/usr/bin/env python3
"""editor.py — 字幕新闻编辑器的本地服务与数据准备（cn.py editor 调用）。

编辑器是技能的一部分，与具体 Agent 无关：任何 Agent 或人跑
`cn.py editor <工程目录>`，浏览器打开打印的 URL 就能改字幕/主题/镜头参数，
保存写回 film.json 并在工程根生成 CHANGES.json（变更清单 + 待重做事项），
Agent 读清单照单重做受影响部分，不用口头同步。

只用 Python 标准库；代理帧与混音压缩用 ffmpeg（没有就跳过，编辑器回退原素材）。
"""
import copy
import datetime
import hashlib
import json
import mimetypes
import re
import shutil
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

COVER_DEFAULTS = {
    "ratio169": {"cropX": 0, "cropY": 0, "cropScale": 1},
    "ratio43": {"cropX": 0, "cropY": 0, "cropScale": 1},
    "ratio34": {"cropX": 0, "cropY": 0, "cropScale": 1},
}
ASSET_PARAM_KEYS = {"asset", "bgAsset", "pattern", "frames", "bgFrames",
                    "src", "image", "photo", "still", "poster"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


# ---------------------------------------------------------------- 基础读写

def load_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def atomic_write_json(path, obj):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.replace(path)


def sha256_file(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def strip_comments(obj):
    if isinstance(obj, dict):
        return {k: strip_comments(v) for k, v in obj.items() if k != "_comment"}
    if isinstance(obj, list):
        return [strip_comments(v) for v in obj]
    return obj


# ---------------------------------------------------------------- 数据准备

def default_theme(skill, meta):
    """无 theme 的工程：复制当前风格包默认整份（node 读 lib/packs.mjs，
    唯一来源；读不到直接报错，不回退模板副本）。"""
    script = (
        "import {resolvePack, defaultTheme} from './lib/packs.mjs';"
        f"const meta={json.dumps(meta or {}, ensure_ascii=False)};"
        "const r=resolvePack(meta,{});"
        "if(r.error){console.error(r.error);process.exit(1)}"
        "console.log(JSON.stringify(defaultTheme(r.pack)))"
    )
    r = subprocess.run(["node", "--input-type=module", "-e", script],
                       cwd=skill, capture_output=True, text=True, timeout=30)
    if r.returncode != 0:
        raise RuntimeError(f"读主题默认失败（lib/packs.mjs）：{r.stderr.strip()[-300:]}")
    return json.loads(r.stdout.strip().splitlines()[-1])


def caption_timing(proj, film):
    """字幕 t0/t1：优先 film.compiled.json，其次 film.json 自带，
    都没有就按 voice.starts 估（编辑器能打开，正式时码仍以 validate 编译为准）。"""
    timing = {}
    compiled = proj / "film.compiled.json"
    if compiled.exists():
        try:
            for c in load_json(compiled).get("captions", []):
                if isinstance(c.get("t0"), (int, float)):
                    timing[c.get("id")] = (c["t0"], c.get("t1"))
        except Exception:
            pass
    starts = (film.get("voice") or {}).get("starts") or {}
    caps = film.get("captions") or []
    estimated = False
    out = []
    for i, c in enumerate(caps):
        cap = copy.deepcopy(c)
        cap["zh"] = str(cap.get("zh", "")).replace("|", "")
        t0, t1 = timing.get(cap.get("id"), (cap.get("t0"), cap.get("t1")))
        if not isinstance(t0, (int, float)):
            line = (cap.get("clause") or {}).get("line")
            t0 = starts.get(line)
            estimated = True
        if not isinstance(t0, (int, float)):
            t0 = float(i * 3)
            estimated = True
        if not isinstance(t1, (int, float)) or t1 <= t0:
            nxt = caps[i + 1] if i + 1 < len(caps) else None
            nline = (nxt.get("clause") or {}).get("line") if nxt else None
            t1 = starts.get(nline) or (film.get("meta") or {}).get("dur") or t0 + 3
            if t1 <= t0:
                t1 = t0 + 3
            estimated = True
        cap["t0"], cap["t1"] = round(float(t0), 3), round(float(t1), 3)
        out.append(cap)
    return out, estimated


def frame_rel_paths(pattern, asset, count):
    rels = []
    for i in range(1, (count or 0) + 1):
        rel = pattern.replace("{asset}", asset or "")
        rel = re.sub(r"\{i:0(\d+)d\}", lambda m: str(i).zfill(int(m.group(1))), rel)
        rels.append(rel.replace("{i}", str(i)))
    return rels


def collect_image_refs(film):
    """镜头表引用的图片文件（相对工程路径）：帧序列展开 + 单图。"""
    refs = []

    def walk(node):
        if isinstance(node, dict):
            pattern = node.get("pattern")
            if isinstance(pattern, str) and "{i" in pattern:
                count = node.get("frames") or node.get("bgFrames")
                asset = node.get("asset") or node.get("bgAsset") or ""
                if isinstance(count, int) and count > 0:
                    refs.extend(frame_rel_paths(pattern, asset, count))
            for k, v in node.items():
                if k in ASSET_PARAM_KEYS and isinstance(v, str) \
                        and Path(v).suffix.lower() in IMAGE_EXTS:
                    refs.append(v)
                else:
                    walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(film.get("shots") or [])
    return sorted(set(refs))


def shot_thumb_rel(shot):
    """镜头条缩略图：该镜帧序列中点帧或单图（相对工程路径），没有则 None。"""
    found = []

    def walk(node):
        if found:
            return
        if isinstance(node, dict):
            pattern = node.get("pattern")
            count = node.get("frames") or node.get("bgFrames")
            if isinstance(pattern, str) and "{i" in pattern and isinstance(count, int) and count > 0:
                mid = max(1, count // 2)
                found.append(frame_rel_paths(pattern, node.get("asset") or node.get("bgAsset") or "", mid)[-1])
                return
            for k, v in node.items():
                if k in ASSET_PARAM_KEYS and isinstance(v, str) \
                        and Path(v).suffix.lower() in IMAGE_EXTS:
                    found.append(v)
                    return
                walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(shot)
    return found[0] if found else None


def make_proxies(proj, film):
    """480px 代理帧：同目录结构同文件名存 .editor/proxy/，已存在跳过。
    连续帧序列整组一次 ffmpeg，其余逐个。返回 (生成数, 跳过数, 失败数)。"""
    refs = [r for r in collect_image_refs(film) if (proj / r).is_file()]
    todo = [r for r in refs if not (proj / ".editor" / "proxy" / r).exists()]
    skipped = len(refs) - len(todo)
    if not todo:
        return 0, skipped, 0
    if not shutil.which("ffmpeg"):
        print("[editor] 没找到 ffmpeg，跳过代理帧（编辑器直接用原素材，加载慢些）")
        return 0, skipped, len(todo)
    made = failed = 0
    groups = {}
    singles = []
    for rel in todo:
        m = re.match(r"^(.*?)(\d+)(\.[^.]+)$", rel)
        if m:
            key = (m.group(1), len(m.group(2)), m.group(3))
            groups.setdefault(key, []).append((int(m.group(2)), rel))
        else:
            singles.append(rel)

    def scale_one(src, dest):
        dest.parent.mkdir(parents=True, exist_ok=True)
        r = subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(src),
             "-vf", "scale='min(480,iw)':-2", "-q:v", "6", str(dest)],
            capture_output=True, timeout=120)
        return r.returncode == 0 and dest.exists()

    for (prefix, width, ext), items in groups.items():
        items.sort()
        nums = [n for n, _ in items]
        contiguous = nums == list(range(nums[0], nums[0] + len(nums)))
        if len(items) >= 8 and contiguous:
            dest_pat = proj / ".editor" / "proxy" / f"{prefix}%0{width}d{ext}"
            dest_pat.parent.mkdir(parents=True, exist_ok=True)
            r = subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-start_number", str(nums[0]),
                 "-i", str(proj / f"{prefix}%0{width}d{ext}"),
                 "-frames:v", str(len(items)),
                 "-vf", "scale='min(480,iw)':-2", "-q:v", "6", str(dest_pat)],
                capture_output=True, timeout=600)
            ok = sum(1 for _, rel in items if (proj / ".editor" / "proxy" / rel).exists())
            made += ok
            failed += len(items) - ok
            if r.returncode != 0 and ok == 0:
                singles.extend(rel for _, rel in items)
                failed -= len(items)
        else:
            singles.extend(rel for _, rel in items)
    for rel in singles:
        if scale_one(proj / rel, proj / ".editor" / "proxy" / rel):
            made += 1
        else:
            failed += 1
    return made, skipped, failed


def make_mix(proj):
    """out/mix.wav → .editor/mix.mp3（96kbps）；已是最新则跳过。返回是否有音频。"""
    dest = proj / ".editor" / "mix.mp3"
    src = proj / "out" / "mix.wav"
    if dest.exists() and (not src.exists() or dest.stat().st_mtime >= src.stat().st_mtime):
        return True
    if not src.exists() or not shutil.which("ffmpeg"):
        return dest.exists()
    dest.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(src),
         "-codec:a", "libmp3lame", "-b:a", "96k", str(dest)],
        capture_output=True, timeout=300)
    return r.returncode == 0 and dest.exists()


def build_editor_data(proj, skill):
    film = load_json(proj / "film.json")
    captions, estimated = caption_timing(proj, film)
    meta = copy.deepcopy(film.get("meta") or {})
    cover_in = (meta.get("cover") or {}).get("ratios") or {}
    cover = {k: {**v, **(cover_in.get(k) or {})} for k, v in COVER_DEFAULTS.items()}
    thumbs = {}
    for shot in film.get("shots") or []:
        rel = shot_thumb_rel(shot)
        if rel:
            thumbs[shot.get("id")] = rel
    return {
        "version": 1,
        "projectName": proj.name,
        "meta": meta,
        "shots": copy.deepcopy(film.get("shots") or []),
        "captions": captions,
        "theme": copy.deepcopy(film["theme"]) if film.get("theme")
                 else default_theme(skill, meta),
        "cover": cover,
        "thumbs": thumbs,
        "hasAudio": (proj / ".editor" / "mix.mp3").exists(),
        "timingEstimated": estimated,
        "sourceHash": sha256_file(proj / "film.json"),
    }


def prepare_editor(proj, skill):
    film = load_json(proj / "film.json")
    made, skipped, failed = make_proxies(proj, film)
    if made or failed:
        print(f"[editor] 代理帧：新生成 {made}，已有跳过 {skipped}，失败 {failed}")
    make_mix(proj)
    data = build_editor_data(proj, skill)
    atomic_write_json(proj / ".editor" / "editor-data.json", data)
    if data["timingEstimated"]:
        print("[editor] 注意：没有编译时码，字幕时刻为估算；先跑 cn.py validate 再开编辑器更准")
    return data


# ---------------------------------------------------------------- diff 与待重做

THEME_LABELS = {
    "zhSize": "中文字号", "enSize": "英文字号", "chunkGap": "分句间距",
    "keywordGap": "高亮间距", "dim": "次级文字色", "rule": "规则线色",
    "margin": "边距色",
    "keywordPad": "高亮内边距", "x": "字幕左边距", "zhY": "中文字幕位置",
    "enY": "英文字幕位置", "honey": "高亮色", "ivory": "中文字色", "ink": "高亮字色",
}
COVER_LABELS = {"cropX": "裁切横向位置", "cropY": "裁切纵向位置", "cropScale": "裁切缩放"}
RATIO_LABELS = {"ratio169": "16:9", "ratio43": "4:3", "ratio34": "3:4"}


def diff_values(old, new, path=""):
    if old == new:
        return []
    if isinstance(old, list) and isinstance(new, list):
        out = []
        for i in range(max(len(old), len(new))):
            ov = old[i] if i < len(old) else None
            nv = new[i] if i < len(new) else None
            item = nv if isinstance(nv, dict) else ov
            ident = item.get("id") if path == "shots" and isinstance(item, dict) else i
            out.extend(diff_values(ov, nv, f"{path}[{ident}]"))
        return out
    if isinstance(old, dict) and isinstance(new, dict):
        out = []
        for k in sorted(set(old) | set(new)):
            out.extend(diff_values(old.get(k), new.get(k), f"{path}.{k}" if path else k))
        return out
    return [{"path": path, "oldValue": old, "newValue": new}]


def fmt_value(v):
    if isinstance(v, bool):
        return "开" if v else "关"
    if isinstance(v, (int, float)):
        return str(round(v, 3)).rstrip("0").rstrip(".") if isinstance(v, float) else str(v)
    if isinstance(v, str):
        return f"「{v[:36]}…」" if len(v) > 36 else f"「{v}」"
    return json.dumps(v, ensure_ascii=False) if v is not None else "（空）"


def describe(change):
    path, ov, nv = change["path"], change["oldValue"], change["newValue"]
    m = re.match(r"^theme\.(?:caption|colors)\.(\w+)$", path)
    if m:
        return f"{THEME_LABELS.get(m.group(1), m.group(1))} {fmt_value(ov)} → {fmt_value(nv)}"
    m = re.match(r"^captions\[(\d+)\]\.(zh|en)$", path)
    if m:
        lang = "中文" if m.group(2) == "zh" else "英文"
        return f"第 {int(m.group(1)) + 1} 条字幕{lang}改了：{fmt_value(ov)} → {fmt_value(nv)}"
    m = re.match(r"^shots\[([^\]]+)\]\.params\.(\w+)$", path)
    if m:
        title = {"plain": "首页/封面标题第一行", "highlight": "首页/封面标题高亮行",
                 "en": "首页/封面标题英文行"}
        what = title.get(m.group(2)) if m.group(1) == "S01" else None
        return f"{what or f'镜头 {m.group(1)} 的 {m.group(2)}'}：{fmt_value(ov)} → {fmt_value(nv)}"
    m = re.match(r"^cover\.(ratio169|ratio43|ratio34)\.(\w+)$", path)
    if m:
        return (f"封面 {RATIO_LABELS[m.group(1)]} "
                f"{COVER_LABELS.get(m.group(2), m.group(2))}：{fmt_value(ov)} → {fmt_value(nv)}")
    return f"{path}：{fmt_value(ov)} → {fmt_value(nv)}"


def _plain_text(s):
    return re.sub(r"[\s，。？！；、,.?!;:{}|]", "", str(s or ""))


def redo_for(change):
    """一条改动连带要重做什么（影响规则，见 docs/CONTRACT.md「编辑器」）。"""
    path = change["path"]
    m = re.match(r"^captions\[(\d+)\]\.(zh|en)$", path)
    if m:
        if _plain_text(change["oldValue"]) == _plain_text(change["newValue"]):
            return ["只重渲字幕（仅标点/高亮变化）"]
        return [f"重配音第 {int(m.group(1)) + 1} 句", "时码重编译（cn.py validate）",
                "重渲受影响段并重混音"]
    if path.startswith("theme."):
        return ["只重渲受影响段（主题参数变化）"]
    if path.startswith("cover."):
        return ["只重产封面"]
    m = re.match(r"^shots\[([^\]]+)\]\.(a|b)$", path)
    if m:
        return ["时码重编译（cn.py validate）", "配乐落点复查", "重渲受影响段"]
    m = re.match(r"^shots\[([^\]]+)\]\.(?:params\.(\w+)|(\w+))$", path)
    if m:
        key = m.group(2) or m.group(3)
        if key in ASSET_PARAM_KEYS or key in ("credit", "source"):
            return [f"镜头 {m.group(1)} 素材权利与署名登记复查", f"只重渲镜头 {m.group(1)}"]
        return [f"只重渲镜头 {m.group(1)}"]
    if path.startswith("meta."):
        return ["首页与封面重渲"]
    if path.startswith("shots"):
        return ["时码重编译（cn.py validate）", "配乐落点复查", "重渲受影响段"]
    return ["重渲受影响段"]


def build_changes(baseline, edited):
    keys = ("meta", "shots", "captions", "theme", "cover")
    old = {k: baseline.get(k) for k in keys}
    new = {k: edited.get(k) for k in keys}
    # meta.cover.ratios 与顶层 cover 是同一份配置，只在 cover 下记 diff
    for view in (old, new):
        meta = copy.deepcopy(view.get("meta") or {})
        if isinstance(meta.get("cover"), dict):
            meta["cover"] = {k: v for k, v in meta["cover"].items() if k != "ratios"}
        view["meta"] = meta
    changes = []
    for c in diff_values(old, new):
        c["description"] = describe(c)
        c["redo"] = redo_for(c)
        changes.append(c)
    todo = []
    for c in changes:
        for item in c["redo"]:
            if item not in todo:
                todo.append(item)
    return changes, todo


# ---------------------------------------------------------------- 保存写回

class SaveConflict(Exception):
    pass


def validate_candidate(skill, film):
    """保存前字幕/主题校验：调 lib/timeline.mjs validateCaptionsAndTheme，
    与正式 validate 同一份规则，不在 Python 里另写。返回错误列表。"""
    script = (
        "import {validateCaptionsAndTheme} from './lib/timeline.mjs';"
        "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{"
        "console.log(JSON.stringify(validateCaptionsAndTheme(JSON.parse(s))))});"
    )
    r = subprocess.run(["node", "--input-type=module", "-e", script],
                       cwd=skill, input=json.dumps(film, ensure_ascii=False),
                       capture_output=True, text=True, timeout=30)
    if r.returncode != 0:
        raise ValueError(f"保存校验跑不起来，未写文件：{r.stderr.strip()[-300:]}")
    return json.loads(r.stdout.strip().splitlines()[-1])


def apply_save(proj, skill, payload):
    """把编辑器保存的 project 写回 film.json，生成 CHANGES.json，刷新基线。"""
    edited = (payload or {}).get("project")
    if not isinstance(edited, dict) or not isinstance(edited.get("shots"), list) \
            or not isinstance(edited.get("captions"), list):
        raise ValueError("保存数据不对：缺 project.shots/captions")
    baseline = load_json(proj / ".editor" / "editor-data.json")
    if baseline.get("sourceHash") != sha256_file(proj / "film.json"):
        raise SaveConflict("film.json 在编辑期间被改过（可能是 Agent 正在改），"
                           "先刷新页面拿到最新版再改，避免互相覆盖")
    changes, todo = build_changes(baseline, edited)
    film = load_json(proj / "film.json")
    meta = copy.deepcopy(edited.get("meta") or film.get("meta") or {})
    cover_meta = {**((film.get("meta") or {}).get("cover") or {}),
                  **(meta.get("cover") or {}), "ratios": edited.get("cover") or {}}
    meta["cover"] = cover_meta
    film["meta"] = meta
    film["shots"] = copy.deepcopy(edited["shots"])
    orig_caps = {c.get("id"): c for c in film.get("captions") or []}
    new_caps = []
    for cap in edited["captions"]:
        orig = orig_caps.get(cap.get("id"), {})
        merged = {**copy.deepcopy(orig)}
        for k in ("zh", "en", "big", "textOnly"):
            if k in cap:
                merged[k] = cap[k]
        merged.setdefault("id", cap.get("id"))
        if "clause" not in merged:  # 无 clause 的字幕保留编辑器时码
            for k in ("t0", "t1"):
                if k in cap:
                    merged[k] = cap[k]
        merged.pop("_compiled", None)
        new_caps.append(merged)
    film["captions"] = new_caps
    if edited.get("theme"):
        film["theme"] = copy.deepcopy(edited["theme"])
    errors = validate_candidate(skill, film)
    if errors:
        raise ValueError("保存被字幕/主题校验拦下，未写文件：\n"
                         + "\n".join(errors[:8]))
    atomic_write_json(proj / "film.json", film)
    doc = {
        "savedAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "project": proj.name,
        "changes": changes,
        "todo": todo,
    }
    atomic_write_json(proj / "CHANGES.json", doc)
    atomic_write_json(proj / ".editor" / "editor-data.json",
                      build_editor_data(proj, skill))
    return doc


# ---------------------------------------------------------------- 渲染全清

def run_render(proj, skill, log_path):
    """固定命令渲全清再检测：cn.py render → 最新成片 → cn.py check。
    客户端不能传命令/路径。成功返回成片文件名，失败抛带摘要的 RuntimeError。"""
    cn = [sys.executable, str(Path(skill) / "tools" / "cn.py")]
    log_path = Path(log_path)
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("a", encoding="utf-8") as log:
        log.write(f"\n[{datetime.datetime.now().astimezone().isoformat(timespec='seconds')}] "
                  f"render {proj}\n")
        log.flush()
        r = subprocess.run([*cn, "render", str(proj)],
                           stdout=log, stderr=subprocess.STDOUT, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"渲染失败（退出码 {r.returncode}），详见 .editor/render.log")
        mp4s = sorted((Path(proj) / "out").glob("*.mp4"),
                      key=lambda p: p.stat().st_mtime)
        if not mp4s:
            raise RuntimeError("渲染完成但 out/ 里没有成片 mp4，详见 .editor/render.log")
        output = mp4s[-1]
        log.write(f"[check] {output}\n")
        log.flush()
        r = subprocess.run([*cn, "check", str(proj), "--file", str(output)],
                           stdout=log, stderr=subprocess.STDOUT, text=True)
        if r.returncode != 0:
            raise RuntimeError(f"成片 {output.name} 已生成，但检测未通过，"
                               "详见 .editor/render.log")
    return output.name


def _log_tail(log_path, lines=8):
    try:
        tail = Path(log_path).read_text(encoding="utf-8", errors="replace") \
            .strip().splitlines()[-lines:]
        return "\n".join(tail)[-800:]
    except Exception:
        return ""


# ---------------------------------------------------------------- 本地服务

def make_server(proj, skill, port, render_runner=None):
    proj, skill = Path(proj).resolve(), Path(skill).resolve()
    roots = [("/editor/", skill / "editor"), ("/lib/", skill / "lib"),
             ("/project/", proj)]
    runner = render_runner or run_render
    render_lock = threading.Lock()
    render_state = {"state": "idle", "startedAt": None, "finishedAt": None,
                    "output": None, "error": None}

    def render_snapshot():
        with render_lock:
            return dict(render_state)

    def start_render():
        with render_lock:
            if render_state["state"] == "running":
                return False
            render_state.update(
                state="running",
                startedAt=datetime.datetime.now().astimezone()
                .isoformat(timespec="seconds"),
                finishedAt=None, output=None, error=None)

        def work():
            log_path = proj / ".editor" / "render.log"
            try:
                output = runner(proj, skill, log_path)
                update = {"state": "done", "output": output, "error": None}
            except Exception as e:
                tail = _log_tail(log_path)
                update = {"state": "error", "output": None,
                          "error": f"{e}\n{tail}".strip() if tail else str(e)}
            with render_lock:
                render_state.update(
                    **update,
                    finishedAt=datetime.datetime.now().astimezone()
                    .isoformat(timespec="seconds"))

        threading.Thread(target=work, daemon=True).start()
        return True

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def _send(self, code, body, ctype="application/json; charset=utf-8"):
            if isinstance(body, (dict, list)):
                body = json.dumps(body, ensure_ascii=False).encode()
            elif isinstance(body, str):
                body = body.encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            path = unquote(urlparse(self.path).path)
            if path in ("/", "/index.html"):
                # 重定向而非直接发文件：页面里的相对路径（editor.css/js）才对得上
                self.send_response(302)
                self.send_header("Location", "/editor/")
                self.end_headers()
                return
            if path == "/editor/":
                path = "/editor/index.html"
            if path == "/api/health":
                return self._send(200, {"ok": True, "project": proj.name})
            if path == "/api/render":
                return self._send(200, render_snapshot())
            for prefix, root in roots:
                if path.startswith(prefix):
                    target = (root / path[len(prefix):]).resolve()
                    if root.resolve() not in target.parents and target != root.resolve():
                        return self._send(403, {"error": "路径越界"})
                    if not target.is_file():
                        return self._send(404, {"error": f"没有这个文件: {path}"})
                    ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
                    if target.suffix in (".js", ".mjs"):
                        ctype = "text/javascript; charset=utf-8"
                    elif target.suffix in (".html", ".css", ".json"):
                        ctype += "; charset=utf-8"
                    return self._send(200, target.read_bytes(), ctype)
            return self._send(404, {"error": f"没有这个路径: {path}"})

        def do_POST(self):
            path = unquote(urlparse(self.path).path)
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length else b""
            if path == "/api/render":
                if not start_render():
                    return self._send(409, {"error": "正在渲染，等这一轮完成",
                                            **render_snapshot()})
                return self._send(202, render_snapshot())
            if path != "/api/save":
                return self._send(404, {"error": f"没有这个路径: {path}"})
            try:
                payload = json.loads(raw or b"{}")
                doc = apply_save(proj, skill, payload)
                return self._send(200, {"ok": True, "changes": doc["changes"],
                                        "todo": doc["todo"]})
            except SaveConflict as e:
                return self._send(409, {"error": str(e)})
            except Exception as e:
                return self._send(400, {"error": str(e)})

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def cmd_editor(proj, port, skill):
    proj = Path(proj).resolve()
    if not (proj / "film.json").exists():
        raise SystemExit(f"[editor] {proj} 里没有 film.json，先确认工程目录")
    prepare_editor(proj, skill)
    server = make_server(proj, skill, port)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"[editor] 编辑器已启动: {url}")
    print(f"[editor] 工程: {proj}（保存写回 film.json，变更清单在 CHANGES.json）")
    print("[editor] Ctrl-C 停止")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[editor] 已停止")
    finally:
        server.server_close()
    return url
