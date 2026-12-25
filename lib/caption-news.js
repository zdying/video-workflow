// caption-news.js — 字幕新闻共享组件库（浏览器 ES module，无外部依赖、确定性）。
//
// 默认视觉 = 实拍科普，数据只做叠层：账本/图表/示意一律半透明面板
// （#151512，透明度读 tokens.overlayPanelAlpha）叠在全幅实拍上，实拍始终
// 是主体，禁止整镜纯色/纯黑底（无底图只作旧工程回退，新工程校验硬拦）。
// 低清档案 layout=archive：同源模糊铺满背景 + 约 70% 宽清晰主画面居中 +
// 下部叠层条，禁止左右分栏小窗。色义 honey #FFC21A=要点/增益、red #FF4A3D=损失、
// ivory=其余、grey #8D8B83=标签/单位、#5E5C55=不重要的条；调色
// contrast(1.07) saturate(0.92) brightness(0.98) + 6% 暖 soft-light（文件 4%）。
// 版式坐标：字幕 x120、中文基线 948、英文 1014、角标 x96 y52、
// 来源 y108、署名右上、下三分之一 y742、底部渐变 y560 起 0→84%、顶部 55%→0/200px、
// 数据叠层面板约 y150–850、字幕区在面板下方。转场只用当前风格包的转场集，无溶解/翻页/3D 翻转。
// 风格包定整体语法（lib/packs.mjs，规范见 docs/PACKS.md）：默认包
// caption-news（账本 ledger）；深蓝星尘包 aurora-night 须显式选用
// （meta.pack 显式选用），不是默认。效果只实现动作、皮肤读包参数。
// 选题专属镜头（如太阳风、磁层等）不在共享库，写在各工程 custom.js 用 custom 接口注册。
//
// 字幕入场参数（仅字幕新闻）：语块错峰 0.22、入场 0.38、缩放 1.12→1
// 加透明度渐入（easeOutCubic、无过冲，防发闪）、黄块按实测宽度展开 0.30 且
// 起始延后 highlightDelay、前后留间距、900 字重统一、英文行淡入 0.40。
// 字幕阴影：20px 软阴影（单层 shadowBlur、offsetY 4），要求无重影——非高亮字只画一遍带阴影，高亮字在黄块内画墨色一遍且不带阴影，
// 不叠绘同字形，故无重影。参数由风格包 caption.params 供。
// 主题配置 theme：新建影片时把默认配置（字幕参数全集 + dim/rule/margin
// 三色）整份复制进 film.json，渲染只读这份副本；缺 theme 直接报错。
// 改全局默认改 lib/packs.mjs，不影响已建影片。
// 字幕时间必须已编译（t0/t1 由 clause 锚点 + 词级时码编译，见 main.js 接口）；
// 本库收到 clause-only 字幕直接抛错，不静默丢弃；入场提前量只由编译器 leadIn 决定。
//
// 用法：
//   import { createEngine, PACKS, EFFECTS } from './caption-news.js';
//   const engine = createEngine(canvas, film, { customShots, assetBase, pack });
//   await engine.ready; engine.render(t); engine.texts(); engine.events();
//   await engine.preload(t); engine.drawCover(t);
// 返回 {render, texts, events, ready, preload, drawCover, components, helpers,
//       duration, failedAssets, tokens, pack}
//
// film 格式见 docs/CONTRACT.md。镜头 params 约定（全部可选，有规范默认）：
//   footage  {frames, pattern, zoom:[z0,z1], focus:[fx,fy], lowerThird:{zh,en}, filter,
//             layout:'archive', stripRows:[{label,value,unit,hot,loss}]（低清档案版式）}
//   photo    {zoom:[z0,z1]（默认推镜 1→1.028）, focus, pan, lowerThird, filter, layout/stripRows 同上}
//   hook     {kicker, value, decimals, unit, subject, en, bgAsset, bgFrames, delay}
//            hook 英文行与字幕互斥（防重叠）：hook 镜内不画字幕卡，英文行只出一条；
//            custom 钩子镜用 params.hookEnExclusive:true 声明同一互斥。
//   ledger   {titleZh, titleEn, unit, rows:[{label,value,unit,hot,loss,decimals}],
//             bgAsset, bgFrames, pattern, panelAlpha}（半透明面板叠全幅实拍，bg 必填）
//   lineChart{titleZh, titleEn, unit, points:[{label,value}], yMin, yMax, hotIndex, hotLabel, bgAsset, bgFrames}
//   barChart {titleZh, titleEn, unit, items:[{label,value,en,hot,loss}], max, bgAsset, bgFrames}
//   split    {panels:[{asset,frames,label,en,value,unit,decimals,bad}], note, stamp}
//   grid     {panels:[{asset,frames,label,en,hitAt}]}
//   freeze   {asset, frames, freezeAt, focus:[x,y]（px）, box:[w,h], timecode,
//             timecodeChip}  定格时间码 chip 默认开，timecodeChip:false 才关。
//   mapRoute 真实地图（fail-closed）：必须给 Natural Earth 来源的底图资产 asset
//            或区域几何 regions:[{name,points,value,subject}]，且 params.projection
//            声明投影（默认要求 'Albers'）；无底图/无几何直接抛错，不画程序化假陆地。
//            五阶单色 sequential 填充（params.scale={hue:'red'|'honey',min,max}），
//            无数据区域暗灰 +「未单列」图例，主体区域黄描边 + 引线标签；
//            route/points 为叠加路线层；maskAsset+maskRegion 为地图→照片 mask 转场。
//   document 真实文件证据（fail-closed）：必须给真实页面图 asset（PDF 220dpi 渲染）
//            与高亮 bbox marks:[{x,y,w,h,at,dur}]（pdftotext -bbox 坐标换算，
//            0–1 相对页面或页面 px）；缺资产或缺 bbox 直接抛错，不造程序化假文件。
//   title    {titleZh, titleEn, dateline, bgAsset, bgFrames}（影像底必填，纯图形须 graphicReason）
//   end      {titleZh, titleEn, signoff, lines:[..], bgAsset, bgFrames}
//   custom / custom:<名> → opts.customShots[type] 或 opts.customShots[params.kind]，
//            回调收到 {ctx,t,shot,lt,u,W,H,components,helpers,pushText,film,meta}。
//            共享库只留通用组件（backdrop/particleField/flowArrows/fieldLines/
//            discImage/diagramLabel/annotate/dataRows 等）；选题 kind 在工程 custom.js。
//   effect    {effect:"编号", ...效果参数} 通用效果库（参数口径见效果登记表
//             lib/packs.mjs）；A02 用 title+effect 形变变角标，C04 用
//             barChart+effect 负值/阈值，J03 用 params.transition="bandWipe"。
//   每镜可声明 params.transition ∈ 当前包 transitions，集外转场直接抛错；
//   params.effect 引用效果登记表编号（兼容校验见 docs/PACKS.md）。
// opts: {customShots, assetBase, pack, fonts:{zh,zh5,en,en5,en8}, bugFrom, autoRedraw, imageLoader}
// 角标两段式：黄块栏目名（meta.bugZh）+ 标题短名中文（meta.bugTopicZh，缺省 meta.titleZh）。不加英文。

// 风格包与效果登记的单一来源在 lib/packs.mjs：包定整体语法（tokens/字幕/
// 调色/转场/声音/校验阈值），效果只实现动作、皮肤读包参数。
// 参数一律读当前包，不设全局别名导出。
import { PACKS, EFFECTS, resolvePack, resolveTheme, defaultTheme, THEME_COLORS } from './packs.mjs';
import { createEffectRenderers, effectSoundEvents, EFFECT_SHOT_IDS } from './effects.mjs';
import { splitChunks } from './timeline.mjs';

export { PACKS, EFFECTS, resolvePack, resolveTheme, defaultTheme, THEME_COLORS };

const W = 1920, H = 1080;
const EPS = 1e-6;

// ---------- 确定性缓动/工具（确定性 helpers，不用 Date.now/Math.random） ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
const eo = t => 1 - Math.pow(1 - clamp(t), 3);
const ei = t => Math.pow(clamp(t), 3);
const eio = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const back = (t, s = 1.6) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
const fmtInt = n => Math.round(n).toLocaleString('en-US');
const fmtVal = (v, decimals = 0) => decimals > 0
  ? Number(v).toFixed(decimals)
  : fmtInt(v);
// 确定性伪随机（mulberry32 + 整数哈希）：render(t) 纯函数，同 t 同帧、任意顺序可渲
const mulberry = seed => {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let z = a;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
};
const hash01 = n => { // 第 n 个确定性 0–1 值（粒子/星尘逐个取，不依赖调用顺序）
  let z = (Math.imul(n + 1, 2654435761) >>> 0);
  z = Math.imul(z ^ (z >>> 15), 2246822519);
  return ((z ^ (z >>> 13)) >>> 0) / 4294967296;
};
const hexA = (hex, a) => { // '#RRGGBB' + alpha → rgba()
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export function createEngine(canvas, film, opts = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') throw new Error('createEngine: 需要 canvas 元素');
  if (!film || typeof film !== 'object') throw new Error('createEngine: 需要 film 对象（film.json）');
  const ctx = canvas.getContext('2d');
  const meta = film.meta || {};
  const DUR = Number(meta.dur) || 0;
  const FPS = Number(meta.fps) || 30;
  const shots = Array.isArray(film.shots) ? film.shots : [];
  // 风格包：meta.pack 选包，不写用默认包 caption-news；未知包抛错不回退。
  // 组件皮肤全部读当前包参数（tokens/字幕/调色/转场/声音），不写死。
  const resolved = resolvePack(meta, opts);
  if (resolved.error) throw new Error(`createEngine: ${resolved.error}`);
  const pack = resolved.pack;
  const V = pack.tokens;
  // 主题配置：film.theme 是新建影片时整份复制进 film.json 的默认副本，
  // 渲染只读副本（用户/编辑器直接改）；缺 theme 或不完整直接抛错，
  // 不静默补齐。见 lib/packs.mjs resolveTheme。
  const resolvedTheme = resolveTheme(film, pack);
  if (resolvedTheme.errors.length) throw new Error(`createEngine: ${resolvedTheme.errors.join('；')}`);
  const theme = resolvedTheme.theme;
  const P = theme.caption;
  const GRADE = pack.grade.filter;
  const FLASH = pack.grade.flash;
  const transitions = pack.transitions;
  const C = {
    bg: P.ink, panel: P.panel, ink: P.ivory, honey: P.honey, loss: P.red,
    grey: P.grey, dim: theme.colors.dim, rule: theme.colors.rule,
    margin: theme.colors.margin, barDim: P.barDim,
    navy: V.bgMid, chip: V.chip, chipLine: V.chipLine, accents: V.accents,
  };
  // 字幕必须已编译 t0/t1（clause-only 在此抛错，提示先跑 validate/编译，不静默丢弃）
  const captions = Array.isArray(film.captions) ? film.captions : [];
  for (const c of captions) {
    if (typeof c?.t0 !== 'number' || typeof c?.t1 !== 'number') {
      throw new Error(`createEngine: 字幕 ${c?.id ?? '(无 id)'} 缺 t0/t1`
        + (c?.clause ? '（clause-only 输入须先经 cn.py validate 编译为 film.compiled.json）' : '（须 clause 锚点编译）'));
    }
  }
  const fitWarned = new Set();
  const F = {
    zh9: "'SC9','Noto Sans SC',sans-serif",
    zh5: "'SC5','Noto Sans SC',sans-serif",
    n8: "'IT8','Inter Tight','Noto Sans SC',sans-serif",
    n5: "'IT5','Inter Tight','Noto Sans SC',sans-serif",
    it: "'IT6I','IT5','Inter Tight',sans-serif",
    ...(opts.fonts || {}),
  };
  const assetBase = opts.assetBase || '';
  // 帧序列图缓存上限：默认 120 供编辑器预览来回拖动；顺序渲染传小值
  // （如 8），一张 1080p 解码图约 8MB，留 120 张纯占内存。静态图不淘汰。
  const frameCacheCap = Number.isInteger(opts.frameCacheCap) && opts.frameCacheCap > 0
    ? opts.frameCacheCap : 120;
  const customShots = opts.customShots || {};
  const openingTitle = shots.find(s => s.type === 'title' && s.a < 1);
  const bugFrom = typeof opts.bugFrom === 'number' ? opts.bugFrom
    : (openingTitle ? openingTitle.b : 0);

  let TX = [];            // 当前帧文字清单（readcheck）
  let lastT = 0, hasRendered = false;
  const pushText = (id, text, x0, y0, x1, y1) => {
    if (text) TX.push({ id, text: String(text), x0, y0, x1, y1 });
  };

  // ---------- 素材加载：render 同步绘制 + 占位，加载完重绘（placeholder 机制） ----------
  const LOADED = new Map(), LOADING = new Map(), NEED = new Set(), PH = new Map();
  const failedAssets = [];
  const resolveSrc = src => (/^(https?:|data:|blob:|\/)/.test(src) ? src : assetBase + src);
  function placeholder(src, dims) {
    if (!PH.has(src)) PH.set(src, { width: dims?.[0] || W, height: dims?.[1] || H, ph: true, src });
    return PH.get(src);
  }
  function load(src) {
    if (LOADED.has(src)) return Promise.resolve(LOADED.get(src));
    if (LOADING.has(src)) return LOADING.get(src);
    const loader = opts.imageLoader || (s => new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => (im.decode ? im.decode().then(() => res(im), () => res(im)) : res(im));
      im.onerror = () => rej(new Error('missing ' + s));
      im.src = s;
    }));
    const p = Promise.resolve().then(() => loader(resolveSrc(src))).then(im => {
      LOADED.set(src, im); LOADING.delete(src);
      // 帧序列缓存上限，防长片爆内存（只数帧图、淘汰最早帧；静态图不淘汰不计数）
      let frameCount = 0;
      for (const k of LOADED.keys()) if (/_\d{3}\./.test(k)) frameCount++;
      if (frameCount > frameCacheCap) for (const k of LOADED.keys()) {
        if (frameCount <= frameCacheCap) break;
        if (/_\d{3}\./.test(k)) { LOADED.delete(k); frameCount--; }
      }
      if (opts.autoRedraw !== false && hasRendered) {
        try { draw(lastT); } catch (e) { console.error(e); } // fail-closed 错误在 render 调用处抛，异步重绘不崩
      }
      return im;
    }, err => {
      LOADING.delete(src);
      if (!failedAssets.includes(src)) failedAssets.push(src);
      return placeholder(src);
    });
    LOADING.set(src, p);
    return p;
  }
  function getImg(src, dims) {
    if (!src) return placeholder('', dims);
    const im = LOADED.get(src);
    if (im) return im;
    NEED.add(src);
    return placeholder(src, dims);
  }
  const frameSrc = (asset, pattern, i) => {
    const pat = pattern || '{asset}_{i:03d}.jpg';
    return pat.replace('{asset}', asset)
      .replace(/\{i:0(\d+)d\}/g, (_, n) => String(i).padStart(Number(n), '0'))
      .replace('{i}', String(i));
  };
  // 帧序列取帧：lt 为镜头内秒，n 为总帧数
  function frameAt(asset, n, lt, pattern, dims) {
    const count = Math.max(1, n || 1);
    const i = clamp(Math.floor(lt * FPS + 1e-6) + 1, 1, count);
    return getImg(frameSrc(asset, pattern, i), dims);
  }

  // 按序号取帧序列帧（I02 延时光河多帧混合用）
  function frameImage(asset, i, pattern, dims) {
    return getImg(frameSrc(asset, pattern, Math.max(1, Math.round(i))), dims);
  }
  // cover 填充但不叠暖调/调色层（多帧混合逐帧叠加时避免重复叠层变暗）
  function coverRaw(im, box, z = 1, fx = .5, fy = .5, filt = GRADE) {
    const [x, y, w, h] = box;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const sc = Math.max(w / im.width, h / im.height) * z;
    const dw = im.width * sc, dh = im.height * sc;
    const dx = clamp(x + w / 2 - fx * dw, x + w - dw, x);
    const dy = clamp(y + h / 2 - fy * dh, y + h - dh, y);
    ctx.filter = filt; di(im, dx, dy, dw, dh); ctx.filter = 'none';
    ctx.restore();
  }

  // ---------- 绘制基础 ----------
  function text(s, x, y, font, color, align = 'left', base = 'alphabetic') {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base;
    ctx.fillText(String(s), x, y);
  }
  function tw(s, font) { ctx.font = font; return ctx.measureText(String(s)).width; }
  function warm(x, y, w, h, a = 0.06) {
    ctx.save(); ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(255,170,70,${a})`; ctx.fillRect(x, y, w, h); ctx.restore();
  }
  function di(im, ...a) {
    if (im && !im.ph) { ctx.drawImage(im, ...a); return; }
    // 占位：深灰底 + 素材名（加载中/缺失都可见，绝不静默黑帧）
    const [x, y, w, h] = a.length === 2 ? [a[0], a[1], im?.width || W, im?.height || H] : a;
    ctx.save(); ctx.fillStyle = V.placeholderBg; ctx.fillRect(x, y, w, h);
    if (im?.src && w > 200 && h > 80) {
      ctx.fillStyle = 'rgba(247,245,239,.45)'; ctx.font = `500 22px ${F.n5}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(im.src, x + w / 2, y + h / 2);
    }
    ctx.restore();
  }
  // 预处理帧（已是显示尺寸）放进盒子，绕焦点推近
  // 调色叠层：ledger 默认无叠层（只有 GRADE + 6% 暖，见 plate/coverPhoto）；
  // aurora-night 预设才加深蓝青罩 + 暗角 + 颗粒。显式 grade 参数可覆盖。
  function gradeOverlay(x, y, w, h, o = {}) {
    const tint = o.tint ?? V.photoTint, ta = o.tintAlpha ?? V.photoTintAlpha;
    if (ta > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = hexA(tint, ta); ctx.fillRect(x, y, w, h); ctx.restore();
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(6,16,34,.09)'); g.addColorStop(.45, 'rgba(6,16,34,0)');
      g.addColorStop(1, 'rgba(4,8,20,.16)');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    }
    if ((o.vignette ?? V.photoVignette) > 0 && w >= W * .9) vignette(o.vignette ?? V.photoVignette);
    if (o.grain) grainOverlay(typeof o.grain === 'number' ? o.grain : .035, o.seed ?? 5);
  }
  function plate(im, x, y, w, h, z = 1, fx = .5, fy = .5, filt = GRADE, grade = {}) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const ox = x + (w - im.width) / 2, oy = y + (h - im.height) / 2;
    const px = x + w * fx, py = y + h * fy;
    ctx.filter = filt;
    di(im, px + (ox - px) * z, py + (oy - py) * z, im.width * z, im.height * z);
    ctx.filter = 'none'; warm(x, y, w, h, grade.warm ?? V.warm);
    gradeOverlay(x, y, w, h, grade);
    ctx.restore();
  }
  // 照片 cover 填充盒子：焦点 (fx,fy) 为照片内归一化点，z 为推近倍率
  function coverPhoto(im, box, z = 1, fx = .5, fy = .5, filt = GRADE, grade = {}) {
    const [x, y, w, h] = box;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const s = Math.max(w / im.width, h / im.height) * z;
    const dw = im.width * s, dh = im.height * s;
    const dx = clamp(x + w / 2 - fx * dw, x + w - dw, x);
    const dy = clamp(y + h / 2 - fy * dh, y + h - dh, y);
    ctx.filter = filt; di(im, dx, dy, dw, dh); ctx.filter = 'none';
    warm(x, y, w, h, grade.warm ?? V.warm); gradeOverlay(x, y, w, h, grade);
    ctx.restore();
    return { dx, dy, s, dw, dh };
  }
  // veil/gradients：字幕下底部渐变 + 左下径向 + 顶部渐变；'c' 为数据卡轻渐变
  function veil(kind = 'v') {
    if (kind === 'c') { shade(820, .6); return; }
    shade(560, .84);
    const g = ctx.createLinearGradient(0, 0, 0, 200);
    g.addColorStop(0, 'rgba(14,14,12,.55)'); g.addColorStop(1, 'rgba(14,14,12,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 200);
  }
  function shade(top, a) {
    const g = ctx.createLinearGradient(0, top, 0, H);
    g.addColorStop(0, 'rgba(14,14,12,0)');
    g.addColorStop(.55, `rgba(14,14,12,${a * .7})`);
    g.addColorStop(1, `rgba(14,14,12,${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, top, W, H - top);
    const r = ctx.createRadialGradient(0, H, 0, 0, H, 1100);
    r.addColorStop(0, 'rgba(14,14,12,.45)'); r.addColorStop(1, 'rgba(14,14,12,0)');
    ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  }
  function flash(t, t0, dur = 0.12) {
    const k = seg(t, t0, t0 + dur);
    if (k <= 0 || k >= 1) return;
    ctx.fillStyle = `rgba(255,255,255,${(1 - k) * FLASH.alphaMax})`; ctx.fillRect(0, 0, W, H);
  }

  // ---------- 背景：ledger 纯账本底；aurora-night 才有深蓝渐变+辉光+星尘 ----------
  // 星尘/颗粒位置由种子确定性生成并缓存；闪烁只依赖 t，render(t) 仍是纯函数。
  const _fieldCache = new Map();
  function seededField(seed, count, salt) {
    const key = `${seed}|${count}|${salt}`;
    if (!_fieldCache.has(key)) {
      const rnd = mulberry(seed * 7919 + salt * 104729 + 13);
      _fieldCache.set(key, Array.from({ length: count }, () => ({
        x: rnd() * W, y: rnd() * H, r: .8 + rnd() * 1.8,
        a: .25 + rnd() * .6, ph: rnd() * 6.283,
      })));
    }
    return _fieldCache.get(key);
  }
  function vignette(strength = V.vignette, cx = W / 2, cy = H * .46) {
    if (!(strength > 0)) return;
    const g = ctx.createRadialGradient(cx, cy, H * .42, cx, cy, W * .72);
    g.addColorStop(0, 'rgba(2,4,10,0)');
    g.addColorStop(1, `rgba(2,4,10,${strength})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function grainOverlay(alpha = V.grainAlpha, seed = 7) {
    if (!(alpha > 0)) return;
    ctx.save();
    for (const d of seededField(seed, 420, 3)) {
      ctx.globalAlpha = alpha * d.a;
      ctx.fillStyle = d.ph > 3.14 ? '#FFFFFF' : '#9DB8E8';
      ctx.fillRect(d.x, d.y, 1.6, 1.6);
    }
    ctx.restore();
  }
  function glowDisc(x, y, r, color, alpha = .3) {
    if (!(alpha > 0) || !(r > 0)) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hexA(color, alpha));
    g.addColorStop(.55, hexA(color, alpha * .38));
    g.addColorStop(1, hexA(color, 0));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.restore();
  }
  // backdrop(t, opts) / backdrop(opts)：opts {seed,stars:数量|bool,grain,glow:'teal'|'honey'|色值|false,
  //   base:[上,中,下],vignette}；镜头 params.bg 同形，模板不填也有质感底。
  function backdrop(t = 0, opts = {}) {
    if (t && typeof t === 'object') { opts = t; t = opts.t ?? 0; }
    const o = opts || {};
    const seed = o.seed ?? 7;
    const base = o.base || [V.bgTop, V.bgMid, V.bgBottom];
    const g = ctx.createLinearGradient(0, 0, W * .25, H);
    g.addColorStop(0, base[0]); g.addColorStop(.52, base[1]); g.addColorStop(1, base[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 大气辉光（aurora-night）：右上青绿 + 左下深蓝，缓慢呼吸（只依赖 t）
    if (o.glow !== false && (V.glowAlpha > 0 || o.glow)) {
      const breathe = .9 + .1 * Math.sin(t * .7 + seed);
      const glowCol = o.glow === 'honey' ? V.glowHoney
        : (typeof o.glow === 'string' && o.glow.startsWith('#')) ? o.glow : V.glowTeal;
      glowDisc(W * .82, H * .08, 760, glowCol, .13 * breathe * (V.glowAlpha || 1));
      glowDisc(W * .12, H * .96, 680, V.glowBlue, .10 * (V.glowAlpha || 1));
      glowDisc(W * .5, H * .42, 900, V.glowBlue, .045 * (V.glowAlpha || 1));
    }
    const starN = o.stars === false ? 0 : (typeof o.stars === 'number' ? o.stars : V.starCount);
    if (starN > 0) {
      ctx.save();
      for (const st of seededField(seed, starN, 1)) {
        ctx.globalAlpha = st.a * (.72 + .28 * Math.sin(t * 1.7 + st.ph));
        ctx.fillStyle = st.ph > 4.4 ? '#FFE9B0' : '#F7F5EF';
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    grainOverlay(o.grain === false ? 0 : (typeof o.grain === 'number' ? o.grain : V.grainAlpha), seed);
    vignette(o.vignette ?? V.vignette);
  }
  // 半透明数据条带 + 彩色标记条：p 为入场 0–1（条带自左展开）
  function rowBand(x, y, w, h, color, p = 1, alpha = V.rowBandAlpha ?? V.panelAlpha ?? 0) {
    const k = clamp(p); if (k <= 0) return;
    ctx.save();
    const bw = w * eo(k);
    if (!(alpha > 0)) { // ledger：无半透明条带，只留语义色标记条
      if (color) { ctx.fillStyle = color; ctx.fillRect(x, y, V.rowBarWidth, h * eo(k)); }
      ctx.restore(); return;
    }
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, `rgba(247,245,239,${alpha + .045})`);
    g.addColorStop(.7, `rgba(247,245,239,${alpha})`);
    g.addColorStop(1, `rgba(247,245,239,${alpha * .45})`);
    ctx.fillStyle = g; ctx.fillRect(x, y, bw, h);
    ctx.fillStyle = 'rgba(247,245,239,.14)'; ctx.fillRect(x, y, bw, 1.5); // 上缘发丝高光
    if (color) {
      ctx.shadowColor = hexA(color, .65); ctx.shadowBlur = 16 * V.glowAlpha;
      ctx.fillStyle = color; ctx.fillRect(x, y, V.rowBarWidth, h);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }
  // 扫描光带：周期性自左向右扫过条带区
  function scanBand(x, y, w, h, t, start = 0, opts = {}) {
    if (!((opts.alpha ?? V.scanAlpha) > 0)) return; // ledger 无扫描光带
    const period = opts.period ?? V.scanPeriod, sw = opts.width ?? V.scanWidth;
    if (t < start) return;
    const q = ((t - start) % period) / period;
    const sx = x - sw + (w + sw * 2) * q;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const g = ctx.createLinearGradient(sx, 0, sx + sw, 0);
    g.addColorStop(0, 'rgba(255,194,26,0)');
    g.addColorStop(.5, `rgba(255,194,26,${opts.alpha ?? V.scanAlpha})`);
    g.addColorStop(1, 'rgba(255,194,26,0)');
    ctx.fillStyle = g; ctx.fillRect(sx, y, sw, h);
    ctx.restore();
  }
  // 标签底衬 chip：深蓝半透明 + 发丝边 + 可选彩色竖条，文字层级分明
  function chipLabel(s, x, y, opts = {}) {
    const size = opts.size ?? 40, col = opts.color || C.ink;
    const f = `900 ${size}px ${F.zh9}`;
    const w = tw(s, f) + (opts.bar ? 34 : 28), h = size * 1.42;
    ctx.save(); ctx.globalAlpha = opts.alpha ?? 1;
    ctx.fillStyle = C.chip; ctx.fillRect(x, y - h * .78, w, h);
    ctx.strokeStyle = C.chipLine; ctx.lineWidth = 1.5;
    ctx.strokeRect(x + .75, y - h * .78 + .75, w - 1.5, h - 1.5);
    if (opts.bar) { ctx.fillStyle = opts.bar; ctx.fillRect(x, y - h * .78, 7, h); }
    text(s, x + (opts.bar ? 20 : 14), y, f, col);
    ctx.restore();
    return { w, h };
  }
  // ledger 纯色底只作无底图旧工程/报错面板回退（新工程无 bgAsset 校验硬拦）；
  // 正常数据镜走 dataBackground：全幅实拍 + 半透明叠层面板。
  // tokens.backdrop='starfield' 的包换星尘底。
  function ledger(t, a, opts = {}) {
    if (V.backdrop === 'starfield') backdrop(t, { seed: 11, ...(opts.bg || opts) });
    else { ctx.fillStyle = C.panel; ctx.fillRect(0, 0, W, H); }
    ctx.strokeStyle = C.rule; ctx.lineWidth = 2;
    for (let y = 120; y < H; y += 54) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = C.margin;
    [78, 86].forEach(x => { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); });
    return 0;
  }
  function camPush(t, a, b, z0 = 1, z1 = 1.03, cx = W / 2, cy = H / 2) {
    const z = lerp(z0, z1, eio(seg(t, a, b)));
    ctx.translate(cx, cy); ctx.scale(z, z); ctx.translate(-cx, -cy);
  }
  // num：等宽数字格，滚动计数不抖（等宽数字）
  function num(s, x, y, size, color, align = 'left', font = F.n8) {
    s = String(s);
    const f = `800 ${size}px ${font}`; ctx.font = f;
    const cw = ctx.measureText('0').width;
    const wOf = ch => /[0-9]/.test(ch) ? cw : ctx.measureText(ch).width;
    let total = 0; for (const ch of s) total += wOf(ch);
    let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
    ctx.fillStyle = color; ctx.textBaseline = 'alphabetic';
    for (const ch of s) {
      const w = wOf(ch); ctx.textAlign = 'center';
      ctx.fillText(ch, cx + w / 2, y); cx += w;
    }
    return total;
  }
  const numWidth = (s, size, font = F.n8) => {
    ctx.font = `800 ${size}px ${font}`;
    const cw = ctx.measureText('0').width;
    let total = 0;
    for (const ch of String(s)) total += /[0-9]/.test(ch) ? cw : ctx.measureText(ch).width;
    return total;
  };

  // ---------- 台标 / 来源 / 出处 / 下三分之一 ----------
  // 角标两段式（版式规范）：黄块栏目名 + 标题短名中文，x96 y52 高46。不加英文。
  function bug(t) {
    const k = eo(seg(t, bugFrom, bugFrom + .25));
    if (k <= 0) return;
    const channel = meta.bugZh ?? '';
    const topicZh = meta.bugTopicZh ?? meta.titleZh ?? '';
    if (!channel && !topicZh) return;
    ctx.save(); ctx.globalAlpha = k;
    const x = 96, y = 52;
    const wCh = Math.max(92, tw(channel, `900 30px ${F.zh9}`) + 36);
    const wTopic = topicZh ? tw(topicZh, `900 26px ${F.zh9}`) : 0;
    const wBar = topicZh ? 16 + wTopic + 16 : 0;
    ctx.fillStyle = C.honey; ctx.fillRect(x, y, wCh, 46);
    text(channel, x + wCh / 2, y + 34, `900 30px ${F.zh9}`, C.bg, 'center');
    if (wBar > 0) {
      ctx.fillStyle = C.chip; ctx.fillRect(x + wCh, y, wBar, 46);
      if (V.chipLine && !V.chipLine.endsWith(',0)')) {
        ctx.strokeStyle = C.chipLine; ctx.lineWidth = 1.5;
        ctx.strokeRect(x + wCh + .75, y + .75, wBar - 1.5, 44.5);
      }
      if (topicZh) text(topicZh, x + wCh + 16, y + 33, `900 26px ${F.zh9}`, C.ink);
    }
    ctx.restore();
    pushText('bug', channel + topicZh, x, y, x + wCh + wBar, y + 46);
  }
  // params.sourceTag=false：不画左上来源标签（首页来源只留右上署名）；source 数据仍必填校验
  const showSource = (shot, p) => (shot.source || p.source) && p.sourceTag !== false;
  function sourceTag(t, t0, label) {
    if (!label) return;
    const k = eo(seg(t, t0, t0 + .2));
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha = k;
    const x = 96 - (1 - k) * 40, y = 108;
    const w1 = tw('来源', `900 22px ${F.zh9}`) + 20;
    const w2 = tw(label, `500 21px ${F.n5}`) + 22;
    ctx.fillStyle = C.ink; ctx.fillRect(x, y, w1, 36);
    text('来源', x + 10, y + 26, `900 22px ${F.zh9}`, C.bg);
    ctx.fillStyle = V.sourceChip; ctx.fillRect(x + w1, y, w2, 36);
    ctx.strokeStyle = C.chipLine; ctx.lineWidth = 1.5; ctx.strokeRect(x + w1 + .75, y + .75, w2 - 1.5, 34.5);
    text(label, x + w1 + 11, y + 25, `500 21px ${F.n5}`, C.ink);
    ctx.restore();
    pushText('source', label, x, y, x + w1 + w2, y + 36);
  }
  function credit(s) {
    if (!s) return;
    const f = `500 19px ${F.zh5}`, w = tw(s, f);
    ctx.fillStyle = V.creditChip; // 右上 19px / 50% 暗 chip
    ctx.fillRect(W - 72 - w - 16, 54, w + 16, 30);
    text(s, W - 80, 75, f, 'rgba(247,245,239,.86)', 'right');
    pushText('credit', s, W - 88 - w, 54, W - 72, 84);
  }
  function lowerThird(t, t0, zh, en, x = 120, y = 742) {
    if (!zh) return;
    const k = eo(seg(t, t0, t0 + .22));
    if (k <= 0) return;
    const w = Math.max(tw(zh, `900 40px ${F.zh9}`), en ? tw(en, `500 22px ${F.n5}`) : 0) + 48;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y - 4, w * k + 10, 110); ctx.clip();
    ctx.save(); ctx.shadowColor = 'rgba(255,194,26,.55)'; ctx.shadowBlur = 14 * V.glowAlpha;
    ctx.fillStyle = C.honey; ctx.fillRect(x, y, 8, 96); ctx.restore();
    ctx.fillStyle = V.lowerChip; ctx.fillRect(x + 8, y, w, 96);
    ctx.strokeStyle = C.chipLine; ctx.lineWidth = 1.5; ctx.strokeRect(x + 8.75, y + .75, w - 1.5, 94.5);
    text(zh, x + 30, y + 48, `900 40px ${F.zh9}`, C.ink);
    if (en) text(en, x + 30, y + 82, `500 22px ${F.n5}`, C.dim);
    ctx.restore();
    pushText('lower-third', zh, x, y, x + w + 8, y + 96);
  }

  // ---------- 字幕卡（本技能规范参数，勿改数值） ----------
  // zh 按标点分语块（splitChunks）、{} 标关键词；
  // 整行实测宽超过 maxLineWidth 时等比缩小兜底（不换行）。
  function parseChunks(zh) {
    return splitChunks(zh).map(part => {
      const segments = [];
      for (const q of part.split(/(\{[^}]+\})/).filter(Boolean)) {
        const hot = q.startsWith('{') && q.endsWith('}');
        segments.push({ text: hot ? q.slice(1, -1) : q, hot });
      }
      return segments;
    });
  }
  function chunkLayout(segments, size) {
    // 返回 [{text,hot,x,w}] 与总宽；黄块前后留 keywordGap 间距，块宽 = 实测字宽 + 2×pad
    const f = `900 ${size}px ${F.zh9}`;
    let x = 0; const items = [];
    segments.forEach((s, i) => {
      if (s.hot && i > 0) x += P.keywordGap + P.keywordPad; // 视觉间距=keywordGap（扣除黄块pad）
      const w = tw(s.text, f);
      items.push({ ...s, x, w });
      x += w;
      if (s.hot && i < segments.length - 1) x += P.keywordGap + P.keywordPad;
    });
    return { items, width: x };
  }
  function captionCard(cap, t) {
    if (!cap || t < cap.t0 || t >= cap.t1) return;
    const lt = t - cap.t0; // 入场提前量只由 clause 编译 leadIn 决定
    const big = cap.big > 0 ? cap.big : 1;
    const size = P.zhSize * big;
    const y = P.zhY - (big > 1 ? 40 : 0);
    const chunks = parseChunks(cap.zh).map(segs => chunkLayout(segs, size));
    const gaps = chunks.slice(1).map((c, i) => P.chunkGap
      + (c.items[0]?.hot ? P.keywordPad : 0) + (chunks[i].items.at(-1)?.hot ? P.keywordPad : 0));
    const totalW = chunks.reduce((s, c) => s + c.width, 0) + gaps.reduce((s, g) => s + g, 0);
    // 长句优先等比缩小保持一句一条（下限 minFit 由校验把关，渲染按实测 fit 缩小，英文同步）
    const enW = cap.en ? tw(cap.en, `500 ${P.enSize}px ${F.n5}`) : 0;
    const fitRaw = Math.min(1, P.maxLineWidth / Math.max(1, totalW), P.maxLineWidth / Math.max(1, enW));
    // fit 下限钳制 0.82：实测更小则钳制并 console.error（每条只报一次），不静默缩到不可读
    const fit = Math.max(P.minFit, fitRaw);
    if (fitRaw < P.minFit && !fitWarned.has(cap.id ?? cap.t0)) {
      fitWarned.add(cap.id ?? cap.t0);
      console.error(`caption-news: 字幕 ${cap.id ?? cap.t0} 实测 fit ${fitRaw.toFixed(3)} < 下限 ${P.minFit}，已钳制；请拆分句`);
    }
    let cx = P.x;
    chunks.forEach((chunk, i) => {
      const start = i * P.chunkStagger;
      const p = seg(lt, start, start + P.chunkIn);
      if (p > 0) {
        const sc = (P.scaleFrom - (P.scaleFrom - 1) * eo(p)) * fit;
        ctx.save();
        ctx.globalAlpha = p;                       // 透明度渐入（easeOutCubic，无过冲）
        ctx.translate(cx, y); ctx.scale(sc, sc);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        const f = `900 ${size}px ${F.zh9}`;        // 全行 900 字重统一（含黄块内）
        for (const it of chunk.items) {
          if (!it.hot) {
            // 20px 软阴影，单层只画一遍——无重影（规范要求）
            ctx.shadowColor = P.shadowColor; ctx.shadowBlur = P.shadowBlur;
            ctx.shadowOffsetX = 0; ctx.shadowOffsetY = P.shadowOffsetY;
            ctx.fillStyle = C.ink; ctx.font = f;
            ctx.fillText(it.text, it.x, 0);
            ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
          } else {
            // 高亮字不带阴影：先画象牙白字，黄块自左向右展开（0.30s，起始延后
            // highlightDelay），展开区域内画墨色字——同一字形不叠阴影，无重影。
            ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
            ctx.fillStyle = C.ink; ctx.font = f;
            ctx.fillText(it.text, it.x, 0);
            const wipe = seg(lt, start + P.highlightDelay, start + P.highlightDelay + P.highlightWipe);
            if (wipe > 0) {
              const bw = it.w + P.keywordPad * 2, bh = size * 1.09, by = -size * .89;
              ctx.save();
              ctx.beginPath(); ctx.rect(it.x - P.keywordPad, by, bw * wipe, bh); ctx.clip();
              ctx.fillStyle = C.honey;
              ctx.fillRect(it.x - P.keywordPad, by, bw, bh);
              ctx.fillStyle = C.bg; ctx.font = f;
              ctx.fillText(it.text, it.x, 0);
              ctx.restore();
            }
          }
        }
        ctx.restore();
      }
      cx += (chunk.width + (gaps[i] || 0)) * fit;
    });
    if (cap.en) {
      const ep = seg(lt, P.enDelay, P.enDelay + P.enFade);
      if (ep > 0) {
        ctx.save(); ctx.globalAlpha = ep;
        ctx.shadowColor = P.enShadowColor; ctx.shadowBlur = P.enShadowBlur; ctx.shadowOffsetY = 2;
        text(cap.en, P.x + 2, P.enY + (big > 1 ? 4 : 0) + 10 * (1 - eo(ep)), `500 ${P.enSize * fit}px ${F.n5}`, C.ink);
        ctx.restore();
      }
    }
    pushText(`cap:${cap.id ?? cap.t0}`, String(cap.zh || '').replace(/[|{}]/g, ''),
      P.x, y - size, P.x + totalW * fit, y + 12);
    if (cap.en) pushText(`cap-en:${cap.id ?? cap.t0}`, cap.en, P.x, P.enY - P.enSize * fit, P.x + enW * fit, P.enY + 8);
  }

  // ---------- 大数字 / 钩子 ----------
  // bigNumber：黄块贴合实测字形（pad = 字号 10%），数字可滚动到 value。
  function bigNumber(o) {
    const {
      x = 120, y = 640, size = 190, value = 0, from = 0, decimals = 0,
      unit = '', label = '', t = 0, t0 = 0, rollDur = .6, color = C.honey, textColor = C.bg,
    } = o || {};
    const k = seg(t, t0, t0 + .16);
    if (k <= 0) return 0;
    const roll = eo(seg(t, t0, t0 + rollDur));
    const shown = fmtVal(lerp(from, value, roll), decimals);
    const final = fmtVal(value, decimals);
    ctx.save(); ctx.translate(x, y);
    const sc = lerp(1.3, 1, back(k, 1.5)); ctx.scale(sc, sc); ctx.globalAlpha = clamp(k * 3);
    ctx.font = `800 ${size}px ${F.n8}`;
    const m = ctx.measureText(final), pad = size * .1;
    const asc = m.actualBoundingBoxAscent || size * .72;
    const desc = m.actualBoundingBoxDescent || size * .05;
    const w = numWidth(final, size) + pad * 2;
    const bw = w * eo(seg(t, t0, t0 + .3));
    ctx.save(); ctx.shadowColor = hexA(color, .5); ctx.shadowBlur = 34 * V.glowAlpha;
    if (V.glowAlpha > 0) {
      const bg2 = ctx.createLinearGradient(0, -asc - pad, 0, desc + pad);
      bg2.addColorStop(0, color); bg2.addColorStop(1, color === C.honey ? '#E8A90C' : color);
      ctx.fillStyle = bg2;
    } else ctx.fillStyle = color; // ledger 平色黄块
    ctx.fillRect(0, -asc - pad, bw, asc + desc + pad * 2);
    ctx.restore();
    // 块面扫光：入场后一道斜光掠过（只依赖 t）
    const shine = V.glowAlpha > 0 ? seg(t, t0 + .35, t0 + 1.0) : 0;
    if (shine > 0 && shine < 1) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, -asc - pad, bw, asc + desc + pad * 2); ctx.clip();
      const sx = -80 + (bw + 160) * shine;
      const sg = ctx.createLinearGradient(sx, 0, sx + 90, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(.5, 'rgba(255,255,255,.28)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.fillRect(sx, -asc - pad, 90, asc + desc + pad * 2);
      ctx.restore();
    }
    num(shown, pad, 0, size, textColor);
    let ux = w + 18;
    if (unit) { text(unit, ux, -size * .08, `900 ${Math.round(size * .42)}px ${F.zh9}`, C.ink); ux += tw(unit, `900 ${Math.round(size * .42)}px ${F.zh9}`); }
    if (label) text(label, 0, asc + pad + 56, `900 44px ${F.zh9}`, C.ink);
    ctx.restore();
    pushText('big-number', final + unit, x, y - asc - pad, x + ux, y + desc + pad);
    return w;
  }
  // hook：片头最大数字第 4 帧落地并滚动。版式量全是镜头 params（编辑器可调）：
  // kickerGap 说明行基线到黄块顶的距离（不写用 kickerY 绝对位置）、
  // blockPadX/blockPadRight 黄块左右内边距、unitGap 单位间距、
  // unitInBlock 单位是否进黄块（false 时单位在黄块外右侧）、
  // subjectGap 主题词与黄块（及块外单位）的间距。默认值与旧版式逐像素一致。
  function hook(shot, t) {
    const p = shot.params || {}, lt = t - shot.a;
    const delay = p.delay ?? .06;
    if (lt < delay) return;
    const out = eo(seg(lt, (shot.b - shot.a) - .28, shot.b - shot.a));
    ctx.save(); ctx.translate(-out * 1200, 0);
    const L = 120;
    const nf = p.numSize ?? 232, numY = p.numY ?? 742;
    const kickerY = p.kickerGap != null ? numY - nf * .88 - p.kickerGap : (p.kickerY ?? 452);
    if (p.kicker) {
      const kk = seg(lt, delay, delay + .13);
      const kSize = p.kickerSize ?? 56;
      ctx.save(); ctx.translate(L, kickerY);
      const s1 = lerp(1.18, 1, back(kk, 1.6)); ctx.scale(s1, s1); ctx.globalAlpha = clamp(kk * 3);
      if (p.kickerBar !== false) {
        ctx.save(); ctx.shadowColor = 'rgba(255,194,26,.6)'; ctx.shadowBlur = 14 * V.glowAlpha;
        ctx.fillStyle = C.honey; ctx.fillRect(0, -kSize * .92, 10, kSize * 1.02); ctx.restore();
      }
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 4;
      text(p.kicker, p.kickerBar === false ? 0 : 30, 0, `900 ${kSize}px ${F.zh9}`, C.ink); ctx.restore();
      pushText('hook-kicker', p.kicker, L, kickerY - kSize, L + 30 + tw(p.kicker, `900 ${kSize}px ${F.zh9}`), kickerY);
    }
    const value = p.value ?? 0, decimals = p.decimals ?? 0;
    const k = seg(lt, delay + .07, delay + .2);
    if (k > 0) {
      const roll = eo(seg(lt, delay + .07, delay + .07 + (p.rollDur ?? .47)));
      const shown = fmtVal(value * roll, decimals), final = fmtVal(value, decimals);
      const uSize = p.unitSize ?? 104;
      const wn = numWidth(final, nf), wu = p.unit ? tw(p.unit, `900 ${uSize}px ${F.zh9}`) : 0;
      const subjW = p.subject ? tw(p.subject, `900 ${p.subjectSize ?? 104}px ${F.zh9}`) : 0;
      const blockPadX = p.blockPadX ?? 22, blockPadRight = p.blockPadRight ?? 26;
      const unitGap = p.unitGap ?? 22, unitInBlock = p.unitInBlock !== false;
      const subjectGap = p.subjectGap ?? 56;
      // 无单位时旧版式在数字后留 unitGap 空档，黄块宽度不变
      const insideUnitW = p.unit && unitInBlock ? unitGap + wu : (p.unit ? 0 : unitGap);
      const outsideUnitW = p.unit && !unitInBlock ? unitGap + wu : 0;
      const blockW = blockPadX + wn + insideUnitW + blockPadRight;
      // 整行（黄块+块外单位+主题词）等比适配可用宽度，长数字/长主题都不裁切、不挤压
      const rowFit = Math.min(1, (W - L - 96) / Math.max(1,
        blockW + outsideUnitW + (p.subject ? subjectGap + subjW : 0)));
      ctx.save(); ctx.translate(L, numY);
      const sc = lerp(1.32, 1, back(k, 1.4)) * rowFit; ctx.scale(sc, sc); ctx.globalAlpha = clamp(k * 3);
      glowDisc((wn + wu) / 2, -nf * .34, (wn + wu) * .72 + 160, V.glowHoney, .16 * V.glowAlpha);
      ctx.save(); ctx.shadowColor = 'rgba(255,194,26,.45)'; ctx.shadowBlur = 38 * V.glowAlpha;
      if (V.glowAlpha > 0) {
        const hg = ctx.createLinearGradient(0, -nf * .88, 0, nf * .22);
        hg.addColorStop(0, '#FFCE3D'); hg.addColorStop(1, '#E8A90C');
        ctx.fillStyle = hg;
      } else ctx.fillStyle = C.honey; // ledger 平色
      ctx.fillRect(-blockPadX, -nf * .88, blockW, nf * 1.18);
      ctx.restore();
      num(shown, wn, 0, nf, C.bg, 'right');
      if (p.unit && unitInBlock) text(p.unit, wn + unitGap, -12, `900 ${uSize}px ${F.zh9}`, C.bg);
      if (p.unit && !unitInBlock) {
        ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 4;
        text(p.unit, -blockPadX + blockW + unitGap, -12, `900 ${uSize}px ${F.zh9}`, C.ink);
      }
      ctx.restore();
      if (p.subject) {
        const kb = seg(lt, delay + .34, delay + .47);
        if (kb > 0) {
          // 主题词必须完整入画：可用宽度不足时等比缩小字号，不裁切
          const sx = L + (blockW + outsideUnitW + subjectGap) * rowFit;
          ctx.save();
          ctx.translate(sx, numY);
          const s2 = lerp(1.22, 1, back(kb, 1.6)) * rowFit; ctx.scale(s2, s2); ctx.globalAlpha = clamp(kb * 3);
          ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 4;
          text(p.subject, 0, -12, `900 ${p.subjectSize ?? 104}px ${F.zh9}`, C.ink); ctx.restore();
        }
      }
      pushText('hook', `${p.kicker || ''}${final}${p.unit || ''}${p.subject || ''}`, L - 30, 380, 1500, 820);
    }
    if (p.en) {
      const ke = eo(seg(lt, delay + .24, delay + .44));
      ctx.save(); ctx.globalAlpha = ke;
      ctx.shadowColor = P.enShadowColor; ctx.shadowBlur = P.enShadowBlur; ctx.shadowOffsetY = 2;
      text(p.en, L + 2, p.enY ?? 880, `500 ${P.enSize}px ${F.n5}`, C.ink); ctx.restore();
      pushText('hook-en', p.en, L, 840, L + tw(p.en, `500 ${P.enSize}px ${F.n5}`), 890);
    }
    ctx.restore();
  }

  // ---------- 实拍 / 照片 ----------
  function footage(shot, t, box = [0, 0, W, H]) {
    const p = shot.params || {};
    const im = frameAt(shot.asset ?? p.asset, p.frames, t - shot.a, p.pattern, p.dims);
    const z = lerp(p.zoom?.[0] ?? 1, p.zoom?.[1] ?? 1.03, eio(seg(t, shot.a, shot.b)));
    // 帧已按显示尺寸预处理时 plate 精确；尺寸不符时 coverPhoto 兜底不拉伸
    if (im.width >= box[2] * .9 && Math.abs(im.width / im.height - box[2] / box[3]) < .05) {
      plate(im, ...box, z, p.focus?.[0] ?? .5, p.focus?.[1] ?? .5, p.filter || GRADE, p.grade || {});
    } else {
      coverPhoto(im, box, z, p.focus?.[0] ?? .5, p.focus?.[1] ?? .5, p.filter || GRADE, p.grade || {});
    }
    return im;
  }
  function photo(shot, t, box = [0, 0, W, H]) {
    const p = shot.params || {};
    const im = getImg(shot.asset ?? p.asset, p.dims);
    const u = eio(seg(t, shot.a, shot.b));
    // 照片推镜：zoom:[z0,z1] 优先；push:false 静止；ledger 默认 1→1.028（1.025–1.03）
    const z = p.push === false ? (p.zoom?.[0] ?? 1)
      : lerp(p.zoom?.[0] ?? V.pushFrom, p.zoom?.[1] ?? V.pushTo, u);
    const drift = V.glowAlpha > 0 && p.push !== false && !p.pan && !p.focus ? .018 : 0;
    const fx = p.pan ? lerp(p.pan[0][0], p.pan[1][0], u) : (p.focus?.[0] ?? .5) + drift * (u - .5);
    const fy = p.pan ? lerp(p.pan[0][1], p.pan[1][1], u) : (p.focus?.[1] ?? .5) - drift * .6 * (u - .5);
    return coverPhoto(im, box, z, fx, fy, p.filter || GRADE,
      { grain: V.photoGrain, ...(p.grade || {}) });
  }
  function bgAsset(shot, t) {
    const p = shot.params || {};
    const asset = p.bgAsset ?? shot.asset;
    if (!asset) { if (V.glowAlpha > 0) backdrop(t, { seed: 7, ...(p.bg || {}) }); else { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); } return; }
    const fake = { ...shot, asset, params: { ...p, frames: p.bgFrames ?? p.frames } };
    if (p.bgFrames || p.frames) footage(fake, t); else photo(fake, t);
  }

  // 全幅影像底：数据/图表/示意叠层共用。bgAsset+bgFrames 为帧序列实拍，
  // bgAsset 单独为照片；darken 只压暗保数字可读，不盖掉实拍主体。
  function imageBackground(shot, t, opts = {}) {
    const p = shot.params || {};
    const asset = p.bgAsset ?? p.backgroundAsset ?? shot.asset ?? p.asset;
    if (!asset && !(p.bgFrames || p.frames)) return false;
    const fake = { ...shot, asset, params: { ...p, frames: p.bgFrames ?? p.frames } };
    if (p.bgFrames || p.frames) footage(fake, t); else photo(fake, t);
    const darken = opts.darken ?? 0.14;
    if (darken > 0) { ctx.fillStyle = `rgba(10,10,8,${darken})`; ctx.fillRect(0, 0, W, H); }
    return true;
  }
  // 半透明叠层面板：账本/图表/示意共用，颜色与透明度范围读 tokens
  // （校验范围同口径，单一来源 lib/packs.mjs）。
  function overlayPanel(x, y, w, h, alpha) {
    const a = clamp(alpha ?? V.overlayPanelAlpha ?? 0.62,
      V.overlayPanelAlphaMin ?? 0.45, V.overlayPanelAlphaMax ?? 0.72);
    ctx.save();
    ctx.fillStyle = hexA(V.overlayPanelColor || '#151512', a); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(247,245,239,.16)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(x + .75, y + .75, w - 1.5, h - 1.5);
    ctx.fillStyle = C.honey; ctx.fillRect(x, y, 6, h);
    ctx.restore();
  }
  // 数据镜背景：有影像底走叠层面板；无底图才回退纯色账本底（旧工程）。
  function dataBackground(shot, t, box = [96, 150, 1728, 700]) {
    const p = shot.params || {};
    if (imageBackground(shot, t)) { overlayPanel(...box, p.panelAlpha); return true; }
    ledger(t, shot.a, { bg: p.bg });
    return false;
  }
  // 低清档案版式：同源模糊铺满全幅 + 约 70% 宽清晰主画面居中（高度封顶
  // 约 70% 保比例）+ 下部叠层条（stripRows 至多 4 项）。禁止小窗分栏。
  function archiveShot(shot, t) {
    const p = shot.params || {};
    const im = p.frames
      ? frameAt(shot.asset ?? p.asset, p.frames, t - shot.a, p.pattern, p.dims)
      : getImg(shot.asset ?? p.asset, p.dims);
    const fx = p.focus?.[0] ?? .5, fy = p.focus?.[1] ?? .5;
    coverPhoto(im, [0, 0, W, H], 1.08, fx, fy,
      `${p.filter || GRADE} blur(28px) brightness(.52) saturate(.82)`, { warm: 0 });
    const maxW = W * clamp(p.archiveWidth ?? V.archiveMainWidth ?? .70, .5, .85);
    const maxH = H * clamp(p.archiveMaxHeight ?? V.archiveMainMaxHeight ?? .70, .5, .8);
    const sc = Math.min(maxW / Math.max(1, im.width), maxH / Math.max(1, im.height));
    const w = im.width * sc, h = im.height * sc;
    const x = (W - w) / 2, y = Math.max(48, (H - 180 - h) / 2);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    ctx.restore();
    const z = lerp(p.zoom?.[0] ?? 1, p.zoom?.[1] ?? 1.02, eio(seg(t, shot.a, shot.b)));
    coverPhoto(im, [x, y, w, h], z, fx, fy, p.filter || GRADE, p.grade || {});
    ctx.strokeStyle = 'rgba(247,245,239,.35)'; ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    const rows = Array.isArray(p.stripRows) ? p.stripRows.slice(0, 4) : [];
    if (rows.length) {
      const stripH = 104, sy = y + h - stripH;
      ctx.fillStyle = 'rgba(14,14,12,.68)'; ctx.fillRect(x, sy, w, stripH);
      ctx.fillStyle = C.honey; ctx.fillRect(x, sy, w, 3);
      const colW = w / rows.length;
      rows.forEach((r, i) => {
        const cx = x + i * colW + 36;
        const col = r.loss ? C.loss : r.hot ? C.honey : C.ink;
        text(r.label || '', cx, sy + 42, `500 28px ${F.zh5}`, C.dim);
        if (r.value != null) {
          const vw = num(fmtVal(r.value, r.decimals ?? 0), cx, sy + 90, 46, col);
          if (r.unit) text(r.unit, cx + vw + 10, sy + 90, `500 26px ${F.zh5}`, C.dim);
        } else if (r.result) text(r.result, cx, sy + 90, `900 40px ${F.zh9}`, col);
        pushText(`archive-strip:${i}`, `${r.label || ''}${r.value ?? r.result ?? ''}${r.unit || ''}`,
          cx, sy, cx + colW - 24, sy + stripH);
      });
    }
    return im;
  }

  // ---------- 图表（半透明面板叠实拍 + 左上标题） ----------
  function chartTitle(shot, t) {
    // 图表标题左上：中文 900 64px ≤6 字 + 灰色英文行 + 灰色单位，永不居中
    const p = shot.params || {}, a = shot.a;
    const k = eo(seg(t, a + .05, a + .45));
    let bottom = 250;
    ctx.save(); ctx.globalAlpha = k; ctx.translate((1 - k) * -26, 0);
    if (p.titleZh) {
      text(p.titleZh, 120, 236, `900 64px ${F.zh9}`, C.ink);
      pushText('chart-title', p.titleZh, 110, 168, 120 + tw(p.titleZh, `900 64px ${F.zh9}`), 246);
      bottom = 252;
    }
    if (p.titleEn) {
      text(p.titleEn, 122, 286, `500 24px ${F.n5}`, C.grey);
      bottom = 300;
    }
    if (p.unit) {
      text(p.unit, 122, bottom + 40, `500 24px ${F.zh5}`, C.grey);
      bottom += 52;
    }
    ctx.restore();
    if (showSource(shot, p)) sourceTag(t, a + .3, shot.source || p.source);
    return bottom;
  }
  function lineChart(shot, t) {
    const p = shot.params || {}, pts = p.points || [];
    dataBackground(shot, t);
    ctx.save(); camPush(t, shot.a, shot.b, 1, 1.03, 1200, 480);
    chartTitle(shot, t);
    if (pts.length >= 2) {
      const x0 = p.x0 ?? 560, x1 = p.x1 ?? 1740, yb = 770, yt = 360;
      const vals = pts.map(d => d.value);
      const yMin = p.yMin ?? Math.min(0, ...vals), yMax = p.yMax ?? Math.max(...vals) * 1.15;
      const X = i => lerp(x0, x1, i / (pts.length - 1));
      const Y = v => lerp(yb, yt, (v - yMin) / Math.max(EPS, yMax - yMin));
      const lineCol = p.color || (V.glowAlpha > 0 ? '#7CFFB2' : C.ink); // ledger 象牙线，要点黄、损失红
      if ((V.rowBandAlpha ?? V.panelAlpha ?? 0) > 0) { // aurora 承托面板；默认包叠层面板见 dataBackground
        ctx.fillStyle = `rgba(247,245,239,${(V.rowBandAlpha ?? V.panelAlpha ?? 0) * .7})`;
        ctx.fillRect(x0 - 90, yt - 70, x1 - x0 + 180, yb - yt + 150);
        ctx.strokeStyle = C.chipLine; ctx.lineWidth = 1.5;
        ctx.strokeRect(x0 - 89.25, yt - 69.25, x1 - x0 + 178.5, yb - yt + 148.5);
      }
      for (let gi = 0; gi <= 4; gi++) {
        const gy = lerp(yb, yt, gi / 4);
        ctx.strokeStyle = gi === 0 ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.10)';
        ctx.lineWidth = gi === 0 ? 2.5 : 1.5;
        ctx.beginPath(); ctx.moveTo(x0 - 60, gy); ctx.lineTo(x1 + 60, gy); ctx.stroke();
        const gv = lerp(yMin, yMax, gi / 4);
        num(fmtVal(gv, p.decimals ?? 0), x0 - 78, gy + 9, 25, C.grey, 'right');
      }
      pts.forEach((d, i) => {
        if (d.label) text(d.label, X(i), yb + 52, `500 27px ${F.zh5}`,
          i === p.hotIndex ? C.loss : C.grey, 'center');
      });
      const kd = eio(seg(t, shot.a + .2, shot.a + .2 + (p.drawDur ?? 1.2))) * (pts.length - 1);
      const pathUpTo = () => {
        ctx.beginPath(); ctx.moveTo(X(0), Y(vals[0]));
        let head = [X(0), Y(vals[0])];
        for (let i = 0; i < pts.length - 1; i++) {
          const f = clamp(kd - i); if (f <= 0) break;
          head = [lerp(X(i), X(i + 1), f), lerp(Y(vals[i]), Y(vals[i + 1]), f)];
          ctx.lineTo(head[0], head[1]);
        }
        return head;
      };
      // 曲线下面积渐变（aurora 景深；ledger 不填）
      if (kd > 0 && V.glowAlpha > 0) {
        const head = pathUpTo();
        ctx.lineTo(head[0], yb); ctx.lineTo(X(0), yb); ctx.closePath();
        const ag = ctx.createLinearGradient(0, yt, 0, yb);
        ag.addColorStop(0, hexA(lineCol.startsWith('#') ? lineCol : '#7CFFB2', .26));
        ag.addColorStop(1, hexA(lineCol.startsWith('#') ? lineCol : '#7CFFB2', 0));
        ctx.fillStyle = ag; ctx.fill();
      }
      // 辉光描边：宽半透明底 + 亮芯
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (V.glowAlpha > 0) {
        ctx.strokeStyle = hexA(lineCol.startsWith('#') ? lineCol : '#7CFFB2', .30);
        ctx.lineWidth = 17; pathUpTo(); ctx.stroke();
      }
      ctx.strokeStyle = lineCol; ctx.lineWidth = 7; const head = pathUpTo(); ctx.stroke();
      if (kd > 0 && kd < pts.length - 1) { // 绘制头扫描光点 + 竖扫描线
        glowDisc(head[0], head[1], 64, lineCol.startsWith('#') ? lineCol : '#7CFFB2', .5 * V.glowAlpha);
        ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(head[0], head[1], 7, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,194,26,.35)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(head[0], yt - 56); ctx.lineTo(head[0], yb); ctx.stroke();
      }
      pts.forEach((d, i) => {
        if (kd < i - .02) return;
        const hot = i === p.hotIndex;
        const col = hot ? C.loss : (d.color || (d.hot ? C.honey : lineCol));
        glowDisc(X(i), Y(d.value), hot ? 74 : 42, col.startsWith('#') ? col : '#7CFFB2', (hot ? .5 : .32) * V.glowAlpha);
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(i), Y(d.value), hot ? 14 : 9, 0, 7); ctx.fill();
        if (V.glowAlpha > 0) { ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(X(i), Y(d.value), hot ? 5.5 : 3.5, 0, 7); ctx.fill(); }
        if (!hot) num(fmtVal(d.value, p.decimals ?? 0) + (p.valueSuffix || ''), X(i), Y(d.value) - 30, 34,
          d.hot ? C.honey : C.ink, 'center');
      });
      const hi = p.hotIndex;
      if (hi != null && pts[hi] && kd >= hi - .02) {
        const tp = shot.a + .2 + (p.drawDur ?? 1.2) * (hi / (pts.length - 1));
        const pr = ((t - tp) % 1.4) / 1.4; // 节点持续脉冲
        if (t > tp) {
          ctx.strokeStyle = `rgba(255,74,61,${(1 - pr) * .8})`; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(X(hi), Y(pts[hi].value), 16 + pr * 72, 0, 7); ctx.stroke();
        }
        const k = back(seg(t, tp, tp + .16));
        if (t > tp) {
          ctx.save(); ctx.translate(X(hi), Y(pts[hi].value) - 52); ctx.scale(k, k);
          ctx.shadowColor = 'rgba(255,74,61,.55)'; ctx.shadowBlur = 26 * V.glowAlpha;
          num(fmtVal(pts[hi].value, p.decimals ?? 0) + (p.valueSuffix || ''), 0, 0, 104, C.loss, 'center');
          ctx.restore();
          pushText('chart-hot', fmtVal(pts[hi].value, p.decimals ?? 0), X(hi) - 120, Y(pts[hi].value) - 160, X(hi) + 120, Y(pts[hi].value) - 36);
        }
        if (p.hotLabel) {
          const k2 = eo(seg(t, tp + .25, tp + .45));
          if (k2 > 0) {
            const lx = Math.min(X(hi) + 66, W - 340);
            ctx.save(); ctx.globalAlpha = k2;
            chipLabel(p.hotLabel, lx, Y(pts[hi].value) + 12, { size: 32, bar: C.loss }); // 标签灰/损失红语义
            ctx.restore();
            pushText('chart-hot-label', p.hotLabel, lx, Y(pts[hi].value) - 24, lx + 280, Y(pts[hi].value) + 24);
          }
        }
      }
    }
    ctx.restore(); veil('c');
  }
  function barChart(shot, t) {
    const p = shot.params || {}, items = p.items || [];
    dataBackground(shot, t);
    ctx.save(); camPush(t, shot.a, shot.b, 1, 1.025, 900, 470);
    const top = chartTitle(shot, t);
    const bx = p.bx ?? 520, maxW = p.maxW ?? 1020;
    const max = p.max ?? Math.max(1, ...items.map(d => d.value));
    const y0 = Math.max(372, top + 26), rh = items.length > 6 ? 76 : 104;
    const bh = items.length > 6 ? 46 : 58;
    items.forEach((d, i) => {
      const hot = !!d.hot;
      const col = d.color || (d.loss ? C.loss : hot ? C.honey : (V.glowAlpha > 0 ? V.accents[i % V.accents.length] : C.barDim)); // 色义：黄=要点 红=损失 #5E5C55=次要条
      const t0 = shot.a + .25 + i * .16;
      const k = eo(seg(t, t0, t0 + .55));
      if (k <= 0) return;
      const y = y0 + i * rh;
      // 整行半透明条带 + 彩色标记条，标签/条/数值三列基线对齐
      rowBand(140, y - 8, 1640, bh + 22, col, k);
      ctx.save(); ctx.globalAlpha = k;
      text(d.label || '', bx - 36, y + bh - 12, `900 ${hot ? 44 : 38}px ${F.zh9}`,
        hot ? C.honey : C.ink, 'right');
      // 轨道（满格 faint）+ 渐变辉光条
      if (V.glowAlpha > 0) { ctx.fillStyle = 'rgba(247,245,239,.07)'; ctx.fillRect(bx, y + 4, maxW, bh - 8); }
      const bw = (d.value / max) * maxW * eio(seg(t, t0, t0 + (hot ? .75 : .5)));
      ctx.save(); ctx.shadowColor = hexA(col, hot ? .65 : .35);
      ctx.shadowBlur = (hot ? 26 : 14) * V.glowAlpha;
      if (V.glowAlpha > 0) {
        const bgd = ctx.createLinearGradient(bx, 0, bx + Math.max(1, bw), 0);
        bgd.addColorStop(0, hexA(col, .55)); bgd.addColorStop(1, col);
        ctx.fillStyle = bgd;
      } else ctx.fillStyle = col; // ledger 平色条
      ctx.fillRect(bx, y + 4, bw, bh - 8); ctx.restore();
      if (V.glowAlpha > 0) { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(bx + bw - 3, y + 4, 3, bh - 8); }
      const roll = eo(seg(t, t0, t0 + .8));
      num(fmtVal(d.value * roll, d.decimals ?? p.decimals ?? 0) + (p.valueSuffix || ''),
        bx + maxW + 34, y + bh - 8, hot ? 52 : 42, d.loss ? C.loss : hot ? C.honey : C.dim);
      if (d.en) text(d.en, 196, y + bh + 30, `500 22px ${F.n5}`, C.grey);
      ctx.restore();
      pushText(`bar:${i}`, `${d.label || ''}${fmtVal(d.value, d.decimals ?? p.decimals ?? 0)}`,
        150, y - 10, 1780, y + bh + 14);
    });
    scanBand(140, y0 - 8, 1640, items.length * rh, t, shot.a + .25 + items.length * .16 + .7);
    ctx.restore(); veil('c');
  }
  // dataRows：多列数据行，半透明面板叠全幅实拍（无底图旧工程回退账本底）。
  // rows:[{label, detail|en, value, unit, result, color, hot, decimals, at}]
  // 列基线：标记条 | 标签 | 细节 | 等宽数值(右对齐) | 单位 | 结果(彩色)。
  function dataRows(shot, t) {
    const p = shot.params || {}, rows = p.rows || [];
    dataBackground(shot, t);
    ctx.save(); camPush(t, shot.a, shot.b, 1, 1.025, 960, 470);
    const top = chartTitle(shot, t);
    const x = p.x ?? 140, w = p.w ?? 1640;
    const rh = rows.length > 5 ? 88 : V.rowHeight + V.rowGap;
    const bandH = rh - V.rowGap;
    const y0 = Math.max(336, top + 18);
    const hasValue = rows.some(r => r.value != null);
    const hasResult = rows.some(r => r.result);
    rows.forEach((r, i) => {
      const col = r.color || (r.loss ? C.loss : r.hot ? C.honey
        : (typeof r.value === 'number' && r.value < 0) ? C.loss
        : (V.glowAlpha > 0 ? V.accents[i % V.accents.length] : C.barDim));
      const t0 = shot.a + (r.at ?? (.25 + i * .42));
      const k = eo(seg(t, t0, t0 + .7));
      if (k <= 0) return;
      const y = y0 + i * rh;
      const rbA = V.rowBandAlpha ?? V.panelAlpha ?? 0;
      rowBand(x, y, w, bandH, col, k, r.hot ? rbA + .05 : rbA);
      const base = y + bandH / 2 + 19; // 全行同一基线
      ctx.save(); ctx.globalAlpha = k; ctx.translate((1 - k) * 34, 0);
      text(r.label || '', x + 70, base, `900 52px ${F.zh9}`, r.hot ? C.honey : C.ink);
      const detail = r.detail ?? r.en ?? '';
      if (detail) {
        const isNum = /^[\d\s.,–—%+\-/kmh]+$/i.test(String(detail));
        if (isNum) num(detail, x + 290, base, 46, C.ink);
        else text(detail, x + 290, base, `900 44px ${F.zh9}`, C.ink);
      }
      if (r.value != null) {
        const roll = eo(seg(t, t0, t0 + .9));
        const shown = fmtVal(lerp(0, r.value || 0, roll), r.decimals ?? 0);
        const vx = hasResult ? x + w - 430 : x + w - (r.unit ? 190 : 56);
        ctx.save();
        if (r.hot && roll >= 1) { ctx.shadowColor = 'rgba(255,194,26,.55)'; ctx.shadowBlur = 22 * V.glowAlpha; }
        num(shown, vx, base + 4, 66, r.loss || r.value < 0 ? C.loss : r.hot ? C.honey : C.ink, 'right');
        ctx.restore();
        if (r.unit) text(r.unit, vx + 22, base, `900 34px ${F.zh9}`, C.dim);
      }
      if (r.result) {
        ctx.save(); ctx.shadowColor = hexA(col, .6); ctx.shadowBlur = 18 * V.glowAlpha;
        text(r.result, x + w - 330, base, `900 52px ${F.zh9}`, col);
        ctx.restore();
      }
      ctx.restore();
      pushText(`ledger:${i}`,
        `${r.label || ''}${detail}${r.value != null ? fmtVal(r.value || 0, r.decimals ?? 0) : ''}${r.result || ''}`,
        x, y, x + w, y + bandH);
      void hasValue;
    });
    // 全部行入场后扫描光带周期掠过
    const scanAt = shot.a + .25 + rows.length * .42 + .55;
    scanBand(x, y0, w, rows.length * rh - V.rowGap, t, p.scanAt != null ? shot.a + p.scanAt : scanAt);
    ctx.restore(); veil('c');
  }
  function ledgerCard(shot, t) { dataRows(shot, t); }

  // ---------- 通用示意原语：粒子场 / 流向箭头 / 磁力线 / 天体圆盘 / 标注 ----------
  // 只留与选题无关的原语，custom.js 拼装选题镜头；选题 kind 不进共享库。
  const normX = v => (Math.abs(v) <= 1.5 ? v * W : v);
  const normY = v => (Math.abs(v) <= 1.5 ? v * H : v);
  // particleField：确定性粒子流，默认水平流线行列向右（lane 行 + 行间错位，
  // 速度一致；slope 可选斜向，trail 默认关，显式开只留沿流向的短拖尾）。
  // o {t,t0,count,x,y,w,h,speed,dir,color,size,seed,slope,lanes,trail,alpha,
  //   obstacle:{x,y,r,strength}}；位置只依赖 (i,t)，任意帧可独立渲染。
  function particleField(o = {}) {
    const t = o.t ?? 0, t0 = o.t0 ?? 0;
    const x = o.x ?? 0, y = o.y ?? 60, w = o.w ?? W, h = o.h ?? 760;
    const count = o.count ?? 220, speed = o.speed ?? 460, dir = o.dir ?? 1;
    const seed = o.seed ?? 1, size = o.size ?? V.particleSize;
    const slope = o.slope ?? V.particleSlope;
    const lanes = Math.max(6, o.lanes ?? Math.round(h / 58));
    const slots = Math.max(1, Math.ceil(count / lanes));
    const cols = o.colors || [o.color || V.particleColor];
    const mod = (v, m) => ((v % m) + m) % m;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const lane = i % lanes, slot = Math.floor(i / lanes);
      const r1 = hash01(seed * 100003 + lane * 131), r3 = hash01(seed * 100003 + i * 3 + 2);
      const span = w + 160;
      // 水平流：全场同速向右；slot 均布 + 行间错位 + 小抖动，不成网格墙纸
      const lanePhase = (lane * .61803) % 1;
      let px = x - 80 + mod((slot + lanePhase + (r3 - .5) * .5) / slots * span
        + (t - t0) * speed, span);
      if (dir < 0) px = x + w + 80 - (px - (x - 80));
      let py = y + mod((lane + .5) * (h / lanes) + (r1 - .5) * 12
        + (px - x) * slope * dir + (hash01(seed * 100003 + i * 7 + 5) - .5) * 34, h);
      const ob = o.obstacle;
      if (ob) { // 绕障偏转（磁层把粒子流挡向两侧）
        const dx = px - ob.x, dy = py - ob.y, d = Math.hypot(dx, dy);
        const R = ob.r * 2.5;
        if (d < R && px < ob.x + ob.r * 1.25) {
          const push = (R - d) * (ob.strength ?? .85);
          py += (dy >= 0 ? push : -push);
        }
      }
      const fade = clamp(Math.min(px - x, x + w - px) / 160 + .65)
        * clamp(Math.min(py - y, y + h - py) / 70 + .55);
      const col = cols[i % cols.length];
      ctx.globalAlpha = (o.alpha ?? V.particleAlpha) * fade * (.82 + r3 * .18);
      if (o.trail) { // 短拖尾（沿流向），默认关
        ctx.strokeStyle = hexA(col.startsWith('#') ? col : '#FFC21A', .22);
        ctx.lineWidth = size * .55; ctx.lineCap = 'round';
        const tl = 6 + r3 * 8;
        ctx.beginPath();
        ctx.moveTo(px - dir * tl, py - dir * tl * slope); ctx.lineTo(px, py); ctx.stroke();
      }
      ctx.fillStyle = col;
      const pr = size * (.85 + r3 * .45);
      ctx.globalAlpha *= .28; ctx.beginPath(); ctx.arc(px, py, pr * 2.1, 0, 7); ctx.fill(); // 光晕（不用 shadowBlur，保渲染速度）
      ctx.globalAlpha /= .28; ctx.beginPath(); ctx.arc(px, py, pr, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  function flowArrows(o = {}) {
    const t = o.t ?? 0, col = o.color || C.honey, len = o.len ?? 190;
    ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 5;
    ctx.shadowColor = hexA(col.startsWith('#') ? col : '#FFC21A', .55); ctx.shadowBlur = 14 * V.glowAlpha;
    for (const [ax, ay] of o.at || []) {
      const dx = 40 * Math.sin(t * 2 + ay * .01) * (o.sway ?? 1);
      const x0 = normX(ax) + dx, y0 = normY(ay);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + len, y0); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x0 + len, y0); ctx.lineTo(x0 + len - 32, y0 - 15); ctx.lineTo(x0 + len - 32, y0 + 15);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // fieldLines：偶极磁力线（辉光双描边），p 为生长进度 0–1
  function fieldLines(cx, cy, R, o = {}) {
    const p = o.p ?? 1; if (p <= 0) return;
    const col = o.color || V.fieldLineColor, loops = o.loops ?? 5;
    ctx.save(); ctx.globalAlpha = p; ctx.lineCap = 'round';
    for (const [lw, alpha] of [[9, .16], [V.fieldLineWidth, 1]]) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = lw > 4 ? hexA('#78C8FF', .16 * (V.glowAlpha || .35)) : col;
      ctx.globalAlpha = p * alpha;
      for (let k = 1; k <= loops; k++) for (const dir of [-1, 1]) {
        const ext = R * (0.55 + k * 0.52), top = R * (1.02 + k * 0.30);
        ctx.beginPath(); ctx.moveTo(cx, cy - R * 0.98);
        ctx.bezierCurveTo(cx + dir * ext * 0.55, cy - top, cx + dir * ext, cy - R * 0.55, cx + dir * ext, cy);
        ctx.bezierCurveTo(cx + dir * ext, cy + R * 0.55, cx + dir * ext * 0.55, cy + top, cx, cy + R * 0.98);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  // discImage：天体圆盘（素材图裁圆 + 大气辉光环 + 明暗界）；无图时程序化球面
  function discImage(o = {}) {
    const cx = normX(o.x ?? .5), cy = normY(o.y ?? .44), R = o.r ?? 190;
    const rim = o.rim || '#7CC4FF';
    glowDisc(cx, cy, R * 1.32, rim.startsWith('#') ? rim : '#7CC4FF', (o.glow ?? V.discGlow) * (o.alpha ?? 1)); // ledger discGlow=0
    ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
    const im = o.asset ? getImg(o.asset, o.dims) : null;
    if (im && !im.ph) {
      const s = Math.max((R * 2.32) / im.width, (R * 2.32) / im.height) * (o.imgScale ?? 1);
      ctx.filter = o.filter || 'contrast(1.03) saturate(1.08) brightness(1.10)'; // 圆盘不吃全片深蓝调色，保天体本色明亮
      ctx.drawImage(im, cx - im.width * s / 2 + (o.imgDx ?? 0), cy - im.height * s / 2 + (o.imgDy ?? 0),
        im.width * s, im.height * s);
      ctx.filter = 'none';
    } else {
      const g = ctx.createRadialGradient(cx - R * .38, cy - R * .42, R * .1, cx, cy, R * 1.15);
      g.addColorStop(0, o.light || '#9FD8FF'); g.addColorStop(.45, o.mid || '#2A6FA8');
      g.addColorStop(1, o.dark || '#0A2440');
      ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      // 程序化云带/地表纹理（确定性弧带）
      ctx.globalAlpha = .16; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = R * .07;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.ellipse(cx + (hash01(i * 7 + 3) - .5) * R * .5, cy - R * .62 + i * R * .25,
          R * (.55 + hash01(i * 7 + 4) * .4), R * .13, -.18, 0, 7);
        ctx.stroke();
      }
      ctx.globalAlpha = o.alpha ?? 1;
    }
    // 明暗界（terminator）：右下压暗，球体景深
    const tg = ctx.createRadialGradient(cx - R * .55, cy - R * .55, R * .2, cx, cy, R * 1.35);
    const term = o.terminator ?? V.discTerminator;
    tg.addColorStop(0, 'rgba(0,0,0,0)'); tg.addColorStop(.72, `rgba(2,6,16,${term * .18})`);
    tg.addColorStop(1, `rgba(2,6,16,${term})`);
    ctx.fillStyle = tg; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
    ctx.strokeStyle = hexA(rim.startsWith('#') ? rim : '#7CC4FF', .55); ctx.lineWidth = 3;
    ctx.shadowColor = hexA(rim.startsWith('#') ? rim : '#7CC4FF', .45); ctx.shadowBlur = 10 * V.glowAlpha;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    ctx.restore();
    if (o.label) {
      const lx = o.labelX != null ? normX(o.labelX) : cx - 40;
      const ly = o.labelY != null ? normY(o.labelY) : cy + R + 58;
      ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
      text(o.label, lx, ly, `900 40px ${F.zh9}`, C.ink);
      ctx.restore();
      pushText(`disc:${o.label}`, o.label, lx, ly - 42, lx + tw(o.label, `900 40px ${F.zh9}`), ly + 8);
    }
    return { cx, cy, R };
  }
  function diagramLabel(s, x, y, o = {}) {
    if (!s) return;
    const size = o.size ?? 40;
    ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
    text(s, normX(x), normY(y), `900 ${size}px ${F.zh9}`, o.color || C.ink, o.align || 'left');
    ctx.restore();
    pushText(`label:${s}`, s, normX(x), normY(y) - size, normX(x) + tw(s, `900 ${size}px ${F.zh9}`), normY(y) + 8);
  }
  // 选题专属示意 kind（excitedAtoms/solarWind/magnetosphere/reconnection/burst/
  // spiralDescent/auroralOval/altitudeRuler）已移出共享库，见各工程 custom.js。

  // annotate：定格标注（圈选 + 引线 + 标签 chip），月球/鸟类标注镜共用
  function annotate(o = {}) {
    const t = o.t ?? 0, t0 = o.t0 ?? 0;
    const cx = normX(o.x ?? .5), cy = normY(o.y ?? .42);
    const rx = o.rx ?? o.r ?? 170, ry = o.ry ?? rx * .78;
    const col = o.color || C.honey;
    const k = eo(seg(t, t0, t0 + .45));
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha = k;
    ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.shadowColor = hexA(col.startsWith('#') ? col : '#FFC21A', .65); ctx.shadowBlur = 18 * V.glowAlpha;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, o.tilt ?? -.06, -.4, -.4 + 6.283 * k); ctx.stroke();
    ctx.restore();
    if (o.label) {
      const lx = o.labelX != null ? normX(o.labelX) : Math.min(cx + rx + 54, W - 420);
      const ly = o.labelY != null ? normY(o.labelY) : cy - ry * .4;
      const kl = eo(seg(t, t0 + .3, t0 + .55));
      ctx.save(); ctx.globalAlpha = kl;
      ctx.strokeStyle = col; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx + rx * .82, cy - ry * .45); ctx.lineTo(lx - 10, ly + 6); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx + rx * .82, cy - ry * .45, 6, 0, 7); ctx.fill();
      chipLabel(o.label, lx, ly + 14, { size: o.labelSize ?? 40, bar: col });
      if (o.en) text(o.en, lx + 20, ly + 62, `500 24px ${F.n5}`, C.dim);
      ctx.restore();
      pushText(`annotate:${o.label}`, o.label, lx, ly - 30, lx + 400, ly + 40);
    }
  }

  // ---------- 分屏 / 网格 / 定格 ----------
  function panelImage(panel, shot, t, box, extraFilter = '') {
    const fake = { ...shot, asset: panel.asset, params: panel };
    if (panel.frames) footage(fake, t, box);
    else if (panel.asset) {
      const im = getImg(panel.asset, panel.dims);
      coverPhoto(im, box, panel.zoom ?? 1.02, panel.focus?.[0] ?? .5, panel.focus?.[1] ?? .5,
        (panel.filter || GRADE) + extraFilter);
    } else if (V.glowAlpha > 0) { const g2 = ctx.createLinearGradient(box[0], box[1], box[0], box[1] + box[3]); g2.addColorStop(0, '#12203E'); g2.addColorStop(1, '#070D1E'); ctx.fillStyle = g2; ctx.fillRect(...box); }
    else { ctx.fillStyle = C.bg; ctx.fillRect(...box); }
  }
  function split(shot, t) {
    const p = shot.params || {}, panels = p.panels || [];
    if (V.glowAlpha > 0) backdrop(t, { seed: 53, stars: 70, ...(p.bg || {}) });
    else { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); }
    const n = Math.max(2, panels.length);
    const ko = eo(seg(t, shot.a - .14, shot.a + .2));
    const pw = W / n;
    panels.forEach((panel, i) => {
      const cx = pw * i + pw / 2, w = pw * ko;
      const box = [cx - w / 2, 0, w, H];
      panelImage(panel, shot, t, box, panel.bad ? ' grayscale(.92) brightness(.5) contrast(1.15)' : '');
      if (panel.bad) { ctx.fillStyle = 'rgba(255,74,61,.12)'; ctx.fillRect(...box); }
    });
    veil();
    ctx.save(); ctx.shadowColor = 'rgba(255,194,26,.65)'; ctx.shadowBlur = 16 * V.glowAlpha;
    ctx.fillStyle = C.honey;
    for (let i = 1; i < n; i++) ctx.fillRect(pw * i - 2, 0, 4, H * eo(seg(t, shot.a - .1, shot.a + .15)));
    ctx.restore();
    panels.forEach((panel, i) => {
      const x = pw * i + 120, col = panel.bad ? C.loss : C.honey;
      const t0 = shot.a + .2 + i * .15, k = eo(seg(t, t0, t0 + .2));
      if (k <= 0 || !panel.label) return;
      ctx.save(); ctx.globalAlpha = k;
      const wl = tw(panel.label, `900 54px ${F.zh9}`) + 36;
      ctx.fillStyle = col; ctx.fillRect(x, 170, wl, 76);
      text(panel.label, x + 18, 229, `900 54px ${F.zh9}`, C.bg);
      if (panel.en) text(panel.en, x + wl + 18, 222, `800 30px ${F.n8}`, col);
      if (panel.value != null) {
        const kr = eo(seg(t, shot.a + .35, shot.a + 1.9));
        const wn = num(fmtVal((panel.value || 0) * kr, panel.decimals ?? 0), x, 372, 100,
          kr >= 1 ? col : C.ink);
        if (panel.unit) text(panel.unit, x + wn + 14, 366, `900 50px ${F.zh9}`, C.ink);
        pushText(`split:${i}`, `${panel.label}${fmtVal(panel.value || 0, panel.decimals ?? 0)}${panel.unit || ''}`,
          x, 160, x + 680, 400);
      }
      ctx.restore();
    });
    if (p.note) {
      const kc = eo(seg(t, shot.a + .6, shot.a + .8));
      if (kc > 0) {
        ctx.save(); ctx.globalAlpha = kc;
        const w = tw(p.note, `900 26px ${F.zh9}`) + 36;
        ctx.fillStyle = C.bg; ctx.fillRect(W / 2 - w / 2, 60, w, 48);
        text(p.note, W / 2, 94, `900 26px ${F.zh9}`, C.ink, 'center');
        ctx.restore();
        pushText('split-note', p.note, W / 2 - w / 2, 60, W / 2 + w / 2, 108);
      }
    }
    if (p.stamp) {
      const ts = shot.a + (p.stamp.at ?? 1.95), k = seg(t, ts, ts + .15);
      if (k > 0) {
        ctx.save(); ctx.translate(p.stamp.x ?? (pw + 122), p.stamp.y ?? 410);
        const sc = lerp(1.3, 1, back(k)); ctx.scale(sc, sc); ctx.globalAlpha = clamp(k * 3);
        const lab = p.stamp.zh || '', val = fmtVal(p.stamp.value || 0, p.stamp.decimals ?? 0);
        const w = tw(lab, `900 34px ${F.zh9}`) + numWidth(val, 40) + 90;
        ctx.fillStyle = C.chip; ctx.fillRect(0, 0, w, 64);
        ctx.strokeStyle = C.chipLine; ctx.lineWidth = 1.5; ctx.strokeRect(.75, .75, w - 1.5, 62.5);
        text(lab, 20, 46, `900 34px ${F.zh9}`, C.honey);
        num(val, 20 + tw(lab, `900 34px ${F.zh9}`) + 14, 47, 40, C.ink);
        if (p.stamp.unit) text(p.stamp.unit, w - 52, 46, `900 30px ${F.zh9}`, C.ink);
        ctx.restore();
        pushText('split-stamp', lab + val, p.stamp.x ?? (pw + 122), p.stamp.y ?? 410,
          (p.stamp.x ?? (pw + 122)) + w, (p.stamp.y ?? 410) + 64);
      }
    }
    if (showSource(shot, p)) sourceTag(t, shot.a + .3, shot.source || p.source);
  }
  function grid(shot, t) {
    const p = shot.params || {}, panels = p.panels || [];
    if (V.glowAlpha > 0) backdrop(t, { seed: 59, stars: 70, ...(p.bg || {}) });
    else { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); }
    const n = Math.max(1, panels.length), gap = 12;
    const pw = (W - gap * (n - 1)) / n;
    panels.forEach((panel, i) => {
      const x = i * (pw + gap);
      const t0 = shot.a - .14 + i * .1, k = eo(seg(t, t0, t0 + .28));
      const hitAt = shot.a + (panel.hitAt ?? (0.3 + i * 1.0));
      const on = t >= hitAt;
      ctx.save(); ctx.globalAlpha = clamp(k * 1.5); ctx.translate(0, (1 - k) * 260);
      panelImage(panel, shot, t, [x, 0, pw, H], on ? '' : ' brightness(.6) saturate(.6)');
      if (on) {
        const kf = 1 - seg(t, hitAt, hitAt + .3);
        ctx.save(); ctx.shadowColor = 'rgba(255,194,26,.7)'; ctx.shadowBlur = (22 * kf + 8) * V.glowAlpha;
        ctx.strokeStyle = `rgba(255,194,26,${.5 + .5 * kf})`; ctx.lineWidth = 8;
        ctx.strokeRect(x + 4, 4, pw - 8, H - 8); ctx.restore();
      }
      ctx.restore();
    });
    veil();
    panels.forEach((panel, i) => {
      const x = i * (pw + gap);
      const t0 = shot.a - .14 + i * .1, k = eo(seg(t, t0, t0 + .28));
      const hitAt = shot.a + (panel.hitAt ?? (0.3 + i * 1.0));
      const on = t >= hitAt;
      if (!panel.label) return;
      ctx.save(); ctx.globalAlpha = clamp(k * 1.5); ctx.translate(0, (1 - k) * 260);
      const lx = x + 40, ly = 720;
      const wl = tw(panel.label, `900 56px ${F.zh9}`) + 40;
      ctx.fillStyle = on ? C.honey : C.chip;
      ctx.fillRect(lx, ly - 58, wl, 78);
      text(panel.label, lx + 20, ly + 2, `900 56px ${F.zh9}`, on ? C.bg : C.ink);
      num(String(i + 1), lx, ly - 76, 30, C.honey);
      if (panel.en) {
        const we = tw(panel.en, `500 26px ${F.n5}`) + 24;
        ctx.fillStyle = C.chip; ctx.fillRect(lx, ly + 28, we, 40);
        text(panel.en, lx + 12, ly + 57, `500 26px ${F.n5}`, C.ink);
      }
      ctx.restore();
      if (k >= 1) pushText(`grid:${i}`, panel.label, lx, ly - 80, lx + 300, ly + 70);
    });
  }
  function freeze(shot, t) {
    const p = shot.params || {};
    const tf = shot.a + (p.freezeAt ?? .5);
    const fake = { ...shot, params: p };
    const im = p.frames
      ? frameAt(shot.asset ?? p.asset, p.frames, Math.min(t, tf) - shot.a, p.pattern, p.dims)
      : getImg(shot.asset ?? p.asset, p.dims);
    const kp = eo(seg(t, tf, tf + .25));
    const z = t < tf ? 1 : lerp(1, p.zoomTo ?? 1.12, kp) + (p.drift ?? .04) * seg(t, tf + .25, shot.b);
    const sat = t < tf ? 1 : lerp(1, p.saturate ?? .45, kp);
    const fx = (p.focus?.[0] ?? W / 2) / W, fy = (p.focus?.[1] ?? H / 2) / H;
    coverPhoto(im, [0, 0, W, H], z, fx, fy,
      p.filter || `${GRADE} saturate(${sat})`, p.grade || {}); // 定格饱和降至 45%
    veil();
    if (t >= tf) {
      const kb = eo(seg(t, tf + .1, tf + .3));
      const cx = p.focus?.[0] ?? W / 2, cy = p.focus?.[1] ?? H / 2;
      const bw = lerp((p.box?.[0] ?? 300) * 1.4, p.box?.[0] ?? 300, kb);
      const bh = lerp((p.box?.[1] ?? 230) * 1.43, p.box?.[1] ?? 230, kb);
      const L = p.bracketLen ?? 64;
      ctx.save(); ctx.globalAlpha = kb; ctx.strokeStyle = C.honey; ctx.lineWidth = 6;
      ctx.shadowColor = 'rgba(255,194,26,.65)'; ctx.shadowBlur = 16 * V.glowAlpha; ctx.lineCap = 'round';
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = cx + sx * bw / 2, y = cy + sy * bh / 2;
        ctx.beginPath();
        ctx.moveTo(x, y + (sy < 0 ? L : -L)); ctx.lineTo(x, y); ctx.lineTo(x - sx * L, y);
        ctx.stroke();
      }
      ctx.restore();
      if (p.timecodeChip !== false) { // 定格时间码 chip 默认开，显式 false 才关
      ctx.save(); ctx.globalAlpha = kb;
      ctx.fillStyle = 'rgba(14,14,12,.7)'; ctx.fillRect(W - 300, 100, 220, 44); // 右上、署名下方
      ctx.fillStyle = C.loss; ctx.fillRect(W - 284, 112, 8, 20); ctx.fillRect(W - 270, 112, 8, 20);
      const tc = p.timecode || `00:${String(Math.floor(tf)).padStart(2, '0')}:00`;
      num(tc, W - 96, 132, 26, C.ink, 'right');
      ctx.restore();
      pushText('freeze-tc', tc, W - 300, 100, W - 80, 144);
      }
    }
    flash(t, tf, .14);
    void fake;
  }

  // ---------- 地图（真实底图/几何，fail-closed） ----------
  const toPx = (v, total) => (Math.abs(v) <= 1.5 ? v * total : v);
  // 五阶单色 sequential（五阶同系）：一色相五阶 + 未单列暗灰。
  const MAP_STEPS = {
    red: ['#4A3530', '#6E4136', '#A9503D', '#E0573F', '#FF4A3D'],
    honey: ['#4A3D20', '#6E5A26', '#A98A2E', '#E0B03A', '#FFC21A'],
  };
  const MAP_UNLISTED = '#2A2925';
  function mapStepColor(value, scale = {}) {
    if (value == null || !Number.isFinite(Number(value))) return MAP_UNLISTED;
    const steps = MAP_STEPS[scale.hue] || MAP_STEPS.red;
    const min = scale.min ?? 0, max = scale.max ?? 20;
    const idx = Math.max(0, Math.min(4, Math.floor((Number(value) - min) / Math.max(EPS, max - min) * 5)));
    return steps[idx];
  }
  // 平滑路线采样（Catmull-Rom），返回等弧长近似点列（叠加路线层用）
  function smoothRoute(route, samplesPerSeg = 24) {
    if (route.length < 3) return route;
    const pts = [route[0], ...route, route[route.length - 1]];
    const out = [];
    for (let i = 1; i < pts.length - 2; i++) {
      const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]];
      for (let j = 0; j < samplesPerSeg; j++) {
        const u = j / samplesPerSeg, u2 = u * u, u3 = u2 * u;
        out.push([0, 1].map(ax => .5 * ((2 * p1[ax]) + (-p0[ax] + p2[ax]) * u
          + (2 * p0[ax] - 5 * p1[ax] + 4 * p2[ax] - p3[ax]) * u2
          + (-p0[ax] + 3 * p1[ax] - 3 * p2[ax] + p3[ax]) * u3)));
      }
    }
    out.push(route[route.length - 1]);
    return out;
  }
  // mapRoute：必须有 Natural Earth 来源的真实底图 asset 或区域几何 regions，
  // 且声明投影 params.projection（'Albers'）；缺任一直接抛错，不画假陆地。
  // regions:[{name,points:[[x,y]..],value,subject}] 五阶单色填充、无数据未单列、
  // 主体黄描边；route/points 为路线叠加；maskAsset+maskRegion 为 mask 转场。
  function mapRoute(shot, t) {
    const p = shot.params || {};
    const asset = shot.asset ?? p.asset;
    const regions = Array.isArray(p.regions) ? p.regions : [];
    if (!asset && regions.length === 0) {
      throw new Error(`mapRoute ${shot.id ?? ''}: 缺真实地图——须提供 Natural Earth 底图资产 asset `
        + '或区域几何 regions，不绘制程序化假陆地');
    }
    if ((p.projection ?? 'Albers') !== 'Albers') {
      throw new Error(`mapRoute ${shot.id ?? ''}: 投影须为 Albers（收到 ${p.projection}）；`
        + '底图/几何须按 Albers 预投影（Natural Earth 源）');
    }
    if (asset && !p.mapSource && regions.length === 0) {
      throw new Error(`mapRoute ${shot.id ?? ''}: 底图须声明 params.mapSource（如 "Natural Earth"），不接受来历不明底图`);
    }
    ledger(t, shot.a, { bg: p.bg });
    const subject = regions.find(r => r.subject || (p.subject && r.name === p.subject));
    const regionPath = (region, scale = 1, cx = 0, cy = 0) => {
      const pts = (region.points || []).map(([x, y]) => [toPx(x, W), toPx(y, H)]);
      ctx.beginPath();
      pts.forEach(([x, y], idx) => {
        const px = cx + (x - cx) * scale, py = cy + (y - cy) * scale;
        idx ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      });
      ctx.closePath();
      return pts;
    };
    const centroid = region => {
      const pts = (region.points || []).map(([x, y]) => [toPx(x, W), toPx(y, H)]);
      if (!pts.length) return [W / 2, H / 2];
      return [pts.reduce((a, q) => a + q[0], 0) / pts.length,
        pts.reduce((a, q) => a + q[1], 0) / pts.length];
    };
    // 推近主体（zoomTo 或主体质心），地图 push-in
    const kz = p.zoomTo ? eio(seg(t, shot.a + (p.zoomTo.at ?? (shot.b - shot.a) * .55),
      shot.a + (p.zoomTo.at ?? (shot.b - shot.a) * .55) + (p.zoomTo.dur ?? 1.3))) : 0;
    const [scx, scy] = subject ? centroid(subject)
      : [toPx(p.zoomTo?.x ?? .5, W), toPx(p.zoomTo?.y ?? .45, H)];
    ctx.save();
    if (kz > 0) {
      const z = lerp(1, p.zoomTo.z ?? 2.1, kz);
      ctx.translate(lerp(0, W * .5 - scx, kz), lerp(0, H * .45 - scy, kz));
      ctx.translate(scx, scy); ctx.scale(z, z); ctx.translate(-scx, -scy);
    }
    if (asset) {
      const im = getImg(asset, p.dims);
      const u = eio(seg(t, shot.a, shot.b));
      const z = lerp(p.zoom?.[0] ?? 1, p.zoom?.[1] ?? 1.028, u);
      coverPhoto(im, [0, 0, W, H], z, p.focus?.[0] ?? .5, p.focus?.[1] ?? .5,
        p.filter || GRADE, p.grade || {});
    }
    // 区域五阶单色填充（西→东错峰入场），未单列暗灰；边界墨线（borders:false 关）
    regions.forEach((region, idx) => {
      const pts = (region.points || []).map(([x, y]) => [toPx(x, W), toPx(y, H)]);
      if (pts.length < 3) throw new Error(`mapRoute ${shot.id ?? ''}: region ${region.name ?? idx} 几何点不足 3`);
      const k = eo(seg(t, shot.a + .15 + idx * .04, shot.a + .35 + idx * .04));
      regionPath(region);
      ctx.save(); ctx.globalAlpha = .25 + .75 * k;
      ctx.fillStyle = region.fill || mapStepColor(region.value, p.scale);
      ctx.fill(); ctx.restore();
      if (p.borders !== false) {
        ctx.strokeStyle = 'rgba(14,14,12,.9)'; ctx.lineWidth = 1.6; ctx.stroke();
      }
    });
    // 主体黄描边
    if (subject) {
      const kc = eo(seg(t, shot.a + (p.subjectAt ?? .8), shot.a + (p.subjectAt ?? .8) + .2));
      if (kc > 0) {
        regionPath(subject);
        ctx.save(); ctx.globalAlpha = kc;
        ctx.strokeStyle = C.honey; ctx.lineWidth = 5; ctx.stroke(); ctx.restore();
      }
    }
    ctx.restore();
    // 路线叠加层（真实底图之上）
    const routeRaw = (p.route || []).map(([x, y]) => [toPx(x, W), toPx(y, H)]);
    const route = smoothRoute(routeRaw);
    const routeCol = p.routeColor || V.routeColor;
    const drawDur = p.drawDur ?? Math.max(.6, (shot.b - shot.a) * .55);
    const kd = eio(seg(t, shot.a + .25, shot.a + .25 + drawDur));
    if (route.length >= 2 && kd > 0) {
      const lens = [0];
      for (let i = 1; i < route.length; i++) {
        lens.push(lens[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
      }
      const total = lens[lens.length - 1] || 1, target = total * kd;
      const trace = () => {
        ctx.beginPath(); ctx.moveTo(route[0][0], route[0][1]);
        let head = route[0];
        for (let i = 1; i < route.length; i++) {
          if (lens[i] <= target) { ctx.lineTo(route[i][0], route[i][1]); head = route[i]; }
          else {
            const f = (target - lens[i - 1]) / Math.max(EPS, lens[i] - lens[i - 1]);
            head = [lerp(route[i - 1][0], route[i][0], f), lerp(route[i - 1][1], route[i][1], f)];
            ctx.lineTo(head[0], head[1]);
            break;
          }
        }
        return head;
      };
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (V.routeGlowWidth > 0) {
        ctx.strokeStyle = hexA(routeCol, .26); ctx.lineWidth = V.routeGlowWidth;
        trace(); ctx.stroke();
      }
      ctx.strokeStyle = routeCol; ctx.lineWidth = V.routeWidth;
      ctx.shadowColor = hexA(routeCol, .7); ctx.shadowBlur = 16 * V.glowAlpha;
      const head = trace(); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(head[0], head[1], 7, 0, 7); ctx.fill();
      ctx.restore();
    }
    // 节点 + 标签（引线，钳制入画、纵向错开）
    const placed = [];
    (p.points || []).forEach((pt, i) => {
      const at = shot.a + (pt.at ?? (.4 + i * .5));
      const k = seg(t, at, at + .16);
      if (k <= 0) return;
      const x = toPx(pt.x, W), y = toPx(pt.y, H);
      const col = pt.color || routeCol;
      ctx.save();
      ctx.translate(x, y); const sc = lerp(1.5, 1, back(k, 1.6)); ctx.scale(sc, sc);
      ctx.globalAlpha = clamp(k * 3);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill();
      ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill();
      ctx.restore();
      if (pt.label) {
        const kl = eo(seg(t, at + .08, at + .3));
        const wl = tw(pt.label, `900 40px ${F.zh9}`) + 52;
        const side = pt.side || (x > W * .70 ? 'left' : 'right');
        let lx = pt.dx != null ? x + pt.dx : (side === 'left' ? x - wl - 34 : x + 34);
        let ly = pt.dy != null ? y + pt.dy : y - 58;
        lx = clamp(lx, 96, W - wl - 72);
        ly = clamp(ly, 150, H - 300);
        for (const q of placed) {
          if (Math.abs(lx - q.x) < Math.max(wl, q.w) && Math.abs(ly - q.y) < 92) ly = q.y + 96;
        }
        ly = clamp(ly, 150, H - 300);
        placed.push({ x: lx, y: ly, w: wl });
        ctx.save(); ctx.globalAlpha = kl;
        ctx.strokeStyle = col; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.lineTo(side === 'left' ? lx + wl : lx, ly + 30); ctx.stroke();
        ctx.fillStyle = C.chip; ctx.fillRect(lx, ly, wl, pt.en ? 92 : 60);
        ctx.fillStyle = col; ctx.fillRect(lx, ly, 7, pt.en ? 92 : 60);
        text(pt.label, lx + 22, ly + 43, `900 40px ${F.zh9}`, C.ink);
        if (pt.en) text(pt.en, lx + 22, ly + 78, `500 24px ${F.n5}`, C.dim);
        ctx.restore();
        pushText(`map:${i}`, pt.label, lx, ly, lx + wl, ly + (pt.en ? 92 : 60));
      }
    });
    // 主体引线标签
    if (subject && (p.subjectLabel || subject.label)) {
      const kc = eo(seg(t, shot.a + (p.subjectAt ?? .8) + .1, shot.a + (p.subjectAt ?? .8) + .35));
      if (kc > 0) {
        const lx = clamp(scx + 150, 120, W - 460), ly = clamp(scy - 170, 170, H - 320);
        ctx.save(); ctx.globalAlpha = kc;
        ctx.strokeStyle = C.honey; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(scx + 20, scy - 20);
        ctx.lineTo(lx - 20, ly + 20); ctx.lineTo(lx + 330, ly + 20); ctx.stroke();
        text(p.subjectLabel || subject.label, lx, ly - 6, `900 52px ${F.zh9}`, C.ink);
        if (p.subjectNote) text(p.subjectNote, lx, ly + 60, `900 30px ${F.zh9}`, C.dim);
        ctx.restore();
        pushText('map-subject', p.subjectLabel || subject.label, lx, ly - 60, lx + 400, ly + 70);
      }
    }
    // mask 转场：照片自主体区域轮廓长出（转场固定集 mask，末 0.6s）
    if (p.maskAsset && subject) {
      const km = ei(seg(t, shot.b - .6, shot.b));
      if (km > 0) {
        const im = getImg(p.maskAsset, p.maskDims);
        ctx.save();
        regionPath(subject, lerp(1, 14, km), scx, scy);
        ctx.clip();
        coverPhoto(im, [0, 0, W, H], 1, .5, .5, p.filter || GRADE, p.grade || {});
        ctx.restore();
      }
    }
    veil('c');
    if (p.titleZh) {
      text(p.titleZh, 120, 236, `900 64px ${F.zh9}`, C.ink);
      pushText('map-title', p.titleZh, 110, 168, 120 + tw(p.titleZh, `900 64px ${F.zh9}`), 246);
    }
    if (p.titleEn) text(p.titleEn, 122, 286, `500 24px ${F.n5}`, C.grey);
    // 图例：五阶 + 未单列（有区域数据时必出；params.legend 可改标签）
    if (regions.length && p.legend !== false) {
      const steps = MAP_STEPS[p.scale?.hue] || MAP_STEPS.red;
      const labels = p.legend?.labels
        || ['0–5%', '5–10%', '10–15%', '15–20%', '20%+'];
      const ly0 = p.legend?.y ?? 360;
      labels.forEach((lab, idx) => {
        ctx.fillStyle = steps[idx]; ctx.fillRect(122, ly0 + idx * 50, 40, 34);
        text(lab, 178, ly0 + idx * 50 + 27, `500 24px ${F.n5}`, C.dim);
      });
      const uy = ly0 + labels.length * 50;
      ctx.fillStyle = MAP_UNLISTED; ctx.fillRect(122, uy, 40, 34);
      text(p.legend?.unlistedLabel || '未单列', 178, uy + 27, `500 24px ${F.zh5}`, C.dim);
      pushText('map-legend', labels.join(' ') + ' 未单列', 110, ly0 - 10, 420, uy + 44);
    }
    if (showSource(shot, p)) sourceTag(t, shot.a + .3, shot.source || p.source);
  }

  // ---------- 文件证据（真实页面图 + bbox 高亮，fail-closed） ----------
  // ：PDF 220dpi 白纸页置于暗桌面（±1–2° 倾斜、软阴影、暗角），缓慢推近；
  // 高亮矩形来自 pdftotext -bbox 坐标（1pt=3.0556px），multiply 扫过 0.3–0.5s；
  // 读出的数字在页旁重排为大黄块。缺真实页面图或缺 bbox 直接抛错，不造假文件。
  function documentHighlight(shot, t) {
    const p = shot.params || {};
    const asset = shot.asset ?? p.asset;
    if (!asset) {
      throw new Error(`document ${shot.id ?? ''}: 缺真实文件页面图 asset（PDF 220dpi 渲染），不绘制程序化假文件`);
    }
    const marks = Array.isArray(p.marks) ? p.marks : [];
    if (!marks.length) {
      throw new Error(`document ${shot.id ?? ''}: 缺高亮 bbox marks:[{x,y,w,h}]（pdftotext -bbox 坐标），证据须上屏高亮`);
    }
    for (const m of marks) {
      if (![m.x, m.y, m.w, m.h].every(v => typeof v === 'number' && Number.isFinite(v))) {
        throw new Error(`document ${shot.id ?? ''}: mark 缺完整 bbox {x,y,w,h}，收到 ${JSON.stringify(m)}`);
      }
    }
    const im = getImg(asset, p.dims);
    const u = eio(seg(t, shot.a, shot.b));
    if (V.glowAlpha > 0) { backdrop(t, { seed: 43, stars: 46, glow: 'honey', ...(p.bg || {}) }); }
    else { ctx.fillStyle = V.desk; ctx.fillRect(0, 0, W, H); } // 暗桌面
    const z = lerp(p.zoom?.[0] ?? .96, p.zoom?.[1] ?? 1.05, u);
    const fx = p.focus?.[0] ?? .5, fy = p.focus?.[1] ?? .5;
    const aspect = im.width / im.height;
    const ph = H * .90 * z, pw = ph * aspect;
    const cx = W * (p.cx ?? .405), cy = H * .47;
    const x0 = -fx * pw, y0 = -fy * ph;
    const tilt = Math.max(-.035, Math.min(.035, p.tilt ?? -.012)); // ±1–2°
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(tilt);
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x0, y0, pw, ph);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.filter = 'contrast(1.06) sepia(0.06)';
    di(im, x0, y0, pw, ph);
    ctx.filter = 'none';
    // 荧光高亮：multiply 平色扫过（rgba(255,200,30,.88)），文字仍可读
    for (const m of marks) {
      const at = shot.a + (m.at ?? .3);
      const dur = Math.max(.3, Math.min(.5, m.dur ?? .4));
      const k = eo(seg(t, at, at + dur));
      if (k <= 0) continue;
      const mx = x0 + toPx(m.x, pw), mw = toPx(m.w, pw);
      const mh = toPx(m.h, ph), my = y0 + toPx(m.y, ph);
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(255,200,30,${V.highlightAlpha})`;
      ctx.fillRect(mx - 8, my - 5, (mw + 16) * k, mh + 10);
      ctx.restore();
    }
    ctx.restore();
    warm(0, 0, W, H, V.warmDocument); // 文件 4% 暖
    const vg = ctx.createRadialGradient(cx, cy, 300, cx, cy, 1200);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    veil('c');
    if (showSource(shot, p)) sourceTag(t, shot.a + .15, shot.source || p.source);
    if (p.flash !== false) flash(t, shot.a, .1);
  }

  // ---------- 片头 / 片尾 / 封面 ----------
  function titleCard(shot, t) {
    const p = shot.params || {};
    const titleZh = p.titleZh || meta.titleZh || '';
    const titleEn = p.titleEn || meta.titleEn || '';
    const PW = 864;
    const kin = eo(seg(t, shot.a - .06, shot.a + .14));
    const off = eio(seg(t, shot.b - .32, shot.b));
    if (V.glowAlpha > 0) backdrop(t, { seed: 61, ...(p.bg || {}) });
    else { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); }
    ctx.save(); ctx.translate(-off * W, 0);
    if (p.bgAsset || shot.asset) {
      const fake = { ...shot, asset: p.bgAsset ?? shot.asset, params: p };
      if (p.bgFrames || p.frames) footage(fake, t, [PW, 0, W - PW, H]);
      else panelImage({ asset: fake.asset, dims: p.dims }, shot, t, [PW, 0, W - PW, H]);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, PW * kin, H); ctx.clip();
    if (V.glowAlpha > 0) {
      const yg = ctx.createLinearGradient(0, 0, PW * .4, H);
      yg.addColorStop(0, '#FFCE3D'); yg.addColorStop(.55, C.honey); yg.addColorStop(1, '#E8A90C');
      ctx.fillStyle = yg;
    } else ctx.fillStyle = C.honey; // 黄色账本页（平色）
    ctx.fillRect(0, 0, PW, H);
    grainOverlay(V.grainAlpha, 61);
    ctx.strokeStyle = 'rgba(14,14,12,.13)'; ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const y = 120 + i * 54;
      const kl = eo(seg(t, shot.a + .1 + i * .025, shot.a + .4 + i * .025));
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(PW * kl, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(200,40,30,.5)';
    [78, 86].forEach(x => {
      const kl = eo(seg(t, shot.a + .15, shot.a + .55));
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H * kl); ctx.stroke();
    });
    const kt = seg(t, shot.a + .18, shot.a + .32);
    if (kt > 0 && titleZh) {
      const size = Math.min(176, (PW - 180) / Math.max(1, [...titleZh].length) * 1.02);
      ctx.save(); ctx.translate(124, 560);
      const sc = lerp(1.35, 1, back(kt, 1.5)); ctx.scale(sc, sc); ctx.globalAlpha = clamp(kt * 3);
      text(titleZh, 0, 0, `900 ${Math.round(size)}px ${F.zh9}`, C.bg);
      ctx.restore();
      if (off === 0) pushText('title', titleZh, 120, 400, 840, 600);
    }
    const k2 = eo(seg(t, shot.a + .36, shot.a + .56));
    if (titleEn) {
      ctx.save(); ctx.globalAlpha = k2;
      text(titleEn.toUpperCase(), 128 + (1 - k2) * 30, 646, `800 58px ${F.n8}`, C.bg);
      ctx.restore();
      if (off === 0 && k2 > 0) pushText('title-en', titleEn, 120, 590, 840, 660);
    }
    if (p.dateline) {
      const k3 = eo(seg(t, shot.a + .5, shot.a + .7));
      if (k3 > 0) {
        ctx.save(); ctx.globalAlpha = k3;
        const wl = tw(p.dateline, `800 28px ${F.n8}`);
        ctx.fillStyle = C.bg; ctx.fillRect(128, 700, wl + 70, 52);
        ctx.fillStyle = C.loss; ctx.beginPath(); ctx.arc(152, 726, 8, 0, 7); ctx.fill();
        text(p.dateline, 172, 737, `800 28px ${F.n8}`, C.honey);
        ctx.restore();
        pushText('dateline', p.dateline, 128, 700, 198 + wl, 752);
      }
    }
    ctx.restore(); ctx.restore();
  }
  function endCard(shot, t) {
    const p = shot.params || {};
    const titleZh = p.titleZh || meta.titleZh || '';
    const titleEn = p.titleEn || meta.titleEn || '';
    if (p.bgAsset || shot.asset) {
      const fake = { ...shot, asset: p.bgAsset ?? shot.asset, params: p };
      const kd = eo(seg(t, shot.a, shot.a + .4));
      const filt = `${GRADE} blur(${8 * kd}px) brightness(${1 - .55 * kd})`;
      if (p.bgFrames || p.frames) {
        const im = frameAt(fake.asset, p.bgFrames ?? p.frames, t - shot.a, p.pattern, p.dims);
        coverPhoto(im, [0, 0, W, H], lerp(1, 1.04, seg(t, shot.a, shot.b)), .6, .5, filt);
      } else {
        const im = getImg(fake.asset, p.dims);
        coverPhoto(im, [0, 0, W, H], lerp(1, 1.04, seg(t, shot.a, shot.b)), .6, .5, filt);
      }
    } else if (V.glowAlpha > 0) { backdrop(t, { seed: 67, ...(p.bg || {}) }); }
    else { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); }
    const g = ctx.createLinearGradient(0, 0, W * .7, 0);
    g.addColorStop(0, 'rgba(14,14,12,.85)'); g.addColorStop(1, 'rgba(14,14,12,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const L = 120;
    const k1 = seg(t, shot.a + .15, shot.a + .3);
    if (k1 > 0 && titleZh) {
      ctx.save(); ctx.translate(L, 330);
      const sc = lerp(1.3, 1, back(k1, 1.5)); ctx.scale(sc, sc); ctx.globalAlpha = clamp(k1 * 3);
      text(titleZh, 0, 0, `900 150px ${F.zh9}`, C.ink);
      ctx.restore();
      pushText('end-title', titleZh, L, 200, 900, 350);
    }
    const k2 = eo(seg(t, shot.a + .3, shot.a + .5));
    ctx.save(); ctx.globalAlpha = k2;
    if (titleEn) {
      text(titleEn, L + 4, 418, `800 62px ${F.n8}`, C.honey);
      pushText('end-title-en', titleEn, L, 360, 900, 430);
    }
    ctx.fillStyle = 'rgba(247,245,239,.5)';
    ctx.fillRect(L + 4, 462, 720 * eo(seg(t, shot.a + .4, shot.a + .8)), 2);
    if (p.signoff) {
      text(p.signoff, L + 4, 528, `900 32px ${F.zh9}`, C.ink);
      pushText('end-signoff', p.signoff, L, 490, 900, 540);
    }
    ctx.restore();
    const lines = p.lines || [];
    const k3 = eo(seg(t, shot.a + .6, shot.a + .9));
    ctx.save(); ctx.globalAlpha = k3 * .92;
    lines.forEach((line, i) => {
      text(line, L + 4, 860 + i * 34, `500 20px ${F.n5}`, C.dim);
      if (k3 > 0) pushText(`end-line:${i}`, line, L, 830 + i * 34, L + tw(line, `500 20px ${F.n5}`), 866 + i * 34);
    });
    ctx.restore();
  }
  // cover：首页即封面，产出 meta.cover.at 时刻原帧（含角标/字幕/署名），不叠标题。
  function drawCover(t) {
    const at = typeof t === 'number' ? t : (meta.cover?.at ?? Math.min(1, DUR * .1));
    return draw(at);
  }

  // ---------- 分发 ----------
  const shotAt = t => shots.find(s => t >= s.a && t < s.b) || shots[shots.length - 1];
  const helpers = {
    clamp, lerp, seg, eo, ei, eio, back, text, tw, num, numWidth, fmtVal, veil, flash,
    ledger, coverPhoto, plate, getImg, frameAt, pushText, C, F, W, H,
    imageBackground, overlayPanel, dataBackground, archiveShot,
    mulberry, hash01, hexA, backdrop, vignette, grainOverlay, glowDisc,
    rowBand, scanBand, chipLabel, gradeOverlay, smoothRoute, normX, normY,
    pack, packId: pack.id, captionParams: P, theme,
    tokens: V, accents: V.accents, transitions,
  };
  const effectRenderers = createEffectRenderers({
    ctx, W, H, V, P, C, F, GRADE, meta, text, tw, num, numWidth, ledger,
    imageBackground, overlayPanel, dataBackground,
    backdrop, veil, flash, coverPhoto, panelImage, getImg, frameAt,
    sourceTag, chipLabel, pushText, clamp, lerp, seg, eo, eio, back,
    hexA, fmtVal, hash01, bigNumber, chartTitle, rowBand,
    frameImage, coverRaw, fps: FPS, pack,
  });
  const components = {
    captionCard, bug, sourceTag, credit, veil, ledger, num, bigNumber, hook,
    footage, photo, archiveShot, imageBackground, overlayPanel, dataBackground,
    lineChart, barChart, ledgerCard, dataRows, split, grid, freeze,
    mapRoute, documentHighlight, titleCard, endCard, drawCover, lowerThird,
    backdrop, vignette, grainOverlay, glowDisc, rowBand, scanBand, chipLabel,
    particleField, flowArrows, fieldLines, discImage, diagramLabel, annotate,
    effectProportion: effectRenderers.C02, effectSplitFlap: effectRenderers.C05,
    effectNumberLock: effectRenderers.C08, effectDots: effectRenderers.C09,
    effectDocRows: effectRenderers.D02, effectDocMark: effectRenderers.D04,
    effectClaimCheck: effectRenderers.D07, effectKnown: effectRenderers.D08,
    effectGridStages: effectRenderers.F05, effectStaircase: effectRenderers.F10,
    effectPunchCircle: effectRenderers.G02, effectFreezeMagnify: effectRenderers.G03,
    effectControlStrip: effectRenderers.H04, effectPrintObject: effectRenderers.I09,
    effectTitleToBug: effectRenderers.A02, effectBarRanking: effectRenderers.C04,
    effectRundownOpen: effectRenderers.A05, effectRundownClose: effectRenderers.L02,
    effectThresholdBreak: effectRenderers.C06, effectSpecCard: effectRenderers.C07,
    effectCutCount: effectRenderers.C10, effectQuoteStamp: effectRenderers.D06,
    effectCityDocs: effectRenderers.E05, effectDealFlip: effectRenderers.F04,
    effectPlannedHeard: effectRenderers.H05, effectSilences: effectRenderers.K04,
    effectFoleyCues: effectRenderers.K09, effectBandWipe: effectRenderers.J03,
    effectPencilUnderline: effectRenderers.D03, effectGreasePencil: effectRenderers.G04,
    effectVerticalTitle: effectRenderers.B06, effectLightRiver: effectRenderers.I02,
    effectSatPlate: effectRenderers.E06, effectSatCompare: effectRenderers.E07,
    effectSatTimeSeries: effectRenderers.E08, effectSatDive: effectRenderers.E09,
    effectSatRange: effectRenderers.E10, effectSatClaim: effectRenderers.E11,
  };
  // 内置通用 kind（纯数据驱动）：只留与选题无关者；选题 kind 在工程 custom.js 注册，
  // 未注册的 kind 走下方可见报错面板，不回退到共享库选题实现。
  const BUILTIN_KINDS = {
    particleField: (shot, t) => {
      const p = shot.params || {};
      if (p.bg !== false && !dataBackground(shot, t, [96, 120, 1728, 720])) {
        backdrop(t, { seed: p.seed ?? 23, ...(p.bg || {}) });
      }
      particleField({ t, t0: shot.a, ...p });
      if (p.titleZh) diagramLabel(p.titleZh, 140, 210, { size: 54 });
      diagramLabel(p.leftLabel, 150, 200);
    },
    dataRows, colorCard: dataRows,
  };
  function drawShot(shot, t) {
    if (!shot) { backdrop(t, { seed: 7 }); return; }
    const p = shot.params || {};
    // 转场固定集：声明了集外转场直接抛错，不做溶解/翻页/3D 翻转
    if (p.transition && !transitions.includes(p.transition)) {
      throw new Error(`drawShot ${shot.id ?? ''}: 转场 "${p.transition}" 不在 ${pack.id} 包转场集 ${transitions.join('/')}`);
    }
    // 档案版式带下部叠层条时，lowerThird 上移避开叠层条首项
    const shotLowerThird = () => {
      if (!p.lowerThird) return;
      if (p.layout === 'archive' && p.stripRows?.length)
        lowerThird(t, shot.a + .1, p.lowerThird.zh, p.lowerThird.en, 120, 600);
      else lowerThird(t, shot.a + .1, p.lowerThird.zh, p.lowerThird.en);
    };
    switch (shot.type) {
      case 'footage':
        if (p.layout === 'archive') archiveShot(shot, t);
        else { footage(shot, t); veil(); }
        shotLowerThird();
        break;
      case 'photo':
        if (p.layout === 'archive') archiveShot(shot, t);
        else { photo(shot, t); veil(); }
        shotLowerThird();
        break;
      case 'hook':
        bgAsset(shot, t); veil(); hook(shot, t);
        if (showSource(shot, p)) sourceTag(t, shot.a + .15, shot.source || p.source);
        break;
      case 'ledger': ledgerCard(shot, t); break;
      case 'lineChart': lineChart(shot, t); break;
      case 'barChart': (p.effect === 'C04' ? effectRenderers.C04 : barChart)(shot, t); break;
      case 'split': split(shot, t); break;
      case 'grid': grid(shot, t); break;
      case 'freeze': freeze(shot, t); break;
      case 'mapRoute': mapRoute(shot, t); break;
      case 'document': documentHighlight(shot, t); break;
      case 'title': (p.effect === 'A02' ? effectRenderers.A02 : titleCard)(shot, t); break;
      case 'effect': {
        const fn = effectRenderers[p.effect];
        if (!fn || !EFFECT_SHOT_IDS.includes(p.effect)) {
          throw new Error(`drawShot ${shot.id ?? ''}: params.effect="${p.effect}" 不是 type:effect 可引用效果（可选 ${EFFECT_SHOT_IDS.join('/')}）`);
        }
        fn(shot, t);
        break;
      }
      case 'end': endCard(shot, t); break;
      default: {
        const fn = customShots[shot.type] || customShots[p.kind] || customShots[p.name];
        const builtin = BUILTIN_KINDS[p.kind] || BUILTIN_KINDS[shot.type?.replace(/^custom:/, '')];
        if (typeof fn !== 'function' && builtin) {
          builtin(shot, t); veil('c');
        } else if (typeof fn === 'function') {
          fn({
            ctx, t, shot, lt: t - shot.a,
            u: seg(t, shot.a, shot.b), W, H,
            components, helpers, pushText, film, meta,
          });
        } else {
          // 定制镜头未注册（含已移出的选题 kind）：可见报错面板，绝不静默黑帧
          ledger(t, shot.a); veil('c');
          text(`custom shot 未注册：${shot.type}`, 120, 300, `900 56px ${F.zh9}`, C.loss);
          text('在 opts.customShots 或 custom.js 里 registerShot 注册', 122, 356, `500 28px ${F.zh5}`, C.dim);
          pushText('custom-missing', String(shot.type), 110, 240, 1200, 320);
        }
      }
    }
    if (p.transition === 'flash') flash(t, shot.a, .07); // 1–2 帧白闪
  }
  function draw(t, drawOpts = {}) {
    TX = [];
    lastT = t; hasRendered = true;
    const sx = (canvas.width || W) / W, sy = (canvas.height || H) / H;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (V.glowAlpha > 0) {
      const baseG = ctx.createLinearGradient(0, 0, 0, H);
      baseG.addColorStop(0, V.bgTop); baseG.addColorStop(1, V.bgBottom);
      ctx.fillStyle = baseG;
    } else ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    NEED.clear();
    const shot = shotAt(t);
    drawShot(shot, t);
    // J03 强调色带擦除：入场镜前 wipeDur 内双镜合成——带左露新镜（已画），
    // 带右留旧镜末帧，色带刷过；旧镜文字不登记（只留新镜 readcheck）
    if (shot?.params?.transition === 'bandWipe' && !drawOpts.cover) {
      const wipeDur = shot.params.wipeDur ?? 0.35;
      const lt = t - shot.a;
      const idx = shots.indexOf(shot);
      if (lt >= 0 && lt < wipeDur && idx > 0) {
        const bx = lerp(-160, W + 160, eio(seg(lt, 0, wipeDur)));
        const txLen = TX.length;
        ctx.save(); ctx.beginPath(); ctx.rect(bx, 0, W - bx, H); ctx.clip();
        drawShot(shots[idx - 1], Math.max(shots[idx - 1].a, shots[idx - 1].b - 0.001));
        ctx.restore();
        TX.length = txLen;
        effectRenderers.drawWipeBand(bx, shot.params);
      }
    }
    // 卫星简报转场：scanSwap 软扫描前锋换图（北→南），whipPan 甩镜横移
    if ((shot?.params?.transition === 'scanSwap' || shot?.params?.transition === 'whipPan') && !drawOpts.cover) {
      const dur = shot.params.transitionDur ?? 0.45;
      const lt = t - shot.a;
      const idx = shots.indexOf(shot);
      if (lt >= 0 && lt < dur && idx > 0) {
        const k = eio(seg(lt, 0, dur));
        const txLen = TX.length;
        if (shot.params.transition === 'scanSwap') {
          const y = k * H;
          ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, H - y); ctx.clip();
          drawShot(shots[idx - 1], Math.max(shots[idx - 1].a, shots[idx - 1].b - 0.001));
          ctx.restore();
          const g = ctx.createLinearGradient(0, y - 40, 0, y + 40);
          g.addColorStop(0, 'rgba(242,245,246,0)'); g.addColorStop(.5, 'rgba(242,245,246,.32)'); g.addColorStop(1, 'rgba(242,245,246,0)');
          ctx.fillStyle = g; ctx.fillRect(0, y - 40, W, 80);
        } else {
          ctx.save();
          ctx.translate(-k * W * .55, 0);
          ctx.globalAlpha = 1 - k * .85;
          ctx.filter = `blur(${Math.round(10 * Math.sin(k * Math.PI))}px)`;
          drawShot(shots[idx - 1], Math.max(shots[idx - 1].a, shots[idx - 1].b - 0.001));
          ctx.restore();
        }
        TX.length = txLen;
      }
    }
    if (shot && shot.type !== 'end' && shot.type !== 'title') {
      credit(shot.credit || shot.params?.credit);
    }
    // hook 英文行与字幕互斥（防重叠）：hook 镜（或 params.hookEnExclusive 的
    // custom 钩子镜）内只出 hook 英文行，不叠字幕卡。
    const hookExclusive = shot && shot.params?.en
      && (shot.type === 'hook' || shot.params.hookEnExclusive === true);
    if (!drawOpts.cover && !hookExclusive) {
      for (const cap of captions) captionCard(cap, t);
    }
    if (shot && shot.type !== 'end' && shot.type !== 'title') bug(t);
    // 缺图异步加载，加载完自动重绘当前帧（load 内处理）
    for (const src of NEED) load(src);
    return TX;
  }

  // ---------- 拟音事件表（无 whoosh、无铃音/叮声；数字滚轮=counter） ----------
  function events() {
    const ev = [];
    const add = (t, type, extra = {}) => {
      if (typeof t === 'number' && t >= 0 && t <= DUR + EPS) {
        ev.push({ t: Math.round(t * 1000) / 1000, type, ...extra });
      }
    };
    for (const shot of shots) {
      const p = shot.params || {};
      add(shot.a, 'cut', { shot: shot.id, kind: shot.type });
      if (shot.type === 'effect' || p.effect === 'A02' || p.effect === 'C04' || p.effect === 'J03') {
        for (const e of effectSoundEvents(shot)) add(shot.a + e.at, e.type, { shot: shot.id, d: e.d });
        if (shot.type === 'effect') continue;
      }
      switch (shot.type) {
        case 'hook':
          add(shot.a + (p.delay ?? .06), 'slam', { shot: shot.id });
          add(shot.a + (p.delay ?? .06) + .07, 'counter', { shot: shot.id, d: .47 });
          if (p.subject) add(shot.a + (p.delay ?? .06) + .34, 'slam', { shot: shot.id });
          break;
        case 'ledger': case 'lineChart': case 'barChart': case 'mapRoute':
          add(shot.a, 'card', { shot: shot.id });
          add(shot.a + .25, 'counter', { shot: shot.id, d: Math.min(1.6, (shot.b - shot.a) * .5) });
          break;
        case 'split':
          add(shot.a + .35, 'counter', { shot: shot.id, d: 1.55 });
          if (p.stamp) add(shot.a + (p.stamp.at ?? 1.95), 'stamp', { shot: shot.id });
          break;
        case 'grid':
          (p.panels || []).forEach((panel, i) => {
            add(shot.a + (panel.hitAt ?? (.3 + i * 1.0)), 'pop', { shot: shot.id });
          });
          break;
        case 'freeze':
          add(shot.a + (p.freezeAt ?? .5), 'shutter', { shot: shot.id });
          break;
        case 'document':
          add(shot.a, 'card', { shot: shot.id });
          (p.marks || []).forEach(m => add(shot.a + (m.at ?? .3), 'marker', { shot: shot.id, d: m.dur ?? .4 }));
          if (p.big) add(shot.a + (p.big.at ?? 1.1), 'stamp', { shot: shot.id });
          break;
        case 'title':
          add(shot.a + .18, 'slam', { shot: shot.id, big: 1.5 });
          if (p.dateline) add(shot.a + .5, 'pop', { shot: shot.id });
          break;
        case 'end':
          add(shot.a + .15, 'slam', { shot: shot.id });
          add(shot.a, 'end', { shot: shot.id });
          break;
        default:
          if (Array.isArray(p.events)) {
            // 拟音白名单：whoosh/铃音/叮声等集外类型抛错，不进成片
            const ALLOWED = new Set(pack.sound.engineEvents);
            for (const e of p.events) {
              const type = e.type || 'pop';
              if (!ALLOWED.has(type)) {
                throw new Error(`events ${shot.id ?? ''}: 拟音 "${type}" 不在白名单（禁 whoosh/铃音/叮声）`);
              }
              add(shot.a + (e.at ?? 0), type, { shot: shot.id, d: e.d });
            }
          }
      }
    }
    for (const cap of captions) {
      const chunks = splitChunks(cap.zh).length;
      for (let i = 0; i < chunks; i++) {
        add(cap.t0 + i * P.chunkStagger, 'slam', { caption: cap.id, big: cap.big || 1 });
      }
    }
    return ev.sort((a, b) => a.t - b.t);
  }

  // ---------- ready / preload ----------
  function stillAssets() {
    const srcs = new Set();
    for (const shot of shots) {
      const p = shot.params || {};
      if (['photo', 'document', 'mapRoute', 'effect'].includes(shot.type) && (shot.asset || p.asset)) {
        srcs.add(shot.asset ?? p.asset);
      }
      if ((p.bgAsset) && !(p.bgFrames || p.frames)) srcs.add(p.bgAsset);
      if (shot.type === 'custom' || String(shot.type).startsWith('custom:')) {
        if (p.asset) srcs.add(p.asset);
        if (p.source?.asset) srcs.add(p.source.asset);
        if (p.target?.asset) srcs.add(p.target.asset);
      }
      if (p.maskAsset) srcs.add(p.maskAsset);
      for (const panel of p.panels || []) if (panel.asset && !panel.frames) srcs.add(panel.asset);
      for (const st of p.steps || []) if (st.asset && !st.frames) srcs.add(st.asset);
      if (p.sideAsset) srcs.add(p.sideAsset);
      if (p.before?.asset) srcs.add(p.before.asset);
      if (p.after?.asset) srcs.add(p.after.asset);
      for (const pl of p.plates || []) if (pl.asset) srcs.add(pl.asset);
    }
    return [...srcs];
  }
  const ready = (async () => {
    if (typeof document !== 'undefined' && document.fonts?.load) {
      await Promise.allSettled([
        document.fonts.load(`900 40px ${F.zh9}`),
        document.fonts.load(`500 40px ${F.zh5}`),
        document.fonts.load(`800 40px ${F.n8}`),
        document.fonts.load(`500 40px ${F.n5}`),
      ]);
    }
    await Promise.all(stillAssets().map(load));
    return { loaded: [...LOADED.keys()], failed: [...failedAssets] };
  })();
  async function preload(t) {
    draw(t);
    const need = [...NEED];
    if (need.length) await Promise.all(need.map(load));
    return draw(t);
  }

  return {
    render: t => draw(t),
    texts: t => (typeof t === 'number' ? draw(t) : (hasRendered ? TX : draw(0))),
    events,
    ready,
    preload,
    drawCover,
    components,
    helpers,
    duration: DUR,
    failedAssets,
    tokens: V,
    pack: pack.id,
    theme,
  };
}
