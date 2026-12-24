// 字幕新闻编辑器（技能内置版）：原生 JS 无框架，任何 Agent 跑 cn.py editor 即可启动。
// 预览就是导出视频那套 canvas 引擎（../lib/caption-news.js + 工程 custom.js），
// 素材走工程 .editor/proxy/ 480px 代理帧。状态就是一份 project JSON，
// 保存 POST /api/save 写回 film.json + CHANGES.json；POST 不通时下载两个文件。
const params = new URLSearchParams(location.search);
const projectBase = (params.get('project') || '/project/').replace(/\/?$/, '/');
const libUrl = params.get('lib') || new URL('../lib/caption-news.js', import.meta.url).href;
const $ = (s) => document.querySelector(s);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clone = (v) => structuredClone(v);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const isDesktop = () => matchMedia('(min-width: 1024px)').matches;

const RATIOS = [
  { key: 'ratio169', label: '16:9', w: 16, h: 9, pxW: 1920, pxH: 1080 },
  { key: 'ratio43', label: '4:3', w: 4, h: 3, pxW: 1440, pxH: 1080 },
  { key: 'ratio34', label: '3:4', w: 3, h: 4, pxW: 1080, pxH: 1440 },
];
const THEME_FIELDS = [
  { key: 'zhSize', label: '中文字号', min: 40, max: 140, step: 1 },
  { key: 'enSize', label: '英文字号', min: 20, max: 90, step: 1 },
  { key: 'chunkGap', label: '分句间距', min: 0, max: 80, step: 1 },
  { key: 'keywordGap', label: '高亮间距', min: 0, max: 80, step: 1 },
  { key: 'keywordPad', label: '高亮内边距', min: 0, max: 40, step: 1 },
  { key: 'x', label: '字幕左边距', min: 0, max: 480, step: 2 },
  { key: 'zhY', label: '中文字幕位置', min: 640, max: 1060, step: 2 },
  { key: 'enY', label: '英文字幕位置', min: 700, max: 1072, step: 2 },
];
const THEME_COLORS = [
  { key: 'honey', label: '高亮色' }, { key: 'ivory', label: '中文字色' },
  { key: 'ink', label: '高亮字色' },
];
// theme.colors 三色是 rgba 字符串：颜色选择器只改 RGB，保留原 alpha
const THEME_GROUP_COLORS = [
  { key: 'dim', label: '次级文字色' }, { key: 'rule', label: '规则线色' },
  { key: 'margin', label: '边距色' },
];
const parseRgba = (v) => {
  const m = String(v || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  const h = String(v || '').match(/^#([0-9a-f]{6})$/i);
  if (h) return { r: parseInt(h[1].slice(0, 2), 16), g: parseInt(h[1].slice(2, 4), 16),
                  b: parseInt(h[1].slice(4, 6), 16), a: 1 };
  return { r: 0, g: 0, b: 0, a: 1 };
};
const rgbaHex = (v) => { const { r, g, b } = parseRgba(v);
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join(''); };
const withRgb = (v, hex) => { const { a } = parseRgba(v); const n = parseRgba(hex);
  return `rgba(${n.r},${n.g},${n.b},${a})`; };
const TABS = [['script', '文稿'], ['voice', '配音'], ['captions', '字幕'],
  ['theme', '主题'], ['cover', '封面'], ['shot', '镜头']];
// 配音页音色清单与 tools/editor.py VOICE_OPTIONS 同一份口径
const VOICE_OPTIONS = [
  ['bm_george', 'George · 英式男声（默认）'], ['bm_lewis', 'Lewis · 英式男声'],
  ['bm_daniel', 'Daniel · 英式男声'], ['bf_emma', 'Emma · 英式女声'],
  ['bf_isabella', 'Isabella · 英式女声'], ['am_michael', 'Michael · 美式男声'],
  ['am_fenrir', 'Fenrir · 美式男声'], ['af_heart', 'Heart · 美式女声'],
  ['af_bella', 'Bella · 美式女声'], ['zf_xiaoxiao', '晓晓 · 中文女声'],
  ['zm_yunyang', '云扬 · 中文男声'],
];
const VOICE_LANGS = [['en-gb', '英语（英式）'], ['en-us', '英语（美式）'], ['cmn', '中文']];
// 页签解锁：有 script 才有文稿/配音页（第 1 步起）；meta.stage<4 时
// 字幕/主题/封面/镜头置灰（第 4 步分镜起可用）；旧工程无 stage/script
// 只显示原有页签且全可用，不报错。
function tabState(key) {
  const stage = project?.meta?.stage;
  if (key === 'script') return { visible: !!project?.script, enabled: !!project?.script };
  if (key === 'voice') return { visible: !!(project?.script || project?.voiceConfig),
    enabled: !!(project?.script || project?.voiceConfig) };
  if (typeof stage === 'number' && stage < 4)
    return { visible: true, enabled: false, note: '第 4 步分镜起可用' };
  if (key === 'captions') return { visible: true, enabled: !!project?.captions?.length,
    note: '还没有字幕条' };
  if (key === 'cover' || key === 'shot') return { visible: true,
    enabled: !!project?.shots?.length, note: '还没有镜头' };
  return { visible: true, enabled: true };
}

// ---------- 字幕 zh：输入框直接写 {} 标高亮（可多个），列表/预览渲染时不显示花括号 ----------
const plainZh = (zh) => String(zh || '').replace(/[{}]/g, '');
// ---------- diff + 大白话 + 待重做（与 tools/editor.py 同口径，服务端为准） ----------
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
function diffValues(oldV, newV, path = '') {
  if (Object.is(oldV, newV) || JSON.stringify(oldV) === JSON.stringify(newV)) return [];
  if (path === 'voiceConfig.pauseNormal' || path === 'voiceConfig.pauseBeat')
    return [{ path, oldValue: oldV ?? null, newValue: newV ?? null }];
  if (Array.isArray(oldV) && Array.isArray(newV)) {
    const out = [];
    for (let i = 0; i < Math.max(oldV.length, newV.length); i++) {
      const item = newV[i] ?? oldV[i];
      const id = path === 'shots' && isObj(item) && item.id ? item.id : i;
      out.push(...diffValues(oldV[i], newV[i], `${path}[${id}]`));
    }
    return out;
  }
  if (isObj(oldV) && isObj(newV)) {
    return [...new Set([...Object.keys(oldV), ...Object.keys(newV)])]
      .flatMap((k) => diffValues(oldV[k], newV[k], path ? `${path}.${k}` : k));
  }
  return [{ path, oldValue: oldV ?? null, newValue: newV ?? null }];
}
const fmtVal = (v) => {
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (typeof v === 'boolean') return v ? '开' : '关';
  if (typeof v === 'string') return v.length > 36 ? `「${v.slice(0, 36)}…」` : `「${v}」`;
  return v == null ? '（空）' : JSON.stringify(v);
};
const FIELD_LABEL = Object.fromEntries(
  [...THEME_FIELDS, ...THEME_COLORS, ...THEME_GROUP_COLORS].map((f) => [f.key, f.label]));
function describe(c) {
  let m;
  if ((m = c.path.match(/^theme\.(?:caption|colors)\.(\w+)$/)))
    return `${FIELD_LABEL[m[1]] || m[1]} ${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
  if ((m = c.path.match(/^script\.lines\[(\d+)\]\.(zh|en|id)$/)))
    return `文稿第 ${+m[1] + 1} 行${{ zh: '中文', en: '英文', id: '行号' }[m[2]]}改了：${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
  if ((m = c.path.match(/^script\.lines\[(\d+)\]$/))) {
    if (c.newValue == null) return `文稿删了第 ${+m[1] + 1} 行：${fmtVal(c.oldValue?.zh)}`;
    if (c.oldValue == null) return `文稿新增第 ${+m[1] + 1} 行：${fmtVal(c.newValue?.zh)}`;
    return `文稿第 ${+m[1] + 1} 行整行改了`;
  }
  if ((m = c.path.match(/^(?:script|meta)\.(titleZh|titleEn|bugZh|bugTopicZh)$/)))
    return `${{ titleZh: '标题', titleEn: '英文标题', bugZh: '角标栏目', bugTopicZh: '标题短名' }[m[1]]}改了：${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
  if ((m = c.path.match(/^voiceConfig\.(pauseNormal|pauseBeat)$/))) {
    const fmtRange = (v) => Array.isArray(v) && v.length === 2
      ? `${fmtVal(v[0])}–${fmtVal(v[1])} 秒` : fmtVal(v);
    return `${{ pauseNormal: '普通句间隔', pauseBeat: '段落转折间隔' }[m[1]]} ${fmtRange(c.oldValue)} → ${fmtRange(c.newValue)}`;
  }
  if ((m = c.path.match(/^voiceConfig\.(voice|speed|lang)$/)))
    return `${{ voice: '配音音色', speed: '配音语速', lang: '配音语言' }[m[1]]}改了：${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
  if ((m = c.path.match(/^captions\[(\d+)\]\.(zh|en)$/)))
    return `第 ${+m[1] + 1} 条字幕${m[2] === 'zh' ? '中文' : '英文'}改了：${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
  if ((m = c.path.match(/^shots\[([^\]]+)\]\.params\.(\w+)$/))) {
    const title = { plain: '首页/封面标题第一行', highlight: '首页/封面标题高亮行', en: '首页/封面标题英文行' };
    const what = m[1] === 'S01' ? title[m[2]] : null;
    return `${what || `镜头 ${m[1]} 的 ${m[2]}`}：${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
  }
  if ((m = c.path.match(/^cover\.(ratio169|ratio43|ratio34)\.(\w+)$/))) {
    const ratio = RATIOS.find((r) => r.key === m[1])?.label || m[1];
    const what = { cropX: '裁切横向位置', cropY: '裁切纵向位置', cropScale: '裁切缩放' };
    return `封面 ${ratio} ${what[m[2]] || m[2]}：${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
  }
  return `${c.path}：${fmtVal(c.oldValue)} → ${fmtVal(c.newValue)}`;
}
const plainText = (s) => String(s || '').replace(/[\s，。？！；、,.?!;:{}]/g, '');
function redoFor(c) {
  let m;
  if ((m = c.path.match(/^script\.lines\[(\d+)\]\./)))
    return [`事实复核文稿第 ${+m[1] + 1} 行`, '重新派生字幕（clause 分句与高亮）',
      `同步 audio/lines.json 并重配音第 ${+m[1] + 1} 行`, '时码重编译（cn.py validate）'];
  if (c.path.startsWith('script.lines'))
    return ['全文事实核查', '重新派生字幕（clause 分句与高亮）',
      '同步 audio/lines.json 并重配音受影响行', '时码重编译（cn.py validate）'];
  if (/^(?:script|meta)\.(titleZh|titleEn|bugZh|bugTopicZh)$/.test(c.path))
    return ['首页与封面重渲'];
  if (/^voiceConfig\.(pauseNormal|pauseBeat)$/.test(c.path))
    return ['按新停顿区间重拼配音时码（cn.py voice，不重录逐行音频）',
      '时码重编译（cn.py validate）'];
  if (c.path.startsWith('voiceConfig.'))
    return ['全片重配音（按新音色/语速/语言同步 audio/lines.json）',
      '时码重编译（cn.py validate）', '重渲受影响段并重混音'];
  if ((m = c.path.match(/^captions\[(\d+)\]\.(zh|en)$/))) {
    return plainText(c.oldValue) === plainText(c.newValue)
      ? ['只重渲字幕（仅标点/高亮变化）']
      : [`重配音第 ${+m[1] + 1} 句`, '时码重编译（cn.py validate）', '重渲受影响段并重混音'];
  }
  if (c.path.startsWith('theme.')) return ['只重渲受影响段（主题参数变化）'];
  if (c.path.startsWith('cover.')) return ['只重产封面'];
  if ((m = c.path.match(/^shots\[([^\]]+)\]\.(a|b)$/)))
    return ['时码重编译（cn.py validate）', '配乐落点复查', '重渲受影响段'];
  if ((m = c.path.match(/^shots\[([^\]]+)\]\.(?:params\.(\w+)|(\w+))$/))) {
    const key = m[2] || m[3];
    if (['asset', 'bgAsset', 'pattern', 'frames', 'bgFrames', 'src', 'image', 'photo',
      'credit', 'source'].includes(key))
      return [`镜头 ${m[1]} 素材权利与署名登记复查`, `只重渲镜头 ${m[1]}`];
    return [`只重渲镜头 ${m[1]}`];
  }
  if (c.path.startsWith('meta.')) return ['首页与封面重渲'];
  return ['重渲受影响段'];
}
function buildChanges(saved, current) {
  const view = (p) => {
    const v = clone({ meta: p.meta, shots: p.shots, captions: p.captions,
      theme: p.theme, cover: p.cover, script: p.script ?? null,
      voiceConfig: p.voiceConfig ?? null });
    if (isObj(v.meta?.cover)) delete v.meta.cover.ratios;
    return v;
  };
  const changes = diffValues(view(saved), view(current))
    .map((c) => ({ ...c, description: describe(c), redo: redoFor(c) }));
  let todo = [...new Set(changes.flatMap((c) => c.redo))];
  const oldLines = saved.script?.lines || [], newLines = current.script?.lines || [];
  const touched = new Set(changes.map((c) => c.path.match(/^script\.lines\[(\d+)\]\./)?.[1])
    .filter((x) => x !== undefined));
  if (newLines.length && (oldLines.length !== newLines.length
      || touched.size >= Math.max(2, Math.ceil(newLines.length / 2))))
    todo = ['全文事实核查（文稿整篇导入/大改）', '重新派生字幕（clause 分句与高亮）',
      '同步 audio/lines.json 并重配音受影响行', '时码重编译（cn.py validate）',
      ...todo.filter((t) => !t.startsWith('全文事实核查')
        && !/^事实复核文稿第 \d+ 行/.test(t)
        && !/^同步 audio\/lines\.json 并重配音第 \d+ 行/.test(t)
        && !['重新派生字幕（clause 分句与高亮）',
             '同步 audio/lines.json 并重配音受影响行',
             '时码重编译（cn.py validate）'].includes(t))];
  return { changes, todo };
}

// ---------- 状态 ----------
let data = null, project = null, saved = null;
let tab = 'script', shotIndex = 0, capIndex = 0, ratioKey = 'ratio169';
let time = 0, playing = false, muted = false;
let undoStack = [], redoStack = [], lastEdit = { label: '', at: 0 };
let createEngine = null, engine = null, engineTimer = 0, coverTimer = 0;
const customShots = {};
const audio = $('#audio');

function toast(msg, ms = 3200) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>`;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, ms);
}
function update(label, mutate) {
  const draft = clone(project);
  mutate(draft);
  const now = Date.now();
  const coalesce = lastEdit.label === label && now - lastEdit.at < 800;
  lastEdit = { label, at: now };
  if (!coalesce) undoStack = [...undoStack.slice(-49), project];
  redoStack = [];
  project = draft;
  afterChange(label);
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(project);
  project = undoStack.pop();
  lastEdit = { label: '', at: 0 };
  renderPanel(); afterChange('undo');
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(project);
  project = redoStack.pop();
  lastEdit = { label: '', at: 0 };
  renderPanel(); afterChange('redo');
}
function afterChange(label = '') {
  const { changes } = buildChanges(saved, project);
  $('#title').innerHTML = esc(project.script?.titleZh || project.meta.titleZh || data.projectName)
    + (changes.length ? `<span class="dirty">${changes.length} 处未保存</span>` : '');
  $('#save').textContent = `保存并生成清单${changes.length ? `（${changes.length} 处改动）` : ''}`;
  $('#undo').disabled = !undoStack.length;
  $('#redo').disabled = !redoStack.length;
  renderTabs();
  if (tab === 'cover') {
    if (label.startsWith('cover-crop')) drawCoverCrop();
    else scheduleCoverFrame();
  } else scheduleEngine();
}

// ---------- 引擎预览 ----------
const imageLoader = (src) => new Promise((resolve, reject) => {
  const load = (url, fallback) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => (fallback ? load(fallback, null) : reject(new Error(`素材加载失败 ${src}`)));
    im.src = url;
  };
  load(src, src.includes('/.editor/proxy/') ? src.replace('/.editor/proxy/', '/') : null);
});
const engineOpts = () => ({
  customShots, registerShot: (type, fn) => { customShots[type] = fn; },
  assetBase: `${projectBase}.editor/proxy/`, imageLoader,
});
const toFilm = () => ({
  ...project,
  // 标题/角标以文稿页为准预览（保存时服务端同步回 meta）
  meta: { ...project.meta,
    ...(project.script ? { titleZh: project.script.titleZh || project.meta.titleZh,
      titleEn: project.script.titleEn || project.meta.titleEn,
      bugZh: project.script.bugZh || project.meta.bugZh,
      bugTopicZh: project.script.bugTopicZh || project.meta.bugTopicZh } : {}) },
  captions: project.captions.map((c) => ({ ...c, zh: String(c.zh || '') })),
});
function showError(msg) {
  const el = $('#preview-error');
  el.textContent = msg || '';
  el.hidden = !msg;
}
function scheduleEngine() {
  clearTimeout(engineTimer);
  engineTimer = setTimeout(() => {
    if (!createEngine) return;
    try {
      engine = createEngine($('#preview'), toFilm(), engineOpts());
      showError('');
      engine.preload(time).then(() => engine?.render(time))
        .catch((e) => showError(`预览渲染失败：${e.message}`));
    } catch (e) { showError(`预览渲染失败：${e.message}`); }
  }, engine ? 80 : 0);
}
function renderAt(t) {
  try { engine?.render(t); } catch { /* 重建时统一报错 */ }
  $('#clock').innerHTML = `${fmtTime(t)} <span class="dim">/ ${fmtTime(project.meta.dur || 0)}</span>`;
  const scrub = $('#scrub');
  if (document.activeElement !== scrub) scrub.value = t;
  const i = project.shots.findIndex((s) => t >= s.a && t < s.b);
  if (i >= 0 && i !== shotIndex) { shotIndex = i; markStrip(); renderTabs(); }
  $('#shot-id').textContent = project.shots[shotIndex]?.id || '';
}
function seek(t) {
  time = clamp(t, 0, project.meta.dur || 0);
  if (data.hasAudio && Math.abs(audio.currentTime - time) > 0.05) audio.currentTime = time;
  renderAt(time);
}

// ---------- 封面简版：引擎画首页帧，按比例裁切（标题缩放等下一版） ----------
const coverOff = document.createElement('canvas');
coverOff.width = 1920; coverOff.height = 1080;
let coverReady = false;
function scheduleCoverFrame() {
  clearTimeout(coverTimer);
  coverTimer = setTimeout(async () => {
    if (!createEngine) return;
    try {
      const eng = createEngine(coverOff, toFilm(), engineOpts());
      const at = project.meta.cover?.at ?? 1.5;
      await Promise.all([eng.ready, eng.preload(at)]);
      eng.drawCover(at);
      coverReady = true;
      showError('');
      drawCoverCrop();
    } catch (e) { showError(`封面渲染失败：${e.message}`); }
  }, 80);
}
function drawCoverCrop() {
  if (!coverReady) return;
  const ratio = RATIOS.find((r) => r.key === ratioKey);
  const cfg = project.cover[ratioKey];
  const canvas = $('#cover');
  canvas.width = ratio.pxW; canvas.height = ratio.pxH;
  const baseW = Math.min(1920, (1080 * ratio.w) / ratio.h);
  const baseH = (baseW * ratio.h) / ratio.w;
  const cropW = baseW / cfg.cropScale, cropH = baseH / cfg.cropScale;
  const sx = clamp(cfg.cropX * 1920, 0, 1920 - cropW);
  const sy = clamp(cfg.cropY * 1080, 0, 1080 - cropH);
  canvas.getContext('2d').drawImage(coverOff, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
}

// ---------- 面板 ----------
function sliderRow(label, bind, value, min, max, step) {
  return `<div class="slider-row"><label>${esc(label)}</label>
    <input type="range" data-slider="${bind}" min="${min}" max="${max}" step="${step}"
      value="${value}" aria-label="${esc(label)}">
    <input type="number" data-num="${bind}" min="${min}" max="${max}" step="${step}"
      value="${Math.round(value * 100) / 100}" aria-label="${esc(label)}数值"></div>`;
}
function scriptHTML() {
  const sc = project.script;
  if (!sc) return '<p class="note">这个工程没有文稿数据（旧工程），文稿页不可用。</p>';
  const field = (label, key, value) => `<div class="field"><label>${label}</label>
    <input type="text" data-script-field="${key}" value="${esc(value || '')}"></div>`;
  return `<div style="padding-bottom:12px">
    ${field('标题', 'titleZh', sc.titleZh)}
    ${field('英文标题', 'titleEn', sc.titleEn)}
    ${field('角标栏目', 'bugZh', sc.bugZh)}
    ${field('标题短名（角标）', 'bugTopicZh', sc.bugTopicZh)}
    <p class="note">文稿行是源：字幕条和配音行都由它派生。改行保存后，Agent 先做事实复核，再重新派生字幕并重配音该行。</p>
    ${(sc.lines || []).map((line, i) => `<div class="script-line">
      <div class="script-line-head"><b>${esc(line.id || `L${i + 1}`)}</b>
        <button class="ghost-btn small" data-action="script-del" data-line="${i}">删行</button></div>
      <div class="field"><label>中文</label>
        <textarea rows="2" data-script-line="${i}" data-lang="zh">${esc(line.zh)}</textarea></div>
      <div class="field"><label>英文（配音稿）</label>
        <textarea rows="2" data-script-line="${i}" data-lang="en">${esc(line.en)}</textarea></div>
    </div>`).join('')}
    <div style="padding:10px 16px"><button class="ghost-btn" data-action="script-add">加一行</button></div>
    <div class="field"><label>导入自己的文稿（整篇粘贴，按段落/换行拆行）</label>
      <textarea rows="6" id="script-import" placeholder="把整篇文稿粘贴到这里，段落之间空一行"></textarea></div>
    <div style="padding:10px 16px"><button class="ghost-btn" data-action="script-import">导入并拆行（替换现有行，英文保留同序旧行）</button></div>
    <p class="note">导入后逐行检查再保存；整篇导入保存后 Agent 做全文事实核查。</p>
  </div>`;
}
function voiceConfig() {
  return { ...(data.voiceDefaults || {}), ...(project.voiceConfig || {}) };
}
function voiceHTML() {
  const cfg = voiceConfig();
  const [pauseMin, pauseMax] = data.voicePauseBounds || [0.1, 1.5];
  return `<div style="padding:8px 0 12px">
    <div class="field"><label>音色</label>
      <select data-voice-field="voice">${VOICE_OPTIONS.map(([v, label]) =>
        `<option value="${v}" ${v === cfg.voice ? 'selected' : ''}>${label}</option>`).join('')}
      </select></div>
    ${sliderRow('语速', 'voice:speed', cfg.speed, 0.95, 1.25, 0.01)}
    ${sliderRow('普通句间隔最小（秒）', 'voice:pauseNormal:0', cfg.pauseNormal[0], pauseMin, pauseMax, 0.05)}
    ${sliderRow('普通句间隔最大（秒）', 'voice:pauseNormal:1', cfg.pauseNormal[1], pauseMin, pauseMax, 0.05)}
    ${sliderRow('段落转折间隔最小（秒）', 'voice:pauseBeat:0', cfg.pauseBeat[0], pauseMin, pauseMax, 0.05)}
    ${sliderRow('段落转折间隔最大（秒）', 'voice:pauseBeat:1', cfg.pauseBeat[1], pauseMin, pauseMax, 0.05)}
    <div class="field"><label>语言</label>
      <select data-voice-field="lang">${VOICE_LANGS.map(([v, label]) =>
        `<option value="${v}" ${v === cfg.lang ? 'selected' : ''}>${label}</option>`).join('')}
      </select></div>
    <div style="padding:10px 16px"><button class="ghost-btn" data-action="voice-preview">生成试听（一句样例）</button></div>
    <div style="padding:0 16px"><audio id="voice-preview-audio" controls hidden style="width:100%"></audio></div>
    <p class="note">第 2 步生成配音前在这里选；换音色/语速保存后全片重配音，只改句间间隔则按新区间重拼配音时码、不重录逐行音频。空间版没有服务端时试听不可用，只保存选择。</p>
  </div>`;
}
function captionListHTML() {
  return `<ul class="cap-list">${project.captions.map((cap, i) => `
    <li class="${i === capIndex ? 'active' : ''}">
      <button class="cap-row" data-cap="${i}" aria-label="第 ${i + 1} 条字幕">
        <span class="t">${fmtTime(cap.t0 || 0)}</span>
        <span><span class="zh">${esc(plainZh(cap.zh))}</span>
        <span class="en">${esc(cap.en)}</span></span>
      </button>
      ${!isDesktop() && i === capIndex ? captionEditorHTML(i) : ''}
    </li>`).join('')}</ul>`;
}
function captionEditorHTML(i) {
  const cap = project.captions[i];
  if (!cap) return '';
  return `<div>
    <div class="field"><label>中文（第 ${i + 1} 条）</label>
      <textarea rows="2" data-bind="cap-zh">${esc(cap.zh)}</textarea></div>
    <div class="field"><label>英文</label>
      <textarea rows="2" data-bind="cap-en">${esc(cap.en)}</textarea></div>
  </div>`;
}
function themeHTML() {
  const cap = project.theme.caption;
  return `<div style="padding:8px 0">
    ${THEME_FIELDS.map((f) => sliderRow(f.label, `theme:${f.key}`,
      typeof cap[f.key] === 'number' ? cap[f.key] : f.min, f.min, f.max, f.step)).join('')}
    ${THEME_COLORS.map((c) => `<div class="slider-row"><label>${c.label}</label>
      <input type="color" data-color="${c.key}" value="${esc(cap[c.key] || '#000000')}" aria-label="${c.label}">
      <span class="mono dim">${esc(cap[c.key] || '')}</span></div>`).join('')}
    ${THEME_GROUP_COLORS.map((c) => `<div class="slider-row"><label>${c.label}</label>
      <input type="color" data-theme-color="${c.key}" value="${rgbaHex(project.theme.colors?.[c.key])}" aria-label="${c.label}">
      <span class="mono dim">${esc(project.theme.colors?.[c.key] || '')}</span></div>`).join('')}
    <p class="note">改的是这支片自己的主题副本，不影响以后新建的片。</p></div>`;
}
function coverHTML() {
  const cfg = project.cover[ratioKey];
  return `<div style="padding:4px 0 12px">
    <div class="ratio-row" role="tablist" aria-label="封面比例">
      ${RATIOS.map((r) => `<button data-ratio="${r.key}" role="tab"
        aria-selected="${r.key === ratioKey}">${r.label}</button>`).join('')}
    </div>
    <p class="note">简版封面：引擎首页帧按比例裁切，拖动画面移动裁切。标题缩放等下一版。</p>
    ${sliderRow('裁切缩放', 'cover:cropScale', cfg.cropScale, 1, 2.5, 0.01)}
    <div style="padding:10px 16px"><button class="ghost-btn" data-action="cover-reset">裁切复位</button></div>
  </div>`;
}
function shotHTML() {
  const shot = project.shots[shotIndex];
  if (!shot) return '<p class="note">没有镜头</p>';
  const scalars = Object.entries(shot.params || {})
    .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v));
  return `<div style="padding-bottom:12px">
    <div class="shot-head"><b>镜头 ${esc(shot.id)}</b>
      <span class="mono dim">${fmtTime(shot.a)} – ${fmtTime(shot.b)}</span>
      <span class="dim">${esc(shot.type)}</span>
      ${shot.source ? `<span class="dim">${esc(shot.source)}</span>` : ''}</div>
    ${shot.credit ? `<p class="note" style="padding-top:2px">署名 ${esc(shot.credit)}</p>` : ''}
    ${scalars.map(([key, value]) => `<div class="param-row">
      <label for="param-${esc(key)}">${esc(key)}</label>
      ${typeof value === 'boolean'
        ? `<button class="switch" id="param-${esc(key)}" role="switch" aria-checked="${value}"
             data-param-toggle="${esc(key)}" aria-label="${esc(key)}"></button>`
        : `<input id="param-${esc(key)}" data-param="${esc(key)}"
             type="${typeof value === 'number' ? 'number' : 'text'}" value="${esc(value)}">`}
    </div>`).join('') || '<p class="note">这个镜头没有可直接改的参数。</p>'}
    <p class="note">复杂参数（坐标组、面板等）不在这里改。</p></div>`;
}
function renderPanel() {
  const st = tabState(tab);
  $('#panel').innerHTML = !st.enabled
    ? `<p class="note">${esc(st.note || '这一页还不可用')}</p>`
    : tab === 'script' ? scriptHTML()
    : tab === 'voice' ? voiceHTML()
    : tab === 'captions' ? (isDesktop() ? captionEditorHTML(capIndex) : captionListHTML())
    : tab === 'theme' ? themeHTML()
    : tab === 'cover' ? coverHTML()
    : shotHTML();
  $('#side').innerHTML = project.captions.length ? captionListHTML()
    : '<p class="note">字幕条第 4 步由文稿派生后出现。</p>';
}
function renderTabs() {
  $('#tabs').innerHTML = TABS.filter(([key]) => tabState(key).visible).map(([key, label]) => {
    const st = tabState(key);
    return `<button role="tab" data-tab="${key}" aria-selected="${tab === key}"
      ${st.enabled ? '' : `disabled title="${esc(st.note || '还不可用')}"`}>${
      key === 'shot' && project?.shots[shotIndex] ? `镜头 ${esc(project.shots[shotIndex].id)}` : label
    }</button>`;
  }).join('');
}
function renderStrip() {
  $('#strip').innerHTML = project.shots.map((s, i) => {
    const thumb = data.thumbs?.[s.id];
    return `<button class="strip-item ${i === shotIndex ? 'active' : ''}" data-shot="${i}"
      style="width:${Math.max(52, (s.b - s.a) * 22)}px" aria-label="镜头 ${esc(s.id)} ${fmtTime(s.a)}">
      ${thumb ? `<img src="${projectBase}.editor/proxy/${esc(thumb)}" alt="" draggable="false"
        onerror="this.remove()">` : ''}
      <span>${esc(s.id)}</span></button>`;
  }).join('');
}
function markStrip() {
  document.querySelectorAll('.strip-item').forEach((el, i) =>
    el.classList.toggle('active', i === shotIndex));
  document.querySelector(`[data-shot="${shotIndex}"]`)
    ?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}
function selectShot(i, toPanel) {
  shotIndex = clamp(i, 0, project.shots.length - 1);
  const s = project.shots[shotIndex];
  if (s) seek((s.a + s.b) / 2);
  markStrip();
  if (toPanel) setTab('shot'); else renderTabs();
}
function selectCaption(i) {
  capIndex = clamp(i, 0, project.captions.length - 1);
  const cap = project.captions[capIndex];
  const si = project.shots.findIndex((s) => cap && cap.t0 >= s.a && cap.t0 < s.b);
  shotIndex = si >= 0 ? si : clamp(capIndex, 0, project.shots.length - 1);
  if (cap) seek(Math.min(cap.t0 + 0.4, cap.t1));
  markStrip();
  renderPanel();
  renderTabs();
}
function setTab(next) {
  if (!tabState(next).enabled) { toast(tabState(next).note || '这一页还不可用'); return; }
  tab = next;
  const cover = tab === 'cover';
  if (cover) pause();
  $('#preview').hidden = cover;
  $('#cover-wrap').hidden = !cover;
  $('#play-row').style.display = cover ? 'none' : '';
  $('#strip').style.display = cover ? 'none' : '';
  renderTabs();
  renderPanel();
  if (cover) scheduleCoverFrame(); else scheduleEngine();
}

// ---------- 播放（有混音以音频为时钟，无混音用本地时钟） ----------
let rafId = 0, lastNow = 0;
function pause() {
  playing = false;
  audio.pause();
  cancelAnimationFrame(rafId);
  $('#play').textContent = '▶';
  $('#play').setAttribute('aria-label', '播放');
}
function tick(now) {
  if (!playing) return;
  if (data.hasAudio) {
    if (!audio.seeking) { time = audio.currentTime; renderAt(time); }
    if (audio.ended) { pause(); seek(project.meta.dur || 0); return; }
  } else {
    time += (now - lastNow) / 1000;
    if (time >= (project.meta.dur || 0)) { pause(); seek(project.meta.dur || 0); return; }
    renderAt(time);
  }
  lastNow = now;
  rafId = requestAnimationFrame(tick);
}
function togglePlay() {
  if (playing) { pause(); return; }
  const from = time >= (project.meta.dur || 0) ? 0 : time;
  seek(from);
  const start = () => {
    playing = true;
    lastNow = performance.now();
    $('#play').textContent = '❚❚';
    $('#play').setAttribute('aria-label', '暂停');
    rafId = requestAnimationFrame(tick);
  };
  if (data.hasAudio) {
    audio.currentTime = from;
    audio.play().then(start).catch(() => toast('声音没启动，再点一次播放'));
  } else start();
}

async function previewVoice(btn) {
  const cfg = project.voiceConfig || {};
  btn.disabled = true; btn.textContent = '生成试听中…';
  try {
    const r = await fetch('/api/voice-preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voiceConfig: cfg,
        text: project.script?.lines?.find((l) => (cfg.lang === 'cmn' ? l.zh : l.en))?.[cfg.lang === 'cmn' ? 'zh' : 'en'] || '' }),
    });
    if (!r.ok) {
      const body = await r.json().catch(() => ({}));
      throw new Error(body.error || `HTTP ${r.status}`);
    }
    const url = URL.createObjectURL(await r.blob());
    const el = $('#voice-preview-audio');
    el.src = url; el.hidden = false;
    await el.play().catch(() => toast('试听已生成，点播放听'));
  } catch (e) {
    toast(`试听不可用（${e.message}）；选择已保留，保存后 Agent 按此生成`, 7000);
  } finally {
    btn.disabled = false; btn.textContent = '生成试听（一句样例）';
  }
}

// ---------- 保存 ----------
function download(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)],
    { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function voicePauseErrors() {
  if (!project.voiceConfig && !project.script) return [];
  const cfg = voiceConfig();
  const [boundMin, boundMax] = data.voicePauseBounds || [0.1, 1.5];
  const errors = [];
  for (const [key, label] of [['pauseNormal', '普通句间隔'], ['pauseBeat', '段落转折间隔']]) {
    const v = cfg[key];
    if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)
        || !(boundMin <= v[0] && v[0] < v[1] && v[1] <= boundMax))
      errors.push(`${label}须为 ${boundMin}≤最小<最大≤${boundMax} 秒，实际 ${JSON.stringify(v)}`);
  }
  return errors;
}
// 保存到服务端返回 true；冲突或只能下载文件（工程没写回磁盘）返回 false
async function saveProject() {
  const pauseErrors = voicePauseErrors();
  if (pauseErrors.length) { toast(`保存被拦下：${pauseErrors.join('；')}`, 9000); return false; }
  const { changes, todo } = buildChanges(saved, project);
  if (!changes.length) return true;
  let r;
  try {
    r = await fetch('/api/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, changes }),
    });
  } catch {
    // 纯静态托管没有保存接口：下载变更清单 + film.json，交给 Agent 写回
    download('CHANGES.json', { savedAt: new Date().toISOString(),
      project: data.projectName, changes, todo });
    const meta = clone(project.meta);
    meta.cover = { ...(meta.cover || {}), ratios: project.cover };
    download('film.json', {
      meta, script: project.script, voice: { config: project.voiceConfig },
      theme: project.theme, shots: project.shots,
      captions: project.captions.map((c) => {
        const out = { ...c };
        if (out.clause) { delete out.t0; delete out.t1; }
        return out;
      }),
    });
    saved = clone(project);
    toast('没有保存接口，已下载 CHANGES.json 和 film.json，交给 Agent 写回', 6000);
    afterChange('saved');
    return false;
  }
  const body = await r.json().catch(() => ({}));
  if (r.ok) {
    saved = clone(project);
    afterChange('saved');
    return true;
  }
  // 服务端明确拒绝（字幕/主题校验不过、工程冲突）：把原因显示出来，不下载假装保存
  toast(body.error || `保存失败（HTTP ${r.status}）`, 9000);
  return false;
}
async function confirmSave() {
  const { changes } = buildChanges(saved, project);
  if (!changes.length) { $('#modal').hidden = true; return; }
  const btn = $('#modal-confirm');
  btn.disabled = true; btn.textContent = '保存中…';
  try {
    if (await saveProject()) {
      toast(`已保存 ${changes.length} 处改动，清单已生成（CHANGES.json）`);
    }
    $('#modal').hidden = true;
  } finally {
    btn.disabled = false; btn.textContent = '确认保存';
  }
}

// ---------- 渲染全清 ----------
let renderTimer = null;
function showRenderState(s) {
  const btn = $('#render');
  clearTimeout(renderTimer);
  if (s.state === 'running') {
    btn.disabled = true;
    btn.textContent = '渲染中…';
    renderTimer = setTimeout(pollRender, 2000);
  } else if (s.state === 'done') {
    btn.disabled = false;
    btn.textContent = `完成：${s.output || '成片已生成'}`;
    btn.title = '再点一次重新渲染全清';
  } else if (s.state === 'error') {
    btn.disabled = false;
    btn.textContent = '渲染失败，重试';
    btn.title = s.error || '';
  } else {
    btn.disabled = false;
    btn.textContent = '渲染全清';
    btn.title = '';
  }
}
async function pollRender() {
  try {
    const r = await fetch('/api/render');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const s = await r.json();
    const wasRunning = $('#render').disabled;
    showRenderState(s);
    if (wasRunning && s.state === 'done') toast(`全清完成：${s.output}（检测已通过）`, 6000);
    if (wasRunning && s.state === 'error') {
      toast(`渲染失败：${String(s.error || '').split('\n')[0]}`, 8000);
    }
  } catch {
    $('#render').disabled = false;
    $('#render').textContent = '渲染全清';
  }
}
async function startRender() {
  const ok = confirm('渲染全清前请确认：\n'
    + '1. 低清已经审过；\n'
    + '2. 改过字幕文字不会自动重配音，声音仍是旧混音，重配音走 CHANGES 清单让 Agent 做。\n\n'
    + '开始渲染？');
  if (!ok) return;
  const btn = $('#render');
  btn.disabled = true;
  btn.textContent = '保存中…';
  if (!await saveProject()) {  // 未保存改动先保存；没写回磁盘就不渲旧数据
    btn.disabled = false;
    btn.textContent = '渲染全清';
    return;
  }
  btn.textContent = '渲染中…';
  try {
    const r = await fetch('/api/render', { method: 'POST' });
    const body = await r.json().catch(() => ({}));
    if (r.status === 409) toast('已经在渲染了，等这一轮完成');
    else if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
    showRenderState({ state: 'running' });
  } catch (e) {
    btn.disabled = false;
    btn.textContent = '渲染全清';
    toast(`没有渲染接口（${e.message}），让 Agent 跑 cn.py render`, 6000);
  }
}
function openSave() {
  const pauseErrors = voicePauseErrors();
  if (pauseErrors.length) { toast(`保存被拦下：${pauseErrors.join('；')}`, 9000); return; }
  const { changes, todo } = buildChanges(saved, project);
  $('#modal-body').innerHTML = changes.length
    ? `<p class="dim" style="font-size:14px">确认后保存，Agent 会照这份清单重做受影响的部分。</p>
       <ul>${changes.map((c) => `<li>${esc(c.description)}</li>`).join('')}</ul>
       <p class="dim" style="font-size:13px">待重做：${esc(todo.join('；'))}</p>`
    : '<p class="dim">没有改动，不用保存。</p>';
  $('#modal-confirm').style.display = changes.length ? '' : 'none';
  $('#modal').hidden = false;
}

// ---------- 事件 ----------
function bindEvents() {
  $('#undo').onclick = undo;
  $('#redo').onclick = redo;
  $('#play').onclick = togglePlay;
  $('#mute').onclick = () => {
    muted = !muted;
    audio.muted = muted;
    $('#mute').textContent = muted ? '🔇' : '🔊';
    $('#mute').setAttribute('aria-label', muted ? '开声' : '静音');
  };
  $('#scrub').addEventListener('input', (e) => seek(Number(e.target.value)));
  $('#save').onclick = openSave;
  $('#render').onclick = startRender;
  $('#modal-cancel').onclick = () => { $('#modal').hidden = true; };
  $('#modal-confirm').onclick = confirmSave;
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) setTab(b.dataset.tab);
  });
  $('#strip').addEventListener('click', (e) => {
    const b = e.target.closest('[data-shot]');
    if (b) selectShot(Number(b.dataset.shot), true);
  });
  const capClick = (e) => {
    const b = e.target.closest('[data-cap]');
    if (b) selectCaption(Number(b.dataset.cap));
  };
  $('#side').addEventListener('click', capClick);
  $('#panel').addEventListener('click', (e) => {
    capClick(e);
    const ratio = e.target.closest('[data-ratio]');
    if (ratio) { ratioKey = ratio.dataset.ratio; renderPanel(); scheduleCoverFrame(); return; }
    const toggle = e.target.closest('[data-param-toggle]');
    if (toggle) {
      const key = toggle.dataset.paramToggle;
      update(`shot-${shotIndex}-${key}`, (d) => {
        d.shots[shotIndex].params[key] = !d.shots[shotIndex].params[key];
      });
      toggle.setAttribute('aria-checked', project.shots[shotIndex].params[key]);
      return;
    }
    const actionEl = e.target.closest('[data-action]');
    const action = actionEl?.dataset.action;
    if (action === 'script-add') {
      update('script-add', (d) => {
        const lines = d.script.lines;
        lines.push({ id: `L${String(lines.length + 1).padStart(2, '0')}`, zh: '', en: '' });
      });
      renderPanel();
    } else if (action === 'script-del') {
      const i = Number(actionEl.dataset.line);
      update('script-del', (d) => { d.script.lines.splice(i, 1); });
      renderPanel();
    } else if (action === 'script-import') {
      const raw = $('#script-import')?.value || '';
      const chunks = raw.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
      const parts = chunks.length > 1 ? chunks
        : raw.split('\n').map((x) => x.trim()).filter(Boolean);
      if (!parts.length) { toast('先粘贴文稿再导入'); return; }
      update('script-import', (d) => {
        const old = d.script.lines || [];
        d.script.lines = parts.map((zh, i) => ({
          id: `L${String(i + 1).padStart(2, '0')}`, zh, en: old[i]?.en || '',
        }));
      });
      renderPanel();
      toast(`已拆成 ${parts.length} 行，逐行检查后保存`);
    } else if (action === 'voice-preview') {
      previewVoice(actionEl);
    } else if (action === 'cover-reset') {
      update('cover-crop-reset', (d) => {
        Object.assign(d.cover[ratioKey], { cropX: 0, cropY: 0, cropScale: 1 });
      });
      renderPanel();
    }
  });
  $('#panel').addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.voiceField) {
      const key = el.dataset.voiceField;
      update(`voice-${key}`, (d) => {
        d.voiceConfig = { ...(data.voiceDefaults || {}), ...(d.voiceConfig || {}), [key]: el.value };
        // 音色前缀决定默认语言（bm/bf 英式、am/af 美式、zf/zm 中文），可再手动改
        if (key === 'voice') d.voiceConfig.lang =
          el.value.startsWith('b') ? 'en-gb' : el.value.startsWith('z') ? 'cmn' : 'en-us';
      });
      renderPanel();
    }
  });
  $('#panel').addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.scriptField) {
      const key = el.dataset.scriptField;
      update(`script-${key}`, (d) => { d.script[key] = el.value; });
    } else if (el.dataset.scriptLine !== undefined) {
      const i = Number(el.dataset.scriptLine), lang = el.dataset.lang;
      update(`script-line-${i}-${lang}`, (d) => { d.script.lines[i][lang] = el.value; });
    } else
    if (el.dataset.bind === 'cap-zh') {
      const zh = el.value;
      update(`cap-zh-${capIndex}`, (d) => { d.captions[capIndex].zh = zh; });
      // 列表里的这句同步刷新（不重渲染面板，保住输入焦点；列表不显示花括号）
      document.querySelectorAll(`[data-cap="${capIndex}"] .zh`)
        .forEach((n) => { n.textContent = plainZh(zh); });
    } else if (el.dataset.bind === 'cap-en') {
      update(`cap-en-${capIndex}`, (d) => { d.captions[capIndex].en = el.value; });
    } else if (el.dataset.slider || el.dataset.num) {
      const bind = el.dataset.slider || el.dataset.num;
      const value = Number(el.value);
      if (!Number.isFinite(value)) return;
      const [kind, key, index] = bind.split(':');
      update(`${kind}-${key}${index === undefined ? '' : `-${index}`}`, (d) => {
        if (kind === 'theme') d.theme.caption[key] = value;
        else if (kind === 'voice') {
          d.voiceConfig = { ...(data.voiceDefaults || {}), ...(d.voiceConfig || {}) };
          if (index === undefined) d.voiceConfig[key] = value;
          else {
            const range = [...(d.voiceConfig[key] || data.voiceDefaults[key])];
            range[Number(index)] = value;
            d.voiceConfig[key] = range;
          }
        } else d.cover[ratioKey][key] = value;
      });
      // 滑杆与数字框互相同步
      const pair = document.querySelector(
        el.dataset.slider ? `[data-num="${bind}"]` : `[data-slider="${bind}"]`);
      if (pair) pair.value = Math.round(value * 100) / 100;
      if (kind === 'cover') drawCoverCrop();
      if (kind === 'voice') return;
    } else if (el.dataset.color) {
      const key = el.dataset.color;
      update(`theme-${key}`, (d) => { d.theme.caption[key] = el.value.toUpperCase(); });
      el.nextElementSibling.textContent = el.value.toUpperCase();
    } else if (el.dataset.themeColor) {
      const key = el.dataset.themeColor;
      update(`theme-colors-${key}`, (d) => {
        d.theme.colors[key] = withRgb(d.theme.colors[key], el.value);
      });
      el.nextElementSibling.textContent = project.theme.colors[key];
    } else if (el.dataset.param) {
      const key = el.dataset.param;
      const orig = project.shots[shotIndex].params[key];
      const value = typeof orig === 'number' ? Number(el.value) : el.value;
      if (typeof orig === 'number' && !Number.isFinite(value)) return;
      update(`shot-${shotIndex}-${key}`, (d) => { d.shots[shotIndex].params[key] = value; });
    }
  });
  // 封面拖动裁切（内容跟手指走，裁切窗口反向移动）+ 双指缩放
  const cover = $('#cover');
  const pointers = new Map();
  let gesture = null;
  cover.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    cover.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.values()];
    gesture = { ...project.cover[ratioKey],
      dist: pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0 };
  });
  cover.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !gesture) return;
    const ratio = RATIOS.find((r) => r.key === ratioKey);
    const baseW = Math.min(1920, (1080 * ratio.w) / ratio.h);
    const baseH = (baseW * ratio.h) / ratio.w;
    if (pointers.size === 2) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (gesture.dist > 0) {
        const scale = clamp(gesture.cropScale * (dist / gesture.dist), 1, 2.5);
        update('cover-crop-scale', (d) => { d.cover[ratioKey].cropScale = scale; });
        const slider = document.querySelector('[data-slider="cover:cropScale"]');
        if (slider) slider.value = scale;
      }
      return;
    }
    const rect = cover.getBoundingClientRect();
    const dx = (e.clientX - prev.x) / rect.width;
    const dy = (e.clientY - prev.y) / rect.height;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    update('cover-crop', (d) => {
      const c = d.cover[ratioKey];
      const cropW = baseW / c.cropScale, cropH = baseH / c.cropScale;
      c.cropX = clamp(c.cropX - (dx * cropW) / 1920, 0, 1 - cropW / 1920);
      c.cropY = clamp(c.cropY - (dy * cropH) / 1080, 0, 1 - cropH / 1080);
    });
  });
  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) gesture = null;
  };
  cover.addEventListener('pointerup', endPointer);
  cover.addEventListener('pointercancel', endPointer);
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    }
  });
  addEventListener('resize', () => renderPanel());
  addEventListener('beforeunload', (e) => {
    if (project && saved && buildChanges(saved, project).changes.length) e.preventDefault();
  });
}

// ---------- 启动 ----------
async function loadFonts() {
  const faces = [['SC9', 'sc900.woff2', '900'], ['SC5', 'sc500.woff2', '500'],
    ['IT8', 'it800.woff2', '800'], ['IT5', 'it500.woff2', '500'],
    ['IT6I', 'it600i.woff2', '600']];
  await Promise.allSettled(faces.map(async ([family, file, weight]) => {
    const face = new FontFace(family, `url(${projectBase}fonts/${file})`,
      { weight, style: family === 'IT6I' ? 'italic' : 'normal' });
    document.fonts.add(await face.load());
  }));
}
async function init() {
  bindEvents();
  const r = await fetch(`${projectBase}.editor/editor-data.json`);
  if (!r.ok) throw new Error(`读不到工程数据（HTTP ${r.status}）。先在工程目录跑 cn.py editor <工程目录> 再打开它打印的 URL。`);
  data = await r.json();
  project = { meta: data.meta, script: data.script ?? null,
    voiceConfig: data.voiceConfig || data.script
      ? { ...(data.voiceDefaults || {}), ...(data.voiceConfig || {}) } : null,
    shots: data.shots, captions: data.captions, theme: data.theme, cover: data.cover };
  tab = project.script && (typeof data.stage !== 'number' || data.stage < 4)
    ? 'script' : 'captions';
  saved = clone(project);
  document.title = `${project.script?.titleZh || project.meta.titleZh || data.projectName} · 字幕新闻编辑器`;
  $('#scrub').max = project.meta.dur || 0;
  if (data.hasAudio) {
    audio.src = `${projectBase}.editor/mix.mp3`;
    $('#mute').hidden = false;
  }
  const [lib] = await Promise.all([
    import(libUrl),
    loadFonts(),
    import(`${projectBase}custom.js`)
      .then((m) => (m.register || m.default)?.((type, fn) => { customShots[type] = fn; }))
      .catch(() => { /* 工程没有 custom.js 就只用内置镜头 */ }),
  ]);
  createEngine = lib.createEngine;
  renderStrip();
  renderPanel();
  const first = project.shots[0];
  time = first ? (first.a + first.b) / 2 : 0;
  afterChange('load');
  seek(time);
  pollRender();  // 刷新页面时接上正在跑的渲染状态
  if (data.timingEstimated) toast('字幕时刻为估算，先跑 cn.py validate 更准', 5000);
}
init().catch((e) => {
  $('#title').textContent = '工程打开失败';
  showError(e.message);
  $('#panel').innerHTML = `<p class="note">${esc(e.message)}</p>`;
});
