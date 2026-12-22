// tests/effects.test.mjs — 第一批 16 条通用效果（node --test）
// 每条：登记已实现、合法参数校验通过、非法参数被拦、双包可渲染、
// 声音事件在包白名单内。规范见 docs/PACKS.md，参数口径见 lib/packs.mjs 登记表。
import test from 'node:test';
import assert from 'node:assert/strict';
import { EFFECTS, PACKS } from '../lib/packs.mjs';
import { validateEffectParams, effectSoundEvents, EFFECT_IDS, EFFECT_SHOT_IDS } from '../lib/effects.mjs';
import { createEngine } from '../lib/caption-news.js';

const SRC = { source: '示例来源 · 2026', credit: '示例素材 · 公共领域' };
export const VALID_SHOTS = {
  A02: { id: 's', a: 0, b: 3, type: 'title', params: { effect: 'A02', titleZh: '示例标题', titleEn: 'EXAMPLE' } },
  C02: { id: 's', a: 0, b: 4, type: 'effect', asset: 'a.jpg', ...SRC, params: { effect: 'C02', ratio: 0.49, label: '示例比例' } },
  C04: { id: 's', a: 0, b: 4, type: 'barChart', ...SRC, params: { effect: 'C04', titleZh: '示例排名', items: [{ label: '甲', value: 30 }, { label: '乙', value: -12 }], threshold: { value: 20, label: '阈值 20' } } },
  C05: { id: 's', a: 0, b: 4, type: 'effect', ...SRC, params: { effect: 'C05', labelZh: '示例指标', from: 120, to: 186, unit: '元' } },
  C08: { id: 's', a: 0, b: 4, type: 'effect', ...SRC, params: { effect: 'C08', value: 1234567, labelZh: '示例总数', unit: '个' } },
  C09: { id: 's', a: 0, b: 4, type: 'effect', ...SRC, params: { effect: 'C09', total: 120, affected: 37, labelZh: '示例人数' } },
  D02: { id: 's', a: 0, b: 5, type: 'effect', asset: 'doc.png', ...SRC, params: { effect: 'D02', rows: [{ bbox: { x: .1, y: .2, w: .7, h: .05 }, note: '第一行注释' }, { bbox: { x: .1, y: .3, w: .7, h: .05 }, note: '第二行注释' }] } },
  D04: { id: 's', a: 0, b: 4, type: 'effect', asset: 'doc.png', ...SRC, params: { effect: 'D04', marks: [{ x: .1, y: .3, w: .6, h: .05 }], big: { value: 42, unit: '个', label: '示例' } } },
  D07: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'D07', claim: { who: '示例', lines: [{ text: '当年说总数翻了三倍', strike: '三倍' }] }, verdict: { lines: ['记录显示只涨了两成'] } } },
  D08: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'D08', known: ['已确认一项'], unresolved: ['未确认一项'] } },
  F05: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'F05', panels: [{ asset: 'a.jpg' }, { asset: 'b.jpg' }] } },
  F10: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'F10', steps: [{ label: '第一步' }, { label: '第二步' }, { label: '第三步' }], counter: { value: 90, unit: '天', label: '示例' } } },
  G02: { id: 's', a: 0, b: 4, type: 'effect', asset: 'a.jpg', ...SRC, params: { effect: 'G02', focus: [.6, .45], radius: .16, labelZh: '示例主体' } },
  G03: { id: 's', a: 0, b: 4, type: 'effect', asset: 'a.jpg', ...SRC, params: { effect: 'G03', focus: [.35, .5], radius: .15, zoom: 2, labelZh: '示例细节' } },
  H04: { id: 's', a: 0, b: 5, type: 'effect', params: { effect: 'H04', segments: [{ label: '地面', at: 0 }, { label: '飞行器', at: 2.5 }], badges: [{ label: '信源甲', state: 'live' }, { label: '信源乙', state: 'window' }] } },
  I09: { id: 's', a: 0, b: 4, type: 'effect', asset: 'paper.png', ...SRC, params: { effect: 'I09', mode: 'spin', label: '示例报纸' } },
};

test('第一批 16 条全部登记为已实现且为通用分级', () => {
  for (const id of EFFECT_IDS) {
    const e = EFFECTS.find(x => x.id === id);
    assert.ok(e, `${id} 未登记`);
    assert.equal(e.status, 'implemented', `${id} status 应为 implemented`);
    assert.equal(e.compat, 'universal', `${id} 应为通用`);
    assert.ok(e.shotTypes.length, `${id} 缺 shotTypes`);
    assert.ok(e.components.length, `${id} 缺 components`);
  }
});

test('每条合法参数校验通过', () => {
  for (const id of EFFECT_IDS) {
    assert.deepEqual(validateEffectParams(VALID_SHOTS[id]), [], `${id} 合法参数被误拦`);
  }
});

test('非法参数被拦（逐条）', () => {
  const bad = [
    ['A02', s => { s.type = 'photo'; }, /type:title/],
    ['C02', s => { s.params.ratio = 1.4; }, /ratio/],
    ['C02', s => { delete s.asset; }, /asset 缺失/],
    ['C04', s => { s.params.items[0].value = 'x'; }, /value 须为有限数/],
    ['C04', s => { s.params.threshold = { value: 'x' }; }, /threshold/],
    ['C05', s => { s.params.to = s.params.from; }, /相等/],
    ['C08', s => { s.params.value = -3; }, /非负整数/],
    ['C09', s => { s.params.affected = 999; }, /affected/],
    ['C09', s => { s.params.total = 5000; }, /total/],
    ['D02', s => { s.params.rows = []; }, /rows 不能为空/],
    ['D02', s => { s.params.rows[0].bbox = { x: .9, y: .2, w: .5, h: .05 }; }, /超出页面/],
    ['D04', s => { s.params.marks = []; }, /marks 不能为空/],
    ['D07', s => { s.params.claim.lines[0].strike = '不存在'; }, /不是该行子串/],
    ['D08', s => { s.params.known = []; }, /known/],
    ['F05', s => { s.params.stages = [[2, 2], [1, 2]]; }, /逐级扩张/],
    ['F05', s => { s.params.panels = [{ asset: 'a.jpg' }]; }, /至少 2/],
    ['F10', s => { s.params.steps = [{ label: '一步' }]; }, /2–4 步/],
    ['G02', s => { s.params.focus = [1.4, .5]; }, /focus/],
    ['G03', s => { s.params.zoom = 5; }, /zoom/],
    ['H04', s => { s.params.badges[0].state = 'guess'; }, /live\/window\/slow/],
    ['H04', s => { s.params.segments[1].at = 9; }, /镜内/],
    ['I09', s => { s.params.mode = 'flip3d'; }, /mode/],
    ['C05', s => { delete s.source; }, /source 缺失/],
  ];
  for (const [id, mutate, re] of bad) {
    const shot = structuredClone(VALID_SHOTS[id]);
    mutate(shot);
    assert.match(validateEffectParams(shot).join('\n'), re, `${id} 非法参数未拦`);
  }
  // type:effect 缺编号 / 引用 A02
  assert.match(validateEffectParams({ id: 's', a: 0, b: 2, type: 'effect', params: {} }).join('\n'), /effect 缺失/);
  assert.match(validateEffectParams({ id: 's', a: 0, b: 2, type: 'effect', params: { effect: 'A02' } }).join('\n'), /不是 type:effect 可引用/);
});

test('声音事件均在两包白名单内且无禁用 token', () => {
  for (const id of EFFECT_IDS) {
    for (const e of effectSoundEvents(VALID_SHOTS[id])) {
      for (const pack of Object.values(PACKS)) {
        assert.ok(pack.sound.allowedEvents.includes(e.type), `${id} 事件 ${e.type} 不在白名单`);
        assert.ok(!pack.sound.bannedTokens.includes(e.type), `${id} 事件 ${e.type} 为禁用`);
      }
    }
  }
});

// 双包渲染冒烟：mock canvas 记录调用，两包都能画且有文字上屏
function mockCanvas() {
  const calls = [];
  const grad = () => ({ addColorStop: () => {} });
  const ctx = {
    canvas: null,
    measureText: s => ({ width: [...String(s)].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 40 : 22), 0) }),
    createLinearGradient: () => grad(), createRadialGradient: () => grad(),
  };
  for (const m of ['save', 'restore', 'translate', 'scale', 'rotate', 'clip', 'beginPath',
    'rect', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'ellipse',
    'closePath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'drawImage',
    'setTransform', 'setLineDash']) ctx[m] = (...a) => calls.push([m, ...a]);
  const canvas = { width: 1920, height: 1080, getContext: () => prox };
  ctx.canvas = canvas;
  const prox = new Proxy(ctx, { set(o, k, v) { calls.push(['set', k, typeof v]); o[k] = v; return true; } });
  return { canvas, calls };
}

test('每条效果双包可渲染且有文字/图形上屏', () => {
  for (const id of EFFECT_IDS) {
    for (const pack of ['caption-news', 'aurora-night']) {
      const shot = structuredClone(VALID_SHOTS[id]);
      const film = { version: 1, meta: {
        titleZh: '示例标题', titleEn: 'EXAMPLE', bugZh: '示例新闻', bugTopicZh: '示例',
        bugEn: 'EXAMPLE', dur: 6, fps: 30, width: 1920, height: 1080, pack,
      }, shots: [shot], captions: [] };
      const { canvas, calls } = mockCanvas();
      const engine = createEngine(canvas, film, {
        imageLoader: async () => ({ width: 1240, height: 1754 }), autoRedraw: false,
      });
      const at = shot.a + (shot.b - shot.a) * (id === 'A02' ? 0.92 : 0.72);
      engine.render(at);
      assert.ok(calls.length > 30, `${id}/${pack} 绘制调用过少 (${calls.length})`);
      const texts = engine.texts(at).map(x => x.text).join(' ');
      assert.ok(texts.length > 0, `${id}/${pack} 无文字清单`);
      for (const e of engine.events()) {
        assert.ok(PACKS[pack].sound.allowedEvents.includes(e.type) || e.type === 'cut',
          `${id}/${pack} 引擎事件 ${e.type} 不在白名单`);
      }
    }
  }
});

test('type:effect 引用未知编号渲染抛错（不静默黑帧）', () => {
  const film = { version: 1, meta: {
    titleZh: '示例', titleEn: 'EX', bugZh: '示例新闻', bugTopicZh: '示例', bugEn: 'EX',
    dur: 4, fps: 30, width: 1920, height: 1080,
  }, shots: [{ id: 's', a: 0, b: 4, type: 'effect', params: { effect: 'Z99' } }], captions: [] };
  const { canvas } = mockCanvas();
  const engine = createEngine(canvas, film, { autoRedraw: false });
  assert.throws(() => engine.render(1), /不是 type:effect 可引用效果/);
  assert.ok(EFFECT_SHOT_IDS.length === 14);
});
