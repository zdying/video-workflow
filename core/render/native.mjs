// 原生画布渲染视频（默认渲染器）：
//   node core/render/native.mjs <project> [--fps 30] [--workers 1]
//        [--q 't0=0&t1=4&film=film.compiled.json'] [--out <file.mp4>] [--size 1920x1080]
// 与 video.mjs（Chrome）同一参数契约、同一编码规格（JPEG q95 逐帧直出 →
// ffmpeg libx264 veryfast CRF14 yuv420p；分段是中间缓存不交付，保画质，
// 成片大小由终混 CRF18 定）。--workers>1 时按帧均分给子进程
// 并行渲染再无损拼接；cn.py 分段渲染时改为段间并行、每段 workers=1。
// 帧图缓存上限默认 8（CN_FRAME_CACHE 可调）：顺序渲染用完即弃，不留 120 张。
import fs from 'fs'; import path from 'path';
import { spawn, execFileSync } from 'child_process';
import { loadEngine, validateHook, checkFailed, parseRenderArgs } from './native-engine.mjs';

const args = process.argv.slice(2);
const { opt, w: W, h: H, q } = parseRenderArgs(args);
const dir = args[0];
if (!dir || !fs.existsSync(dir)) { console.error('usage: node core/render/native.mjs <project> [--fps 30] [--workers 1] [--q k=v] [--out file.mp4] [--size WxH]'); process.exit(2); }
const FPS = +opt('--fps', 30), WK = +opt('--workers', 1);
if (!(FPS > 0) || !Number.isInteger(WK) || WK < 1) { console.error('bad --fps / --workers'); process.exit(2); }
const T0 = parseFloat(q.get('t0') || '0') || 0;
const filmFile = q.get('film') || 'film.compiled.json';
const out = path.resolve(opt('--out', path.join(dir, 'out', 'video.mp4')));
fs.mkdirSync(path.dirname(out), { recursive: true });

await validateHook(dir, filmFile);
const film = JSON.parse(fs.readFileSync(path.join(dir, filmFile), 'utf8'));
const dur = film.meta?.dur || Math.max(...film.shots.map(s => s.b));
const T1 = q.get('t1') ? parseFloat(q.get('t1')) : dur;
const TOTAL = Math.round((T1 - T0) * FPS);
if (!(TOTAL > 0)) { console.error(`渲染区间为空: t0=${T0} t1=${T1}`); process.exit(2); }

// 子进程分片：--chunk <起始帧> <结束帧>（相对区间），只渲自己那份
const chunkIdx = args.indexOf('--chunk');
const [f0, f1] = chunkIdx >= 0
  ? [Number(args[chunkIdx + 1]), Number(args[chunkIdx + 2])]
  : [0, TOTAL];

if (WK > 1 && chunkIdx < 0 && TOTAL >= WK * FPS) {
  const segDir = fs.mkdtempSync(path.join(path.dirname(out), '.native-segs-'));
  try {
    const per = Math.ceil(TOTAL / WK);
    const jobs = [];
    for (let i = 0; i < WK; i++) {
      const a = i * per, b = Math.min(TOTAL, a + per);
      if (a >= b) break;
      const seg = path.join(segDir, `seg_${i}.mp4`);
      jobs.push(new Promise((resolve, reject) => {
        const child = spawn(process.execPath,
          [new URL(import.meta.url).pathname, dir, '--fps', String(FPS), '--workers', '1',
           '--q', opt('--q', ''), '--out', seg, '--size', `${W}x${H}`,
           '--chunk', String(a), String(b)],
          { stdio: ['ignore', 'inherit', 'inherit'] });
        child.on('error', reject);
        child.on('close', code => code === 0 ? resolve(seg)
          : reject(new Error(`原生渲染子进程 ${i} 失败（exit ${code}）`)));
      }));
    }
    const segs = await Promise.all(jobs);
    const list = path.join(segDir, 'segs.txt');
    fs.writeFileSync(list, segs.map(s => `file '${s}'`).join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0',
      '-i', list, '-c', 'copy', path.join(segDir, 'merged.mp4')], { stdio: 'inherit' });
    fs.renameSync(path.join(segDir, 'merged.mp4'), out);
    console.log('done', out, TOTAL, 'frames', WK, 'workers');
  } finally {
    fs.rmSync(segDir, { recursive: true, force: true });
  }
  process.exit(0);
}

const cacheCap = Number(process.env.CN_FRAME_CACHE) > 0
  ? Number(process.env.CN_FRAME_CACHE) : 8;
const { canvas, engine } = await loadEngine(dir, filmFile,
  { width: W, height: H, frameCacheCap: cacheCap });

// cwd 设为输出目录、用相对文件名：路径含 # ? 等字符不被 ffmpeg 当协议语法
const outDir = path.dirname(out), partName = path.basename(out) + '.part.mp4';
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe',
  '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', partName],
  { cwd: outDir, stdio: ['pipe', 'inherit', 'inherit'] });
let dead = null;
const closed = new Promise(r => ff.on('close', r));
ff.on('error', e => { dead = e.code === 'ENOENT' ? 'ffmpeg is not installed (or not on PATH)' : e.message; });
ff.stdin.on('error', () => { dead ??= 'ffmpeg closed its input early'; });

const t0 = Date.now();
for (let f = f0; f < f1; f++) {
  if (dead) break;
  await engine.preload(T0 + f / FPS);
  const jpg = canvas.encodeSync('jpeg', 95);
  if (!ff.stdin.write(jpg)) await Promise.race(
    [new Promise(r => ff.stdin.once('drain', r)), closed]);
  if ((f - f0) % 300 === 0) console.log(
    `frame ${f - f0 + 1}/${f1 - f0} ${((Date.now() - t0) / 1000).toFixed(0)}s rss ${(process.memoryUsage().rss / 1048576).toFixed(0)}MB`);
}
ff.stdin.end();
const code = await closed;
if (dead || code !== 0) {
  fs.rmSync(path.join(outDir, partName), { force: true });
  console.error(`ffmpeg failed: ${dead || 'exit code ' + code}`);
  process.exit(1);
}
checkFailed(engine);
fs.renameSync(path.join(outDir, partName), out);
console.log('done', out, f1 - f0, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's',
  'rss', (process.memoryUsage().rss / 1048576).toFixed(0) + 'MB');
