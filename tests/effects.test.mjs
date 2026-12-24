// tests/effects.test.mjs — 第一批 + 第二批 + 卫星简报共 38 条效果（node --test）
// 每条：登记已实现、合法参数校验通过、非法参数被拦、双包可渲染、
// 声音事件在包白名单内。规范见 docs/PACKS.md，参数口径见 lib/packs.mjs 登记表。
import test from 'node:test';
import assert from 'node:assert/strict';
import { EFFECTS, PACKS, defaultTheme } from '../lib/packs.mjs';
import { validateEffectParams, effectSoundEvents, EFFECT_IDS, EFFECT_SHOT_IDS, FOLEY_CUE_TYPES } from '../lib/effects.mjs';
import { validateFilm } from '../lib/timeline.mjs';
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
  // 第二批
  A05: { id: 's', a: 0, b: 4, type: 'effect', params: { effect: 'A05', tabZh: '本期清单', dateBig: '12–18', dateSub: 'OCT 2026', titleZh: '本周四件事', items: [{ label: '第一件事', en: 'FIRST', date: 'TUE' }, { label: '第二件事' }, { label: '第三件事' }, { label: '第四件事' }], selected: 0 } },
  L02: { id: 's', a: 0, b: 4, type: 'effect', params: { effect: 'L02', tabZh: '本周回顾', dateBig: '12–18', titleZh: '本周四件事', items: [{ label: '第一件事' }, { label: '第二件事' }, { label: '第三件事' }, { label: '第四件事' }] } },
  C06: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'C06', titleZh: '示例指数', points: [{ label: '一', value: -4 }, { label: '二', value: -11 }, { label: '三', value: -17 }, { label: '四', value: -22 }], threshold: -20, thresholdLabel: '熊市线 −20%', unit: '%', readout: [{ label: '连跌', value: '7 日' }] } },
  C07: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'C07', kicker: '示例 · 2026', name: 'Example Open', stampText: '开放权重', bars: [{ label: '总参数', en: 'TOTAL', value: 816, unit: 'B' }, { label: '每词激活', en: 'ACTIVE', value: 42, unit: 'B' }], ratioLabel: '约 5%', units: { count: 2, label: 'Unit', each: '512 GB', totalLabel: '≈ 1 TB' } } },
  C10: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'C10', panels: Array.from({ length: 8 }, (_, i) => ({ asset: `p${i}.jpg` })), cols: 3, total: 9, unit: '台', labelZh: '吊车' } },
  D06: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'D06', lines: ['Our office has started', 'enforcing these rules'], zh: '已开始执行这些规则', who: '示例发言人 · 2026', underline: { line: 1, text: 'enforcing' }, stampText: '已开始执法' } },
  E05: { id: 's', a: 0, b: 6, type: 'effect', ...SRC, params: { effect: 'E05', regions: [{ points: [[.1, .2], [.45, .15], [.5, .55], [.15, .6]] }, { points: [[.5, .2], [.85, .25], [.8, .6], [.52, .55]], subject: true }], origin: [.42, .38], originLabel: '示例城', docs: [{ to: [.68, .42], label: 'Lab A', at: 2.6 }, { to: [.86, .42], label: 'Lab B', at: 3.1 }], docTitle: '信息调取' } },
  F04: { id: 's', a: 0, b: 6, type: 'effect', ...SRC, params: { effect: 'F04', panels: Array.from({ length: 9 }, (_, i) => ({ asset: `s${i}.jpg`, label: `STEP ${i + 1}` })), cols: 3 } },
  H05: { id: 's', a: 0, b: 6, type: 'effect', ...SRC, params: { effect: 'H05', titleZh: '计划对已听到', items: [{ planned: 'T−33', label: '移交自动程序', en: 'GO FOR ALS', at: 0.6, heardAt: 1.1, heardLabel: '−32.1' }, { planned: 'T−12', label: '点火器启动', at: 2.2 }, { planned: 'T−0', label: '点火升空', at: 4.0, heardAt: 4.4, heardLabel: '+0.2' }] } },
  K04: { id: 's', a: 0, b: 6, type: 'effect', params: { effect: 'K04', question: '它登上去了吗？', verdict: '没有证据证明登顶', silences: [[1.2, 2.0], [3.6, 4.2]] } },
  K09: { id: 's', a: 0, b: 5, type: 'effect', params: { effect: 'K09', titleZh: '拟音点缀', cues: [{ at: 0.4, type: 'slam', label: '语块砸入' }, { at: 1.2, type: 'counter', label: '计数', d: 0.6 }, { at: 2.2, type: 'stamp', label: '印章' }, { at: 3.0, type: 'shutter', label: '快门' }, { at: 3.8, type: 'paper', label: '纸声', d: 0.4 }] } },
  J03: { id: 's', a: 2, b: 6, type: 'photo', asset: 'a.jpg', ...SRC, params: { effect: 'J03', transition: 'bandWipe', wipeDur: 0.35 } },
  D03: { id: 's', a: 0, b: 5, type: 'effect', asset: 'doc.png', ...SRC, params: { effect: 'D03', guest: true, guestReason: '年代文献原句指认', marks: [{ x: .12, y: .3, w: .62, h: .05, at: 0.5 }, { x: .12, y: .42, w: .5, h: .05, at: 1.1 }], label: '原文下划线' } },
  G04: { id: 's', a: 0, b: 5, type: 'effect', asset: 'a.jpg', ...SRC, params: { effect: 'G04', guest: true, guestReason: '档案画面细节指认', marks: [{ focus: [.4, .55], radius: .15, label: '膝盖' }, { focus: [.72, .62], radius: .12, label: '脚踝' }] } },
  B06: { id: 's', a: 0, b: 5, type: 'effect', asset: 'a.jpg', ...SRC, params: { effect: 'B06', guest: true, guestReason: '海报化标题插入', title: '第一根钢', en: 'FIRST STEEL', date: '1930.3.17' } },
  I02: { id: 's', a: 0, b: 5, type: 'effect', asset: 'frames/city', ...SRC, params: { effect: 'I02', frames: 900, speed: 12, blend: 12, label: '车流成河' } },
  // 卫星简报厂线
  E06: { id: 's', a: 0, b: 5, type: 'effect', asset: 'sat.jpg', ...SRC, params: { effect: 'E06', date: '2018-08-21', scaleKm: 100, scalePx: 274, altitudeKm: 705, grade: 'mixed', colorReturn: { focus: [.72, .4], radius: .24 }, focus: [.62, .5], reticle: { focus: [.72, .4], label: '示例湖北部' }, outline: { points: [[.55, .3], [.8, .28], [.84, .6], [.58, .72]], label: '历史岸线', labelAt: [.1, .8], dash: true }, labels: [{ at: [.18, .3], text: '示例盐滩', leaderTo: [.6, .55] }], reading: { label: '示例水面占比', value: 42, unit: '%', note: '示例实测' } } },
  E07: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'E07', before: { asset: 'a.jpg', date: '2000' }, after: { asset: 'b.jpg', date: '2018' }, mode: 'scan', scaleKm: 100, scalePx: 240, reading: { label: '示例东部', value: 0, unit: '%', note: '示例注' } } },
  E08: { id: 's', a: 0, b: 6, type: 'effect', ...SRC, params: { effect: 'E08', plates: [{ asset: 'a.jpg', date: '2000', value: 26 }, { asset: 'b.jpg', date: '2006', value: 17 }, { asset: 'c.jpg', date: '2014', value: 10 }, { asset: 'd.jpg', date: '2018', value: 8 }], scaleKm: 100, scalePx: 240, rings: [{ points: [[.55, .3], [.8, .28], [.84, .6], [.58, .72]], date: '2000' }], reading: { label: '示例水面', unit: '%', note: '示例实测' } } },
  E09: { id: 's', a: 0, b: 5, type: 'effect', ...SRC, params: { effect: 'E09', plates: [{ asset: 'a.jpg', altitudeKm: 3800 }, { asset: 'b.jpg', altitudeKm: 600 }, { asset: 'c.jpg', altitudeKm: 90 }], direction: 'dive', altitudeSource: '示例高度口径', focus: [.62, .5], reticle: { label: '示例湖' } } },
  E10: { id: 's', a: 0, b: 5, type: 'effect', asset: 'sat.jpg', ...SRC, params: { effect: 'E10', date: '2018', scaleKm: 100, scalePx: 240, from: { at: [.3, .62], label: '示例旧港' }, to: { at: [.72, .42], label: '示例水面' }, distanceKm: 95, tickKm: 10 } },
  E11: { id: 's', a: 0, b: 5, type: 'effect', asset: 'sat.jpg', ...SRC, params: { effect: 'E11', date: '2018', scaleKm: 100, scalePx: 240, claim: { label: '示例湖', note: '地图上仍标注为湖', polygon: [[.52, .26], [.82, .24], [.86, .62], [.56, .76]] }, reading: { label: '示例占比', value: 42, unit: '%', note: '影像测量' } } },
};

test('三批 38 条全部登记为已实现，客串分级正确', () => {
  assert.equal(EFFECT_IDS.length, 38);
  const GUEST = new Set(['D03', 'G04', 'B06']);
  for (const id of EFFECT_IDS) {
    const e = EFFECTS.find(x => x.id === id);
    assert.ok(e, `${id} 未登记`);
    assert.equal(e.status, 'implemented', `${id} status 应为 implemented`);
    assert.equal(e.compat, GUEST.has(id) ? 'guest' : 'universal', `${id} 分级不对`);
    assert.ok(e.shotTypes.length || id === 'J03', `${id} 缺 shotTypes`);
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
    // 第二批
    ['A05', s => { s.params.items = s.params.items.slice(0, 2); }, /3–6 条/],
    ['A05', s => { s.params.selected = 9; }, /selected/],
    ['L02', s => { delete s.params.items[0].label; }, /label 缺失/],
    ['C06', s => { s.params.threshold = -30; }, /未穿越阈值/],
    ['C06', s => { s.params.points = s.params.points.slice(0, 2); }, /至少 3/],
    ['C07', s => { s.params.bars[1].value = 0; }, /正数/],
    ['C07', s => { s.params.units.count = 9; }, /units.count/],
    ['C10', s => { s.params.total = 0; }, /total/],
    ['C10', s => { delete s.params.panels[0].asset; }, /空底/],
    ['D06', s => { s.params.underline.text = '不存在'; }, /子串/],
    ['D06', s => { delete s.params.who; }, /who 缺失/],
    ['E05', s => { s.params.regions = []; }, /假陆地/],
    ['E05', s => { s.params.origin = [1.4, .5]; }, /origin/],
    ['E05', s => { s.params.docs[0].to = [2, .5]; }, /docs\[0\].to/],
    ['F04', s => { s.params.panels = s.params.panels.slice(0, 3); }, /至少 4/],
    ['F04', s => { s.params.cols = 9; }, /cols/],
    ['H05', s => { s.params.items[0].at = 9; }, /镜内/],
    ['H05', s => { delete s.params.items[0].planned; }, /planned 缺失/],
    ['K04', s => { s.params.silences = [[2, 1]]; }, /silences\[0\]/],
    ['K04', s => { s.params.silences = [[1, 3], [2, 4]]; }, /不重叠/],
    ['K09', s => { s.params.cues[0].type = 'whoosh'; }, /不在拟音白名单/],
    ['K09', s => { s.params.cues = []; }, /cues 不能为空/],
    ['J03', s => { delete s.params.transition; }, /bandWipe/],
    ['J03', s => { s.params.wipeDur = 2; }, /wipeDur/],
    ['D03', s => { s.params.marks = []; }, /marks 不能为空/],
    ['G04', s => { s.params.marks[0].focus = [1.4, .5]; }, /focus/],
    ['B06', s => { s.params.title = '一二三四五六七'; }, /2–6 字/],
    ['E06', s => { s.params.showDate = true; delete s.params.date; }, /showDate/],
    ['E06', s => { delete s.params.scalePx; }, /scalePx 缺失/],
    ['E09', s => { delete s.params.altitudeSource; }, /altitudeSource/],
    ['E06', s => { s.params.grade = 'neon'; }, /grade/],
    ['E07', s => { delete s.params.after.asset; }, /after\.asset/],
    ['E08', s => { s.params.plates = s.params.plates.slice(0, 2); }, /≥3 期/],
    ['E08', s => { s.params.plates[1].date = '1999'; }, /同向/],
    ['E09', s => { s.params.plates[1].altitudeKm = 9000; }, /单调/],
    ['E10', s => { s.params.tickKm = 200; }, /tickKm/],
    ['E11', s => { s.params.claim.polygon = [[.1, .1], [.2, .2]]; }, /≥3 个点/],
    ['I02', s => { s.params.speed = 200; }, /speed/],
    ['I02', s => { s.params.blend = 1; }, /blend/],
    ['I02', s => { delete s.asset; }, /asset 缺失/],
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

test('每条效果三包可渲染且有文字/图形上屏（J03 色带转场不在卫星包转场集，跳过该包）', () => {
  for (const id of EFFECT_IDS) {
    for (const pack of ['caption-news', 'aurora-night', 'satellite-briefing']) {
      if (id === 'J03' && pack === 'satellite-briefing') continue;
      const shot = structuredClone(VALID_SHOTS[id]);
      const film = { version: 1, meta: {
        titleZh: '示例标题', titleEn: 'EXAMPLE', bugZh: '示例新闻', bugTopicZh: '示例',
        dur: 6, fps: 30, width: 1920, height: 1080, pack,
      }, theme: defaultTheme(PACKS[pack]), shots: [shot], captions: [] };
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
    titleZh: '示例', titleEn: 'EX', bugZh: '示例新闻', bugTopicZh: '示例',
    dur: 4, fps: 30, width: 1920, height: 1080,
  }, theme: defaultTheme(PACKS['caption-news']),
  shots: [{ id: 's', a: 0, b: 4, type: 'effect', params: { effect: 'Z99' } }], captions: [] };
  const { canvas } = mockCanvas();
  const engine = createEngine(canvas, film, { autoRedraw: false });
  assert.throws(() => engine.render(1), /不是 type:effect 可引用效果/);
  assert.ok(EFFECT_SHOT_IDS.length === 35);
});

test('K09 cue 类型表与包白名单同口径', () => {
  for (const pack of Object.values(PACKS)) {
    assert.deepEqual([...FOLEY_CUE_TYPES].sort(), [...pack.sound.allowedEvents].sort());
  }
});

test('K04 静默窗口须 music.silences 覆盖（validateFilm 主路径）', () => {
  const base = {
    version: 1, theme: defaultTheme(PACKS['caption-news']),
    meta: { titleZh: '示例', titleEn: 'EX', bugZh: '示例新闻', bugTopicZh: '示例', dur: 6, fps: 30, width: 1920, height: 1080 },
    voice: { starts: {} },
    shots: [structuredClone(VALID_SHOTS.K04)],
    captions: [{ id: 'c1', textOnly: true, t0: 0.2, t1: 2.4, zh: '示例字幕', en: 'example' }],
    music: { bpm: 120, chords: [[0, 6, 'A', 'm']], thin: [], silences: [], hits: {}, foley: [] },
  };
  const bad = validateFilm(structuredClone(base));
  assert.match(bad.errors.join('\n'), /K04.*music\.silences 覆盖/);
  const good = structuredClone(base);
  good.music.silences = [[1.2, 2.0], [3.6, 4.2]];
  const ok = validateFilm(good);
  assert.doesNotMatch(ok.errors.join('\n'), /K04/);
});

test('J03 色带擦除双镜合成可渲染', () => {
  const film = { version: 1, meta: {
    titleZh: '示例', titleEn: 'EX', bugZh: '示例新闻', bugTopicZh: '示例',
    dur: 6, fps: 30, width: 1920, height: 1080,
  }, theme: defaultTheme(PACKS['caption-news']), shots: [
    { id: 'a', a: 0, b: 2, type: 'photo', asset: 'a.jpg', credit: '示例' },
    structuredClone(VALID_SHOTS.J03),
  ], captions: [] };
  const { canvas, calls } = mockCanvas();
  const engine = createEngine(canvas, film, {
    imageLoader: async () => ({ width: 1920, height: 1080 }), autoRedraw: false,
  });
  engine.render(2.15); // 擦除中段：双镜+色带
  assert.ok(calls.length > 30);
  assert.ok(engine.events().some(e => e.type === 'card'));
});
