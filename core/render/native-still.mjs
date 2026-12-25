// 原生画布渲染静帧（分镜/封面）：与 still.mjs（Chrome）同一参数契约。
//   node core/render/native-still.mjs <project> <t> [<t> ...]
//        [--q 'film=film.compiled.json'] [--prefix shot_] [--out dir] [--size 1920x1080]
import fs from 'fs'; import path from 'path';
import { loadEngine, validateHook, checkFailed, parseRenderArgs } from './native-engine.mjs';

const args = [...process.argv.slice(2)];
const take = k => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const out = take('--out'), prefix = take('--prefix') || 't_';
const qStr = take('--q') || '', sizeStr = take('--size') || '1920x1080';
const { w: W, h: H, q } = parseRenderArgs(['--q', qStr, '--size', sizeStr]);
const [dir, ...times] = args;
if (!dir || !times.length || times.some(t => !Number.isFinite(parseFloat(t)))) {
  console.error('usage: node core/render/native-still.mjs <project> <t> [<t> ...] [--q k=v] [--prefix t_] [--out dir] [--size WxH]');
  process.exit(2);
}
const filmFile = q.get('film') || 'film.compiled.json';
await validateHook(dir, filmFile);
const outDir = out || path.join(dir, 'stills');
fs.mkdirSync(outDir, { recursive: true });
const { canvas, engine } = await loadEngine(dir, filmFile,
  { width: W, height: H, frameCacheCap: 16 });
for (const ts of times) {
  await engine.preload(parseFloat(ts));
  checkFailed(engine);
  fs.writeFileSync(path.join(outDir, `${prefix}${ts}.jpg`), canvas.encodeSync('jpeg', 92));
}
console.log('done', times.length, 'stills ->', outDir);
