// 字幕新闻工程入口：加载编译产物 film.compiled.json + 技能共享库 lib/caption-news.js，
// 暴露页面契约 window.DUR / window.render(t) / window.READY / window.EV / window.TEXTS()
// 与原版 lemo-opuscar core/render 工具契约一致（video.mjs / still.mjs / readcheck.mjs / events.mjs）。
//
// 编译接口约定（与 cn.py 的约定，改一处须同步另一处）：
//   输入 film.json：字幕只写 clause 锚点 {line,startWord,endWord}，无手写 t0/t1。
//   cn.py validate（或其编译步骤）读 film.json + 词级时码，写出同目录
//   film.compiled.json：与 film.json 同 schema，captions 每条已编译出 t0/t1
//   （clause 保留备查），其余字段原样透传。
//   本入口默认只读 film.compiled.json；不存在直接报错并提示先跑 cn.py validate，
//   不回退读 film.json（clause-only 字幕无 t0/t1，渲染必然丢字幕，fail-closed）。
//   调试/分镜预览可用 ?film=<文件名> 显式指定（如 ?film=film.json），正式渲染不得用。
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
const FILM_FILE = Q.get('film') || 'film.compiled.json';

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

async function loadFilm() {
  const r = await fetch(FILM_FILE);
  if (!r.ok) {
    throw new Error(
      `${FILM_FILE} ${r.status}：编译产物不存在。先跑 cn.py validate 编译字幕`
      + '（film.json clause 锚点 + 词级时码 → film.compiled.json），再渲染；'
      + '不回退读 film.json。调试预览可显式 ?film=film.json。');
  }
  const film = await r.json();
  for (const cap of film.captions || []) {
    if (typeof cap.t0 !== 'number' || typeof cap.t1 !== 'number') {
      throw new Error(`字幕 ${cap.id ?? '(无 id)'} 缺 t0/t1：${FILM_FILE} 不是编译产物，`
        + '先跑 cn.py validate 生成 film.compiled.json');
    }
  }
  return film;
}

// 定制镜头注册表：custom.js 通过 registerShot(type, fn) 注册，
// fn 收到 {ctx,t,shot,lt,u,W,H,components,helpers,pushText,film,meta}
const customShots = {};
function registerShot(type, fn) { customShots[type] = fn; }
window.registerShot = registerShot;

(async () => {
  const [lib, film] = await Promise.all([loadLib(), loadFilm()]);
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
  window.LOOK = engine.look;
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
