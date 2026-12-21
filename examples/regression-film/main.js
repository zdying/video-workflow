// 字幕新闻工程入口：加载 film.json + 技能共享库 lib/caption-news.js，暴露页面契约
//   window.DUR / window.render(t) / window.READY / window.EV / window.TEXTS()
// 与原版 lemo-opuscar core/render 工具契约一致（video.mjs / still.mjs / readcheck.mjs / events.mjs）。
//
// 共享库路径方案（工程被复制到技能外也能跑）：
//   渲染工具以技能目录为静态服务器根；工程在技能外时挂载到 /@film/，
//   因此库的绝对路径恒为 /lib/caption-news.js。候选顺序：
//   1. ?lib=<url> 查询参数（调试/特殊部署时显式指定）
//   2. /lib/caption-news.js        （技能外工程，经 /@film/ 挂载时）
//   3. ../../lib/caption-news.js   （工程在技能内 template/ 或 examples/<name>/ 时）
//   4. ./lib/caption-news.js       （工程自带 lib 副本时）
// build.sh / tools/cn.py 用环境变量 CN_SKILL 定位技能目录，与此处对应。
//
// 分段渲染契约：?t0=<秒>&t1=<秒> 时 DUR=t1-t0，render(t) 画 film 的 t0+t 秒。
// cn.py 按镜头分段渲染并缓存，靠的就是这个契约；不带参数时整片。

const Q = new URLSearchParams(location.search);
const T0 = parseFloat(Q.get('t0') || '0') || 0;
const T1 = Q.get('t1') ? parseFloat(Q.get('t1')) : null;

const LIB_CANDIDATES = [
  Q.get('lib'),
  '/lib/caption-news.js',
  '../../lib/caption-news.js',
  './lib/caption-news.js',
].filter(Boolean);

async function loadLib() {
  const errs = [];
  for (const url of LIB_CANDIDATES) {
    try { return await import(url); }
    catch (e) { errs.push(`${url}: ${e.message}`); }
  }
  throw new Error('共享库 lib/caption-news.js 加载失败（技能目录是否完整？CN_SKILL 是否指向技能根？）\n' + errs.join('\n'));
}

// 定制镜头注册表：custom.js 通过 registerShot(type, fn) 注册，fn(ctx, shot, t, helpers)
const customShots = {};
function registerShot(type, fn) { customShots[type] = fn; }
window.registerShot = registerShot;

(async () => {
  const [lib, film] = await Promise.all([
    loadLib(),
    fetch('film.json').then(r => { if (!r.ok) throw new Error(`film.json ${r.status}`); return r.json(); }),
  ]);
  try {
    const custom = await import('./custom.js');
    if (typeof custom.register === 'function') custom.register(registerShot);
    if (typeof custom.default === 'function') custom.default(registerShot);
  } catch (e) {
    // custom.js 可选；但若文件存在且报错，不能静默吞掉
    if (!/Failed to fetch|404|dynamically imported/.test(String(e.message))) throw e;
  }
  const canvas = document.getElementById('out');
  canvas.width = film.meta?.width || 1920;
  canvas.height = film.meta?.height || 1080;
  const engine = lib.createEngine(canvas, film, { customShots, registerShot, baseURL: location.href });
  const dur = film.meta?.dur || Math.max(...film.shots.map(s => s.b));
  window.DUR = T1 != null ? T1 - T0 : dur;
  window.render = async t => { if (engine.preload) await engine.preload(T0 + t); engine.render(T0 + t); };
  window.TEXTS = () => (typeof engine.texts === 'function' ? engine.texts() : []);
  window.EV = typeof engine.events === 'function' ? engine.events() : [];
  // 字体就绪后再画第一帧，避免子集字体未到时用回退字体定格
  await Promise.race([engine.ready || document.fonts.ready, new Promise(r => setTimeout(r, 8000))]);
  await window.render(0);
  window.READY = true;
})().catch(e => {
  console.error(e);
  document.title = 'ERROR: ' + e.message;
  throw e;
});
