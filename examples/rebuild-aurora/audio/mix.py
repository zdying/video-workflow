#!/usr/bin/env python3
"""极光32秒混音：采样配乐版（技能 core/audio sampler 真实乐器采样）。

原 sample/mix.py 参数移植：120BPM、根音 A2/F2/G2/A2 每2秒循环、kick 偶数拍 +
hat 偏移0.25秒 + 八分电贝斯 + 十六分马林巴固定音型 + 每小节弦乐铺底；
thin 段（定格26-32秒）停 kick/hat/马林巴，只剩贝斯与铺底；钩子0秒重击；
数字滚轮 tick 0.15-0.95秒每45ms一记。无 whoosh、无铃音、无风声底。
乐器为采样音色（kick/hihat/electric_bass/marimba/cellos/violins），
与原合成音色版不同，须代应试听确认（见 README 差异清单）。
参数读 ../film.json（meta.dur / music{bpm,chords,thin,hits,foley} / voice.starts），
配音复用 audio/vo/P1.wav、P2.wav（Kokoro bm_george 1.12），旁白下 ducking 约55%。
响度由 mux 阶段定到 -14 LUFS，本脚本只做平衡。产物 out/mix.wav。
须用技能 .venv python 运行（numpy/soundfile/soxr/scipy）；cn.py render 已如此调用。
"""
import json, os, sys
from pathlib import Path

H = Path(__file__).resolve().parent          # audio/
D = H.parent                                  # 工程根
# 技能根定位：CN_SKILL 环境变量 > 工程在技能内时 ../.. > 向上找 core/audio
_cands = [os.environ.get("CN_SKILL"), str(D / ".." / "..")]
SKILL = next((Path(c).resolve() for c in _cands
              if c and (Path(c) / "core/audio/sampler.py").exists()), None)
if SKILL is None:
    for parent in D.parents:
        if (parent / "core/audio/sampler.py").exists():
            SKILL = parent; break
if SKILL is None:
    sys.exit("mix.py: 找不到技能 core/audio/sampler.py，设置 CN_SKILL=<daiying-caption-news 技能根>")
sys.path.insert(0, str(SKILL))

import numpy as np
import soundfile as sf
from core.audio import sampler as S
from core.audio.sfx import SR, add

FILM = json.loads((D / "film.json").read_text(encoding="utf-8"))
DUR = float(FILM["meta"]["dur"])
MUSIC = FILM.get("music") or {}
BPM = float(MUSIC.get("bpm", 120)); BEAT = 60.0 / BPM
BANNED = {"whoosh", "ding", "bell", "chime", "glockenspiel", "vibraphone",
          "tubular_bells"}
NOTE = {"A": 45, "F": 41, "G": 43, "C": 48, "D": 50, "E": 52}   # A2/F2/G2...
CHORDS = MUSIC.get("chords") or [[0, DUR, "A", "m"]]
THIN = MUSIC.get("thin") or []
SCALE = [57, 60, 64, 67, 69, 72, 76]   # 原音型音高（A大调五声上行，+12 演奏）
INSTRUMENTS = ["kick", "hihat", "electric_bass", "marimba", "cellos", "violins"]


def in_ranges(t, ranges):
    return any(a - 1e-6 <= t < b for a, b in ranges)


def root_at(t):
    for a, b, r, _q in CHORDS:
        if a - 1e-6 <= t < b:
            return NOTE[r]
    return NOTE["A"]


def build_score():
    """采样乐器事件表 (t, 乐器, 音高/变体, 时长, 力度, pan)，原参数。"""
    ev = []
    beat, t = 0, 0.0
    while t < DUR - 1e-6:
        bar = int(t // (BEAT * 4)) % 4
        root = root_at(t)
        thin = in_ranges(t, THIN)
        if not thin and beat % 2 == 0:
            ev.append((t, "kick", None, .3, .75, 0))
        if not thin:
            ev.append((t + BEAT / 2, "hihat",
                       "open" if beat % 8 == 7 else "closed", .15, .30, .2))
        ev.append((t, "electric_bass", root, .24, .42 if thin else .55, -.1))
        if not thin:
            ev.append((t + BEAT / 2, "electric_bass",
                       root + (7 if beat % 4 == 3 else 0), .24, .40, -.1))
            for s16 in range(4):                    # 十六分固定音型
                if (beat * 4 + s16) % 3 != 1:
                    note = SCALE[(beat * 2 + s16 + bar) % len(SCALE)] + 12
                    ev.append((t + s16 * BEAT / 4, "marimba", note, .22, .38, .15))
        if beat % 4 == 0:                           # 小节弦乐铺底
            ev.append((t, "cellos", root + 12, BEAT * 4, .45, -.15))
            ev.append((t, "violins", root + 19, BEAT * 4, .30, .15))
        beat += 1; t += BEAT
    for _name, t in (MUSIC.get("hits") or {}).items():   # 钩子重击
        ev.append((float(t), "kick", None, .4, 1.0, 0))
        ev.append((float(t), "electric_bass", root_at(float(t)), 1.2, .8, 0))
    return ev


def foley_buf():
    """拟音：数字滚轮 tick（原参数）；whoosh/铃音类直接报错。"""
    buf = np.zeros((int(DUR * SR), 2), dtype=np.float32)
    for ev in MUSIC.get("foley") or []:
        t, typ, d = float(ev["t"]), ev["type"], float(ev.get("d", 0.4))
        if typ in BANNED:
            sys.exit(f"mix.py: 拟音 {typ}@{t} 违反声音规则（不要 whoosh/铃音点缀）")
        if typ == "rattle":                         # 每45ms一tick，1800Hz
            tt = t
            while tt < t + d:
                n = int(0.03 * SR)
                x = (np.sin(2 * np.pi * 1800 * np.arange(n) / SR)
                     * np.exp(-np.arange(n) / SR / 0.012) * 0.5)
                add(buf, x.astype(np.float32), tt, gain=0.35)
                tt += 0.045
        else:
            print(f"mix.py: 警告 未知拟音类型 {typ}@{t}，跳过", file=sys.stderr)
    return buf


def voice_buf():
    starts = (FILM.get("voice") or {}).get("starts") or {}
    lines = json.loads((H / "lines.json").read_text(encoding="utf-8"))
    buf = np.zeros((int(DUR * SR), 2), dtype=np.float32)
    placed, missing = 0, []
    for line in lines:
        p = H / "vo" / f"{line['id']}.wav"
        if line["id"] not in starts or not p.exists():
            missing.append(line["id"]); continue
        d, sr = sf.read(str(p))
        if sr != SR:
            import soxr
            d = soxr.resample(d, sr, SR)
        add(buf, np.asarray(d, dtype=np.float32), float(starts[line["id"]]), gain=1.0)
        placed += 1
    if missing:
        print(f"mix.py: 警告 配音缺失 {missing}，对应段落只有配乐", file=sys.stderr)
    return buf, placed, len(lines)


def main():
    ev = build_score()
    music = S.room(S.render(ev, dur=DUR), size=.4, mix=.15)
    voice, placed, total = voice_buf()
    voice = np.tanh(voice * 1.6) * 0.75             # 原压缩参数
    active = (np.abs(voice[:, 0]) > 0.02).astype(float)
    k = int(0.15 * SR)
    mask = np.convolve(active, np.ones(k) / k, mode="same")
    duck = (1 - 0.55 * np.clip(mask * 2, 0, 1)).astype(np.float32)
    mix = voice + music * duck[:, None] * 0.55 + foley_buf()
    mix = np.tanh(mix * 1.05)                       # 总线软限幅
    (D / "out").mkdir(exist_ok=True)
    dest = D / "out" / "mix.wav"
    sf.write(str(dest), mix, SR)
    print(f"mix.py: {dest} 时长 {DUR}s 采样事件 {len(ev)} 配音 {placed}/{total} 行 "
          f"峰值 {float(np.abs(mix).max()):.3f}")
    for line in S.credits(INSTRUMENTS):
        print(f"mix.py: credits: {line}")


if __name__ == "__main__":
    main()
