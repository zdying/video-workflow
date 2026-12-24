#!/usr/bin/env python3
"""混音模板：合成配乐（original-synth，默认）+ 拟音事件 + 配音 ducking → out/mix.wav（48kHz 立体声）。
响度由 mux 阶段定到 -14 LUFS（core/render/mux.sh 两遍 loudnorm），本脚本只做平衡。

读: ../film.json（meta.dur / music{bpm,chords,thin,silences,hits,foley,renderer,instruments}
    / voice.starts）+ audio/lines.json + audio/vo/<id>.wav（缺行警告并留空，不假装有配音）
配乐默认合成（固定构成：120BPM kick/hat/八分 bass/十六分 marimba-like arp/pad
+钩子/转折重击+结尾和弦，参数固定不随片改音色）。采样配乐（sampler）为可选，
须用户确认后才在 film.json 写 renderer:"sampler" 与 samplerApproved:true。技能定位：环境变量 CN_SKILL，
或工程在技能内时相对路径 ../../，或向上查找含 core/audio/sampler.py 的目录。
声音规则（本技能规范）:
  - 120 BPM（切点半拍网格）；配乐连续推进，旁白下 ducking 压低不断；
  - 转折收薄（thin 段去鼓与律动、留低音与铺底），不断乐、不留只有环境声；
  - 拟音只跟图形动作（slam/rattle 数字滚轮/shutter 对焦+快门/stamp/marker/pop…）；
  - 不要 whoosh、不要叮声/铃音点缀（glockenspiel/vibraphone 等乐器亦禁）——出现即报错；
  - 静默只用设计静默（music.silences）：真静默硬停——配乐在静默段门控为零
    （含铺底/贝斯与混响尾巴，段界 8ms 淡入淡出防咔哒），只留配音与现场声；
    拟音在门控后叠加，静默结束的落点拟音（如 K04 的 hit）不受影响。
采样可选映射：pad→cellos、bass→electric_bass、pluck→marimba、
kick/hat→drum_kit（kick_drum_left / hi_hat_closed），重音加 contrabass。
"""
import json, math, os, random, struct, sys, wave
from array import array

H = os.path.dirname(os.path.abspath(__file__)); D = os.path.dirname(H)
SR = 48000
FILM = json.load(open(os.path.join(D, "film.json"), encoding="utf-8"))
DUR = float(FILM["meta"]["dur"]); N = int(DUR * SR)
MUSIC = FILM.get("music") or {}
BPM = float(MUSIC.get("bpm", 120)); BEAT = 60.0 / BPM
random.seed(7)

BANNED = {"whoosh", "ding", "bell", "chime", "glockenspiel", "vibraphone",
          "vibraphone_hard", "vibraphone_bowed", "tubular_bells", "hand_chimes",
          "celesta", "nepal_bells"}
if not (40 <= BPM <= 240):
    sys.exit(f"mix.py: bpm 须在 40–240（默认 120，单片可调，切点网格随之推导），收到 {BPM}")
RENDERER = MUSIC.get("renderer", "original-synth")
if RENDERER not in ("original-synth", "sampler"):
    sys.exit(f'mix.py: music.renderer={RENDERER} 非法（默认 original-synth 合成配乐）')
if RENDERER == "sampler" and MUSIC.get("samplerApproved") is not True:
    sys.exit('mix.py: 采样配乐须用户确认（film.json 写 samplerApproved:true）；默认用合成配乐')
_banned_inst = BANNED & set(MUSIC.get("instruments") or [])
if _banned_inst:
    sys.exit(f"mix.py: 乐器 {sorted(_banned_inst)} 违反声音规则（不要铃音点缀）")


def load_sampler():
    """定位技能 core/audio/sampler.py 并导入；找不到/缺依赖直接报错，不回退合成。"""
    cands = []
    if os.environ.get("CN_SKILL"):
        cands.append(os.environ["CN_SKILL"])
    cands.append(os.path.join(D, "..", ".."))  # 工程在技能 template/ 或 examples/<name>/
    cur = D
    for _ in range(5):
        cur = os.path.dirname(cur); cands.append(cur)
    for root in cands:
        audio = os.path.join(os.path.abspath(root), "core", "audio")
        if os.path.isfile(os.path.join(audio, "sampler.py")):
            sys.path.insert(0, audio)
            try:
                import sampler
            except ModuleNotFoundError as e:
                sys.exit(f"mix.py: sampler 依赖缺失（{e.name}）；先跑 sh scripts/setup.sh deps music")
            return sampler
    sys.exit("mix.py: 未找到技能 core/audio/sampler.py；设置 CN_SKILL 指向技能根目录")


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


def noise(dur, lp=0.2):
    n = max(1, int(dur * SR)); x = array("f", bytes(4 * n)); y = 0.0
    for i in range(n):
        y += lp * (random.uniform(-1, 1) - y); x[i] = y
    return x


def thump(dur=0.22):
    n = int(dur * SR); x = array("f", bytes(4 * n)); ph = 0.0
    for i in range(n):
        t = i / SR; f = 55 + 90 * math.exp(-30 * t); ph += 2 * math.pi * f / SR
        x[i] = 0.9 * math.exp(-14 * t) * math.sin(ph)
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


E = []  # (t, 乐器, midi/变体, 时长, 力度, pan)——乐器均为 sampler 采样名
def n(t, inst, pitch, dur, vel=1.0, pan=0.0): E.append((t, inst, pitch, dur, vel, pan))


def build_score():
    # 铺底（cellos）+ 电贝斯：每和弦段一层（thin 段保留，silences 段跳过）
    for a, b, root, q in CHORDS:
        if in_ranges(a + 0.01, SIL): continue
        for m in tones(root, q):
            n(a, "cellos", m, b - a, 0.55)
        t = a
        while t < b - 1e-6:
            n(t, "electric_bass", NOTE[root] - 12, min(BEAT * 0.95, b - t), 0.8)
            t += BEAT
    # 律动：鼓组 + 马林巴琶音（thin/silence 段去掉——转折收薄）
    t = 0.0; step = BEAT / 2
    while t < DUR - 1e-6:
        if not in_ranges(t, THIN) and not in_ranges(t, SIL):
            beat_i = round(t / step)
            if beat_i % 4 == 0: n(t, "drum_kit", "kick_drum_left", 0.22, 0.85)
            if beat_i % 2 == 1: n(t, "drum_kit", "hi_hat_closed", 0.05, 0.45, pan=0.25)
            ch = chord_at(t)
            if ch and beat_i % 2 == 0:
                ts = tones(ch[0], ch[1], base=72)
                n(t, "marimba", ts[(beat_i // 2) % len(ts)], BEAT * 0.9, 0.55, pan=-0.2)
        t += step
    # 重音点（hits）：低音弦乐 + 鼓重击，不用铃音
    for name, t in (MUSIC.get("hits") or {}).items():
        ch = chord_at(t) or ("A", "m")
        n(float(t), "contrabass", NOTE[ch[0]] - 12, BEAT, 0.9)
        n(float(t), "drum_kit", "kick_drum_left", 0.25, 1.0)



# ---------------------------------------------------------------- 合成配乐（默认，参数照示例构成 mix.py 固定）
ROOT_FREQ = {"A": 110.0, "F": 87.31, "G": 98.0, "C": 130.81, "D": 73.42, "E": 82.41, "Bb": 58.27, "B": 123.47}
SCALE = [220, 261.63, 329.63, 392, 440, 523.25, 659.25]

def _env(n, a=0.005, d=0.2):
    return [min(1, (i / SR) / a) * math.exp(-(i / SR) / d) for i in range(n)]

def synth_tone(freq, dur, decay=0.25, harmonics=(1, 0.4, 0.15)):
    n = int(dur * SR); e = _env(n, 0.004, decay); x = array("f", bytes(4 * n))
    for i in range(n):
        x[i] = e[i] * sum(h * math.sin(2 * math.pi * freq * k * i / SR) for k, h in enumerate(harmonics, 1))
    return x

def synth_kick():
    n = int(0.28 * SR); x = array("f", bytes(4 * n)); ph = 0.0
    for i in range(n):
        t = i / SR; f = 120 * math.exp(-t * 18) + 45; ph += 2 * math.pi * f / SR
        x[i] = math.sin(ph) * math.exp(-t * 14)
    return x

def synth_hat(open_=False):
    dur = 0.18 if open_ else 0.05; n = int(dur * SR); x = array("f", bytes(4 * n)); prev = 0.0
    for i in range(n):
        v = random.uniform(-1, 1); x[i] = (v - prev) * math.exp(-(i / SR) / (0.06 if open_ else 0.018)); prev = v
    return x

def synth_pad(root):
    n = int(2.0 * SR); x = array("f", bytes(4 * n))
    for i in range(n):
        tt = i / SR
        x[i] = (math.sin(2 * math.pi * root * 2 * tt) + 0.6 * math.sin(2 * math.pi * root * 3 * tt)) * min(1, tt / 0.4) * min(1, (2 - tt) / 0.4)
    return x

def render_synth(b):
    """120BPM 固定构成；thin 段去鼓与律动留 bass+pad；hits 钩子/转折重击、end 结尾和弦。"""
    beat = 0; t = 0.0
    while t < DUR - 1e-6:
        ch = chord_at(t) or ("A", "m"); root = ROOT_FREQ.get(ch[0], 110.0)
        bar = int(t // 2) % 4; thin = in_ranges(t, THIN) or in_ranges(t, SIL)
        if not thin and beat % 2 == 0: put(b, synth_kick(), t, 0.9)
        if not thin: put(b, synth_hat(beat % 8 == 7), t + 0.25, 0.16)
        put(b, synth_tone(root, 0.24, 0.16, (1, 0.5, 0.2)), t, 0.30 if thin else 0.42)
        if not thin:
            put(b, synth_tone(root * 1.5 if beat % 4 == 3 else root, 0.24, 0.16, (1, 0.5, 0.2)), t + 0.25, 0.30)
            for s16 in range(4):
                if (beat * 4 + s16) % 3 != 1:
                    note = SCALE[(beat * 2 + s16 + bar) % len(SCALE)] * 2
                    put(b, synth_tone(note, 0.22, 0.09, (1, 0.25)), t + s16 * 0.125, 0.10)
        if beat % 4 == 0: put(b, synth_pad(root), t, 0.10)
        beat += 1; t = round(t + BEAT, 6)
    for name, ht in (MUSIC.get("hits") or {}).items():
        ht = float(ht)
        if name == "end":
            for f, h, g in [(110, (1, 0.6, 0.3), 0.5), (164.81, (1, 0.5), 0.35), (220, (1, 0.5), 0.35)]:
                put(b, synth_tone(f, 3.5, 1.4, h), ht, g)
        elif name == "turn":
            put(b, synth_kick(), ht, 1.3); put(b, synth_tone(220, 1.4, 0.6, (1, 0.5, 0.25)), ht, 0.45)
        else:  # hook 等
            put(b, synth_kick(), ht, 1.2); put(b, synth_tone(110, 1.2, 0.5, (1, 0.6, 0.3)), ht, 0.5)
    print("mix.py: 合成配乐（120BPM kick/hat/bass/arp/pad）", file=sys.stderr)

def render_events(events, b):
    """采样渲染：sampler.render 按乐器按需 fetch 缺失采样库（只下用到的库）。
    缺库且无法下载时 sampler 抛错并给出手动 fetch 命令——不静默回退合成。"""
    S = load_sampler()
    S.seed(7)
    evs = []
    for t, inst, pitch, dur, vel, pan in events:
        e = dict(t=t, inst=inst, pitch=pitch, dur=dur, vel=vel, pan=pan)
        if inst == "cellos": e["attack"] = 0.25  # 弦乐铺底慢起
        evs.append(e)
    try:
        x = S.render(evs, DUR, master=False)  # (N,2) float32 @48k
    except RuntimeError as e:
        sys.exit(f"mix.py: 采样库未就绪：{e}")
    m = min(N, len(x))
    for c in (0, 1):
        col = x[:m, c]
        for i in range(m):
            b[c][i] += float(col[i])
    used = sorted({inst for _, inst, *_ in events})
    print(f"mix.py: 采样配乐 {used}（按需 fetch 缺失库）", file=sys.stderr)
    for line in S.credits(used):
        print(f"mix.py: 采样署名 {line}", file=sys.stderr)


# ---------------------------------------------------------------- 拟音（只跟图形动作，程序化）
def foley(b):
    for ev in MUSIC.get("foley") or []:
        t, typ, d = float(ev["t"]), ev["type"], float(ev.get("d", 0.4))
        if typ in BANNED:
            sys.exit(f"mix.py: 拟音 {typ}@{t} 违反声音规则（不要 whoosh/铃音点缀），请改设计后重跑")
        if typ in ("slam", "hit", "stamp"):
            put(b, thump(0.18), t, 0.8); put(b, noise(0.06, 0.5), t, 0.35)
        elif typ == "tick":
            put(b, noise(0.03, 0.8), t, 0.30)
        elif typ == "rattle":  # 数字滚轮：1800Hz tick、每 45ms 一下、增益 0.35
            tick = synth_tone(1800, 0.03, 0.012, (1,))
            for i in range(len(tick)): tick[i] *= 0.5
            tt = t
            while tt < t + d:
                put(b, tick, tt, 0.35); tt += 0.045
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
        elif typ == "counter":  # 数字滚轮（与 rattle 同口径：1800Hz tick 每 45ms）
            tick = synth_tone(1800, 0.03, 0.012, (1,))
            for i in range(len(tick)): tick[i] *= 0.5
            tt = t
            while tt < t + d:
                put(b, tick, tt, 0.35); tt += 0.045
        elif typ == "card":  # 卡片滑入纸声：短促摩擦噪声
            x = noise(min(d, 0.22), 0.35)
            for i in range(len(x)):
                x[i] *= 0.5 * math.sin(math.pi * i / max(1, len(x) - 1))
            put(b, x, t, 1.0)
        elif typ in ("cut", "click"):  # 切点/键击：极短咔哒
            put(b, noise(0.025, 0.9), t, 0.32)
        elif typ == "focus":  # 对焦：两段短噪声（与快门前段同族，不用铃音）
            put(b, noise(0.035, 0.6), t, 0.22); put(b, noise(0.035, 0.6), t + 0.09, 0.18)
        elif typ in ("thump", "end"):  # 闷响/结尾落点
            put(b, thump(0.22), t, 0.85); put(b, noise(0.05, 0.4), t, 0.25)
        else:
            sys.exit(f"mix.py: 未知拟音类型 {typ}@{t}（白名单外不进成片）")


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
    music_b, voice_b = buf(), buf()
    if RENDERER == "sampler":
        build_score(); render_events(E, music_b)
    else:
        render_synth(music_b)
    # 真静默硬停（K04）：配乐在 music.silences 段门控为零（8ms 淡变防咔哒），
    # 拟音随后叠加不受门控——静默结束落点的 hit 照常响
    for a, bnd in SIL:
        i0, i1 = int(float(a) * SR), min(N, int(float(bnd) * SR))
        fade = int(0.008 * SR)
        for c in (0, 1):
            for i in range(max(0, i0 - fade), min(N, i1 + fade)):
                if i < i0:
                    g = (i0 - i) / fade
                elif i >= i1:
                    g = (i - i1 + 1) / fade
                else:
                    g = 0.0
                music_b[c][i] *= min(1.0, g)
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
    # ducking：配音活动包络把配乐压到约 45%（-7dB），不断乐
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
          f"{'（已限幅增益 %.2f）' % gain if gain < 1 else ''} 合成配乐" if RENDERER != "sampler" else "采样配乐")


if __name__ == "__main__":
    main()
