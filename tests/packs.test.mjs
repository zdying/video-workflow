// tests/packs.test.mjs — 风格包与效果登记（node --test）
// 规范见 docs/PACKS.md：默认包、meta.pack 选包（meta.look 已删除）、未知包报错、
// 原生效果异包报错、客串声明与限额、登记表覆盖全部镜头类型。
import test from 'node:test';
import assert from 'node:assert/strict';
import { PACKS, EFFECTS, resolvePack, checkEffectCompat, resolveTheme, defaultTheme, THEME_COLORS } from '../lib/packs.mjs';
import fs from 'node:fs';
import { validateFilm, SHOT_TYPES } from '../lib/timeline.mjs';
import { createEngine } from '../lib/caption-news.js';

test('默认包：不写 pack 即 caption-news', () => {
  const r = resolvePack({});
  assert.equal(r.packId, 'caption-news');
  assert.equal(r.pack, PACKS['caption-news']);
});

test('meta.pack 选变体包；meta.look 已删除，出现即报错', () => {
  assert.match(resolvePack({ look: 'ledger' }).error, /meta\.look 已删除/);
  const aurora = resolvePack({ pack: 'aurora-night' });
  assert.equal(aurora.packId, 'aurora-night');
  assert.deepEqual(aurora.pack.inherits, ['caption-news']);
  // 变体包只换 tokens，语法与母包共用同一份参数
  assert.equal(aurora.pack.caption.params, PACKS['caption-news'].caption.params);
  assert.equal(aurora.pack.validation, PACKS['caption-news'].validation);
  assert.notEqual(aurora.pack.tokens, PACKS['caption-news'].tokens);
});

test('未知包/meta.look 残留：报错不回退', () => {
  assert.match(resolvePack({ pack: 'news-package' }).error, /未知风格包/);
  assert.match(resolvePack({ pack: 'caption-news', look: 'ledger' }).error, /meta\.look 已删除/);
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

test('客串效果：未声明/无理由报错，声明后计入计数，超额只警告', () => {
  const pack = PACKS['caption-news'];
  const effects = [...EFFECTS, guestEffect];
  const undeclared = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'GUEST1' } }];
  assert.match(checkEffectCompat(undeclared, pack, effects).join('\n'), /须显式声明/);
  const noReason = [{ id: 's1', a: 0, b: 2, type: 'photo', params: { effect: 'GUEST1', guest: true } }];
  assert.match(checkEffectCompat(noReason, pack, effects).join('\n'), /guestReason/);
  assert.deepEqual(checkEffectCompat([guestShot('s1'), guestShot('s2')], pack, effects), []);
  const over = [guestShot('s1'), guestShot('s2'), guestShot('s3')];
  const warnings = [];
  assert.deepEqual(checkEffectCompat(over, pack, effects, warnings), [], '超额不进 errors');
  assert.match(warnings.join('\n'), /超过 caption-news 包客串参考限额 2 镜/);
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
    theme: defaultTheme(PACKS[meta.pack] || PACKS['caption-news']),
    meta: { titleZh: '示例', titleEn: 'EXAMPLE', bugZh: '示例',
      dur: 6, fps: 30, width: 1920, height: 1080, ...meta },
    shots,
    captions: [{ id: 'c1', clause: { line: 'L01', startWord: 0, endWord: 1 },
      zh: '示例，{字幕}', en: 'Example caption.', t0: 0, t1: 2 }],
    music: { bpm: 120, chords: [[0, 6, 'A']], thin: [[2, 3]], foley: [] },
    voice: { starts: { L01: 0 } },
  };
}

test('validateFilm：未知包硬报错，stats.pack 记当前包', () => {
  const bad = validateFilm(minimalFilm({ pack: 'nope' }));
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join('\n'), /未知风格包/);
  const aurora = validateFilm(minimalFilm({ pack: 'aurora-night' }));
  assert.equal(aurora.stats.pack, 'aurora-night');
  const dflt = validateFilm(minimalFilm());
  assert.equal(dflt.stats.pack, 'caption-news');
});

test('validateFilm：客串超额进主路径只警告（guestReason 缺失仍硬拦）', () => {
  const shots = [1, 2, 3].map(i => ({
    id: `s${i}`, a: (i - 1) * 2, b: i * 2, type: 'footage',
    asset: `assets/a${i}`, credit: '示例 · 公共领域',
    params: { effect: 'GUEST1', guest: true, guestReason: '档案段落插入', srcRange: [i * 10, i * 10 + 2] },
  }));
  const r = validateFilm(minimalFilm({}, shots), { effects: [...EFFECTS, guestEffect] });
  assert.ok(!r.errors.join('\n').includes('客串'), `超额不应硬拦：${r.errors.join('\n')}`);
  assert.match(r.warnings.join('\n'), /客串参考限额/);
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
  const pack = PACKS[meta.pack] || PACKS['caption-news'];
  return { version: 1, meta: { titleZh: '示例', titleEn: 'EXAMPLE', bugZh: '示例',
    bugTopicZh: '示例', dur: 4, fps: 30, width: 1920, height: 1080, ...meta },
    theme: defaultTheme(pack),
    shots: [{ id: 's', a: 0, b: 4, type: 'ledger', params: { rows: [] } }], captions: [] };
}

test('引擎选包：默认 caption-news，meta.pack 选包，未知包/meta.look 抛错', () => {
  const dflt = createEngine(mockCanvas(), engineFilm(), { autoRedraw: false });
  assert.equal(dflt.pack, 'caption-news');
  assert.equal(dflt.tokens.name, 'overlay');
  const aurora = createEngine(mockCanvas(), engineFilm({ pack: 'aurora-night' }), { autoRedraw: false });
  assert.equal(aurora.pack, 'aurora-night');
  assert.equal(aurora.tokens.name, 'aurora-night');
  assert.throws(() => createEngine(mockCanvas(), engineFilm({ pack: 'nope' })), /未知风格包/);
  assert.throws(() => createEngine(mockCanvas(), engineFilm({ look: 'ledger' })), /meta\.look 已删除/);
});

test('卫星简报包：画面语法独立、所有风格包共用同一套大字幕', () => {
  const r = resolvePack({ pack: 'satellite-briefing' });
  assert.equal(r.packId, 'satellite-briefing');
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

// ---------- 主题配置 theme（单片整份副本） ----------

test('theme：无 theme 报错并说清补法，不回退；defaultTheme 给整份副本', () => {
  const pack = PACKS['caption-news'];
  assert.match(resolveTheme({}, pack).errors.join('\n'), /film\.theme 缺失/);
  assert.match(resolveTheme({ theme: null }, pack).errors.join('\n'), /film\.theme 缺失/);
  const theme = defaultTheme(pack);
  assert.deepEqual(theme.caption, { ...pack.caption.params });
  assert.deepEqual(theme.colors, { ...THEME_COLORS });
  // 副本可改且不污染全局默认
  theme.caption.enSize = 99;
  assert.equal(pack.caption.params.enSize, 44);
});

test('theme：template 不带副本（单一来源 packs），cn.py new 注入整份默认', () => {
  const tpl = JSON.parse(fs.readFileSync(new URL('../template/film.json', import.meta.url), 'utf8'));
  assert.equal(tpl.theme, undefined, '模板不得再抄一份 theme 默认');
  const r = resolveTheme({ theme: defaultTheme(PACKS['caption-news']) }, PACKS['caption-news']);
  assert.deepEqual(r.errors, []);
});

test('theme：缺字段/类型错/未知字段报错，不静默补齐', () => {
  const pack = PACKS['caption-news'];
  const missing = defaultTheme(pack); delete missing.caption.enSize;
  assert.match(resolveTheme({ theme: missing }, pack).errors.join('\n'), /theme\.caption\.enSize 缺失/);
  const wrongType = defaultTheme(pack); wrongType.caption.enSize = '44';
  assert.match(resolveTheme({ theme: wrongType }, pack).errors.join('\n'), /theme\.caption\.enSize.*必须是数字/);
  const wrongColor = defaultTheme(pack); wrongColor.colors.dim = 123;
  assert.match(resolveTheme({ theme: wrongColor }, pack).errors.join('\n'), /theme\.colors\.dim.*非空字符串/);
  const unknown = defaultTheme(pack); unknown.caption.enSzie = 44;
  assert.match(resolveTheme({ theme: unknown }, pack).errors.join('\n'), /theme\.caption\.enSzie 未知字段/);
  assert.match(resolveTheme({ theme: 'dark' }, pack).errors.join('\n'), /film\.theme 必须是对象/);
  assert.match(resolveTheme({ theme: { caption: defaultTheme(pack).caption } }, pack).errors.join('\n'), /theme\.colors 必须是对象/);
});

test('theme：引擎读副本（改 enSize 生效），坏 theme/无 theme 抛错', () => {
  const film = engineFilm();
  const dflt = createEngine(mockCanvas(), film, { autoRedraw: false });
  assert.equal(dflt.theme.caption.enSize, 44);
  assert.equal(dflt.helpers.captionParams.enSize, 44);
  const edited = engineFilm();
  edited.theme = defaultTheme(PACKS['caption-news']);
  edited.theme.caption.enSize = 60;
  edited.theme.colors.dim = 'rgba(255,0,0,1)';
  const eng = createEngine(mockCanvas(), edited, { autoRedraw: false });
  assert.equal(eng.theme.caption.enSize, 60);
  assert.equal(eng.helpers.captionParams.enSize, 60);
  assert.equal(eng.helpers.C.dim, 'rgba(255,0,0,1)');
  const bad = engineFilm();
  bad.theme = defaultTheme(PACKS['caption-news']);
  bad.theme.caption.zhSize = 'big';
  assert.throws(() => createEngine(mockCanvas(), bad, { autoRedraw: false }), /theme\.caption\.zhSize.*必须是数字/);
  const noTheme = engineFilm(); delete noTheme.theme;
  assert.throws(() => createEngine(mockCanvas(), noTheme, { autoRedraw: false }), /film\.theme 缺失/);
});

test('theme：validateFilm 校验 theme 并读副本参数', () => {
  const bad = minimalFilm();
  bad.theme = defaultTheme(PACKS['caption-news']);
  delete bad.theme.colors.rule;
  const r = validateFilm(bad);
  assert.equal(r.ok, false);
  assert.match(r.errors.join('\n'), /theme\.colors\.rule 缺失/);
  const good = minimalFilm();
  good.theme = defaultTheme(PACKS['caption-news']);
  assert.doesNotMatch(validateFilm(good).errors.join('\n'), /theme/);
});
