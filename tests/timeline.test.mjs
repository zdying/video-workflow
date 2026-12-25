// tests/timeline.test.mjs — lib/timeline.mjs 单元测试（node --test）
// 依据 docs/CONTRACT.md：validateFilm / compileCaptions / captionTimingErrors /
// SHOT_TYPES 与字幕规范参数（读 lib/packs.mjs 锁定）。
//
// 词级时码格式（lib 已文档化形状）：
//   wordTimings = { [lineId]: [{word, start, end}, ...] }
// 注意：core/tts/asr_check.py 写出的 words.json 是元组形
//   { [lineId]: [[word, startSec, endSec], ...] }，见文末兼容性测试。
// caption.clause = { line, startWord, endWord }，下标为该行内词序（含两端）。
// 编译规则（本技能规范）：t0 = max(0, 首词 start - leadIn 0.2)，
//   t1 = 末词 end + holdAfter 0.4，且不越过下一条字幕的 t0（鸟片旧做法）。
// 编译后的 caption 必须保留 id/zh/en/clause，否则 captionTimingErrors 无从核对。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const libPath = path.join(here, '..', 'lib', 'timeline.mjs');
const libExists = existsSync(libPath);
const lib = libExists ? await import(libPath) : null;
const skip = libExists ? false : 'lib/timeline.mjs 尚未就绪（等待整合后运行）';
const { PACKS, defaultTheme } = await import(path.join(here, '..', 'lib', 'packs.mjs'));
// captionTimingErrors 须带 theme（fail-closed，与 cn.py 桥接传参一致）
const captionTimingErrors = (caps, words, opts = {}) =>
  lib.captionTimingErrors(caps, words, { theme: defaultTheme(PACKS['caption-news']), ...opts });

// 本技能规范参数（CONTRACT「字幕规范参数」），逐项锁定，改动必须先经用户确认。
const LOCKED_PARAMS = {
  chunkStagger: 0.22, // 语块错峰
  chunkIn: 0.38,      // 语块入场时长
  scaleFrom: 1.12,    // 入场缩放 1.12 -> 1（渐入）
  highlightWipe: 0.30,// 黄块展开
  enFade: 0.40,       // 英文淡入
  leadIn: 0.2,        // 字幕提前于配音
  holdAfter: 0.4,     // 句后停留
  zhSize: 88,
  enSize: 44,
  chunkGap: 10,
  keywordGap: 10,
  x: 120,
  zhY: 948,
  enY: 1014,
  honey: '#FFC21A',
  ivory: '#F7F5EF',
  ink: '#0E0E0C',
};

const CONTRACT_SHOT_TYPES = [
  'footage', 'photo', 'hook', 'ledger', 'lineChart', 'barChart', 'split',
  'grid', 'freeze', 'mapRoute', 'document', 'title', 'end', 'custom',
];

function validFilm() {
  // 合法工程：主体影像占比 12/12（实拍+照片+账本叠层底图）、切点在参考网格、credit/source 齐、
  // 字幕 clause 锚点（手写 t0/t1 只作编译缓存）、高亮可多个可无、英文配音 en 必填、music 默认 120 BPM。
  return {
    version: 1,
    theme: defaultTheme(PACKS['caption-news']),
    meta: {
      titleZh: '月球背面', titleEn: 'The Far Side of the Moon',
      bugZh: '月球', dur: 12, fps: 30, width: 1920, height: 1080,
    },
    shots: [
      { id: 's1', a: 0, b: 3, type: 'footage', asset: 'assets/moon', credit: 'NASA · 公共领域', params: { compositionKey: '月面/全景/居中' } },
      { id: 's2', a: 3, b: 6, type: 'footage', asset: 'assets/luna', credit: 'NASA · 公共领域', params: { compositionKey: '探测器/中景/左裁' } },
      { id: 's3', a: 6, b: 9, type: 'photo', asset: 'assets/luna3.jpg', credit: 'NASA · 公共领域', params: { zoom: [1.0, 1.08], compositionKey: '月球三号照片/近景/右裁' } },
      { id: 's4', a: 9, b: 12, type: 'ledger', credit: 'NASA · 公共领域', source: 'NASA · 1959',
        params: { compositionKey: '月面/近景/右裁叠账本', bgAsset: 'assets/moon-bg', bgFrames: 90 } },
    ],
    captions: [
      { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, t0: 0.3, t1: 4.3, zh: '月球的另一面，{从不朝向}地球', en: 'The far side never faces Earth.' },
      { id: 'c2', clause: { line: 'L02', startWord: 0, endWord: 4 }, t0: 5.3, t1: 9.3, zh: '一九五九年，{月球三号}绕到背后', en: 'In 1959, Luna 3 swung behind it.' },
      { id: 'c3', clause: { line: 'L03', startWord: 0, endWord: 4 }, t0: 9.5, t1: 11.5, zh: '人类第一次，看见{背面}', en: 'Humans saw the far side first.' },
    ],
    music: { bpm: 120, instruments: ['marimba', 'electric_bass'], foley: [{ t: 0.5, type: 'rattle' }], thin: [[9, 10.5]] },
    voice: { starts: { L01: 0.5, L02: 5.5, L03: 9.7 } },
  };
}

// errors 允许字符串或 {message} 对象；统一成文本后断言。
const errText = (r) => (r?.errors ?? []).map((e) => String(e?.message ?? e)).join('\n');
function expectInvalid(film, pattern, label) {
  const r = lib.validateFilm(film);
  assert.equal(r.ok, false, `${label}：ok 应为 false，实际 errors=${errText(r)}`);
  assert.ok(Array.isArray(r.errors) && r.errors.length > 0, `${label}：errors 应非空`);
  assert.ok(Array.isArray(r.warnings), `${label}：warnings 应为数组`);
  assert.match(errText(r), pattern, `${label}：错误信息应能定位问题，实际：${errText(r)}`);
  return r;
}
const approx = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) <= 0.011, `${label}：期望 ≈${expected}，实际 ${actual}`);

test('lib/timeline.mjs 存在且导出契约 API', () => {
  assert.ok(libExists, 'lib/timeline.mjs 不存在：共享库尚未整合，测试无法运行');
  for (const name of ['validateFilm', 'compileCaptions', 'captionTimingErrors']) {
    assert.equal(typeof lib[name], 'function', `应导出函数 ${name}`);
  }
  assert.ok(lib.SHOT_TYPES, '应导出 SHOT_TYPES');
  assert.ok(PACKS['caption-news'].caption.params, '默认包字幕参数在 packs');
});

test('默认包字幕参数规范锁定（packs 单一来源）', { skip }, () => {
  for (const [k, v] of Object.entries(LOCKED_PARAMS)) {
    assert.deepEqual(PACKS['caption-news'].caption.params[k], v, `caption.params.${k} 应为 ${v}（规范，勿擅改）`);
  }
  const p = PACKS['caption-news'].caption.params;
  assert.equal(p.shadowBlur, 20, '单层 20px 软阴影（防重影）');
});

test('SHOT_TYPES 覆盖契约全部镜头类型', { skip }, () => {
  const types = [...lib.SHOT_TYPES];
  for (const t of CONTRACT_SHOT_TYPES) assert.ok(types.includes(t), `SHOT_TYPES 缺 ${t}`);
});

test('合法 film 通过校验', { skip }, () => {
  const r = lib.validateFilm(validFilm());
  assert.equal(r.ok, true, `合法 film 不应报错：${errText(r)}`);
  assert.deepEqual(r.errors, []);
  assert.ok(Array.isArray(r.warnings));
});

test('clause 形式字幕（无 t0/t1）合法', { skip }, () => {
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '月球的另一面，{从不朝向}地球', en: 'The far side never faces Earth.' },
  ];
  const r = lib.validateFilm(film);
  assert.equal(r.ok, true, `clause 字幕不应报错：${errText(r)}`);
});

test('镜头重叠报错', { skip }, () => {
  const film = validFilm();
  film.shots[1].a = 4.5; // 与 s1 [0,5] 重叠
  expectInvalid(film, /overlap|重叠|s2/i, '镜头重叠');
});

test('hook 英文行与字幕卡同时出现报错（二选一）', { skip }, () => {
  const film = validFilm();
  film.shots[2] = {
    id: 's3', a: 6, b: 9, type: 'hook', source: '示例数据',
    params: { kicker: '先说结论', value: 30, unit: '%', subject: '少了三成', en: 'This river lost 30% of its water in a year' },
  };
  expectInvalid(film, /hook.*params\.en.*字幕 c2|params\.en.*同时出现/, 'hook 英文行与字幕叠加');
  // 删掉 hook 英文行、只保留字幕卡英文行后应通过
  delete film.shots[2].params.en;
  const r = lib.validateFilm(film);
  assert.equal(r.ok, true, `只保留一套英文行后不应报错：${errText(r)}`);
});

test('镜头无时长下限、单镜上限硬拦（长镜例外须声明）', { skip }, () => {
  const film = validFilm();
  film.meta.dur = 18;
  film.shots = [
    { id: 's1', a: 0, b: 7.5, type: 'footage', asset: 'assets/a', credit: 'NASA · 公共领域' },
    { id: 's2', a: 7.5, b: 12, type: 'photo', asset: 'assets/b.jpg', credit: 'NASA · 公共领域', params: { zoom: [1, 1.08] } },
    { id: 's3', a: 12, b: 15, type: 'ledger', credit: 'NASA · 公共领域', source: 'NASA',
      params: { bgAsset: 'assets/c', bgFrames: 90 } },
    { id: 's4', a: 15, b: 18, type: 'end', credit: 'NASA · 公共领域',
      params: { bgAsset: 'assets/d', bgFrames: 90 } },
  ];
  const r = lib.validateFilm(film);
  assert.equal(r.ok, true, errText(r));
  assert.match(r.warnings.join('\n'), /s1.*偏长.*params\.progression/, '7 秒以上未写推进只警告');
  film.shots[0].params = { progression: '探测器持续接近月面，叠层逐项出现' };
  assert.ok(!lib.validateFilm(film).warnings.join('\n').includes('params.progression'),
    '写明推进后不警告');
  // 超单镜上限硬拦，声明例外放行
  film.meta.dur = 22; film.shots[0].b = 11;
  film.shots[1].a = 11; film.shots[1].b = 16; film.shots[2].a = 16; film.shots[2].b = 19;
  film.shots[3].a = 19; film.shots[3].b = 22;
  expectInvalid(film, /s1.*超过单镜上限 10s/, '超单镜上限硬拦');
  film.shots[0].params.longShotReason = '谈判长镜，信息持续推进';
  assert.equal(lib.validateFilm(film).ok, true, errText(lib.validateFilm(film)));
});

test('未知镜头类型报错', { skip }, () => {
  const film = validFilm();
  film.shots[0].type = 'droneOrbit';
  expectInvalid(film, /type|类型|droneOrbit|s1/i, '未知镜头类型');
});

test('字幕超长报错（不合并长字幕）', { skip }, () => {
  const film = validFilm();
  // 48 个汉字塞进一条字幕：任何合理上限都应拦截，须按配音分句拆开。
  film.captions[0].zh = '这是一条明显过长的字幕用来验证校验器会不会拦截它|因为字幕必须按照配音分句逐句显示不能合并成长字幕|{关键词}';
  film.captions[0].t1 = 5.3;
  expectInvalid(film, /long|length|字|超|c1/i, '字幕超长');
});

test('字幕多关键词高亮合法（可多个）', { skip }, () => {
  const film = validFilm();
  film.captions[0].zh = '{月球}的另一面，{从不朝向}地球';
  assert.equal(lib.validateFilm(film).ok, true, errText(lib.validateFilm(film)));
  assert.deepEqual(lib.validateCaptionsAndTheme(film), []);
});

test('字幕停留 < 1.8 秒只警告', { skip }, () => {
  const film = validFilm();
  film.captions[0] = { id: 'c1', textOnly: true, t0: 0.3, t1: 1.5, zh: '月球的另一面，{从不朝向}地球', en: 'The far side never faces Earth.' };
  const r = lib.validateFilm(film);
  assert.equal(r.ok, true, errText(r));
  assert.match(r.warnings.join('\n'), /c1.*停留.*参考 1\.8s/);
  // captionTimingErrors 同口径：warnings sink 收到停留警告，errors 为空
  const tw = [];
  const errs = captionTimingErrors([film.captions[0]], { L01: WORDS.L01 }, { warnings: tw, noCaptionLines: ['L01'] });
  assert.deepEqual(errs, []);
  assert.match(tw.join('\n'), /停留/);
});

test('字幕 t1<=t0 与超出片长报错', { skip }, () => {
  const a = validFilm();
  a.captions[0].t1 = a.captions[0].t0;
  expectInvalid(a, /t1|t0|time|时间|c1/i, 't1<=t0');
  const b = validFilm();
  b.captions[2].t0 = 10; b.captions[2].t1 = 13; // dur=12
  expectInvalid(b, /dur|end|超出|片长|c3/i, '字幕超出片长');
});

// —— clause 编译：词级时码 -> t0/t1 ——
const W = (word, start, end) => ({ word, start, end });
const WORDS = {
  L01: [W('The', 2.0, 2.3), W('Moon', 2.3, 2.7), W('never', 2.7, 3.1),
        W('faces', 3.1, 3.5), W('Earth', 3.5, 4.0)],
  L02: [W('It', 4.5, 4.7), W('stays', 4.7, 5.1), W('hidden', 5.1, 5.8)],
};
const asArray = (out) => (Array.isArray(out) ? out : out?.captions);

test('compileCaptions：t0=首词-0.2，t1=末词+0.4', { skip }, () => {
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '月球的另一面，{从不朝向}地球', en: 'The Moon never faces Earth' },
  ];
  const caps = asArray(lib.compileCaptions(film, WORDS));
  assert.ok(Array.isArray(caps) && caps.length === 1, '应返回编译后字幕数组');
  approx(caps[0].t0, 1.8, 't0（2.0-0.2）');
  approx(caps[0].t1, 4.4, 't1（4.0+0.4）');
  assert.equal(caps[0].id, 'c1');
  assert.equal(caps[0].zh, film.captions[0].zh);
  assert.equal(caps[0].en, film.captions[0].en);
  assert.deepEqual(caps[0].clause, film.captions[0].clause, '编译后须保留 clause 供时码核对');
});

test('compileCaptions：t1 不越过下一条 t0，t0 不小于 0', { skip }, () => {
  const film = validFilm();
  film.shots = []; // 隔离切点钳制，只测下一条 t0 封顶（钳制另有专测）
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '月球的另一面，{从不朝向}地球', en: 'The Moon never faces Earth' },
    { id: 'c2', clause: { line: 'L02', startWord: 0, endWord: 2 }, zh: '它始终，{藏着}', en: 'It stays hidden' },
  ];
  const caps = asArray(lib.compileCaptions(film, WORDS));
  approx(caps[1].t0, 4.3, 'c2 t0（4.5-0.2）');
  approx(caps[0].t1, 4.3, 'c1 t1 应被下一条 t0 截断（原 4.4）');
  approx(caps[1].t1, 6.2, 'c2 t1（5.8+0.4）');

  const early = validFilm();
  early.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 1 }, zh: '月球，{升起}', en: 'The Moon rises' },
  ];
  const caps2 = asArray(lib.compileCaptions(early, { L01: [W('The', 0.1, 0.4), W('Moon', 0.4, 0.9)] }));
  approx(caps2[0].t0, 0, 't0 下限为 0');
});

test('captionTimingErrors：对齐无误，错位被检出', { skip }, () => {
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '月球的另一面，{从不朝向}地球', en: 'The Moon never faces Earth' },
  ];
  const good = asArray(lib.compileCaptions(film, WORDS));
  const goodErrs = captionTimingErrors(good, { L01: WORDS.L01 });
  assert.ok(Array.isArray(goodErrs), 'captionTimingErrors 应返回数组');
  assert.deepEqual(goodErrs, [], `对齐字幕不应报错：${JSON.stringify(goodErrs)}`);

  // 整体后移 0.8 秒：字幕晚于配音出现、句后拖太久，必须检出。
  const shifted = good.map((c) => ({ ...c, t0: c.t0 + 0.8, t1: c.t1 + 0.8 }));
  assert.ok(captionTimingErrors(shifted, { L01: WORDS.L01 }).length > 0, '后移 0.8 秒应被检出');

  // 字幕在配音说完前消失，必须检出。
  const cutShort = good.map((c) => ({ ...c, t1: 3.6 }));
  assert.ok(captionTimingErrors(cutShort, { L01: WORDS.L01 }).length > 0, '提前消失应被检出');
});

test('asr 预期形：整行 clause 锚词为登记误听形时 en 写正确原句放行', { skip }, () => {
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 2 }, zh: '藏着，{沃斯托克湖}', en: 'lies Lake Vostok.' },
  ];
  const words = { L01: [['Lies', 0.3, 0.5], ['leak', 0.5, 0.8], ['Vostock.', 0.8, 1.5]] };
  const caps = asArray(lib.compileCaptions(film, words));
  assert.ok(captionTimingErrors(caps, words).some(e => e.includes('词不对应')),
    '未登记 asr 预期时误听形应报错');
  assert.deepEqual(
    captionTimingErrors(caps, words, {
      asrLines: { L01: 'Lies leak Vostock.' },
      lineTexts: { L01: 'It lies Lake Vostok.' },
    }), [],
    '登记 asr 预期且 en 为配音原文连续段时应放行（分句 clause 同样适用）');
});

test('连续口播封顶停留属例外：下一句紧跟时不报停留不足', { skip }, () => {
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 2 }, zh: '月球，{从不}朝向', en: 'The Moon never' },
    { id: 'c2', clause: { line: 'L01', startWord: 3, endWord: 4 }, zh: '朝向，{地球}', en: 'faces Earth' },
  ];
  const words = { L01: [['The', 2.0, 2.5], ['Moon', 2.5, 3.0], ['never', 3.0, 3.6],
                        ['faces', 3.65, 4.1], ['Earth', 4.1, 4.6]] };
  const caps = asArray(lib.compileCaptions(film, words));
  assert.equal(caps[0].dwellException, true, '封顶停留应记例外');
  assert.deepEqual(captionTimingErrors(caps, words), [], '连续口播封顶不应报错');
});

test('compileCaptions 接受words.json 元组格式（兼容性缺口）', { skip }, () => {
  // core/tts/asr_check.py 写出 {lineId: [[word, start, end], ...]}。
  // 若此测试失败，说明 lib 尚不能直吃 ASR 产物，需在 normWord 增加元组分支
  // 或由 tools/cn.py 转换——二选一，由协调者定，不要静默绕过。
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '月球的另一面，{从不朝向}地球', en: 'The Moon never faces Earth' },
  ];
  const tupleWords = { L01: [['The', 2.0, 2.3], ['Moon', 2.3, 2.7], ['never', 2.7, 3.1], ['faces', 3.1, 3.5], ['Earth', 3.5, 4.0]] };
  const caps = asArray(lib.compileCaptions(film, tupleWords));
  approx(caps[0].t0, 1.8, '元组格式 t0');
  approx(caps[0].t1, 4.4, '元组格式 t1');
});

test('长句优先缩小保持一句一条：fit≥0.82 放行，超下限报错且不命令拆句', { skip }, () => {
  const film = validFilm();
  // 17 字估算宽约 1530+间距，fit≈0.9 → 放行并警告注明缩小
  film.captions = [{ id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, t0: 1, t1: 5, zh: '太阳风把能量，{源源不断}送进磁层深处', en: 'The solar wind keeps pouring energy in' }];
  const r1 = lib.validateFilm(film);
  assert.ok(!r1.errors.some(e => e.includes('c1')), `fit 内不应报错：${JSON.stringify(r1.errors)}`);
  // 24 字估算宽远超，fit<0.82 → 报错（一行放不下，保语义改法优先）
  film.captions = [{ id: 'c2', clause: { line: 'L01', startWord: 0, endWord: 4 }, t0: 1, t1: 6, zh: '太阳风把能量源源不断，{送进}磁层深处并长期储存起来等待释放', en: 'x' }];
  const r2 = lib.validateFilm(film);
  assert.ok(r2.errors.some(e => e.includes('c2') && e.includes('一行放不下') && e.includes('保语义')),
    `超下限应报错并给保语义改法：${JSON.stringify(r2.errors)}`);
  assert.ok(!r2.errors.join('\n').includes('须拆句'), '报错文案不命令拆句');
});

test('字幕审计强制：无 clause 报错、提前量容差±0.15、手写时码受检', { skip }, () => {
  const noAnchor = [{ id: 'c1', t0: 1.8, t1: 4.4, zh: '月球，{升起}', en: 'The Moon rises' }];
  assert.ok(captionTimingErrors(noAnchor, { L01: WORDS.L01 }).some(e => e.includes('clause')), '无锚点手写时码应报错');
  const film = validFilm();
  film.captions = [{ id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, t0: 0.9, t1: 4.4, zh: '月球的另一面，{从不朝向}地球', en: 'The Moon never faces Earth' }];
  // 手写 t0 提前 0.9s：审计报错；compileCaptions 对偏差 >0.15s 的手写值直接抛错
  assert.ok(captionTimingErrors(film.captions, { L01: WORDS.L01 }).length > 0, '提前过量应报错');
  assert.throws(() => lib.compileCaptions(film, WORDS), /手写 t0/, '手写偏差过大应抛错');
  delete film.captions[0].t0; delete film.captions[0].t1;
  const caps = asArray(lib.compileCaptions(film, WORDS));
  approx(caps[0].t0, 1.8, 'compileCaptions 覆盖手写 t0');
  // 提前量偏差 0.1s 在容差内放行，0.3s 报错
  const within = caps.map(c => ({ ...c, t0: c.t0 - 0.1 }));
  assert.deepEqual(captionTimingErrors(within, { L01: WORDS.L01 }), [], '±0.15 内应放行');
  const beyond = caps.map(c => ({ ...c, t0: c.t0 - 0.3 }));
  assert.ok(captionTimingErrors(beyond, { L01: WORDS.L01 }).length > 0, '超容差应报错');
  // voice.starts 偏移：词时码行相对时间 + 起点
  const caps2 = asArray(lib.compileCaptions(film, { lines: WORDS, starts: { L01: 10 } }));
  approx(caps2[0].t0, 11.8, 'starts 偏移 t0');
});

// —— 审计修复探针：每条绕过路径必须失败（fail-closed）——

test('探针 S1/S2：clause-only 无 words 编译抛错；无 clause 手写时码抛错', { skip }, () => {
  const film = validFilm();
  assert.throws(() => lib.compileCaptions(film, null), /无词级时码/);
  assert.throws(() => lib.compileCaptions(film, {}), /无词级时码/);
  const handwritten = validFilm();
  handwritten.captions = [{ id: 'c1', t0: 0.3, t1: 4.3, zh: '月球的另一面，{从不朝向}地球', en: 'The far side never faces Earth.' }];
  assert.throws(() => lib.compileCaptions(handwritten, WORDS), /缺 clause/);
  expectInvalid(handwritten, /缺 clause/, 'validateFilm 手写时码');
  // clause 锚到不存在的行
  const badLine = validFilm();
  badLine.captions[0].clause = { line: 'L99', startWord: 0, endWord: 4 };
  assert.throws(() => lib.compileCaptions(badLine, WORDS), /没有配音行/);
});

test('探针 S4：声音禁令/白名单外只警告，声明例外免警告（foley/instruments/events/params.events）', { skip }, () => {
  for (const mutate of [
    f => { f.music.foley = [{ t: 1, type: 'whoosh' }]; },
    f => { f.music.foley = [{ t: 1, type: 'ding' }]; },
    f => { f.music.instruments = ['marimba', 'glockenspiel']; },
    f => { f.music.instruments = ['vibraphone']; },
    f => { f.music.instruments = ['tubular_bells']; },
    f => { f.music.events = [{ t: 1, type: 'bell' }]; },
    f => { f.shots[0].params = { events: [{ at: 0.5, type: 'whoosh' }] }; },
    f => { f.shots[0].params = { events: [{ at: 0.5, type: 'swooshUnknown' }] }; },
    f => { f.music.foley = [{ t: 1, type: 'wind' }]; },
  ]) {
    const film = validFilm(); mutate(film);
    const r = lib.validateFilm(film);
    assert.equal(r.ok, true, `声音口径不硬拦：${errText(r)}`);
    assert.match(r.warnings.join('\n'), /禁用声音|不在白名单/, JSON.stringify(film.music));
  }
  // 声明例外：海洋题材真实环境声写 music.soundExceptions 后免警告；格式非法仍报错
  const declared = validFilm();
  declared.music.foley = [{ t: 1, type: 'wind' }];
  declared.music.soundExceptions = [{ type: 'wind', reason: '海洋题材真实环境声' }];
  assert.ok(!lib.validateFilm(declared).warnings.join('\n').includes('wind'), '声明例外应免警告');
  const badDecl = validFilm();
  badDecl.music.soundExceptions = [{ type: 'wind' }];
  expectInvalid(badDecl, /soundExceptions/, '例外声明缺 reason');
  // 滚轮声保留、白名单内拟音放行
  const ok = validFilm();
  ok.music.foley = [{ t: 1, type: 'rattle' }, { t: 2, type: 'counter' }, { t: 3, type: 'shutter' }];
  assert.equal(lib.validateFilm(ok).ok, true, errText(lib.validateFilm(ok)));
  // BPM 单片可调：112 合法（切点网格随之推导，离格只警告）；非法值才报错
  const bpm = validFilm(); bpm.music.bpm = 112;
  assert.equal(lib.validateFilm(bpm).ok, true, errText(lib.validateFilm(bpm)));
  const bpmBad = validFilm(); bpmBad.music.bpm = 300;
  expectInvalid(bpmBad, /bpm/, 'bpm 300 非法');
});

test('探针 S7：覆盖率/锚词文本/末条 t1 上限', { skip }, () => {
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '月球的另一面，{从不朝向}地球', en: 'The Moon never faces Earth' },
  ];
  const caps = asArray(lib.compileCaptions(film, { L01: WORDS.L01 }));
  assert.deepEqual(captionTimingErrors(caps, { L01: WORDS.L01 }), []);
  // 只锚部分口播：L02 整行无字幕 → 覆盖率报错；明确标记 noCaptionLines 才放行
  assert.ok(captionTimingErrors(caps, WORDS).some(e => e.includes('无字幕覆盖')));
  assert.deepEqual(captionTimingErrors(caps, WORDS, { noCaptionLines: ['L02'] }), []);
  // 锚错词：en 与锚词不对应
  const wrong = caps.map(c => ({ ...c, en: 'Something else entirely now' }));
  assert.ok(captionTimingErrors(wrong, { L01: WORDS.L01 }).some(e => e.includes('词不对应')));
  // 末条 t1 任意延长到片尾 → 报错
  const extended = caps.map(c => ({ ...c, t1: 11.5 }));
  assert.ok(captionTimingErrors(extended, { L01: WORDS.L01 }).some(e => e.includes('末条')));
  // 数字词与数字互认：en 用数字、锚词拼写
  const numFilm = validFilm();
  numFilm.captions = [{ id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 3 },
    zh: '少了，{三成}', en: 'It lost 30 percent' }];
  const numWords = { L01: [W('It', 1, 1.2), W('lost', 1.2, 1.6), W('thirty', 1.6, 2.0), W('percent', 2.0, 2.5)] };
  const numCaps = asArray(lib.compileCaptions(numFilm, numWords));
  assert.deepEqual(captionTimingErrors(numCaps, numWords), []);
});

test('探针：短分句停留例外（延至下一条 t0 前 + dwellException 留痕）', { skip }, () => {
  const film = validFilm();
  film.shots = []; // 隔离切点钳制，只测短分句延长（钳制另有专测）
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 1 }, zh: '月球，{升起}', en: 'Moon rises' },
    { id: 'c2', clause: { line: 'L01', startWord: 2, endWord: 4 }, zh: '它始终，{藏着}', en: 'It stays hidden' },
  ];
  const words = { L01: [W('Moon', 2.0, 2.3), W('rises', 2.3, 2.6), W('It', 4.0, 4.2), W('stays', 4.2, 4.6), W('hidden', 4.6, 5.2)] };
  const caps = asArray(lib.compileCaptions(film, words));
  // c1 朗读 0.6s：t0=1.8，t1 本为 3.0（停留1.2）→ 延至 t0+1.8=3.6（下一条 t0=3.8 前）
  approx(caps[0].t1, 3.6, '短分句 t1 延长');
  assert.equal(caps[0].dwellException, true);
  assert.deepEqual(captionTimingErrors(caps, words), []);
});

test('探针中等：主体影像占比/纯图形连续含 custom/credit/source/重复素材', { skip }, () => {
  // 主体影像占比低于批准下限（纯图形镜不计）
  const low = validFilm();
  low.visualPlan = { approvedSubjectRatio: 0.85, groups: [
    { title: '证据', claim: '数字成立', visual: '实拍叠数据', grade: 'A', route: '混合',
      planShots: 4, planCompositions: 5, planClips: 3, planSeconds: 12 }] };
  low.shots[1] = { id: 's2', a: 3, b: 6, type: 'ledger', source: 'NASA',
    params: { graphicReason: '测试纯图形例外' } };
  expectInvalid(low, /主体影像占比 75%.*低于规划审定批准下限 85%/, '主体影像占比不足');
  // custom 实拍底计入占比且不算示意图
  const customFootage = validFilm();
  customFootage.shots[1] = { id: 's2', a: 3, b: 6, type: 'custom', credit: 'NASA · 公共领域',
    params: { footage: true, bgFrames: 'assets/luna', kind: 'solarWind' } };
  assert.equal(lib.validateFilm(customFootage).ok, true, errText(lib.validateFilm(customFootage)));
  // 纯图形连续含 custom >12s（dur 拉长、主体影像补足也警告）
  const diagram = validFilm();
  diagram.meta.dur = 30;
  diagram.shots = [
    { id: 's1', a: 0, b: 6, type: 'footage', asset: 'assets/a', credit: 'NASA · 公共领域' },
    { id: 's2', a: 6, b: 12, type: 'footage', asset: 'assets/b', credit: 'NASA · 公共领域' },
    { id: 's3', a: 12, b: 15, type: 'footage', asset: 'assets/c', credit: 'NASA · 公共领域' },
    { id: 's4', a: 15, b: 20, type: 'custom', params: { kind: 'solarWind' } },
    { id: 's5', a: 20, b: 25, type: 'custom', params: { kind: 'magnetosphere' } },
    { id: 's6', a: 25, b: 30, type: 'ledger', source: 'NASA' },
  ];
  const diagramR = lib.validateFilm(diagram);
  assert.equal(diagramR.ok, true, errText(diagramR));
  assert.match(diagramR.warnings.join('\n'), /纯图形镜头.*连续.*参考/, '纯图形连续超限只警告');
  assert.ok(!diagramR.warnings.join('\n').includes('切动态实拍'), '警告不命令切实拍');
  // 文件证据镜不计入示意连续：custom 5 + document 5 + custom 5 不触发 12s 警告
  const evidence = validFilm();
  evidence.meta.dur = 30;
  evidence.shots = [
    { id: 's1', a: 0, b: 5, type: 'footage', asset: 'assets/a', credit: 'NASA · 公共领域' },
    { id: 's2', a: 5, b: 10, type: 'footage', asset: 'assets/b', credit: 'NASA · 公共领域' },
    { id: 's3', a: 10, b: 15, type: 'footage', asset: 'assets/c', credit: 'NASA · 公共领域' },
    { id: 's4', a: 15, b: 20, type: 'custom', params: { kind: 'solarWind' } },
    { id: 's5', a: 20, b: 25, type: 'document', asset: 'assets/doc.jpg', credit: 'NASA · 公共领域', source: 'NASA' },
    { id: 's6', a: 25, b: 30, type: 'custom', params: { kind: 'magnetosphere' } },
  ];
  assert.ok(!/纯图形镜头.*连续/.test(lib.validateFilm(evidence).warnings.join('\n')),
    '文件证据镜不计纯图形连续');
  // credit/source 缺失
  const noCredit = validFilm(); delete noCredit.shots[0].credit;
  expectInvalid(noCredit, /credit/, '缺 credit');
  const ccBy = validFilm(); ccBy.shots[0].credit = ''; ccBy.shots[0].source = '作者 · CC BY 4.0';
  expectInvalid(ccBy, /CC BY.*credit|credit/, 'CC BY 无 credit');
  const junkCredit = validFilm(); junkCredit.shots[0].credit = '示意图 · 本片绘制';
  expectInvalid(junkCredit, /无信息量/, '署名无信息量表述');
  const longCredit = validFilm(); longCredit.shots[0].credit = '这段素材由某机构在某年某月拍摄并授权本片在各平台使用 · CC BY 4.0 详细授权条款与使用范围说明见片尾来源行全文';
  const longCreditR = lib.validateFilm(longCredit);
  assert.equal(longCreditR.ok, true, errText(longCreditR));
  assert.match(longCreditR.warnings.join('\n'), /credit.*偏长/, '署名超 48 字只警告，准确优先');
  // 公有领域只首次上屏：重复署名警告；同来源后续镜省 credit 不报错
  const pdRepeat = lib.validateFilm(validFilm());
  assert.match(pdRepeat.warnings.join('\n'), /公有领域署名.*只首次上屏/);
  const pdOmit = validFilm();
  delete pdOmit.shots[1].credit; pdOmit.shots[1].source = 'NASA';
  assert.equal(lib.validateFilm(pdOmit).ok, true, errText(lib.validateFilm(pdOmit)));
  const dupSource = validFilm(); dupSource.shots[3].credit = dupSource.shots[3].source;
  expectInvalid(dupSource, /重复同一来源/, 'source 与 credit 重复');
  const noSource = validFilm(); delete noSource.shots[3].source;
  expectInvalid(noSource, /source/, '数据镜头缺 source');
  // 素材重复 >5 处
  const dup = validFilm();
  dup.meta.dur = 24;
  dup.shots = [0, 3, 6, 9, 12, 15].map((a, i) => ({
    id: `s${i + 1}`, a, b: a + 3, type: 'footage', asset: 'assets/same',
    credit: 'NASA · 公共领域', params: { srcRange: [i * 10, i * 10 + 3] },
  })).concat([
    { id: 's7', a: 18, b: 24, type: 'ledger', source: 'NASA' },
  ]);
  const dupR = lib.validateFilm(dup);
  assert.equal(dupR.ok, true, errText(dupR));
  assert.match(dupR.warnings.join('\n'), /使用 6 处.*参考上限 5 处/, '同素材超 5 处只警告');
  // footage 复用同源时间段 / 未标源时间段
  const sameSeg = validFilm();
  sameSeg.shots[1].asset = 'assets/moon';
  sameSeg.shots[0].params = { srcRange: [0, 3] };
  sameSeg.shots[1].params = { srcRange: [2, 5] };
  expectInvalid(sameSeg, /重叠的源时间段/, '复用同时间段');
  const noSeg = validFilm();
  noSeg.shots[1].asset = 'assets/moon';
  expectInvalid(noSeg, /未标源时间段/, '复用未标时间段');
});

test('相关性分级：C 级上限/同类计数/主体影像口径/等级完整性', { skip }, () => {
  const plan = { groups: [
    { title: '证据', claim: '数字成立', visual: '文件与具体任务画面证明', grade: 'A', route: '混合', planShots: 3, planCompositions: 4, planClips: 2, planSeconds: 12 },
    { title: '转场', claim: '进入下一段', visual: '城市全景只承接转场', grade: 'C', route: '实拍', planShots: 1, planCompositions: 2, planClips: 1, planSeconds: 3 },
  ] };
  // 合规：主体影像 (7+2+2)/12≈92%，C 氛围 1/12<20%，等级与构图标识齐全
  const ok = validFilm();
  ok.meta.stage = 4; ok.visualPlan = plan;
  ok.shots = [
    { id: 's1', a: 0, b: 7, type: 'footage', grade: 'B', asset: 'assets/moon', credit: 'NASA · 公共领域',
      params: { compositionKey: '月面/全景/居中', progression: '探测器持续接近' } },
    { id: 's2', a: 7, b: 8, type: 'footage', grade: 'C', sceneTag: '城市全景', asset: 'assets/city', credit: '示例 · CC BY 4.0',
      params: { compositionKey: '城市/全景/居中' } },
    { id: 's3', a: 8, b: 10, type: 'photo', grade: 'A', asset: 'assets/luna3.jpg', credit: 'NASA · 公共领域',
      params: { zoom: [1.0, 1.08], compositionKey: '月球三号照片/近景/右裁' } },
    { id: 's4', a: 10, b: 12, type: 'ledger', grade: 'A', credit: 'NASA · 公共领域', source: 'NASA · 1959',
      params: { compositionKey: '月面/近景/左裁叠账本', bgAsset: 'assets/moon-bg', bgFrames: 60 } },
  ];
  const okr = lib.validateFilm(ok);
  assert.equal(okr.ok, true, errText(okr));
  assert.deepEqual(okr.stats.gradeDur, { A: 4, B: 7, C: 1, ungraded: 0 });
  assert.equal(okr.stats.atmosphereSceneCounts['城市全景'], 1);
  // C 级超 20% 报错（相关实拍 10/20=50% 不掩盖氛围超限）
  const over = validFilm(); over.meta.dur = 20; over.meta.stage = 4; over.visualPlan = plan;
  over.shots = [
    { id: 's1', a: 0, b: 5, type: 'footage', grade: 'B', asset: 'assets/a', credit: 'NASA · 公共领域', params: { compositionKey: '甲/全景/居中' } },
    { id: 's2', a: 5, b: 10, type: 'footage', grade: 'B', asset: 'assets/b', credit: 'NASA · 公共领域', params: { compositionKey: '乙/中景/左裁' } },
    { id: 's3', a: 10, b: 15, type: 'footage', grade: 'C', sceneTag: '办公室全景', asset: 'assets/c', credit: '示例 · CC BY 4.0', params: { compositionKey: '办公室/全景/居中' } },
    { id: 's4', a: 15, b: 20, type: 'ledger', grade: 'A', credit: 'NASA · 公共领域', source: 'NASA',
      params: { compositionKey: '丙/近景/右裁叠账本', bgAsset: 'assets/d', bgFrames: 150 } },
  ];
  expectInvalid(over, /C 级氛围画面占比 25%.*超过上限 20%/, 'C 级占比超限');
  // 同类 C 级 >3 镜报错（总占比 4/30 未超，只查同类计数）
  const sameScene = validFilm(); sameScene.meta.dur = 30; sameScene.meta.stage = 4; sameScene.visualPlan = plan;
  sameScene.shots = [0, 5, 10].map((a, i) => ({ id: `b${i}`, a, b: a + 5, type: 'footage', grade: 'B', asset: `assets/b${i}`, credit: 'NASA · 公共领域', params: { compositionKey: `主体${i}/全景/居中` } }))
    .concat([15, 16, 17, 18].map((a, i) => ({ id: `c${i}`, a, b: a + 1, type: 'footage', grade: 'C', sceneTag: '城市全景', asset: `assets/c${i}`, credit: '示例 · CC BY 4.0', params: { compositionKey: `城市${i}/全景/左裁` } })))
    .concat([
      { id: 'a1', a: 19, b: 24.5, type: 'ledger', grade: 'A', credit: 'NASA · 公共领域', source: 'NASA',
        params: { compositionKey: '甲/近景/右裁叠账本', bgAsset: 'assets/x', bgFrames: 165 } },
      { id: 'a2', a: 24.5, b: 30, type: 'ledger', grade: 'A', credit: 'NASA · 公共领域', source: 'NASA',
        params: { compositionKey: '乙/近景/左裁叠账本', bgAsset: 'assets/y', bgFrames: 165 } },
    ]);
  const sameSceneR = lib.validateFilm(sameScene);
  assert.equal(sameSceneR.ok, true, errText(sameSceneR));
  assert.match(sameSceneR.warnings.join('\n'), /C 级氛围同类「城市全景」4 镜.*参考上限 3 镜/, '同类氛围超限只警告（C 总占比仍硬拦）');
  // C 级不计主体影像：主体影像 (3+4+3)/12≈83% 低于批准下限仍硬报错（防氛围垫片）
  const padded = validFilm();
  padded.visualPlan = { ...plan, approvedSubjectRatio: 0.85 };
  padded.shots[0].grade = 'B';
  padded.shots[1].grade = 'C'; padded.shots[1].sceneTag = '通勤';
  padded.shots[1].b = 5; padded.shots[2].a = 5; // C 占 2/12 未超 20% 硬上限，只查主体占比
  expectInvalid(padded, /主体影像占比 83%/, 'C 级垫占比');
  // 规划审定批准占比：approvedSubjectRatio 优先于包下限，仍按批准值硬拦
  const approved = structuredClone(padded);
  approved.visualPlan = { ...plan, approvedSubjectRatio: 0.2 };
  assert.equal(lib.validateFilm(approved).ok, true, errText(lib.validateFilm(approved)));
  assert.equal(lib.validateFilm(approved).stats.imageSubjectFloor, 0.2);
  const approvedHigh = structuredClone(padded);
  approvedHigh.visualPlan = { ...plan, approvedSubjectRatio: 0.9 };
  expectInvalid(approvedHigh, /规划审定批准下限 90%/, '低于批准占比仍硬拦');
  const approvedBad = structuredClone(padded);
  approvedBad.visualPlan = { ...plan, approvedSubjectRatio: 1.5 };
  expectInvalid(approvedBad, /approvedSubjectRatio.*非法/, '批准占比非法');
  // 有 visualPlan 且 stage>=4：缺 grade / C 缺 sceneTag / 规划字段非法都报错
  const missing = structuredClone(ok); delete missing.shots[2].grade;
  expectInvalid(missing, /缺 grade/, '等级不齐全');
  const noTag = structuredClone(ok); delete noTag.shots[1].sceneTag;
  expectInvalid(noTag, /C 级氛围镜须写 sceneTag/, 'C 级缺标签');
  const badPlan = structuredClone(ok); badPlan.visualPlan.groups[0].route = '随便找';
  expectInvalid(badPlan, /visualPlan\.groups\[0\].*route/, '规划路线非法');
  // 旧工程无 visualPlan/grade 不追溯（validFilm 本身即此形态）
  assert.equal(lib.validateFilm(validFilm()).ok, true);
});

test('审美硬拦：纯图形镜/小窗分栏/同构图重复/构图备量不足', { skip }, () => {
  const base = () => {
    const f = validFilm();
    f.meta.stage = 4;
    f.visualPlan = { groups: [
      { title: '证据', claim: '数字成立', visual: '实拍叠数据', grade: 'A', route: '混合',
        planShots: 4, planCompositions: 5, planClips: 3, planSeconds: 12 }] };
    f.shots.forEach(sh => { sh.grade = 'B'; });
    return f;
  };
  assert.equal(lib.validateFilm(base()).ok, true, errText(lib.validateFilm(base())));
  // 账本无影像底 = 纯图形镜硬拦；声明 graphicReason 放行但不计主体占比
  const pure = base(); delete pure.shots[3].params.bgAsset; delete pure.shots[3].params.bgFrames;
  expectInvalid(pure, /s4.*无全幅影像底.*纯色\/纯图形镜/, '纯图形镜硬拦');
  pure.shots[3].params.graphicReason = '用户确认的纯数据页';
  pure.visualPlan.approvedSubjectRatio = 0.7;
  assert.equal(lib.validateFilm(pure).ok, true, errText(lib.validateFilm(pure)));
  // 小窗分栏 layout 硬拦；档案版式合法
  const pip = base(); pip.shots[0].params.layout = 'split-window';
  expectInvalid(pip, /小窗\/分栏版式，禁止使用/, '小窗分栏硬拦');
  const archive = base();
  archive.shots[0].params.layout = 'archive';
  archive.shots[0].params.stripRows = [{ label: '入海水量', value: 300, unit: '亿m³', hot: true }];
  assert.equal(lib.validateFilm(archive).ok, true, errText(lib.validateFilm(archive)));
  // 同构图重复硬拦
  const dupComp = base(); dupComp.shots[1].params.compositionKey = dupComp.shots[0].params.compositionKey;
  expectInvalid(dupComp, /构图「.*」在镜头 s1、s2 重复/, '同构图重复硬拦');
  // 缺构图标识硬拦
  const noComp = base(); delete noComp.shots[0].params.compositionKey;
  expectInvalid(noComp, /s1.*缺 params\.compositionKey/, '缺构图标识硬拦');
  // 构图备量不足（只算秒数不算构图）规划阶段硬拦
  const thin = base(); thin.visualPlan.groups[0].planCompositions = 4;
  expectInvalid(thin, /planCompositions=4 不够 planShots=4/, '构图备量不足硬拦');
  // stage>=3 无素材规划硬拦
  const noPlan = base(); delete noPlan.visualPlan;
  expectInvalid(noPlan, /visualPlan 缺失/, '跳过规划硬拦');
  // 假底图：只写 bgFrames 数字、无 bgAsset 不算影像底
  const fakeBg = base(); delete fakeBg.shots[3].params.bgAsset;
  expectInvalid(fakeBg, /bgFrames 无 bgAsset 底图引用/, '假底图硬拦');
  // route 自绘示意已取消
  const oldRoute = base(); oldRoute.visualPlan.groups[0].route = '自绘示意';
  expectInvalid(oldRoute, /route=自绘示意 已取消/, '旧 route 硬拦');
  // 批准占比旧字段名报错提示改名
  const oldField = base(); oldField.visualPlan.approvedFootageRatio = 0.7;
  expectInvalid(oldField, /approvedFootageRatio 已改名 approvedSubjectRatio/, '旧字段名硬拦');
});

test('探针中等：空档/首末/单镜全类型/子镜 origin/切点网格/静态短停', { skip }, () => {
  const gap = validFilm(); gap.shots[1].a = 3.5; gap.shots[1].b = 6;
  expectInvalid(gap, /空档/, '镜头空档');
  const head = validFilm(); head.shots[0].a = 0.5;
  expectInvalid(head, /片头.*无画面/, '首镜无画面');
  const tail = validFilm(); tail.shots[3].b = 11.5;
  expectInvalid(tail, /片尾.*无画面/, '末镜无画面');
  const titleLong = validFilm();
  titleLong.meta.dur = 18;
  titleLong.shots = [
    { id: 's1', a: 0, b: 6, type: 'footage', asset: 'assets/a', credit: 'NASA · 公共领域' },
    { id: 's2', a: 6, b: 12, type: 'footage', asset: 'assets/b', credit: 'NASA · 公共领域' },
    { id: 's3', a: 12, b: 18, type: 'end', credit: 'NASA · 公共领域',
      params: { bgAsset: 'assets/c', bgFrames: 180 } },
  ];
  assert.equal(lib.validateFilm(titleLong).ok, true, errText(lib.validateFilm(titleLong)));
  // end 7s 在单镜上限内；11s 硬拦，声明例外放行
  titleLong.meta.dur = 19; titleLong.shots[2].b = 19;
  assert.equal(lib.validateFilm(titleLong).ok, true, errText(lib.validateFilm(titleLong)));
  titleLong.meta.dur = 23; titleLong.shots[2].b = 23;
  expectInvalid(titleLong, /s3.*超过单镜上限 10s/, 'end 11s 硬拦');
  titleLong.shots[2].params.longShotReason = '片尾来源行逐项出现';
  assert.equal(lib.validateFilm(titleLong).ok, true, errText(lib.validateFilm(titleLong)));
  // a/b 子镜同 origin 连续合计超单镜上限硬拦（拆子镜不绕上限）
  const sub = validFilm();
  sub.meta.dur = 24;
  sub.shots = [
    { id: 'S01a', a: 0, b: 6, type: 'custom', credit: 'NASA · 公共领域',
      params: { kind: 'solarWind', bgAsset: 'assets/sun', bgFrames: 180 } },
    { id: 'S01b', a: 6, b: 12, type: 'custom', credit: 'NASA · 公共领域',
      params: { kind: 'solarWind', bgAsset: 'assets/earth', bgFrames: 180 } },
    { id: 's2', a: 12, b: 18, type: 'footage', asset: 'assets/a', credit: 'NASA · 公共领域' },
    { id: 's3', a: 18, b: 24, type: 'footage', asset: 'assets/b', credit: 'NASA · 公共领域' },
  ];
  expectInvalid(sub, /同 origin.*子镜连续合计 12s > 单镜上限/, '子镜合计超上限硬拦');
  sub.shots[0].params.longShotReason = '同一机制连续演示，信息持续推进';
  assert.equal(lib.validateFilm(sub).ok, true, errText(lib.validateFilm(sub)));
  // 切点离参考网格只警告；网格随单片 BPM 推导（60 BPM 一拍 1s）
  const offGrid = validFilm(); offGrid.shots[0].b = 3.2; offGrid.shots[1].a = 3.2;
  const offGridR = lib.validateFilm(offGrid);
  assert.equal(offGridR.ok, true, errText(offGridR));
  assert.match(offGridR.warnings.join('\n'), /120 BPM 切点参考网格/);
  const slowBpm = validFilm(); slowBpm.music.bpm = 60;
  slowBpm.shots[0].b = 3.2; slowBpm.shots[1].a = 3.2;
  assert.match(lib.validateFilm(slowBpm).warnings.join('\n'), /60 BPM 切点参考网格（一拍 1s/);
  const slowOnGrid = validFilm(); slowOnGrid.music.bpm = 60;
  assert.ok(!lib.validateFilm(slowOnGrid).warnings.join('\n').includes('切点参考网格'),
    '60 BPM 时 3s 切点在 1s 网格上不警告');
  // 静态 photo >3s 无推镜只警告
  const still = validFilm(); delete still.shots[2].params; still.shots[2].b = 9.5; still.shots[3].a = 9.5; still.meta.dur = 12.5; still.shots[3].b = 12.5;
  const stillR = lib.validateFilm(still);
  assert.match(stillR.warnings.join('\n'), /静态画面停留.*参考 3s/);
  assert.ok(!stillR.errors.join('\n').includes('静态'), '静态停留不硬拦');
});

test('探针中等：无高亮只警告/en 随配音语言/语块数/placeholder', { skip }, () => {
  const noKw = validFilm(); noKw.captions[0].zh = '月球的另一面从不朝向地球';
  const noKwR = lib.validateFilm(noKw);
  assert.equal(noKwR.ok, true, errText(noKwR));
  assert.match(noKwR.warnings.join('\n'), /无关键词高亮/);
  assert.deepEqual(lib.validateCaptionsAndTheme(noKw), [], '编辑器保存不因无高亮拦截');
  const textOnly = validFilm();
  textOnly.captions[0] = { id: 'c1', textOnly: true, t0: 0.3, t1: 4.3, zh: '月球的另一面，从不朝向地球', en: 'The far side never faces Earth.' };
  assert.equal(lib.validateFilm(textOnly).ok, true, errText(lib.validateFilm(textOnly)));
  const noEn = validFilm(); delete noEn.captions[0].en;
  expectInvalid(noEn, /en 缺失/, '英文配音 en 缺失');
  const zhVoice = validFilm();
  zhVoice.voice.config = { voice: 'zh-CN-XiaoxiaoNeural', speed: 1.0, lang: 'cmn' };
  delete zhVoice.captions[0].en;
  assert.equal(lib.validateFilm(zhVoice).ok, true, errText(lib.validateFilm(zhVoice)));
  const oneChunk = validFilm(); oneChunk.captions[0].zh = '月球的另一面{从不朝向}地球';
  assert.equal(lib.validateFilm(oneChunk).ok, true, errText(lib.validateFilm(oneChunk)));
  const fourChunks = validFilm(); fourChunks.captions[0].zh = '月球，另一面，{从不}朝向，地球';
  expectInvalid(fourChunks, /语块/, '语块数 4');
  const placeholder = validFilm(); placeholder.meta.voicePlaceholder = true;
  expectInvalid(placeholder, /voicePlaceholder/, '占位配音');
  const noStarts = validFilm(); delete noStarts.voice;
  expectInvalid(noStarts, /voice\.starts/, 'starts 缺失');
});

test('探针：fit 保守系数（估算刚过下限、留余量后不过 → 一行放不下）', { skip }, () => {
  const film = validFilm();
  // 22 字：估算宽约 1990px，裸 fit≈0.84 过 0.82 下限；×1.08 保守系数后 fit≈0.78 不过
  film.captions = [{ id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 },
    zh: '太阳风把能量源源不断地送进，{磁层最深处}等待释放', en: 'The solar wind keeps pouring in' }];
  const r = lib.validateFilm(film);
  assert.ok(r.errors.some(e => e.includes('c1') && e.includes('一行放不下')),
    `保守估算应报错：${JSON.stringify(r.errors)}`);
});

test('探针 S9：直接调 core/render/video.mjs 被校验钩子拦下', { skip }, async () => {
  const { spawnSync } = await import('node:child_process');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-direct-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'), '<html></html>');
    const film = validFilm();
    film.captions = [{ id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 },
      zh: '月球的另一面，{从不朝向}地球', en: 'The far side never faces Earth.' }];
    film.music.foley = [{ t: 1, type: 'whoosh' }];
    fs.writeFileSync(path.join(dir, 'film.json'), JSON.stringify(film));
    const videoMjs = path.join(here, '..', 'core', 'render', 'video.mjs');
    const r = spawnSync('node', [videoMjs, dir, '--out', path.join(dir, 'out.mp4')],
      { encoding: 'utf8', timeout: 30000 });
    assert.notEqual(r.status, 0, '直调渲染层应非零退出');
    assert.match(r.stderr + r.stdout, /未过字幕新闻校验|未编译/);
    assert.ok(!fs.existsSync(path.join(dir, 'out.mp4')), '不应产出视频');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('blackFrames/flickerAllow 声明校验；voice.pause 已删除出现即报错', { skip }, () => {
  const ok = validFilm();
  ok.blackFrames = [{ a: 1, b: 1.5, reason: '有意黑场' }];
  ok.flickerAllow = [{ a: 2, b: 2.5, reason: '有意闪烁' }];
  assert.equal(lib.validateFilm(ok).ok, true, JSON.stringify(lib.validateFilm(ok).errors));
  const bad = validFilm();
  bad.blackFrames = [{ a: 1.5, b: 1 }];
  bad.voice.pause = { threshold: 0.5, add: 0.15 };
  const r = lib.validateFilm(bad);
  assert.ok(r.errors.some(e => e.includes('blackFrames')));
  assert.ok(r.errors.some(e => e.includes('voice.pause 已删除')));
  const noTheme = validFilm(); delete noTheme.theme;
  assert.ok(lib.validateFilm(noTheme).errors.some(e => e.includes('film.theme 缺失')),
    '无 theme 旧工程 validate 报错并说清补法');
});

test('字幕句后保留不跨镜头切点：钳制优先于停留，例外留痕', { skip }, () => {
  // 朗读 2.0–2.8，切点在 3.0：句后保留本到 3.2，须钳制到切点 3.0
  const film = validFilm(); // shots 切点 0/3/6/9/12
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 1 }, zh: '月球，{升起}', en: 'Moon rises' },
  ];
  const words = { L01: [W('Moon', 2.0, 2.4), W('rises', 2.4, 2.8)] };
  const caps = asArray(lib.compileCaptions(film, words));
  approx(caps[0].t1, 3.0, 't1 钳制到镜头切点，不挂新镜头');
  // 停留 1.2s < 朗读0.8+0.6：钳制优先，记 dwellException，审计（带 shots）放行
  assert.equal(caps[0].dwellException, true, '切点钳制致停留不足应记例外');
  assert.deepEqual(captionTimingErrors(caps, words, { shots: film.shots }), [],
    '带切点审计应放行钳制结果');
  // 人工把 t1 延过切点：审计须报错
  const crossed = caps.map(c => ({ ...c, t1: 3.3 }));
  assert.ok(captionTimingErrors(crossed, words, { shots: film.shots }).length > 0,
    't1 跨切点应被审计检出');
  // 朗读中途切镜不截断：朗读 2.0–4.0 跨切点 3.0，t1 仍为句末+0.4
  const film2 = validFilm();
  film2.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '月球的另一面，{从不朝向}地球', en: 'The Moon never faces Earth' },
  ];
  const caps2 = asArray(lib.compileCaptions(film2, WORDS));
  approx(caps2[0].t1, 4.4, '朗读中切镜不截断字幕');
  assert.ok(!caps2[0].dwellException, '未钳制不应记例外');
  // 长朗读句后钳制：朗读 0.5–2.8（2.3s），t0=0.3，t1 钳制 3.0，
  // 停留 2.7 < 朗读+0.6=2.9，同样例外留痕而非跨切点凑停留
  const words3 = { L01: [W('Moon', 0.5, 1.6), W('rises', 1.6, 2.8)] };
  const caps3 = asArray(lib.compileCaptions(film, words3));
  approx(caps3[0].t1, 3.0, '长朗读 t1 同样钳制到切点');
  assert.equal(caps3[0].dwellException, true);
  assert.deepEqual(captionTimingErrors(caps3, words3, { shots: film.shots }), []);
});

test('ASR 将小数拆分为独立 token（如 "25" 与 ".9"）时应与 "25.9" 对应', { skip }, () => {
  const film = validFilm();
  film.captions = [
    { id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 4 }, zh: '距离地球，{259亿公里}', en: '25.9 billion kilometers away.' },
  ];
  const words = {
    L01: [W('25', 0.0, 0.24), W('.9', 0.24, 1.16), W('billion', 1.16, 1.72), W('kilometers', 1.72, 2.26), W('away.', 2.26, 2.86)],
  };
  const caps = asArray(lib.compileCaptions(film, words));
  assert.deepEqual(captionTimingErrors(caps, words, { shots: film.shots }), []);
});

test('卫星素材复用：同素材不同期不计、同一期重复仍计上限', { skip }, () => {
  const mk = dates => {
    const film = validFilm();
    film.meta.pack = 'satellite-briefing'; film.meta.dur = 30;
    film.shots = dates.map((date, i) => ({
      id: `s${i + 1}`, a: i * 5, b: i * 5 + 5, type: 'effect', asset: 'assets/sat.jpg',
      credit: '示例影像 · 公共领域',
      params: { effect: 'E06', date, scaleKm: 100, scalePx: 240 },
    }));
    const r = lib.validateFilm(film);
    return r.errors.join('\n') + '\n' + r.warnings.join('\n');
  };
  assert.ok(!mk(['2000', '2006', '2014']).includes('参考上限'), '不同期不应计复用');
  assert.ok(mk(['2014', '2014', '2014', '2014', '2014', '2014']).includes('参考上限'), '同一期重复应计复用并警告');
});

test('字幕分语块：按标点分，标点留在前一语块末尾', { skip }, () => {
  assert.deepEqual(lib.splitChunks('遮住屏幕，{没用}'), ['遮住屏幕，', '{没用}']);
  assert.deepEqual(lib.splitChunks('真的吗？{是的}。'), ['真的吗？', '{是的}。']);
  assert.deepEqual(lib.splitChunks('没有标点{整句}一块'), ['没有标点{整句}一块']);
  const parsed = lib.parseCaptionZh('遮住屏幕，{没用}');
  assert.deepEqual(parsed.chunks.map(c => c.plain), ['遮住屏幕，', '没用']);
  assert.deepEqual(parsed.keywords, ['没用']);
});
