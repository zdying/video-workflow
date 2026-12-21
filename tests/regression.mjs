// tests/regression.mjs — 旧片/演示片字幕回归核算（离线，只读，不改旧片）
// 用法：node tests/regression.mjs [--json] [--out <path.md>]
// 抽取三支旧片与原版演示的代表性字幕（语块/关键词/英文行/时序），
// 用共享库 CAPTION_PARAMS（lib 未就绪时用定版常量并警告）核算布局宽度与时序，
// 输出对照表。宽度为确定性估算模型（无 canvas 时的离线近似），
// 真实像素宽度以浏览器 measureText 与抽帧目检为准（见 regression.md）。
// 退出码：参数与定版漂移 -> 1；旧片已知差异（短停留等）只标记 ⚠，不判失败。
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const here = path.dirname(fileURLToPath(import.meta.url));
const HOME = os.homedir();

// 代应定版参数（与 timeline.test.mjs 的锁定值一致）。
const LOCKED = {
  chunkStagger: 0.22, chunkIn: 0.38, scaleFrom: 1.12, highlightWipe: 0.30,
  enFade: 0.40, leadIn: 0.2, holdAfter: 0.4, zhSize: 88, enSize: 33,
  x: 120, zhY: 948, enY: 1014, honey: '#FFC21A', ivory: '#F7F5EF', ink: '#0E0E0C',
};
// 布局常量（源自旧片 caption 实现：极光 full/index.html）：
const CHUNK_GAP = 18;   // 语块间距
const KW_GAP = 24;      // 黄块与前后文间距（实测宽度 + 留间距）
const MAX_W = 1680;     // 字幕可用宽度（x=120 起，右留 120）
const MIN_DWELL = 1.8;  // 字幕最短停留（新规；旧片短句为已知差异）

let params = { ...LOCKED };
let paramSource = '定版常量（lib/timeline.mjs 未就绪）';
const libPath = path.join(here, '..', 'lib', 'timeline.mjs');
let drift = [];
if (existsSync(libPath)) {
  const lib = await import(libPath);
  params = { ...LOCKED, ...lib.CAPTION_PARAMS };
  paramSource = 'lib/timeline.mjs CAPTION_PARAMS';
  drift = Object.entries(LOCKED)
    .filter(([k, v]) => lib.CAPTION_PARAMS?.[k] !== v)
    .map(([k, v]) => `${k}: 定版 ${v}，库内 ${lib.CAPTION_PARAMS?.[k]}`);
}

// —— 代表性样本（嵌入兜底；源文件可读时以源文件为准）——
// 归一化：{source,id,t0,t1,chunks[],keyword,en,speechStart?,speechEnd?}
const EMBEDDED = [
  // 月球 ~/workspace/moon-far-side-v2/full/timeline.json
  { source: '月球', id: 'cap1', t0: 0, t1: 3.92, chunks: ['几千年来，人类看见的', '始终是月球的同一面'], keyword: '同一面', en: 'For thousands of years, humans saw only the same face of the Moon.', speechStart: 0, speechEnd: 3.52 },
  { source: '月球', id: 'cap5', t0: 18.48, t1: 23.54, chunks: ['1959年10月7日', '月球3号绕到月球背后'], keyword: '月球3号', en: 'On October 7, 1959, the Soviet Luna 3 swung behind the Moon and, in forty minutes,', speechStart: 18.68, speechEnd: 23.76 },
  { source: '月球', id: 'cap6', t0: 23.56, t1: 29.36, chunks: ['四十分钟里拍下29张照片', '覆盖了背面的70%'], keyword: '70%', en: 'took 29 photographs covering 70 percent of the far side.', speechStart: 23.76, speechEnd: 28.96 },
  // 极光 ~/workspace/aurora-formation/full/index.html CAPS
  { source: '极光', id: 'cap1', t0: 4.9, t1: 6.4, chunks: ['它出发时', '不是光'], keyword: '不是光', en: 'Not as light,' },
  { source: '极光', id: 'cap11', t0: 31.0, t1: 36.0, chunks: ['太阳风磁场与地球磁场', '相连'], keyword: '相连', en: "When the wind's field links with Earth's own, in magnetic reconnection," },
  { source: '极光', id: 'cap19', t0: 62.5, t1: 65.6, chunks: ['100–200 公里', '高空'], keyword: '100–200 公里', en: 'About one hundred to two hundred kilometers overhead,' },
  { source: '极光', id: 'cap34', t0: 111.3, t1: 114.7, chunks: ['是地球大气', '自己在发光'], keyword: '自己在发光', en: "It is Earth's own air, glowing from within," },
  // 鸟 ~/workspace/bird-navigation/produce/captions_full.json
  { source: '鸟', id: 'n1', t0: 0.1, t1: 4.74, chunks: ['被追踪的北极燕鸥，平均一年飞', '70,900 公里'], keyword: '70,900 公里', en: 'Tracked Arctic terns fly about 70,900 kilometers a year on average.', speechStart: 0.3, speechEnd: 4.4 },
  { source: '鸟', id: 'n3', t0: 8.56, t1: 9.76, chunks: ['一只年幼的', '斑尾塍鹬'], keyword: '斑尾塍鹬', en: 'A young bar-tailed godwit', speechStart: 8.76, speechEnd: 9.96 },
  { source: '鸟', id: 'n6', t0: 17.0, t1: 17.8, chunks: ['没有地图'], keyword: '地图', en: 'No map.', speechStart: 17.2, speechEnd: 17.4 },
  { source: '鸟', id: 'n9', t0: 21.87, t1: 23.63, chunks: ['答案不是一个', '罗盘'], keyword: '罗盘', en: 'The answer is not one compass,', speechStart: 22.07, speechEnd: 23.23 },
  // 演示 ~/lemo-opuscar/styles/caption-news/demo/timeline.json caps
  { source: '演示', id: 'cap1', t0: 7.6, t1: 10.5, chunks: ['接近', '年初总数的', '一半'], keyword: '一半', en: 'Nearly half of what they started with.' },
  { source: '演示', id: 'cap3', t0: 13, t1: 16, chunks: ['没有。', '1 月 1 日的总数', '涨了 6%'], keyword: '涨了 6%', en: 'No. By January, colonies were up 6%.' },
  { source: '演示', id: 'cap5', t0: 19, t1: 23.5, chunks: ['因为养蜂人', '一直在补：', '145 万箱'], keyword: '145 万箱', en: 'Because beekeepers kept rebuilding: almost 1.5 million new colonies.' },
  { source: '演示', id: 'cap12(big)', t0: 50.4, t1: 52.2, chunks: ['蜜蜂', '没有消失'], keyword: '没有消失', en: "The bees aren't vanishing." },
];

function fromSources() {
  const out = [];
  const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
  try { // 月球
    const d = readJson(path.join(HOME, 'workspace/moon-far-side-v2/full/timeline.json'));
    for (const i of [0, 4, 5]) {
      const c = d.captions[i];
      out.push({ source: '月球', id: `cap${i + 1}`, t0: c.t0, t1: c.t1, chunks: c.chunks, keyword: c.keyword, en: c.en, speechStart: c.voice_t0, speechEnd: c.voice_t1 });
    }
  } catch { /* 用嵌入样本 */ }
  try { // 极光：CAPS 数组字面量逐行解析（只读，不执行）
    const html = readFileSync(path.join(HOME, 'workspace/aurora-formation/full/index.html'), 'utf8');
    const block = html.match(/const CAPS=\[([\s\S]*?)\];/)?.[1] ?? '';
    const rows = [...block.matchAll(/\[([\d.]+),([\d.]+),\[([^\]]*)\],'([^']*)',(?:"([^"]*)"|'((?:[^'\\]|\\.)*)')\]/g)]
      .map((m) => ({
        t0: +m[1], t1: +m[2],
        chunks: [...m[3].matchAll(/'([^']*)'/g)].map((s) => s[1]),
        keyword: m[4], en: (m[5] ?? m[6]).replace(/\\'/g, "'"),
      }));
    for (const t0 of [4.9, 31.0, 62.5, 111.3]) {
      const i = rows.findIndex((r) => r.t0 === t0);
      if (i >= 0) out.push({ source: '极光', id: `cap${i + 1}`, ...rows[i] });
    }
  } catch { /* 用嵌入样本 */ }
  try { // 鸟
    const d = readJson(path.join(HOME, 'workspace/bird-navigation/produce/captions_full.json'));
    for (const n of [1, 3, 6, 9]) {
      const c = d.captions.find((r) => r.n === n);
      if (c) out.push({ source: '鸟', id: `n${n}`, t0: c.cap_start, t1: c.cap_end, chunks: c.zh_chunks, keyword: c.keyword, en: c.en, speechStart: c.speech_start, speechEnd: c.speech_end });
    }
  } catch { /* 用嵌入样本 */ }
  try { // 演示
    const d = readJson(path.join(HOME, 'lemo-opuscar/styles/caption-news/demo/timeline.json'));
    for (const i of [0, 2, 4, 11]) {
      const c = d.caps[i];
      const keyword = c.zh.match(/\{([^}]*)\}/)?.[1] ?? '';
      out.push({
        source: '演示', id: `cap${i + 1}${c.big ? '(big)' : ''}`, t0: c.t0, t1: c.t1,
        chunks: c.zh.replace(/[{}]/g, '').split('|'), keyword, en: c.en,
      });
    }
  } catch { /* 用嵌入样本 */ }
  return out;
}

// —— 离线宽度估算：按字符类别折算 em 宽（Noto Sans SC 900 / Inter Tight 近似）——
function charEm(ch) {
  if (/[\u4e00-\u9fff\u3400-\u4dbf]/.test(ch)) return 1.0;      // 汉字全角
  if (/[，。：；、！？《》·—–]/.test(ch)) return 1.0;              // 中文标点全角
  if (/[0-9]/.test(ch)) return 0.56;
  if (/[A-Z]/.test(ch)) return 0.68;
  if (/[a-z]/.test(ch)) return 0.52;
  if (ch === ' ') return 0.28;
  return 0.4;
}
const textW = (s, size) => [...s].reduce((w, ch) => w + charEm(ch) * size, 0);

function audit(c) {
  // 中文行总宽：语块宽 + 语块间距 + 黄块前后间距（关键词不在块首/块尾才各加一侧）
  let zhW = c.chunks.reduce((w, ch) => w + textW(ch, params.zhSize) + CHUNK_GAP, 0);
  const kwChunk = c.chunks.find((ch) => c.keyword && ch.includes(c.keyword));
  if (kwChunk) {
    if (!kwChunk.startsWith(c.keyword)) zhW += KW_GAP;
    if (!kwChunk.endsWith(c.keyword)) zhW += KW_GAP;
  }
  const fit = Math.min(1, MAX_W / zhW);
  const enW = textW(c.en, params.enSize);
  const dwell = c.t1 - c.t0;
  const lead = c.speechStart != null ? c.speechStart - c.t0 : null;
  const tail = c.speechEnd != null ? c.t1 - c.speechEnd : null;
  const flags = [];
  if (fit < 0.85) flags.push(`中文行需缩放至 ${(fit * 100).toFixed(0)}%（有效字号 ${(params.zhSize * fit).toFixed(0)}px）`);
  if (enW > MAX_W) flags.push(`英文行估宽 ${enW.toFixed(0)}px 超 ${MAX_W}px`);
  if (dwell < MIN_DWELL) flags.push(`停留 ${dwell.toFixed(2)}s < ${MIN_DWELL}s（旧片短句，已知差异）`);
  if (lead != null && Math.abs(lead - params.leadIn) > 0.15) flags.push(`提前量 ${lead.toFixed(2)}s ≠ ${params.leadIn}s`);
  if (tail != null && tail < -0.05) flags.push(`字幕在配音结束前 ${(-tail).toFixed(2)}s 消失（下一句截断）`);
  else if (tail != null && Math.abs(tail - params.holdAfter) > 0.25) flags.push(`句后停留 ${tail.toFixed(2)}s ≠ ${params.holdAfter}s`);
  if (!c.keyword) flags.push('无关键词高亮');
  if (kwChunk == null && c.keyword) flags.push('关键词不在任一语块内');
  // 入场动画总时长：末块错峰 + 入场；须在停留内完成并留阅读时间
  const entrance = (c.chunks.length - 1) * params.chunkStagger + params.chunkIn;
  if (entrance > dwell * 0.6) flags.push(`入场动画 ${entrance.toFixed(2)}s 占停留过半`);
  return { ...c, zhW, fit, enW, dwell, lead, tail, entrance, flags };
}

const sourced = fromSources();
const samples = sourced.length >= 12 ? sourced : EMBEDDED;
const rows = samples.map(audit);
const fmt = (v, d = 2) => (v == null ? '—' : v.toFixed(d));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ paramSource, drift, rows }, null, 1));
} else {
  const lines = [];
  lines.push('# 字幕回归对照表（旧片/演示代表性样本）');
  lines.push('');
  lines.push(`参数来源：${paramSource}；样本来源：${sourced.length >= 12 ? '旧片源文件只读抽取' : '嵌入样本（源文件不可读）'}；宽度为离线估算模型。`);
  if (drift.length) lines.push(`\n**参数漂移（与定版不符）：** ${drift.join('；')}`);
  lines.push('');
  lines.push('| 来源 | id | 中文（语块/关键词） | 估宽px | 缩放 | 英文估宽px | 停留s | 提前s | 句后s | 标记 |');
  lines.push('|---|---|---|---:|---:|---:|---:|---:|---:|---|');
  for (const r of rows) {
    const zh = r.chunks.join(' | ').replace(r.keyword, `{${r.keyword}}`).replaceAll('|', '\\|');
    lines.push(`| ${r.source} | ${r.id} | ${zh} | ${r.zhW.toFixed(0)} | ${(r.fit * 100).toFixed(0)}% | ${r.enW.toFixed(0)} | ${fmt(r.dwell)} | ${fmt(r.lead)} | ${fmt(r.tail)} | ${r.flags.length ? '⚠ ' + r.flags.join('；') : '✓'} |`);
  }
  const flagged = rows.filter((r) => r.flags.length);
  lines.push('');
  lines.push(`共 ${rows.length} 条样本，${rows.length - flagged.length} 条无标记，${flagged.length} 条有标记（多为旧片已知差异，见 regression.md）。`);
  const md = lines.join('\n');
  console.log(md);
  const outIdx = process.argv.indexOf('--out');
  if (outIdx >= 0 && process.argv[outIdx + 1]) writeFileSync(process.argv[outIdx + 1], md + '\n');
}
process.exit(drift.length ? 1 : 0);
