#!/usr/bin/env python3
"""混音模板：配乐（和弦图事件表）+ 拟音事件 + 配音 ducking → out/mix.wav（48kHz 立体声）。
响度由 mux 阶段定到 -14 LUFS（core/render/mux.sh 两遍 loudnorm），本脚本只做平衡。

读: ../film.json（meta.dur / music{bpm,chords,thin,silences,hits,foley} / voice.starts）
    audio/lines.json + audio/vo/<id>.wav（配音；缺行时警告并留空，不假装有配音）
声音规则（代应定版）:
  - 配乐连续推进，旁白下 ducking 压低不断；
  - 转折处配乐收薄（thin 段去鼓与律动、留低音与铺底），不断乐、不留只有环境声的段落；
  - 拟音只跟图形动作（slam/rattle 数字滚轮/shutter 对焦+快门/stamp/marker/draw/tick/pop/paper/hit）；
  - 不要 whoosh、不要叮声/铃音点缀——出现即报错；
  - 静默只用设计静默（music.silences）。
配乐结构与原版 demo 一致：先写成事件表 E=[(t,乐器,音高,时长,力度)]，再渲染。
默认渲染器为纯标准库合成（无 numpy 也能跑）；技能 core/audio/sampler.py + 采样包就绪时，
把 render_events 换成采样渲染即可，事件表不用改（见 render_events docstring）。
"""
import json, math, os, random, struct, sys, wave
from array import array

H = os.path.dirname(os.path.abspath(__file__)); D = os.path.dirname(H)
SR = 48000
FILM = json.load(open(os.path.join(D, "film.json"), encoding="utf-8"))
DUR = float(FILM["meta"]["dur"]); N = int(DUR * SR)
MUSIC = FILM.get("music") or {}
BPM = float(MUSIC.get("bpm", 112)); BEAT = 60.0 / BPM
random.seed(7)

BANNED = {"whoosh", "ding", "bell", "chime", "glockenspiel", "vibraphone"}


def buf(): return [array("f", bytes(4 * N)), array("f", bytes(4 * N))]


def put(b, x, at, g=1.0, pan=0.0):
    i = int(round(at * SR))
    if i >= N: return
    if i < 0: x, i = x[-i:], 0
    x = x[:N - i]
    lg, rg = g * math.sqrt(max(0.0, 1 - pan)), g * math.sqrt(max(0.0, 1 + pan))
    L, R = b
    for j, v in enumerate(x):
        L[i + j] += v * lg; R[i + j] += v * rg


def midi_hz(m): return 440.0 * 2 ** ((m - 69) / 12)


_cache = {}
def tone(midi, dur, kind="pad", vel=1.0):
    key = (midi, round(dur, 3), kind)
    if key in _cache: return _cache[key]
    n = max(1, int(dur * SR)); f = midi_hz(midi); x = array("f", bytes(4 * n))
    for i in range(n):
        t = i / SR
        if kind == "pad":   # 柔和铺底：基频+弱泛音，慢起慢落（无金属铃音感）
            env = min(1.0, t / 0.25) * min(1.0, (dur - t) / 0.35)
            v = math.sin(2 * math.pi * f * t) + 0.35 * math.sin(4 * math.pi * f * t) + 0.12 * math.sin(6 * math.pi * f * t)
            x[i] = 0.30 * env * v
        elif kind == "bass":
            env = min(1.0, t / 0.01) * math.exp(-2.2 * t / max(dur, 0.01))
            x[i] = 0.55 * env * (math.sin(2 * math.pi * f * t) + 0.25 * math.sin(4 * math.pi * f * t))
        elif kind == "pluck":  # 木质拨弦感（马林巴方向），快衰减、无铃音尾
            env = math.exp(-9 * t)
            x[i] = 0.40 * env * (math.sin(2 * math.pi * f * t) + 0.18 * math.sin(6 * math.pi * f * t))
    _cache[key] = x
    return x


def noise(dur, lp=0.2):
    n = max(1, int(dur * SR)); x = array("f", bytes(4 * n)); y = 0.0
    for i in range(n):
        y += lp * (random.uniform(-1, 1) - y); x[i] = y
    return x


def kick(dur=0.22):
    n = int(dur * SR); x = array("f", bytes(4 * n)); ph = 0.0
    for i in range(n):
        t = i / SR; f = 55 + 90 * math.exp(-30 * t); ph += 2 * math.pi * f / SR
        x[i] = 0.9 * math.exp(-14 * t) * math.sin(ph)
    return x


def hat(dur=0.05):
    x = noise(dur, 0.9); prev = 0.0
    for i in range(len(x)):
        v = x[i] - prev; prev = x[i]; x[i] = 0.25 * v * math.exp(-60 * i / SR)
    return x


# ---------------------------------------------------------------- 配乐事件表
NOTE = {"A": 57, "F": 53, "C": 48, "G": 55, "D": 50, "E": 52, "Bb": 58, "B": 59}
CHORDS = MUSIC.get("chords") or [[0, DUR, "A", "m"]]
THIN = MUSIC.get("thin") or []
SIL = MUSIC.get("silences") or []


def in_ranges(t, ranges): return any(a - 1e-6 <= t < b for a, b in ranges)


def chord_at(t):
    for a, b, r, q in CHORDS:
        if a - 1e-6 <= t < b: return r, q
    return None


def tones(root, quality, base=60):
    pc = NOTE[root] % 12; third = 3 if quality == "m" else 4
    return sorted(base + ((p - base) % 12) for p in (pc, pc + third, pc + 7))


E = []  # (t, 乐器, midi, 时长, 力度, pan)
def n(t, inst, midi, dur, vel=1.0, pan=0.0): E.append((t, inst, midi, dur, vel, pan))


def build_score():
    # 铺底 + 低音：每和弦段一层（thin 段保留，silences 段跳过）
    for a, b, root, q in CHORDS:
        if in_ranges(a + 0.01, SIL): continue
        for m in tones(root, q):
            n(a, "pad", m, b - a, 0.8)
        t = a
        while t < b - 1e-6:
            n(t, "bass", NOTE[root] - 12, min(BEAT * 0.95, b - t), 0.9)
            t += BEAT
    # 律动：鼓 + 拨弦琶音（thin/silence 段去掉——转折收薄）
    t = 0.0; step = BEAT / 2
    while t < DUR - 1e-6:
        if not in_ranges(t, THIN) and not in_ranges(t, SIL):
            beat_i = round(t / step)
            if beat_i % 4 in (0, 4): n(t, "kick", 0, 0.22, 0.85)
            if beat_i % 2 == 1: n(t, "hat", 0, 0.05, 0.5, pan=0.25)
            ch = chord_at(t)
            if ch and beat_i % 2 == 0:
                ts = tones(ch[0], ch[1], base=72)
                n(t, "pluck", ts[(beat_i // 2) % len(ts)], BEAT * 0.9, 0.55, pan=-0.2)
        t += step
    # 重音点（hits）：低音重击，不用铃音
    for name, t in (MUSIC.get("hits") or {}).items():
        ch = chord_at(t) or ("A", "m")
        n(float(t), "bass", NOTE[ch[0]] - 12, BEAT, 1.2)
        n(float(t), "kick", 0, 0.25, 1.0)


def render_events(events, b):
    """默认合成渲染。采样版：core/audio/sampler.py 就绪后在此按乐器名映射采样包
    （drum_kit/electric_bass/marimba/cellos…），事件表 E 不变；采样包缺失时不要静默回退，
    应报错提示 setup music。本模板不预装采样包，故默认合成并在日志注明。"""
    for t, inst, midi, dur, vel, pan in events:
        if inst == "kick": put(b, kick(dur), t, vel, pan)
        elif inst == "hat": put(b, hat(dur), t, vel, pan)
        else: put(b, tone(midi, dur, inst), t, vel, pan)


# ---------------------------------------------------------------- 拟音（只跟图形动作）
def foley(b):
    for ev in MUSIC.get("foley") or []:
        t, typ, d = float(ev["t"]), ev["type"], float(ev.get("d", 0.4))
        if typ in BANNED:
            sys.exit(f"mix.py: 拟音 {typ}@{t} 违反声音规则（不要 whoosh/铃音点缀），请改设计后重跑")
        if typ in ("slam", "hit", "stamp"):
            put(b, kick(0.18), t, 0.8); put(b, noise(0.06, 0.5), t, 0.35)
        elif typ == "tick":
            put(b, noise(0.03, 0.8), t, 0.30)
        elif typ == "rattle":  # 数字滚轮：快速小 tick 串
            tt = t
            while tt < t + d:
                put(b, noise(0.025, 0.85), tt, 0.22); tt += 0.055
        elif typ == "shutter":  # 对焦确认 + 快门咔嚓（完整两段，不只加一半）
            put(b, noise(0.04, 0.7), t, 0.25)
            put(b, noise(0.05, 0.9), t + 0.12, 0.45); put(b, noise(0.04, 0.9), t + 0.19, 0.35)
        elif typ in ("marker", "draw", "paper"):
            x = noise(d, 0.25)
            for i in range(len(x)):
                x[i] *= 0.30 * math.sin(math.pi * i / max(1, len(x) - 1))
            put(b, x, t, 1.0)
        elif typ == "pop":
            n_ = int(0.09 * SR); x = array("f", bytes(4 * n_)); ph = 0.0
            for i in range(n_):
                f = 320 + 500 * (i / n_); ph += 2 * math.pi * f / SR
                x[i] = 0.35 * math.exp(-30 * i / SR) * math.sin(ph)
            put(b, x, t, 1.0)
        else:
            print(f"mix.py: 警告 未知拟音类型 {typ}@{t}，跳过", file=sys.stderr)


# ---------------------------------------------------------------- 配音 + ducking
def read_wav(path):
    with wave.open(path, "rb") as w:
        ch, sw, fr, nf = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        raw = w.readframes(nf)
    if sw == 2: vals = struct.unpack(f"<{len(raw)//2}h", raw); scale = 32768.0
    elif sw == 4: vals = struct.unpack(f"<{len(raw)//4}i", raw); scale = 2147483648.0
    elif sw == 1: vals = tuple(v - 128 for v in raw); scale = 128.0
    else: raise ValueError(f"{path}: 不支持的采样宽度 {sw}")
    mono = [sum(vals[i:i + ch]) / ch / scale for i in range(0, len(vals) - ch + 1, ch)]
    if fr != SR:  # 线性重采样到 48k
        ratio = fr / SR; out = []
        for i in range(int(len(mono) / ratio)):
            pos = i * ratio; j = int(pos); frac = pos - j
            out.append(mono[j] * (1 - frac) + mono[min(j + 1, len(mono) - 1)] * frac)
        mono = out
    return array("f", mono)


def main():
    build_score()
    music_b, voice_b = buf(), buf()
    render_events(E, music_b)
    foley(music_b)
    starts = (FILM.get("voice") or {}).get("starts") or {}
    lines_p = os.path.join(H, "lines.json")
    lines = json.load(open(lines_p, encoding="utf-8")) if os.path.exists(lines_p) else []
    placed, missing = 0, []
    for line in lines:
        p = os.path.join(H, "vo", f"{line['id']}.wav")
        if line["id"] not in starts:
            print(f"mix.py: 警告 {line['id']} 不在 film.json voice.starts，跳过", file=sys.stderr); continue
        if not os.path.exists(p):
            missing.append(line["id"]); continue
        put(voice_b, read_wav(p), float(starts[line["id"]]), 1.0)
        placed += 1
    if missing:
        print(f"mix.py: 警告 配音缺失 {missing}（先跑 cn.py voice），对应段落只有配乐", file=sys.stderr)
    # ducking：配音活动包络（平滑）把配乐压到约 -7dB，不断乐
    env = array("f", bytes(4 * N)); cur = 0.0
    attack, release = 1 - math.exp(-1 / (0.01 * SR)), 1 - math.exp(-1 / (0.25 * SR))
    for i in range(N):
        a = abs(voice_b[0][i])
        cur += (attack if a > cur else release) * (a - cur)
        env[i] = cur
    out_b = buf(); peak = 0.0
    for i in range(N):
        duck = 1.0 - 0.55 * min(1.0, env[i] * 6)
        for c in (0, 1):
            v = music_b[c][i] * 0.5 * duck + voice_b[c][i] * 0.9
            out_b[c][i] = v; peak = max(peak, abs(v))
    gain = 0.89 / peak if peak > 0.89 else 1.0
    os.makedirs(os.path.join(D, "out"), exist_ok=True)
    dest = os.path.join(D, "out", "mix.wav")
    frames = bytearray()
    for i in range(N):
        frames += struct.pack("<hh", int(max(-1, min(1, out_b[0][i] * gain)) * 32767),
                              int(max(-1, min(1, out_b[1][i] * gain)) * 32767))
    with wave.open(dest, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(bytes(frames))
    print(f"mix.py: {dest} 时长 {DUR}s 配音 {placed}/{len(lines)} 行 峰值 {peak:.3f}"
          f"{'（已限幅增益 %.2f）' % gain if gain < 1 else ''} 合成配乐（采样包未启用）")


if __name__ == "__main__":
    main()
