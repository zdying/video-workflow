// Render video: node core/render/video.mjs <demo> [--fps 24] [--workers 1] [--q 'k=v'] [--out <demo>/out/video.mp4] [--size 1920x1080]
// default 1 worker: on shared/small machines 2+ browsers starve frame loads (ERR_INSUFFICIENT_RESOURCES, silently missing footage); raise --workers only on machines measured stable
// each worker has its own browser; frames are taken straight from the canvas (toDataURL, same JPEG encoder/quality as a screenshot but no compositor round-trip, and taken after render(t) completes so a frame can't be captured before it's drawn); pages without a full-viewport #out canvas fall back to page.screenshot. Frames pipe to ffmpeg; segments join losslessly at the end
// with the environment variable RENDER_SLOTS (an integer) set, the machine runs at most that many full-film renders at once (slot.mjs); unset means no limit. Segment files go in a hidden directory next to --out, unique to each render, deleted when the render finishes (or fails, or is interrupted).
// The same demo can render several versions in parallel, but each version needs its own --out: two renders writing the same --out fail with an error instead of silently overwriting each other.
// <out>.lock holds the owner's pid; if the owner is gone, or the lock file hasn't been refreshed for over 12 hours (the pid was reused by another process), it counts as stale and a new render takes over.
import fs from 'fs'; import path from 'path'; import { spawn, execFileSync } from 'child_process';
import { openDemo, closeServer, requireDemo, takeSize, GL_LOST_HELP, glLost } from './page.mjs';
const args = process.argv.slice(2), { w: W, h: H } = takeSize(args), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = args[0]; requireDemo(dir);
const FPS = +opt('--fps', 24), WK = +opt('--workers', 1), Q = opt('--q', '');
if (!(FPS > 0) || !Number.isInteger(WK) || WK < 1) { console.error('bad --fps / --workers: fps must be > 0, workers an integer ≥ 1'); process.exit(2); }
// —— caption-news fail-closed 钩子：工程含 film.json（或 ?film= 指定）且技能 lib 在位时，
// 直接调渲染层也必须先过 lib/timeline.mjs validateFilm，且字幕须已编译（带 t0/t1+clause，
// clause-only 会被引擎静默丢弃）。无 film.json 的通用 demo 不受影响。
// 完整审计（words/覆盖率/配音新鲜度）仍在 tools/cn.py validate；此处堵直调绕过。
let captionNews = false;
{
  const filmParam = new URLSearchParams(Q).get('film');
  const filmPath = path.join(dir, filmParam || 'film.json');
  const libPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../lib/timeline.mjs');
  if (fs.existsSync(filmPath) && fs.existsSync(libPath)) {
    captionNews = true;
    try {
      const { validateFilm } = await import(libPath);
      const film = JSON.parse(fs.readFileSync(filmPath, 'utf8'));
      const r = validateFilm(film);
      const uncompiled = (film.captions || []).filter(c => c.textOnly !== true
        && !(typeof c.t0 === 'number' && typeof c.t1 === 'number'));
      if (!r.ok || uncompiled.length) {
        console.error(`video.mjs: ${path.basename(filmPath)} 未过字幕新闻校验，不渲染（先跑 tools/cn.py validate 编译+审计）:`);
        for (const e of r.errors) console.error('  error: ' + e);
        for (const c of uncompiled) console.error(`  error: 字幕 ${c.id ?? ''} 未编译（无 t0/t1），clause-only 直调渲染会丢字幕`);
        process.exit(1);
      }
    } catch (e) {
      console.error('video.mjs: film 校验钩子失败，不渲染: ' + String(e.message || e));
      process.exit(1);
    }
  }
}
const out = path.resolve(opt('--out', path.join(dir, 'out', 'video.mp4')));
const outDir = path.dirname(out), base = path.basename(out, path.extname(out));
fs.mkdirSync(outDir, { recursive: true });

// —— only one render may write a given --out: <out>.lock holds the pid ——
const alive = pid => {
  if (!Number.isInteger(pid) || pid <= 0) return false;   // an empty pid file reads as 0, and kill(0) would hit the whole process group (same guard as slot.mjs)
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};
const lock = out + '.lock', LOCK_MAX_AGE = 12 * 3600 * 1000;
try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); } catch {
  const other = Number(fs.readFileSync(lock, 'utf8')), age = Date.now() - fs.statSync(lock).mtimeMs;
  if (Number.isInteger(other) && other > 0 && alive(other) && age < LOCK_MAX_AGE) {
    console.error(`another render (pid ${other}) is already writing ${out}. Give this one its own --out.\n` +
      `If no render is running (a crashed one can leave its lock behind), delete ${lock} and run this again.`); process.exit(2);
  }
  fs.writeFileSync(lock, String(process.pid));   // the previous render crashed (or its pid is now used by another process, or the lock is too old): take over
}
setInterval(() => { try { const n = new Date(); fs.utimesSync(lock, n, n); } catch {} }, 10 * 60 * 1000).unref();   // long renders refresh it periodically so they aren't taken for stale
// clear out segment directories left by crashes (whose pid is gone)
for (const n of fs.readdirSync(outDir)) if (n.startsWith(`.${base}_segs-`)) {
  try { const p = Number(fs.readFileSync(path.join(outDir, n, 'pid'), 'utf8')); if (!alive(p)) fs.rmSync(path.join(outDir, n), { recursive: true, force: true }); } catch {}
}
let segDir = null, cleaned = false; const procs = new Set();   // running ffmpeg processes: stop them before cleaning the directory, so they don't error on a deleted directory
const cleanup = () => {
  if (cleaned) return; cleaned = true; for (const p of procs) p.kill('SIGKILL');
  // on Windows a killed ffmpeg lets go of its segment a moment later (EBUSY): retry, and remove the lock in any case
  try { if (segDir) fs.rmSync(segDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  catch (e) { console.error(`could not remove ${segDir} (${e.code}); the next render into this folder clears it`); }
  try { fs.unlinkSync(lock); } catch {}
};
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(128 + (sig === 'SIGINT' ? 2 : 15)); });
const fail = msg => { console.error(msg); cleanup(); process.exit(1); };

const release = process.env.RENDER_SLOTS ? await (await import('./slot.mjs')).acquire() : () => {};   // with RENDER_SLOT_HELD=1 (an outer process already holds a slot), pass straight through
segDir = fs.mkdtempSync(path.join(outDir, `.${base}_segs-`)); fs.writeFileSync(path.join(segDir, 'pid'), String(process.pid));
const probe = await openDemo(dir, { w: W, h: H, q: Q }); const DUR = await probe.page.evaluate(() => window.DUR);   // probe page is reused as worker 0 (no extra cold start)
if (!(DUR > 0)) fail(`window.DUR must be a positive number of seconds (got ${DUR})`);
const TOTAL = Math.round(DUR * FPS), per = Math.ceil(TOTAL / WK), t0 = Date.now();
let abort = null;   // a worker found the WebGL context lost: every worker stops feeding and lets its ffmpeg finish (on Windows a killed
                    // ffmpeg keeps its segment busy for a while), then the render fails with nothing left behind
try { await Promise.all([...Array(WK)].map(async (_, w) => {
  const a = w * per, b = Math.min(TOTAL, a + per); if (a >= b) return;
  const { browser, page } = w === 0 ? probe : await openDemo(dir, { w: W, h: H, q: Q });
  if (captionNews) {
    // 低清必须真按目标尺寸绘制：旧工程 main.js 可能把 canvas 写死 1920×1080，
    // 只靠 viewport 缩小会先画满 1080p 再截图压缩。共享库 draw() 每帧按
    // canvas 实际尺寸缩放 1920×1080 坐标，故渲染前把 #out 对齐 viewport。
    await page.evaluate(() => {
      const c = document.getElementById('out');
      if (c && (c.width !== innerWidth || c.height !== innerHeight)) {
        c.width = innerWidth; c.height = innerHeight;
      }
    });
  }
  // cwd set to the segment directory with relative filenames: that way ffmpeg won't read characters such as # ? in the path as protocol syntax
  // 分段 CRF14 中间缓存保画质，成片大小由终混 CRF18 定
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', `seg_${w}.mp4`], { cwd: segDir, stdio: ['pipe', 'inherit', 'inherit'] });
  procs.add(ff); ff.on('close', () => procs.delete(ff));
  let dead = null;   // ffmpeg exited early (missing encoder, disk full…): its own error is already on stderr; here we just note it and stop feeding frames
  let done; const closed = new Promise(r => { done = r; }); ff.on('close', code => done(code));
  ff.on('error', e => { dead = e.code === 'ENOENT' ? 'ffmpeg is not installed (or not on PATH)' : e.message; done(-1); });
  ff.stdin.on('error', () => { dead ??= 'ffmpeg closed its input early'; });
  for (let f = a; f < b && !dead && !abort; f++) {
    const b64 = await page.evaluate(async t => {
      await window.render(t);
      const c = document.getElementById('out');
      if (!c || c.width !== innerWidth || c.height !== innerHeight) return null;   // DOM overlays / WebGL / odd sizes: screenshot below
      return c.toDataURL('image/jpeg', 0.95).slice(23);
    }, f / FPS);
    const buf = b64 ? Buffer.from(b64, 'base64') : await page.screenshot({ type: 'jpeg', quality: 95 });
    if (dead) break;
    if (!ff.stdin.write(buf)) await Promise.race([new Promise(r => ff.stdin.once('drain', r)), closed]);
    if ((f - a) % 60 === 0) console.log(`w${w} ${f - a}/${b - a}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    if ((f - a) % 60 === 59 || f === b - 1) { const lost = await glLost(page);   // see WATCH_GL_LOST in browser.mjs
      if (lost) { abort ??= `the WebGL context (${lost}) was lost during frames ${a}–${f} of worker ${w}: ${GL_LOST_HELP}`; break; } }
  }
  ff.stdin.end(); const code = await closed; await browser.close();
  if (abort) return;
  if (dead || code !== 0) fail(`ffmpeg failed for worker ${w}: ${dead || 'exit code ' + code} (ffmpeg's own message, if any, is above)`);
})); } catch (e) { fail(`render stopped: ${String(e.message || e).split('\n')[0]}`); }   // e.g. the page's render(t) threw
if (abort) fail(abort);
const list = path.join(segDir, 'segs.txt');
fs.writeFileSync(list, [...Array(WK)].map((_, w) => `file 'seg_${w}.mp4'`).filter((_, w) => w * per < TOTAL).join('\n'));
try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'segs.txt', '-c', 'copy', 'merged.mp4'], { cwd: segDir, stdio: ['ignore', 'inherit', 'inherit'] }); }
catch { fail('ffmpeg could not join the segments (its message is above)'); }
fs.renameSync(path.join(segDir, 'merged.mp4'), out);   // any characters in the final filename are fine: it doesn't go through ffmpeg
cleanup(); release();
console.log('done', out, TOTAL, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's');
closeServer();
