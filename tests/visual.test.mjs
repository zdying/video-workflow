// tests/visual.test.mjs — 视觉系统锁定（node --test）
// 默认视觉 = 实拍科普、数据只做叠层（半透明面板叠全幅实拍 + 色义 + 暖调色）；深蓝星尘是变体包
// pack:'aurora-night'，须显式选用。选题 kind 不在共享库，在示例工程
// examples/rebuild-aurora/custom.js 注册；地图/文件 fail-closed（无真实底图/
// bbox 抛错）；freeze 时间码 chip 默认开；字幕本技能规范参数锁定。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createEngine } from '../lib/caption-news.js';
import { PACKS, defaultTheme } from '../lib/packs.mjs';
const CAPTION_PARAMS = PACKS['caption-news'].caption.params;
const VISUAL_PARAMS = PACKS['caption-news'].tokens;
const TRANSITIONS = PACKS['caption-news'].transitions;
const FLASH_PARAMS = PACKS['caption-news'].grade.flash;

function mockCanvas(width = 1920, height = 1080) {
  const calls = [];
  const grad = () => ({ addColorStop: (o, c) => calls.push(['stop', o, c]) });
  const ctx = {
    canvas: null,
    measureText: s => ({
      width: [...String(s)].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 40 : 22), 0),
      actualBoundingBoxAscent: 60, actualBoundingBoxDescent: 8,
    }),
    createLinearGradient: (...a) => { calls.push(['linGrad', ...a]); return grad(); },
    createRadialGradient: (...a) => { calls.push(['radGrad', ...a]); return grad(); },
  };
  for (const m of ['save', 'restore', 'translate', 'scale', 'rotate', 'clip', 'beginPath',
    'rect', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'ellipse',
    'closePath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'drawImage',
    'setTransform', 'setLineDash']) {
    ctx[m] = (...a) => calls.push([m, ...a.map(v => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))]);
  }
  const canvas = { width, height, getContext: () => ctx };
  ctx.canvas = canvas;
  const prox = new Proxy(ctx, {
    set(o, k, v) { calls.push(['set', k, typeof v === 'object' ? 'gradient' : v]); o[k] = v; return true; },
  });
  canvas.getContext = () => prox;
  return { canvas, calls };
}
const hashCalls = calls => createHash('sha256').update(JSON.stringify(calls)).digest('hex').slice(0, 16);
const stylesOf = calls => calls.filter(c => c[0] === 'set').map(c => String(c[2]));
const textsOf = calls => calls.filter(c => c[0] === 'fillText').map(c => String(c[1]));

function filmWith(shots, captions = [], meta = {}) {
  const pack = PACKS[meta.pack] || PACKS['caption-news'];
  return { version: 1, meta: {
    titleZh: '示例', titleEn: 'EXAMPLE', bugZh: '示例新闻', bugTopicZh: '示例',
    dur: 40, fps: 30, width: 1920, height: 1080, ...meta,
  }, theme: defaultTheme(pack), shots, captions };
}
function engineFor(shots, captions, opts = {}) {
  const { canvas, calls } = mockCanvas(opts.canvasWidth, opts.canvasHeight);
  const engine = createEngine(canvas, filmWith(shots, captions, opts.meta), {
    imageLoader: async () => ({ width: 1920, height: 1080 }),
    autoRedraw: false, ...opts.engine,
  });
  return { engine, calls };
}
const LEDGER_SHOT = [{ id: 's', a: 0, b: 4, type: 'ledger', params: { rows: [] } }];

test('默认视觉 = 实拍叠层（默认包 tokens）', () => {
  assert.equal(VISUAL_PARAMS.name, 'overlay');
  assert.equal(VISUAL_PARAMS.bgMid, '#151512', '面板色，不作整镜纯色底');
  assert.equal(VISUAL_PARAMS.overlayPanelAlpha, 0.62, '数据/示意半透明面板叠实拍');
  assert.equal(VISUAL_PARAMS.archiveMainWidth, 0.70, '低清档案清晰主画面约 70% 宽');
  assert.equal(VISUAL_PARAMS.starCount, 0, '默认无星尘');
  assert.equal(VISUAL_PARAMS.rowBandAlpha, 0, '默认无逐行半透明条带');
  assert.equal(VISUAL_PARAMS.scanAlpha, 0, '默认无扫描光带');
  assert.equal(VISUAL_PARAMS.glowAlpha, 0);
  assert.equal(VISUAL_PARAMS.warm, 0.06, '6% 暖 soft-light');
  assert.equal(VISUAL_PARAMS.warmDocument, 0.04);
  assert.deepEqual([...VISUAL_PARAMS.accents], ['#FFC21A', '#FF4A3D', '#8D8B83', '#5E5C55'],
    '色义：honey=要点/增益、red=损失、grey=标签、#5E5C55=不重要的条');
  assert.equal(VISUAL_PARAMS.particleSlope, 0, '粒子默认水平流');
  assert.ok(Object.isFrozen(VISUAL_PARAMS));
  assert.equal(engineFor(LEDGER_SHOT).engine.tokens.name, 'overlay', '不写 pack 即默认包');
});

test('aurora-night 是显式变体包，不是默认；meta.look 抛错', () => {
  const A = PACKS['aurora-night'].tokens;
  assert.equal(A.bgMid, '#0B1020');
  assert.equal(A.starCount, 200);
  assert.equal(A.rowBandAlpha, 0.08);
  assert.equal(A.rowBarWidth, 26);
  assert.equal(A.scanAlpha, 0.16);
  assert.deepEqual([...A.accents], ['#3DFF7A', '#FF5A5A', '#5AA2FF', '#FF8FD6', '#FFC21A']);
  assert.equal(engineFor(LEDGER_SHOT, [], { meta: { pack: 'aurora-night' } }).engine.tokens.name, 'aurora-night');
  assert.throws(() => engineFor(LEDGER_SHOT, [], { meta: { look: 'ledger' } }), /meta\.look 已删除/);
});

test('字幕规范参数锁定（规范版）', () => {
  assert.equal(CAPTION_PARAMS.chunkStagger, 0.22);
  assert.equal(CAPTION_PARAMS.chunkIn, 0.38);
  assert.equal(CAPTION_PARAMS.scaleFrom, 1.12);
  assert.equal(CAPTION_PARAMS.overshoot, 0, '无过冲防发闪');
  assert.equal(CAPTION_PARAMS.highlightWipe, 0.30);
  assert.equal(CAPTION_PARAMS.highlightDelay, 0.30);
  assert.equal(CAPTION_PARAMS.enFade, 0.40);
  assert.equal(CAPTION_PARAMS.leadIn, 0.2);
  assert.equal(CAPTION_PARAMS.holdAfter, 0.4);
  assert.equal(CAPTION_PARAMS.zhSize, 88);
  assert.equal(CAPTION_PARAMS.enSize, 44);
  assert.equal(CAPTION_PARAMS.x, 120);
  assert.equal(CAPTION_PARAMS.zhY, 948);
  assert.equal(CAPTION_PARAMS.enY, 1014);
  assert.equal(CAPTION_PARAMS.minFit, 0.82, '长句缩小下限');
  assert.equal(CAPTION_PARAMS.shadowBlur, 20, '20px 软阴影（单层防重影）');
  assert.equal(CAPTION_PARAMS.honey, '#FFC21A');
  assert.equal(CAPTION_PARAMS.ivory, '#F7F5EF');
  assert.equal(CAPTION_PARAMS.ink, '#0E0E0C');
  assert.equal(CAPTION_PARAMS.red, '#FF4A3D');
  assert.equal(CAPTION_PARAMS.grey, '#8D8B83');
  assert.equal(CAPTION_PARAMS.panel, '#151512');
});

test('drawCover 只产原帧不叠标题', () => {
  const captions = [{ id: 'c1', t0: 0, t1: 3, zh: '信号跑一趟，要{整整一天}', en: 'A full day.' }];
  const { engine } = engineFor(LEDGER_SHOT, captions, { meta: { cover: { at: 1 } } });
  const texts = engine.drawCover();
  assert.ok(!texts.some(x => x.id === 'cover-title'), '默认封面不得叠加标题');
  assert.ok(texts.some(x => x.id === 'cap:c1'), '默认封面为原帧，含一句字幕');
  assert.ok(texts.some(x => x.id === 'bug'), '默认封面为原帧，含左上角标');
});

test('hook 大数字版式参数：默认不变、显式参数生效', () => {
  const base = { kicker: '2026年前11个月，美国企业以AI为由宣布裁员',
    value: 142393, unit: '%', subject: '个岗位' };
  const render = params => {
    const { engine, calls } = engineFor(
      [{ id: 'S01', a: 0, b: 4, type: 'hook', source: '示例', params }], []);
    engine.render(2);
    return calls;
  };
  const implicit = render(base);
  const explicit = render({ ...base, kickerGap: 85.84, blockPadX: 22,
    blockPadRight: 26, unitGap: 22, unitInBlock: true, subjectGap: 56 });
  assert.equal(hashCalls(explicit), hashCalls(implicit), '显式写默认值应与不写逐调用一致');

  // 用户定版口径：说明行贴黄块（kickerGap 38）、黄块只包数字、
  // 单位/主题词在黄块外紧贴（间距 18）
  const tuned = render({ ...base, unit: '', kickerGap: 38, blockPadX: 22,
    blockPadRight: 22, unitGap: 18, unitInBlock: false, subjectGap: 18 });
  const kickerAt = tuned.find(c => c[0] === 'translate' && c[1] === 120 && c[2] > 400 && c[2] < 600);
  assert.ok(Math.abs(kickerAt[2] - 500) < 1, `说明行基线应贴到黄块上方约 500，实际 ${kickerAt[2]}`);
  const block = tuned.find(c => c[0] === 'fillRect' && c[1] === -22 && c[3] > 100 && c[4] > 200);
  const subjectAt = tuned.filter(c => c[0] === 'translate' && c[2] === 742).at(-1);
  assert.equal(subjectAt[1], 120 + block[3] + 18, '主题词应紧贴黄块外 18px');

  const outsideUnit = render({ ...base, unit: '个岗位', subject: '',
    blockPadRight: 22, unitGap: 18, unitInBlock: false });
  const unitText = outsideUnit.find(c => c[0] === 'fillText' && c[1] === '个岗位');
  const block2 = outsideUnit.find(c => c[0] === 'fillRect' && c[1] === -22 && c[3] > 100 && c[4] > 200);
  assert.equal(unitText[2], -22 + block2[3] + 18, '块外单位应紧贴黄块外 18px');
});

test('转场固定集（集外抛错）', () => {
  assert.deepEqual([...TRANSITIONS],
    ['hardCut', 'flash', 'cardSlide', 'splitOpen', 'gridRise', 'punchIn', 'mask', 'bandWipe']);
  const { engine } = engineFor([{ id: 's', a: 0, b: 4, type: 'ledger',
    params: { rows: [], transition: 'dissolve' } }]);
  assert.throws(() => engine.render(1), /不在 caption-news 包转场集/);
});

test('共享库只留通用组件，选题 kind 不在共享库', () => {
  const { engine } = engineFor(LEDGER_SHOT);
  for (const name of ['captionCard', 'bug', 'sourceTag', 'credit', 'veil', 'ledger', 'num',
    'bigNumber', 'hook', 'footage', 'photo', 'lineChart', 'barChart', 'ledgerCard', 'dataRows',
    'split', 'grid', 'freeze', 'mapRoute', 'documentHighlight', 'titleCard', 'endCard',
    'drawCover', 'lowerThird', 'backdrop', 'particleField', 'flowArrows', 'fieldLines',
    'discImage', 'diagramLabel', 'annotate', 'rowBand', 'scanBand', 'chipLabel', 'glowDisc']) {
    assert.equal(typeof engine.components[name], 'function', `components.${name} 应为函数`);
  }
  for (const name of ['excitedAtoms', 'solarWind', 'magnetosphere', 'reconnection', 'burst',
    'spiralDescent', 'auroralOval', 'altitudeRuler', 'terrain']) {
    assert.equal(engine.components[name], undefined, `选题 kind ${name} 不应在共享库`);
  }
  const bad = engineFor([{ id: 'w', a: 0, b: 4, type: 'custom', params: { kind: 'solarWind' } }]);
  bad.engine.render(1);
  assert.ok(textsOf(bad.calls).some(s => s.includes('未注册')), '未注册 kind 应画报错面板');
});

test('选题 kind 在示例 custom.js 注册后可渲染（aurora-night）', async () => {
  const { register } = await import('../examples/rebuild-aurora/custom.js');
  const customShots = {};
  register((name, fn) => { customShots[name] = fn; });
  for (const name of ['auroraHook', 'auroraWind', 'auroraMagnetosphere', 'excitedAtoms',
    'solarWind', 'magnetosphere', 'reconnection', 'burst', 'spiralDescent',
    'auroralOval', 'altitudeRuler']) {
    assert.equal(typeof customShots[name], 'function', `custom.js 应注册 ${name}`);
  }
  const shots = [
    { id: 'wind', a: 0, b: 5, type: 'custom', params: { kind: 'solarWind',
      source: { label: '太阳', labelX: 210, labelY: 150 }, streamLabel: '太阳风',
      target: { label: '地球', at: 1 } } },
    { id: 'atoms', a: 5, b: 10, type: 'custom', params: { kind: 'excitedAtoms',
      leftLabel: '电子', rightLabel: '氧 O · 氮 N' } },
    { id: 'color', a: 10, b: 15, type: 'ledger', params: { titleZh: '颜色从哪里来', rows: [
      { label: '氧', detail: '100–200 km', result: '绿色', color: '#3DFF7A' },
      { label: '氧', detail: '200 km 以上', result: '红色', color: '#FF5A5A' },
      { label: '氮', detail: '高层大气', result: '蓝色', color: '#5AA2FF' },
      { label: '氮', detail: '幕布下缘', result: '粉红', color: '#FF8FD6' },
    ] } },
  ];
  const { engine, calls } = engineFor(shots, [], {
    meta: { pack: 'aurora-night' }, engine: { customShots },
  });
  for (const t of [2.5, 7.5, 13.5]) {
    calls.length = 0; engine.render(t); const h1 = hashCalls(calls);
    calls.length = 0; engine.render(t);
    assert.equal(hashCalls(calls), h1, `t=${t} 确定性 render(t)`);
    calls.length = 0; engine.render(t + .37);
    assert.notEqual(hashCalls(calls), h1, `t=${t} 应有动画差异`);
  }
  calls.length = 0; engine.render(2.5);
  const stops = calls.filter(c => c[0] === 'stop').map(c => String(c[2]));
  assert.ok(stops.includes('#0B1020'), 'aurora-night 应有深蓝渐变色标');
  assert.ok(calls.filter(c => c[0] === 'arc').length > 150, '星尘+粒子应大量绘制');
  calls.length = 0; engine.render(13.5);
  const styles = stylesOf(calls);
  for (const col of ['#3DFF7A', '#FF5A5A', '#5AA2FF', '#FF8FD6']) {
    assert.ok(styles.includes(col), `应画彩色标记条 ${col}`);
  }
  const stops2 = calls.filter(c => c[0] === 'stop').map(c => String(c[2]));
  assert.ok(stops2.some(c => c.includes('rgba(247,245,239,0.08)')), '应有半透明条带');
  assert.ok(stops2.some(c => c.includes('rgba(255,194,26,0.16)')), '应有扫描光带');
});

test('太阳风方向：slope 0、粒子 x 随 t 增大（水平向右）、箭头向右', async () => {
  const { register } = await import('../examples/rebuild-aurora/custom.js');
  const customShots = {};
  register((name, fn) => { customShots[name] = fn; });
  const shots = [{ id: 'wind', a: 0, b: 10, type: 'custom', params: { kind: 'auroraWind',
    origin: 0, sunLabel: '太阳', streamLabel: '太阳风', earthLabel: '地球', earthAt: 100 } }];
  const { engine, calls } = engineFor(shots, [], {
    meta: { pack: 'aurora-night' }, engine: { customShots },
  });
  // 通用粒子原语直测（太阳风同参数 slope:0/dir:1）：同序粒子逐个比对，
  // 全场质心因回绕恒定不能用；短间隔内绝大多数粒子 x 应增大（水平向右）。
  const xsAt = t => {
    calls.length = 0;
    engine.components.particleField({ t, t0: 0, count: 170, x: 620, y: 70, w: 1300, h: 760,
      speed: 520, seed: 17, size: 3.2, alpha: 1, lanes: 7, slope: 0, dir: 1 });
    const pts = calls.filter(c => c[0] === 'arc');
    assert.ok(pts.length > 100, `粒子应大量绘制，实际 ${pts.length}`);
    return pts.map(c => c[1]);
  };
  const xa = xsAt(2.0), xb = xsAt(2.1);
  assert.equal(xb.length, xa.length);
  const deltas = xa.map((x, i) => xb[i] - x).filter(d => Math.abs(d) < 200); // 排除回绕
  const right = deltas.filter(d => d > 1).length;
  assert.ok(right > deltas.length * 0.9,
    `太阳风粒子应水平向右（源左→目标右）：${right}/${deltas.length} 向右`);
  calls.length = 0; engine.render(2.0);
  const segs = [];
  for (let i = 0; i < calls.length - 1; i++) {
    if (calls[i][0] === 'moveTo' && calls[i + 1][0] === 'lineTo') segs.push([calls[i], calls[i + 1]]);
  }
  assert.ok(segs.some(([m, l]) => l[1] - m[1] > 100 && Math.abs(l[2] - m[2]) < 1),
    '应有水平向右的流向箭头');
  assert.equal(PACKS['aurora-night'].tokens.particleSlope, 0);
});

test('ledger 默认半透明面板叠全幅实拍：面板色 + 色义，无深蓝/条带/扫描', async () => {
  const shot = { id: 's', a: 0, b: 5, type: 'ledger',
    params: { titleZh: '账本', bgAsset: 'assets/river.jpg', rows: [
      { label: '损失', value: -30, unit: '万箱', loss: true },
      { label: '补回', value: 36, unit: '万箱', hot: true },
      { label: '其他', value: 5, unit: '万箱' },
    ] } };
  const { engine, calls } = engineFor([shot]);
  await engine.ready;
  engine.render(3);
  const styles = stylesOf(calls);
  assert.ok(calls.some(c => c[0] === 'drawImage'), '底图实拍应全幅绘制');
  assert.ok(styles.includes('rgba(21,21,18,0.62)'), '半透明叠层面板 rgba(21,21,18,0.62)');
  assert.ok(!styles.includes('#151512'), '不得整镜纯色账本底');
  assert.ok(styles.includes('#FF4A3D'), '红 = 损失');
  assert.ok(styles.includes('#FFC21A'), 'honey = 要点');
  assert.ok(!styles.includes('#0B1020'), '默认不应出现深蓝');
  const stops = calls.filter(c => c[0] === 'stop').map(c => String(c[2]));
  assert.ok(!stops.some(c => c.includes('rgba(247,245,239,0.08)')), '默认无半透明条带');
  assert.ok(!stops.some(c => c.includes('rgba(255,194,26,0.16)')), '默认无扫描光带');
});

test('ledger 入场无速度线横闪（背景静止）', () => {
  const { engine, calls } = engineFor([{ id: 's', a: 0, b: 5, type: 'ledger',
    params: { titleZh: '账本', rows: [] } }]);
  engine.render(0.02);
  const styles = stylesOf(calls);
  assert.ok(!styles.some(c => c.startsWith('rgba(255,194,26,')), '入场不应画金色速度线');
});

test('freeze：黄角框 + 时间码 chip 默认开，显式 false 才关', () => {
  const on = engineFor([{ id: 'f', a: 0, b: 4, type: 'freeze', asset: 'x.jpg',
    params: { freezeAt: .5, focus: [960, 440], box: [800, 500] } }]);
  on.engine.render(2);
  assert.ok(stylesOf(on.calls).includes('#FFC21A'), '应画黄色角框');
  assert.ok(/\d{2}:\d{2}/.test(textsOf(on.calls).join('')), '时间码 chip 默认开');
  const off = engineFor([{ id: 'f', a: 0, b: 4, type: 'freeze', asset: 'x.jpg',
    params: { freezeAt: .5, timecodeChip: false } }]);
  off.engine.render(2);
  assert.ok(!textsOf(off.calls).some(s => /^\d{2}:\d{2}/.test(s)), '显式 false 才关');
});

test('地图 fail-closed：无真实底图/几何抛错，有 regions 才画', () => {
  const bad = engineFor([{ id: 'map', a: 0, b: 5, type: 'mapRoute',
    params: { route: [[.2, .7], [.8, .3]], points: [{ x: .2, y: .7, label: '源头' }] } }]);
  assert.throws(() => bad.engine.render(2), /缺真实地图/);
  const badProj = engineFor([{ id: 'map', a: 0, b: 5, type: 'mapRoute', asset: 'map.png',
    params: { projection: 'Mercator', mapSource: 'Natural Earth' } }]);
  assert.throws(() => badProj.engine.render(2), /Albers/);
  const noSource = engineFor([{ id: 'map', a: 0, b: 5, type: 'mapRoute', asset: 'map.png', params: {} }]);
  assert.throws(() => noSource.engine.render(2), /mapSource/);
  const ok = engineFor([{ id: 'map', a: 0, b: 5, type: 'mapRoute', params: {
    titleZh: '分布', projection: 'Albers',
    regions: [
      { name: '甲', points: [[.15, .3], [.45, .3], [.45, .65], [.15, .65]], value: 16, subject: true },
      { name: '乙', points: [[.5, .3], [.85, .3], [.85, .65], [.5, .65]] },
    ],
    scale: { hue: 'red', min: 0, max: 20 },
    points: [{ x: .3, y: .45, label: '甲地', at: .2 }],
  } }]);
  const tx = ok.engine.render(3);
  assert.ok(Array.isArray(tx));
  assert.ok(stylesOf(ok.calls).includes('#FFC21A'), '主体区域黄描边');
  for (const item of tx.filter(i => i.id.startsWith('map:'))) {
    assert.ok(item.x0 >= 0 && item.x1 <= 1920 && item.y0 >= 0 && item.y1 <= 1080,
      `地图标签应入画：${JSON.stringify(item)}`);
  }
});

test('文件 fail-closed：缺真实页面图或 bbox 抛错，齐全才画', () => {
  const noAsset = engineFor([{ id: 'doc', a: 0, b: 5, type: 'document',
    params: { marks: [{ x: .1, y: .3, w: .7, h: .07 }] } }]);
  assert.throws(() => noAsset.engine.render(2), /缺真实文件页面图/);
  const noMarks = engineFor([{ id: 'doc', a: 0, b: 5, type: 'document', asset: 'page.png', params: {} }]);
  assert.throws(() => noMarks.engine.render(2), /bbox/);
  const ok = engineFor([{ id: 'doc', a: 0, b: 5, type: 'document', asset: 'page.png',
    params: { marks: [{ x: .11, y: .30, w: .78, h: .07, at: .3, dur: .45 }],
      big: { value: 40, label: '底线' } } }]);
  ok.engine.render(3);
  assert.ok(ok.calls.some(c => c[0] === 'set' && c[1] === 'globalCompositeOperation'
    && c[2] === 'multiply'), '荧光高亮 multiply 扫过');
});

test('clause-only 字幕进引擎抛错（不静默丢弃）；编译后字幕可画', () => {
  const shots = [{ id: 's', a: 0, b: 6, type: 'ledger', params: { rows: [] } }];
  assert.throws(() => engineFor(shots,
    [{ id: 'C01', clause: { line: 'L01', startWord: 0, endWord: 3 }, zh: '先说，{结论}', en: 'First.' }]),
    /缺 t0\/t1/);
  const { engine, calls } = engineFor(shots,
    [{ id: 'C01', t0: 0.5, t1: 4, zh: '先说，{结论}', en: 'First the verdict.' }]);
  engine.render(2);
  assert.ok(textsOf(calls).some(s => s.includes('结论')), '字幕应上屏');
  assert.ok(engine.events().every(e => e.type !== 'whoosh'), '拟音表无 whoosh');
});

test('白闪强度上限锁定：不透明度 ≤0.30，转场帧不整幅纯白', () => {
  assert.equal(FLASH_PARAMS.alphaMax, 0.30, '白闪不透明度上限规范值');
  const { engine, calls } = engineFor([{ id: 's', a: 0, b: 4, type: 'ledger',
    params: { rows: [], transition: 'flash' } }]);
  // 转场白闪 dur=0.07：切点后逐帧取白色覆盖 alpha，任一帧不得超上限
  const alphas = [];
  for (const t of [0.001, 1 / 30, 2 / 30, 0.06]) {
    calls.length = 0; engine.render(t);
    for (const st of stylesOf(calls)) {
      const m = /^rgba\(255,255,255,([\d.]+)\)$/.exec(st);
      if (m) alphas.push(Number(m[1]));
    }
  }
  assert.ok(alphas.length > 0, '转场白闪应实际绘制白色覆盖');
  assert.ok(Math.max(...alphas) <= FLASH_PARAMS.alphaMax + 1e-9,
    `白闪 alpha ${Math.max(...alphas)} 不得超过上限 ${FLASH_PARAMS.alphaMax}`);
});


test('低清档案版式：同源模糊铺满 + 约70%宽清晰主画面 + 下部叠层条', async () => {
  const { engine, calls } = engineFor([{ id: 's', a: 0, b: 5, type: 'footage',
    asset: 'frames/archive/f', credit: '示例 · 公共领域',
    params: { frames: 150, pattern: 'frames/archive/f_{i:03d}.jpg', layout: 'archive', zoom: [1, 1],
      stripRows: [
        { label: '上游来水', value: 420, unit: '亿m³' },
        { label: '沿途取水', value: -80, unit: '亿m³', loss: true },
        { label: '入海水量', value: 300, unit: '亿m³', hot: true },
      ] } }]);
  const tx = await engine.preload(2);
  const styles = stylesOf(calls);
  assert.ok(styles.some(v => v.includes('blur(28px)')), '背景应同源模糊铺满');
  const main = calls.filter(c => c[0] === 'drawImage' && Math.abs(c[4] - 1344) < 2);
  assert.ok(main.length > 0, `清晰主画面应约 1344px 宽（70%），drawImage=${JSON.stringify(calls.filter(c => c[0] === 'drawImage'))}`);
  assert.ok(tx.some(x => x.id === 'archive-strip:2'), '下部叠层条应登记文本');
  assert.ok(textsOf(calls).some(v => v.includes('入海水量')), '叠层条标签上屏');
});

test('360p 低清按 640×360 实际绘制：1920×1080 坐标等比缩放', () => {
  const { engine, calls } = engineFor(LEDGER_SHOT, [], {
    canvasWidth: 640, canvasHeight: 360,
  });
  engine.render(1);
  const transforms = calls.filter(c => c[0] === 'setTransform');
  assert.ok(transforms.some(c => c[1] === 0.33 && c[4] === 0.33),
    `应以约 1/3 缩放绘制，实际 transforms=${JSON.stringify(transforms)}`);
});
