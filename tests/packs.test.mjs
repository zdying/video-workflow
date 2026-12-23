// tests/packs.test.mjs — 风格包与效果登记（node --test）
// 规范见 docs/PACKS.md：默认包、meta.look 兼容映射、未知包报错、
// 原生效果异包报错、客串声明与限额、登记表覆盖全部镜头类型。
import test from 'node:test';
import assert from 'node:assert/strict';
import { PACKS, EFFECTS, resolvePack, checkEffectCompat } from '../lib/packs.mjs';
import { validateFilm, SHOT_TYPES } from '../lib/timeline.mjs';
import { createEngine } from '../lib/caption-news.js';

test('默认包：不写 pack/look 即 caption-news', () => {
  const r = resolvePack({});
  assert.equal(r.packId, 'caption-news');
  assert.equal(r.lookName, 'ledger');
  assert.equal(r.pack, PACKS['caption-news']);
});

test('meta.look 兼容映射：ledger→caption-news，aurora-night→aurora-night', () => {
  assert.equal(resolvePack({ look: 'ledger' }).packId, 'caption-news');
  const aurora = resolvePack({ look: 'aurora-night' });
  assert.equal(aurora.packId, 'aurora-night');
  assert.equal(aurora.lookName, 'aurora-night');
  assert.deepEqual(aurora.pack.inherits, ['caption-news']);
  // 变体包只换 tokens，语法与母包共用同一份参数
  assert.equal(aurora.pack.caption.params, PACKS['caption-news'].caption.params);
  assert.equal(aurora.pack.validation, PACKS['caption-news'].validation);
  assert.notEqual(aurora.pack.tokens, PACKS['caption-news'].tokens);
});

test('meta.pack 选包；pack 与 look 一致可同写', () => {
  assert.equal(resolvePack({ pack: 'aurora-night' }).packId, 'aurora-night');
  assert.equal(resolvePack({ pack: 'caption-news', look: 'ledger' }).packId, 'caption-news');
});

test('未知包/未知 look/pack 与 look 不一致：报错不回退', () => {
  assert.match(resolvePack({ pack: 'news-package' }).error, /未知风格包/);
  assert.match(resolvePack({ look: 'neon' }).error, /未知 look/);
  assert.match(resolvePack({ pack: 'aurora-night', look: 'ledger' }).error, /不一致/);
});

test('登记表完整性：每个镜头类型都有登记条目', () => {
  const covered = new Set(EFFECTS.flatMap(e => e.shotTypes));
  for (const t of SHOT_TYPES) assert.ok(covered.has(t), `镜头类型 ${t} 无效果登记`);
  const ids = EFFECTS.map(e => e.id);
  assert.equal(new Set(ids).size, ids.length, '效果编号不得重复');
  for (const e of EFFECTS) {
    assert.ok(['universal', 'native', 'guest'].includes(e.compat), `${e.id} compat 非法`);
    if (e.compat === 'native') assert.ok(PACKS[e.pack], `${e.id} 原生包不存在`);
  }
});

const guestEffect = { id: 'GUEST1', nameZh: '客串示例', compat: 'guest', shotTypes: [] };
const guestShot = id => ({ id, a: 0, b: 2, type: 'photo', params: { effect: 'GUEST1', guest: true, guestReason: '档案段落插入' } });

test('客串效果：未声明报错，声明后计入限额，超额报错', () => {
  const pack = PACKS['caption-news'];
  const effects = [...EFFECTS, guestEffect];
  const undeclared = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'GUEST1' } }];
  assert.match(checkEffectCompat(undeclared, pack, effects).join('\n'), /须显式声明/);
  const noReason = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'GUEST1', guest: true } }];
  assert.match(checkEffectCompat(noReason, pack, effects).join('\n'), /guestReason/);
  assert.deepEqual(checkEffectCompat([guestShot('s1'), guestShot('s2')], pack, effects), []);
  const over = [guestShot('s1'), guestShot('s2'), guestShot('s3')];
  assert.match(checkEffectCompat(over, pack, effects).join('\n'), /超过 caption-news 包客串限额 2 镜/);
});

test('原生效果：所属包与继承变体包可用，异包报错；未登记效果报错', () => {
  const nativeEffect = { id: 'NATIVE1', nameZh: '原生示例', compat: 'native', pack: 'caption-news', shotTypes: [] };
  const effects = [...EFFECTS, nativeEffect];
  const shot = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'NATIVE1' } }];
  assert.deepEqual(checkEffectCompat(shot, PACKS['caption-news'], effects), []);
  assert.deepEqual(checkEffectCompat(shot, PACKS['aurora-night'], effects), []);
  const foreign = { ...PACKS['aurora-night'], id: 'other-pack', inherits: [] };
  assert.match(checkEffectCompat(shot, foreign, effects).join('\n'), /原生效果/);
  const unknown = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'Z99' } }];
  assert.match(checkEffectCompat(unknown, PACKS['caption-news']).join('\n'), /未在效果登记表登记/);
  const bareGuest = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { guest: true } }];
  assert.match(checkEffectCompat(bareGuest, PACKS['caption-news']).join('\n'), /须同时写 params\.effect/);
});

function minimalFilm(meta = {}, shots = []) {
  return {
    version: 1,
    meta: { titleZh: '示例', titleEn: 'EXAMPLE', bugZh: '示例', bugEn: 'EXAMPLE',
      dur: 6, fps: 30, width: 1920, height: 1080, ...meta },
    shots,
    captions: [{ id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 1 },
      zh: '示例|{字幕}', en: 'Example caption.', t0: 0, t1: 2 }],
    music: { bpm: 120, chords: [[0, 6, 'A']], thin: [[2, 3]], foley: [] },
    voice: { starts: { L01: 0 } },
  };
}

test('validateFilm：未知包硬报错，stats.pack 记当前包', () => {
  const bad = validateFilm(minimalFilm({ pack: 'nope' }));
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join('\n'), /未知风格包/);
  const aurora = validateFilm(minimalFilm({ look: 'aurora-night' }));
  assert.equal(aurora.stats.pack, 'aurora-night');
  const dflt = validateFilm(minimalFilm());
  assert.equal(dflt.stats.pack, 'caption-news');
});

test('validateFilm：客串超额进主路径报错', () => {
  const shots = [1, 2, 3].map(i => ({
    id: `s${i}`, a: (i - 1) * 2, b: i * 2, type: 'footage',
    asset: `assets/a${i}`, credit: '示例 · 公共领域',
    params: { effect: 'GUEST1', guest: true, guestReason: '档案段落插入', srcRange: [i * 10, i * 10 + 2] },
  }));
  const r = validateFilm(minimalFilm({}, shots), { effects: [...EFFECTS, guestEffect] });
  assert.match(r.errors.join('\n'), /客串限额/);
});

test('validateFilm：转场不在包转场集报错', () => {
  const shots = [{ id: 's1', a: 0, b: 6, type: 'footage', asset: 'assets/a',
    credit: '示例 · 公共领域', params: { transition: 'dissolve' } }];
  const r = validateFilm(minimalFilm({}, shots));
  assert.match(r.errors.join('\n'), /不在 caption-news 包转场集/);
});

// 引擎选包（mock canvas，口径同 visual.test.mjs）
function mockCanvas() {
  const grad = () => ({ addColorStop: () => {} });
  const ctx = {
    canvas: null,
    measureText: s => ({ width: String(s).length * 20, actualBoundingBoxAscent: 60, actualBoundingBoxDescent: 8 }),
    createLinearGradient: grad, createRadialGradient: grad,
  };
  for (const m of ['save', 'restore', 'translate', 'scale', 'rotate', 'clip', 'beginPath',
    'rect', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'ellipse',
    'closePath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'drawImage',
    'setTransform', 'setLineDash']) ctx[m] = () => {};
  const canvas = { width: 1920, height: 1080, getContext: () => ctx };
  ctx.canvas = canvas;
  return canvas;
}
function engineFilm(meta = {}) {
  return { version: 1, meta: { titleZh: '示例', titleEn: 'EXAMPLE', bugZh: '示例',
    bugTopicZh: '示例', bugEn: 'EXAMPLE', dur: 4, fps: 30, width: 1920, height: 1080, ...meta },
    shots: [{ id: 's', a: 0, b: 4, type: 'ledger', params: { rows: [] } }], captions: [] };
}

test('引擎选包：默认 caption-news，look 兼容映射，未知包抛错', () => {
  const dflt = createEngine(mockCanvas(), engineFilm(), { autoRedraw: false });
  assert.equal(dflt.pack, 'caption-news');
  assert.equal(dflt.look, 'ledger');
  const aurora = createEngine(mockCanvas(), engineFilm({ look: 'aurora-night' }), { autoRedraw: false });
  assert.equal(aurora.pack, 'aurora-night');
  assert.equal(aurora.look, 'aurora-night');
  const byPack = createEngine(mockCanvas(), engineFilm({ pack: 'aurora-night' }), { autoRedraw: false });
  assert.equal(byPack.pack, 'aurora-night');
  assert.throws(() => createEngine(mockCanvas(), engineFilm({ pack: 'nope' })), /未知风格包/);
  assert.throws(() => createEngine(mockCanvas(), engineFilm({ look: 'neon' })), /未知 look/);
});

test('卫星简报包：画面语法独立、所有风格包共用同一套大字幕，look 兼容映射', () => {
  const r = resolvePack({ pack: 'satellite-briefing' });
  assert.equal(r.packId, 'satellite-briefing');
  assert.equal(r.lookName, 'satellite-briefing');
  assert.equal(resolvePack({ look: 'satellite-briefing' }).packId, 'satellite-briefing');
  // 字幕统一：形态、字号版式、入场高亮参数与字幕新闻一致，只换皮肤色
  const base = PACKS['caption-news'].caption;
  assert.equal(r.pack.caption.form, 'chunk-card');
  for (const k of ['chunkStagger', 'chunkIn', 'scaleFrom', 'highlightWipe', 'highlightDelay',
    'enDelay', 'enFade', 'leadIn', 'holdAfter', 'zhSize', 'enSize', 'x', 'zhY', 'enY',
    'maxLineWidth', 'minFit', 'chunkGap', 'keywordGap', 'keywordPad']) {
    assert.equal(r.pack.caption.params[k], base.params[k], `字幕参数 ${k} 应与字幕新闻一致`);
  }
  assert.notEqual(r.pack.caption.params.honey, base.params.honey); // 高亮读包皮肤色
  // 字幕校验阈值全包一致，不放宽语块/字数
  assert.equal(r.pack.validation.limits.minChunks, PACKS['caption-news'].validation.limits.minChunks);
  assert.equal(r.pack.validation.limits.maxChunks, PACKS['caption-news'].validation.limits.maxChunks);
  assert.equal(r.pack.validation.limits.maxZhChars, PACKS['caption-news'].validation.limits.maxZhChars);
  assert.ok(r.pack.transitions.includes('scanSwap'));
  assert.ok(r.pack.transitions.includes('whipPan'));
  assert.ok(!r.pack.transitions.includes('bandWipe'));
  assert.deepEqual(r.pack.inherits, []);
  // 语块字幕 B01 全包通用；转录条已删，引用按未登记报错
  const b01 = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'B01' } }];
  assert.deepEqual(checkEffectCompat(b01, PACKS['satellite-briefing']), []);
  const strip = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'transcript-strip' } }];
  assert.match(checkEffectCompat(strip, PACKS['satellite-briefing']).join('\n'), /未在效果登记表登记/);
  const engine = createEngine(mockCanvas(), engineFilm({ pack: 'satellite-briefing' }), { autoRedraw: false });
  assert.equal(engine.pack, 'satellite-briefing');
});
