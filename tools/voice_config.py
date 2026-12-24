"""配音选择的默认值与停顿区间校验（单一来源）。

cn.py new 建片注入、编辑器默认显示、cn.py voice 拼接停顿都读这里；
工程 film.voice.config 是每支片自己的副本，可在编辑器配音页改。
旧工程 config 缺停顿字段时按默认补齐，保存时写全。
"""
import copy
import math

DEFAULT_VOICE_CONFIG = {
    "voice": "bm_george",
    "speed": 1.12,
    "lang": "en-gb",
    "pauseNormal": [0.45, 0.65],
    "pauseBeat": [0.75, 0.95],
}
PAUSE_FIELDS = {
    "pauseNormal": "普通句间隔",
    "pauseBeat": "段落转折间隔",
}
PAUSE_MIN_S = 0.1
PAUSE_MAX_S = 1.5


def default_voice_config():
    return copy.deepcopy(DEFAULT_VOICE_CONFIG)


def normalize_voice_config(cfg=None):
    """默认整份打底、工程已有字段覆盖；缺停顿字段的旧工程补默认。"""
    out = default_voice_config()
    if isinstance(cfg, dict):
        out.update(copy.deepcopy(cfg))
    return out


def pause_range_errors(cfg):
    """只校验停顿区间：缺字段按默认（不报错），写了则须合法。"""
    if cfg is None:
        return []
    if not isinstance(cfg, dict):
        return ["配音选择 voice.config 必须是对象"]
    errors = []
    for field, label in PAUSE_FIELDS.items():
        if field not in cfg:
            continue
        value = cfg[field]
        ok = (
            isinstance(value, (list, tuple))
            and len(value) == 2
            and all(isinstance(v, (int, float)) and not isinstance(v, bool)
                    and math.isfinite(v) for v in value)
            and PAUSE_MIN_S <= value[0] < value[1] <= PAUSE_MAX_S
        )
        if not ok:
            errors.append(
                f"{label} {field} 须为 [最小, 最大] 秒且 "
                f"{PAUSE_MIN_S}≤最小<最大≤{PAUSE_MAX_S}，实际 {value!r}")
    return errors


def pause_ranges(cfg=None):
    """返回 ((普通句 lo,hi), (转折句 lo,hi))；非法区间抛 ValueError。"""
    errors = pause_range_errors(cfg)
    if errors:
        raise ValueError("；".join(errors))
    merged = normalize_voice_config(cfg)
    return (tuple(merged["pauseNormal"]), tuple(merged["pauseBeat"]))
