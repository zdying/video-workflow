// 原生画布引擎装载：与浏览器页面（工程 main.js）同一份 lib/caption-news.js、
// 同一份 film.compiled.json、同一份 custom.js，只是 canvas 换成
// @napi-rs/canvas（Skia，与 Chrome 同源）。字体按工程 index.html 的
// @font-face 注册（woff2 可直接注册），保证与浏览器版同字体同字重。
import fs from 'fs'; import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let napi;
try { napi = require('@napi-rs/canvas'); }
catch {
  console.error('@napi-rs/canvas 未安装：先跑 sh scripts/setup.sh deps；'
    + '或设 CN_RENDERER=chrome 用浏览器渲染。');
  process.exit(2);
}
export const { createCanvas, GlobalFonts, loadImage } = napi;

const SKILL = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

// 解析 index.html 的 @font-face：family/weight/style/src，逐个注册。
// 工程缺 index.html 或无 @font-face 直接报错，不静默回退系统字体。
function registerFonts(proj) {
  const htmlPath = path.join(proj, 'index.html');
  if (!fs.existsSync(htmlPath)) throw new Error(`工程缺 index.html（原生渲染靠它的 @font-face 注册字体）: ${proj}`);
  const html = fs.readFileSync(htmlPath, 'utf8');
  const blocks = html.match(/@font-face\s*\{[^}]*\}/g) || [];
  if (!blocks.length) throw new Error('index.html 无 @font-face：原生渲染无法确认字体，不回退系统字体');
  for (const b of blocks) {
    const fam = /font-family\s*:\s*['"]?([^;'"]+)['"]?/.exec(b)?.[1]?.trim();
    const src = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(b)?.[1]?.trim();
    const weight = Number(/font-weight\s*:\s*(\d+)/.exec(b)?.[1] || 400);
    const style = /font-style\s*:\s*(italic|oblique)/.test(b) ? 'italic' : 'normal';
    if (!fam || !src) throw new Error(`@font-face 解析失败: ${b.slice(0, 120)}`);
    const file = path.join(proj, src);
    if (!fs.existsSync(file)) throw new Error(`字体文件缺失: ${file}`);
    const key = GlobalFonts.registerFromPath(file, fam, { weight, style });
    if (!key) throw new Error(`字体注册失败: ${file} (${fam} ${weight} ${style})`);
  }
}

// 与 video.mjs 相同的 fail-closed 校验钩子：字幕新闻工程直调渲染也须过
// validateFilm 且字幕已编译，不绕过 cn.py validate 的底线。
export async function validateHook(proj, filmFile) {
  const filmPath = path.join(proj, filmFile);
  const libPath = path.join(SKILL, 'lib/timeline.mjs');
  if (!fs.existsSync(filmPath)) throw new Error(`${filmFile} 不存在：先跑 cn.py validate 编译字幕，不回退读 film.json`);
  if (!fs.existsSync(libPath)) return;
  const { validateFilm } = await import(libPath);
  const film = JSON.parse(fs.readFileSync(filmPath, 'utf8'));
  const r = validateFilm(film);
  const uncompiled = (film.captions || []).filter(c => c.textOnly !== true
    && !(typeof c.t0 === 'number' && typeof c.t1 === 'number'));
  if (!r.ok || uncompiled.length) {
    for (const e of r.errors) console.error('  error: ' + e);
    for (const c of uncompiled) console.error(`  error: 字幕 ${c.id ?? ''} 未编译（无 t0/t1），clause-only 渲染会丢字幕`);
    throw new Error(`${filmFile} 未过字幕新闻校验，不渲染（先跑 tools/cn.py validate 编译+审计）`);
  }
}

// 装载引擎。frameCacheCap：顺序渲染传小值（默认 8），静态图不淘汰。
export async function loadEngine(proj, filmFile, { width = 1920, height = 1080, frameCacheCap = 8 } = {}) {
  registerFonts(proj);
  const film = JSON.parse(fs.readFileSync(path.join(proj, filmFile), 'utf8'));
  const lib = await import(path.join(SKILL, 'lib/caption-news.js'));
  const customShots = {};
  const registerShot = (type, fn) => { customShots[type] = fn; };
  const customPath = path.join(proj, 'custom.js');
  if (fs.existsSync(customPath)) {
    const custom = await import(customPath);
    if (typeof custom.register === 'function') custom.register(registerShot);
    if (typeof custom.default === 'function') custom.default(registerShot);
  }
  const imageLoader = src => loadImage(/^https?:\/\//.test(src) || path.isAbsolute(src)
    ? src : path.join(proj, src));
  const canvas = createCanvas(width, height);
  const engine = lib.createEngine(canvas, film, {
    customShots, registerShot, imageLoader, autoRedraw: false, frameCacheCap,
  });
  await engine.ready;
  if (engine.failedAssets.length) {
    throw new Error(`素材加载失败 ${engine.failedAssets.length} 件，不出占位画面: `
      + engine.failedAssets.slice(0, 10).join(', '));
  }
  return { canvas, engine, film };
}

export function checkFailed(engine) {
  if (engine.failedAssets.length) {
    throw new Error(`素材加载失败 ${engine.failedAssets.length} 件，不出占位画面: `
      + engine.failedAssets.slice(0, 10).join(', '));
  }
}

// 与 video.mjs 相同的参数形态：--fps/--workers/--q/--out/--size
export function parseRenderArgs(args) {
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const size = opt('--size', '1920x1080');
  const [w, h] = size.split('x').map(Number);
  if (!(w > 0 && h > 0)) { console.error(`bad --size "${size}"`); process.exit(2); }
  return { opt, w, h, q: new URLSearchParams(opt('--q', '')) };
}
