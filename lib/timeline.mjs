// timeline.mjs — 字幕新闻时间轴纯逻辑（Node，无浏览器依赖、无外部依赖、确定性）。
//
// 字幕参数、校验阈值、声音体系与效果登记的单一来源在 lib/packs.mjs
// （风格包定整体语法，规范见 docs/PACKS.md；字幕数值出处第 4 步）；
// 本文件只做时间轴与校验逻辑（中文 900 / 英文 500 字重在引擎字体口径）。
//
// 影片格式见 docs/CONTRACT.md：film.json = {version:1, meta, theme, visualPlan?, shots, captions, music, voice}
// visualPlan: {groups:[{title,claim,visual,grade,route,planShots,planCompositions,planClips,planSeconds}], approvedSubjectRatio?}
// shot: {id, a, b, type, grade?, sceneTag?, asset?, credit?, source?, params?}
// params 画面字段：compositionKey（构图标识）/bgAsset+bgFrames（数据示意叠层底图）/
// layout（archive=低清档案版式）/graphicReason（纯图形例外）/longShotReason（超单镜上限例外）/progression（长镜推进）
// caption: {id, clause:{line,startWord,endWord}, zh, en, big?}
// zh 按标点分语块（1–3 块，无标点整句一块）、`{关键词}` 标高亮（有明确关键词才标，可多个、可无；无高亮只警告）。
// en 随配音语言：英文配音必填口播原句，中文配音可缺省。
// 字幕输入只接受 clause 锚点：t0/t1 只能是 compileCaptions
// 的编译产物。源 film.json 里若残留手写 t0/t1，compileCaptions 会与编译值
// 比对，偏差超过 timingTolerance（0.15s）直接抛错，偏差内也一律被编译值覆盖，
// 手写值永远不进渲染。唯一例外是明确标记 textOnly:true 的无配音字幕拍
// （text-only beat），它必须自带 t0/t1 且不参与词级覆盖。
// 词级时码 wordTimings 接受以下任一形状（配音 ASR 产物格式不一，统一在此归一）：
// {lines: {<lineId>: [{word|text|w, start|t0|s, end|t1|e},...]}, starts:{<lineId>:秒}}
// {<lineId>: [words...]} / [{id|line, words}] / 扁平词表 / 元组 [word,start,end]
// clause.startWord / endWord 为该行词表下标，endWord 含在内（最后一个词）。
// starts 为配音行在成片中的混音起点（film.voice.starts，mix.py 同一来源）；
// 其与 lines.json/wav 的一致性由 tools/cn.py 核（行集合、顺序、重叠、时长、哈希新鲜度），
// 本模块核 starts 覆盖全部 clause 行、顺序不倒退，以及偏移后词文本/覆盖率仍成立。

import { PACKS, DEFAULT_PACK, EFFECTS, resolvePack, checkEffectCompat, resolveTheme } from './packs.mjs';
import { validateEffectParams, DIAGRAM_EFFECT_IDS } from './effects.mjs';

export { PACKS, EFFECTS, resolvePack, checkEffectCompat, resolveTheme };
// 默认包字幕参数的时间轴子集（估宽函数缺省用；渲染专属的阴影/缓动字段
// 只在包 caption.params 全集里）。整片校验按工程选的包读全集。
const { shadowBlur, shadowOffsetY, shadowColor, enShadowBlur, enShadowColor,
  chunkEase, overshoot, barDim, ...captionSubset } = PACKS[DEFAULT_PACK].caption.params;
const DEFAULT_CAPTION_PARAMS = Object.freeze(captionSubset);

export const SHOT_TYPES = Object.freeze([
'footage', 'photo', 'hook', 'ledger', 'lineChart', 'barChart',
'split', 'grid', 'freeze', 'mapRoute', 'document', 'title', 'end', 'effect', 'custom',
]);

// 按 meta/opts 解析风格包；opts.pack 可传包 id 或包对象（测试注入）。
function packOf(meta, opts = {}) {
if (opts.pack && typeof opts.pack === 'object') return { pack: opts.pack, packId: opts.pack.id };
return resolvePack(meta || {}, opts);
}

const EPS = 1e-6;
// 数据/示意类：叠在实拍底上是叠层不是纯图形镜；无影像底才计纯图形连续段。
const DIAGRAM_TYPES = new Set(['ledger', 'lineChart', 'barChart']);
const IMAGE_SUBJECT_TYPES = new Set(['footage', 'photo', 'freeze', 'split', 'grid', 'mapRoute']);
const OVERLAY_TYPES = new Set(['hook', 'ledger', 'lineChart', 'barChart', 'title', 'end', 'effect']);
const FORBIDDEN_LAYOUTS = new Set(['pip', 'picture-in-picture', 'split-window', 'side-window', 'window-split', 'small-window']);
const ASSET_REQUIRED = new Set(['footage', 'photo', 'document', 'freeze']);
const CREDIT_EXPECTED = new Set(['footage', 'photo', 'split', 'grid', 'freeze', 'document', 'mapRoute']);
const SOURCE_EXPECTED = new Set(['ledger', 'lineChart', 'barChart', 'document', 'mapRoute', 'hook', 'split', 'grid']);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const round3 = v => Math.round(v * 1000) / 1000;
const fmtS = v => `${round3(v)}s`;
// 镜头切点集合：接受 shots 数组或纯数字边界数组，返回去重排序的切点秒数。
function shotBoundaries(shotsOrBoundaries) {
const out = new Set();
for (const s of Array.isArray(shotsOrBoundaries)? shotsOrBoundaries: []) {
if (isNum(s)) out.add(round3(s));
else if (s && typeof s === 'object') {
if (isNum(s.a)) out.add(round3(s.a));
if (isNum(s.b)) out.add(round3(s.b));
}
}
return [...out].sort((x, y) => x - y);
}
// 句后保留的切点上限：朗读结束后的第一个镜头切点。朗读中途切镜不截断字幕
// （口播还在继续）；句末之后的保留（holdAfter/短分句延长）不得跨过该切点，
// 旧字幕不挂到新镜头上。无切点时为 Infinity。
function captionCutCap(spanEnd, boundaries) {
for (const b of boundaries) if (b >= spanEnd - EPS) return Math.max(b, spanEnd);
return Infinity;
}
export const isCustomType = type =>
typeof type === 'string' && (type === 'custom' || type.startsWith('custom:') || type.startsWith('custom-'));

/** 去掉字幕高亮标记 `{}`，得到纯文本。 */
export function stripCaptionMarkup(zh) {
return String(zh?? '').replace(/[{}]/g, '');
}

/**
* 字幕分语块（渲染、校验、音效计数共用这一处）：按标点分，
* 标点留在前一语块末尾；无标点整句一个语块。
*/
export function splitChunks(zh) {
const s = String(zh?? '');
return s.match(/.*?[，。？！；、]+|.+$/g) ?? [s];
}

/**
* 解析中文一行：返回 {chunks: [{segments:[{text,hot}], plain}], keywords: [..], plain}。
* 括号不配对时 keywords 仍按可解析部分返回，配对问题由 validateFilm 报告。
*/
export function parseCaptionZh(zh) {
const chunks = splitChunks(zh).map(part => {
const segments = [];
for (const q of part.split(/(\{[^}]+\})/).filter(Boolean)) {
const hot = q.startsWith('{') && q.endsWith('}');
segments.push({ text: hot? q.slice(1, -1): q, hot});
}
return { segments, plain: segments.map(s => s.text).join('')};
});
const keywords = chunks.flatMap(c => c.segments.filter(s => s.hot).map(s => s.text));
return { chunks, keywords, plain: chunks.map(c => c.plain).join('')};
}

/**
* 按字宽估算中文一行渲染宽度（px）：全角字 = zhSize，半角约 0.55em，
* 语块间距 chunkGap，关键词额外占 keywordGap（与相邻文字的间距）。
* 这是无 canvas 时的估算；校验时再乘 fitSafetyZh 保守系数（见 checkCaption），
* 保证估算放行的字幕在浏览器 measureText 实测下也不会缩到 minFit 以下。
*/
export function estimateZhWidth(zh, big = 1, params = DEFAULT_CAPTION_PARAMS) {
const P = params, size = P.zhSize * (isNum(big) && big > 0? big: 1);
const { chunks, keywords} = parseCaptionZh(zh);
let w = 0;
for (const ch of chunks) {
for (const ch2 of ch.plain) w += /[\u1100-\uFFFF]/.test(ch2)? size: size * 0.55;
}
w += P.chunkGap * Math.max(0, chunks.length - 1);
if (keywords.length) w += P.keywordGap * 2;
return w;
}

/** 按字宽估算英文一行渲染宽度（px）：平均约 0.5em/字，空格 0.28em。校验乘 fitSafetyEn。 */
export function estimateEnWidth(en, params = DEFAULT_CAPTION_PARAMS) {
const size = params.enSize;
let w = 0;
for (const ch of String(en?? '')) w += ch === ' '? size * 0.28: size * 0.5;
return w;
}

// ---------- 素材引用收集（重复使用 / credit / 存在性共用同一口径） ----------
const ASSET_KEYS = new Set(['asset', 'frames', 'bgAsset', 'bgFrames', 'sunAsset', 'earthAsset',
'image', 'photo', 'src', 'still', 'poster']);
/**
* 收集一镜全部素材引用 [{key, value, path}]：顶层 asset + params 内任意层级
* asset/frames/bgAsset/bgFrames/sunAsset/earthAsset/image/photo/src/still/poster
* （含 panels[].asset、params.source.asset 等）。pattern 是帧序列模板不是素材本身，不计。
*/
export function collectAssetRefs(shot) {
const refs = [];
const walk = (node, path) => {
if (!node || typeof node!== 'object') return;
for (const [k, v] of Object.entries(node)) {
const p = path? `${path}.${k}`: k;
if (ASSET_KEYS.has(k) && isStr(v)) refs.push({ key: k, value: v, path: p});
else if (v && typeof v === 'object') walk(v, p);
}
};
walk(shot, '');
return refs;
}

/**
* 主体影像判定（占比口径，定义在此一处）：画面主体是实拍/照片/档案/地图，
* 或数据/示意以半透明面板叠在全幅影像上。文件证据镜是例外不计；C 级氛围
* 与 bgGrade=C 的叠层底图不计相关主体（防拿氛围画面凑占比）。
*/
export function hasImageBackground(shot) {
const p = shot?.params || {};
// 底图必须有可核的素材引用：bgAsset 字符串（帧序列前缀/图片路径）才算，
// 只写 bgFrames 数字不算（防假底图过纯图形硬拦与主体占比）。
if (isStr(p.bgAsset) || isStr(p.backgroundAsset)) return true;
if ((OVERLAY_TYPES.has(shot?.type) || isCustomType(shot?.type))
    && (isStr(shot?.asset) || isStr(p.asset))) return true;
// 分屏/网格/效果的多面板影像：每面板 asset 字符串才算，frames 数字不算
if (['split', 'grid', 'effect'].includes(shot?.type) || isCustomType(shot?.type)) {
const panelLike = [...(Array.isArray(p.panels) ? p.panels : []), ...(Array.isArray(p.plates) ? p.plates : []),
  ...(p.before ? [p.before] : []), ...(p.after ? [p.after] : [])];
return panelLike.length > 0 && panelLike.every(x => isStr(x?.asset));
}
return false;
}
export function isFootageShot(shot) {
if (!shot) return false;
if (IMAGE_SUBJECT_TYPES.has(shot.type)) return true;
if (OVERLAY_TYPES.has(shot.type) || isCustomType(shot.type)) return hasImageBackground(shot);
return false;
}
export const isRelevantFootageShot = shot => isFootageShot(shot)
&& shot.grade !== 'C' && shot.params?.bgGrade !== 'C';
const VISUAL_GRADES = new Set(['A', 'B', 'C']);
const VISUAL_ROUTES = new Set(['实拍', '文件证据', '混合']); // 数据/示意不单独成镜，route 写混合并注明叠层底图
function checkVisualPlan(film, errors) {
const plan = film?.visualPlan;
if (plan === undefined) return false;
if (plan && typeof plan === 'object' && plan.approvedFootageRatio !== undefined) {
errors.push('film.visualPlan.approvedFootageRatio 已改名 approvedSubjectRatio（主体影像占比批准下限），改字段名后重试');
}
if (plan && typeof plan === 'object' && !Array.isArray(plan)
    && plan.approvedSubjectRatio !== undefined
    && !(isNum(plan.approvedSubjectRatio) && plan.approvedSubjectRatio >= 0 && plan.approvedSubjectRatio <= 1)) {
errors.push(`film.visualPlan.approvedSubjectRatio=${plan.approvedSubjectRatio} 非法：须为 0–1 的占比（素材规划审定时用户批准的该片主体影像占比下限，无批准值不写、按包下限拦）`);
}
if (!plan || typeof plan !== 'object' || Array.isArray(plan)
    || !Array.isArray(plan.groups) || plan.groups.length === 0) {
errors.push('film.visualPlan 须为 {groups:[...]} 且 groups 非空（按段落节拍组规划，不逐句）');
return true;
}
plan.groups.forEach((g, i) => {
const name = `visualPlan.groups[${i}]${isStr(g?.title) ? `「${g.title}」` : ''}`;
if (!g || typeof g !== 'object' || Array.isArray(g)) { errors.push(`${name} 必须是对象`); return; }
for (const f of ['title', 'claim', 'visual']) {
if (!isStr(g[f])) errors.push(`${name}：字段 ${f} 缺失或为空`);
}
if (!VISUAL_GRADES.has(g.grade)) errors.push(`${name}：字段 grade=${g.grade} 须为 A（证据）/B（机制与具体任务）/C（氛围）`);
if (!VISUAL_ROUTES.has(g.route)) errors.push(g.route === '自绘示意'
? `${name}：route=自绘示意 已取消，数据/示意一律半透明面板叠实拍，route 改混合并在 visual 注明叠层底图来源`
: `${name}：字段 route=${g.route} 须为 实拍/文件证据/混合`);
if (!Number.isInteger(g.planClips) || g.planClips < 0) errors.push(`${name}：字段 planClips=${g.planClips} 须为非负整数（计划下载支数）`);
if (!isNum(g.planSeconds) || g.planSeconds < 0) errors.push(`${name}：字段 planSeconds=${g.planSeconds} 须为非负数（计划下载秒数）`);
// 构图池先于秒数：stage>=3 的新工程每组须报计划镜头数与不同构图数，
// 构图备量至少镜头数 +20% 余量；只算秒数必然同构图重复。
const requireCompositionPlan = isNum(film?.meta?.stage) && film.meta.stage >= 3;
if (requireCompositionPlan || g.planShots !== undefined || g.planCompositions !== undefined) {
if (!Number.isInteger(g.planShots) || g.planShots < 0) errors.push(`${name}：字段 planShots=${g.planShots} 须为非负整数（本组计划镜头数，先按配音节拍估）`);
if (!Number.isInteger(g.planCompositions) || g.planCompositions < 0) errors.push(`${name}：字段 planCompositions=${g.planCompositions} 须为非负整数（本组可用的不同构图数：不同源段/裁切/主体角度）`);
else if (Number.isInteger(g.planShots) && g.planShots > 0 && g.planCompositions < Math.ceil(g.planShots * 1.2)) {
errors.push(`${name}：planCompositions=${g.planCompositions} 不够 planShots=${g.planShots} 个镜头（构图备量须至少镜头数 +20% 余量，即 ≥${Math.ceil(g.planShots * 1.2)}；池子不够先补构图或改叙事，不靠同构图重复撑）`);
}
}
});
return true;
}
const isDiagramShot = shot => !hasImageBackground(shot) && (
DIAGRAM_TYPES.has(shot?.type)
|| (shot?.type === 'effect' && DIAGRAM_EFFECT_IDS.has(shot?.params?.effect))
|| isCustomType(shot?.type));
// 示意连续口径：文件证据镜（document 及 D02/D04 文件效果）是证据不是示意，
// 不计入连续时长，也不打断/续接示意段——证据链不该被迫插实拍打断。
const isDiagramRunShot = shot => isDiagramShot(shot)
&& shot?.type !== 'document'
&& !['D02', 'D04'].includes(shot?.params?.effect);

// ---------- 声音禁令（本技能规范，进 validateFilm 主路径） ----------
// 禁：转场 whoosh、叮声/铃音类点缀（钟琴 glockenspiel、颤音琴 vibraphone、
// tubular bells、celesta、chime、ding、bell…）、只剩环境声（wind/ambience 垫底）。
// 保留：数字滚轮 counter/rattle、对焦+快门 shutter、slam/stamp/marker 等与动作对应的拟音。
const soundTokens = name => String(name?? '')
.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean);
const bannedTokenIn = (name, tokens = PACKS[DEFAULT_PACK].sound.bannedTokens) => soundTokens(name).find(t => tokens.includes(t));

// 声音禁令/白名单是风格口径不是安全红线：命中只警告，交审时说明；
// 确有意为之（如海洋题材真实环境声）在 music.soundExceptions 声明
// [{type,reason}] 后免警告。声明格式非法仍报错（防拼错字段静默失效）。
function soundExceptionTypes(film, errors) {
const list = film?.music?.soundExceptions;
const out = new Set();
if (list === undefined) return out;
if (!Array.isArray(list)) { errors.push('music.soundExceptions 须为 [{type,reason}] 数组'); return out; }
list.forEach((e, i) => {
if (!e || typeof e !== 'object' || !isStr(e.type) || !isStr(e.reason)) {
errors.push(`music.soundExceptions[${i}] 非法：须 {type,reason} 且都非空（声明哪个声音、为什么用）`);
} else out.add(e.type);
});
return out;
}
function checkSoundName(name, where, warnings, sound = PACKS[DEFAULT_PACK].sound, exceptions = new Set()) {
const bad = bannedTokenIn(name, sound.bannedTokens);
if (bad && !exceptions.has(name) && !exceptions.has(bad)) {
warnings.push(`${where}："${name}" 含禁用声音 "${bad}"（默认不要转场 whoosh、叮声/铃音类点缀、只剩环境风声；数字滚轮 counter/rattle 保留。确有意为之在 music.soundExceptions 声明 {type,reason}）`);
return false;
}
return true;
}
function checkEventList(list, where, errors, warnings, sound = PACKS[DEFAULT_PACK].sound, exceptions = new Set()) {
if (list == null) return;
if (!Array.isArray(list)) { errors.push(`${where} 必须是数组`); return;}
list.forEach((ev, i) => {
const type = typeof ev === 'string'? ev: ev?.type;
const at = `${where}[${i}]${isNum(ev?.t)? `@${fmtS(ev.t)}`: ''}`;
if (!isStr(type)) { errors.push(`${at}：缺 type`); return;}
if (!checkSoundName(type, at, warnings, sound, exceptions)) return;
if (!sound.allowedEvents.includes(type) && !exceptions.has(type)) {
warnings.push(`${at}：拟音类型 "${type}" 不在白名单 ${sound.allowedEvents.join('|')} 内（新类型交审时说明跟哪个图形动作对应，或在 music.soundExceptions 声明 {type,reason}）`);
}
});
}
function checkMusic(film, dur, errors, warnings, pack = PACKS[DEFAULT_PACK]) {
const music = film.music;
if (!music || typeof music!== 'object') {
errors.push(`film.music 缺失（配乐/拟音计划必填：bpm（默认 ${pack.sound.music.bpm}，单片可调）、chords、thin、foley）`);
return;
}
const soundExceptions = soundExceptionTypes(film, errors);
const renderer = music.renderer ?? 'original-synth';
if (renderer !== 'original-synth' && renderer !== 'sampler') {
errors.push(`music.renderer=${renderer} 非法：默认 original-synth（合成配乐），采样配乐 renderer=sampler 须用户确认`);
} else if (renderer === 'sampler' && music.samplerApproved !== true) {
errors.push('music.renderer=sampler 未经用户确认：采样配乐为可选，须 music.samplerApproved=true（用户确认后才写）；默认用合成配乐 original-synth');
}
// BPM 单片可调（默认读包 sound.music.bpm）：只拦非法值，切点参考网格随之推导。
if (music.bpm !== undefined && !(isNum(music.bpm) && music.bpm >= 40 && music.bpm <= 240)) {
errors.push(`music.bpm=${music.bpm} 非法：须为 40–240 的数字（默认 ${pack.sound.music.bpm}，沉静题材可慢、快讯可快）`);
}
for (const [i, inst] of (Array.isArray(music.instruments)? music.instruments: []).entries()) {
const name = typeof inst === 'string'? inst: (inst?.name?? inst?.type?? inst?.instrument);
if (!isStr(name)) errors.push(`music.instruments[${i}] 缺乐器名`);
else checkSoundName(name, `music.instruments[${i}]`, warnings, pack.sound, soundExceptions);
}
checkEventList(music.foley, 'music.foley', errors, warnings, pack.sound, soundExceptions);
checkEventList(music.events, 'music.events', errors, warnings, pack.sound, soundExceptions);
for (const key of ['thin', 'silences']) {
const ranges = music[key];
if (ranges == null) continue;
if (!Array.isArray(ranges)) { errors.push(`music.${key} 必须是 [[a,b],...] 数组`); continue;}
for (const rng of ranges) {
if (!(Array.isArray(rng) && rng.length === 2 && rng.every(isNum) && 0 <= rng[0] && rng[0] < rng[1])) {
errors.push(`music.${key} 段非法: ${JSON.stringify(rng)}（应为 [a,b] 且 0<=a<b）`);
} else if (dur && rng[1] > dur + 0.01) {
errors.push(`music.${key} 段 [${rng[0]},${rng[1]}] 超出片长 ${fmtS(dur)}`);
}
}
}
if (Array.isArray(music.chords)) {
music.chords.forEach((ch, i) => {
if (!(Array.isArray(ch) && ch.length >= 3 && isNum(ch[0]) && isNum(ch[1]) && 0 <= ch[0] && ch[0] < ch[1])) {
errors.push(`music.chords[${i}] 非法: ${JSON.stringify(ch)}（应为 [a,b,根音,调式?]）`);
} else if (dur && ch[1] > dur + 0.01) {
errors.push(`music.chords[${i}] [${ch[0]},${ch[1]}] 超出片长 ${fmtS(dur)}`);
}
});
}
if (!music.thin || (Array.isArray(music.thin) && music.thin.length === 0)) {
warnings.push('music.thin 为空：无转折收薄段（转折处应去鼓与律动、留低音与铺底，不断乐）');
}
}

// ---------- 词级时码归一 ----------
function normWord(w) {
// asr_check.py 写出元组形 [word, start, end]，与对象形同等接受
if (Array.isArray(w)) {
const [word, start, end] = w;
if (!isNum(start) ||!isNum(end)) return null;
return { word: String(word?? ''), start, end};
}
if (!w || typeof w!== 'object') return null;
const start = w.start?? w.t0?? w.s, end = w.end?? w.t1?? w.e;
if (!isNum(start) ||!isNum(end)) return null;
return { word: String(w.word?? w.text?? w.w?? ''), start, end};
}

/** 把各种形状的 wordTimings 归一为 Map<lineId, [{word,start,end}]>（含 starts 偏移）。 */
export function normalizeWordTimings(wordTimings) {
const map = new Map();
const starts = (wordTimings && typeof wordTimings === 'object' && wordTimings.starts) || {};
const put = (line, words) => {
if (line == null ||!Array.isArray(words)) return;
const off = isNum(starts[line])? starts[line]: 0; // 配音行在成片中的混音起点（voice.starts）
map.set(String(line), words.map(normWord).filter(Boolean)
.map(w => ({...w, start: w.start + off, end: w.end + off})));
};
if (!wordTimings) return map;
if (Array.isArray(wordTimings)) {
for (const item of wordTimings) {
if (!item || typeof item!== 'object') continue;
if (Array.isArray(item.words)) put(item.id?? item.line, item.words);
else if (item.line!= null) { // 扁平词表
const key = String(item.line);
if (!map.has(key)) map.set(key, []);
const w = normWord(item); if (w) map.get(key).push(w);
}
}
} else if (typeof wordTimings === 'object') {
const src = (wordTimings.lines && typeof wordTimings.lines === 'object')? wordTimings.lines: wordTimings;
for (const [line, words] of Object.entries(src)) put(line, words);
}
return map;
}

function clauseSpan(caption, timings) {
const c = caption?.clause;
if (!c || typeof c!== 'object') return { error: '缺少 clause 对象'};
const line = c.line?? c.lineId?? c.id;
const startWord = c.startWord?? c.start?? c.from;
const endWord = c.endWord?? c.end?? c.to;
if (line == null) return { error: 'clause.line 缺失（配音行 id）'};
if (!Number.isInteger(startWord) ||!Number.isInteger(endWord)) {
return { error: `clause.startWord/endWord 必须是整数下标，收到 startWord=${startWord}、endWord=${endWord}`};
}
const words = timings.get(String(line));
if (!words) return { error: `词级时码里没有配音行 "${line}"（clause.line）——无 words 不许编译，先跑配音 ASR`};
if (words.length === 0) return { error: `配音行 "${line}" 词级时码为空`};
if (startWord < 0 || endWord < startWord || endWord >= words.length) {
return { error: `clause 词下标越界：startWord=${startWord}、endWord=${endWord}，配音行 "${line}" 只有 ${words.length} 个词`};
}
return {
line: String(line), startWord, endWord,
start: words[startWord].start, end: words[endWord].end,
words: words.slice(startWord, endWord + 1),
};
}

/**
* 把 clause 锚点字幕编译为带 t0/t1 的字幕（生产全路径共用此结果：
* validate/render/storyboard/sample/all/srt/cover 都经 tools/cn.py 调用本函数）。
* 规则（用户分句对齐优先）：
* - 每条字幕必须有 clause；无 clause 抛错（textOnly:true 无配音拍除外，须自带 t0/t1）。
* - 手写 t0/t1 若存在且与编译值偏差 >0.15s 抛错；偏差内一律覆盖为编译值。
* - t0 = 开口前 leadIn（0.2s，下限 0）；t1 = 句末 + holdAfter（0.4s），
* 不越过下一条 t0（连续口播让位，不合并）、不越过 meta.dur，
* 且句后保留不越过朗读结束后的第一个镜头切点（旧字幕不挂新镜头；
* 朗读中途切镜不截断）。切点钳制优先于停留时长：钳制后停留不足
* 记 dwellException 留痕（与短分句/连续口播封顶同口径），不跨切点凑停留。
* - 停留参考 ≥1.8s 且 ≥朗读+0.6s（不足只警告，不硬拦）：编译值停留 = 朗读+0.6，
* 故只有朗读 <1.2s 的短分句可能不足。此时把 t1 延至 min(t0+1.8, 下一条 t0, 片长)
* 并在该条上记 dwellException:true（留痕，cn.py 日志明示）；
* 延后仍不足（下一句紧跟）同样留痕——分句对齐优先，不合并、不提前，
* 也不为凑停留改文案。
*/
export function compileCaptions(film, wordTimings) {
const captions = film?.captions;
if (!Array.isArray(captions)) throw new Error('compileCaptions: film.captions 必须是数组');
if (captions.length === 0) throw new Error('compileCaptions: film.captions 为空，字幕新闻无字幕不许出片');
const timings = normalizeWordTimings(wordTimings);
if (timings.size === 0) {
throw new Error('compileCaptions: 无词级时码（words.json 缺失或为空），clause 字幕无法编译——先跑 cn.py voice 做 ASR，不许无审计渲染');
}
const resolved = packOf(film?.meta);
if (resolved.error) throw new Error(`compileCaptions: ${resolved.error}`);
// 主题配置读 film.theme 副本（leadIn/holdAfter 在其中）；无 theme 或
// theme 不完整/类型不对抛错不回退、不静默补齐（见 lib/packs.mjs resolveTheme）。
const resolvedTheme = resolveTheme(film, resolved.pack);
if (resolvedTheme.errors.length) throw new Error(`compileCaptions: ${resolvedTheme.errors.join('；')}`);
const P = resolvedTheme.theme.caption, limits = resolved.pack.validation.limits;
const tol = limits.timingTolerance;
const dur = isNum(film?.meta?.dur)? film.meta.dur: Infinity;
const boundaries = shotBoundaries(film?.shots);
const spans = captions.map((cap, i) => {
const name = `字幕 ${cap?.id?? `#${i}`}`;
if (cap?.textOnly === true) {
if (cap.clause) throw new Error(`compileCaptions: ${name} 同时有 textOnly 与 clause，二选一`);
if (!isNum(cap.t0) ||!isNum(cap.t1) || cap.t1 <= cap.t0) {
throw new Error(`compileCaptions: ${name} 是 textOnly 无配音拍，必须自带合法 t0/t1`);
}
return null;
}
if (!cap?.clause) {
throw new Error(`compileCaptions: ${name} 缺 clause 锚点——字幕输入只接受 clause，手写 t0/t1 不作数（无配音拍须显式 textOnly:true）`);
}
const span = clauseSpan(cap, timings);
if (span.error) throw new Error(`compileCaptions: ${name} ${span.error}`);
return span;
});
const out = captions.map((cap, i) => {
if (cap.textOnly === true) return {...cap, t0: round3(cap.t0), t1: round3(cap.t1)};
const span = spans[i];
const t0 = round3(Math.max(0, span.start - P.leadIn));
const cutCap = captionCutCap(span.end, boundaries);
let t1 = round3(Math.min(span.end + P.holdAfter, dur, cutCap));
const next = captions[i + 1];
const nextT0 = next
? (next.textOnly === true? next.t0: Math.max(0, spans[i + 1].start - P.leadIn))
: Infinity;
if (t1 > nextT0) t1 = round3(nextT0);
const spoken = span.end - span.start;
let dwellException = false;
if (t1 - t0 < Math.max(limits.minCaptionDur, spoken + P.leadIn + P.holdAfter) - EPS) {
// 短分句：延至下一条 t0 前（或片长）争取 1.8s，例外留痕
const extended = round3(Math.min(t0 + limits.minCaptionDur, nextT0, dur, cutCap));
if (extended > t1) t1 = extended;
dwellException = true;
}
if (t1 <= t0) {
throw new Error(`compileCaptions: 字幕 ${cap.id?? `#${i}`} 编译后 t1=${fmtS(t1)} 不大于 t0=${fmtS(t0)}（分句与下一句重叠，查 clause 锚点/starts）`);
}
// 手写 t0/t1 与编译不一致即报错（防手写值悄悄偏离词级时码）
for (const [field, want] of [['t0', t0], ['t1', t1]]) {
if (isNum(cap[field]) && Math.abs(cap[field] - want) > tol) {
throw new Error(`compileCaptions: 字幕 ${cap.id?? `#${i}`} 手写 ${field}=${fmtS(cap[field])} 与 clause 编译值 ${fmtS(want)} 不一致（偏差 >${tol}s）——删手写 t0/t1，只留 clause 锚点`);
}
}
const compiled = {...cap, t0, t1};
if (dwellException) compiled.dwellException = true;
else delete compiled.dwellException;
return compiled;
});
for (let i = 1; i < out.length; i++) {
if (out[i].t0 < out[i - 1].t1 - EPS) {
throw new Error(`compileCaptions: 字幕 ${out[i].id?? `#${i}`} t0=${fmtS(out[i].t0)} 与上一条 ${out[i - 1].id?? ''} t1=${fmtS(out[i - 1].t1)} 重叠（查 clause 顺序/starts）`);
}
}
return out;
}

// ---------- 英文行与锚词文本对应 ----------
// en 是口播原句（数字用数字）；锚词是 ASR 词文本。归一后逐词比对：
// 小写、去标点、连字符拆分、缩略展开、%→percent、小数展开（3.5→three point five），
// 数字词与数字互认（thirty≡30，含 hundred/thousand 复合）。锚错词/starts 偏移导致
// 锚到别的句子时词序列对不上即报错。中文配音（锚词含汉字）en 是译文，不做此比对，
// 靠覆盖率+顺序+cn.py 的 lines/ASR 核对把关。
const NUM_WORDS = {
zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
function normTokens(text) {
let s = String(text?? '').toLowerCase()
.replace(/%/g, ' percent ')
.replace(/(\d)\s*\.(\d)/g, (_, a, b) => `${a} point ${DIGIT_WORDS[Number(b)]}`)
.replace(/n't\b/g, ' not').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have')
.replace(/'ll\b/g, ' will').replace(/'d\b/g, ' would').replace(/'s\b/g, '')
.replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ');
const raw = s.split(/\s+/).filter(Boolean);
// 数字词复合：three hundred / thirty five / two thousand twenty six → 单个数字 token
const out = [];
for (let i = 0; i < raw.length; i++) {
const t = raw[i];
if (t in NUM_WORDS || t === 'hundred' || t === 'thousand' || t === 'million') {
let value = 0, current = 0, j = i;
while (j < raw.length && (raw[j] in NUM_WORDS || ['hundred', 'thousand', 'million', 'and'].includes(raw[j]))) {
const w = raw[j];
if (w === 'and') { j++; continue;}
if (w === 'hundred') current = (current || 1) * 100;
else if (w === 'thousand') { value += (current || 1) * 1000; current = 0;}
else if (w === 'million') { value += (current || 1) * 1000000; current = 0;}
else current += NUM_WORDS[w];
j++;
}
out.push(String(value + current));
i = j - 1;
} else out.push(t);
}
return out;
}

/**
* 检查已编译字幕与词级时码是否对齐，返回错误字符串数组（空 = 通过）。
* 强制审计（fail-closed）：
* - 每条字幕必须有 clause（textOnly 除外）；t0/t1 须等于编译值（容差 ±0.15s），
* 末条 t1 上限 = 末词结束 +0.4s + 容差（短分句停留例外除外，见 compileCaptions），
* 不许任意延长到片尾。
* - 锚词文本与 caption.en 逐词对应（中文配音除外；整行 clause 且锚词与
*   opts.asrLines 登记的 asr 预期形一致时，en 写正确原句放行）。
* - 口播词覆盖率：每行每个词须被恰好一条字幕 clause 覆盖；未覆盖/重复覆盖报错。
* 明确标记的无字幕段除外：film.voice.noCaptionLines 一字段两种条目——
* lineId 字符串（整行无字幕）或 {line,startWord,endWord}（段范围）；
* cn.py 拆成 opts.noCaptionLines / opts.noCaptionRanges 传入。
* - 停留参考 ≥1.8s 且 ≥朗读+0.6s：不足只进 opts.warnings（不传 warnings 时
* 进 errors，兼容直接调用方），不命令改文案；短分句/连续口播封顶/切点钳制
* 的 dwellException 留痕不重复警告。
*/
export function captionTimingErrors(captions, wordTimings, opts = {}) {
const errors = [];
const dwellSink = Array.isArray(opts.warnings) ? opts.warnings : errors;
if (!Array.isArray(captions)) return ['captions 必须是数组'];
const timings = normalizeWordTimings(wordTimings);
if (timings.size === 0) return ['无词级时码（words.json 缺失或为空），字幕时码无法审计——先跑 cn.py voice'];
const resolved = packOf(opts.meta, opts);
if (resolved.error) return [resolved.error];
const resolvedTheme = resolveTheme({ theme: opts.theme }, resolved.pack);
if (resolvedTheme.errors.length) return resolvedTheme.errors;
const P = resolvedTheme.theme.caption, limits = resolved.pack.validation.limits;
const tol = limits.timingTolerance;
const dur = isNum(opts.dur)? opts.dur: Infinity;
const boundaries = shotBoundaries(opts.shots?? opts.boundaries);
const covered = new Map(); // line -> Map<wordIndex, captionId>
let prev = null;
captions.forEach((cap, i) => {
const name = `字幕 ${cap?.id?? `#${i}`}`;
if (!isNum(cap?.t0) ||!isNum(cap?.t1)) {
errors.push(`${name}：字段 t0/t1 缺失或非数字（clause 字幕须先经 compileCaptions 编译，clause-only 不许直接渲染/srt）`);
return;
}
if (cap.t0 < -EPS) errors.push(`${name}：字段 t0=${fmtS(cap.t0)} 为负`);
if (cap.t1 <= cap.t0) errors.push(`${name}：字段 t1=${fmtS(cap.t1)} 不大于 t0=${fmtS(cap.t0)}`);
if (prev && cap.t0 < prev.t1 - EPS) {
errors.push(`${name}：t0=${fmtS(cap.t0)} 与上一条字幕 ${prev.id?? ''} 的 t1=${fmtS(prev.t1)} 重叠（字幕不合并、也不重叠，须错开）`);
}
prev = cap;
if (cap.textOnly === true) {
if (cap.t1 - cap.t0 < limits.minCaptionDur - EPS) {
dwellSink.push(`${name}（textOnly）：停留 ${fmtS(cap.t1 - cap.t0)} < 参考 ${limits.minCaptionDur}s，交审时确认读得完`);
}
return;
}
if (!cap.clause) {
errors.push(`${name}：缺 clause 锚点（{line,startWord,endWord}），手写 t0/t1 无法与词级时码审计；每条字幕必须锚定配音词序（无配音拍须 textOnly:true）`);
return;
}
const span = clauseSpan(cap, timings);
if (span.error) { errors.push(`${name}：${span.error}`); return;}
// 覆盖登记
if (!covered.has(span.line)) covered.set(span.line, new Map());
const lineCover = covered.get(span.line);
for (let w = span.startWord; w <= span.endWord; w++) {
if (lineCover.has(w)) {
errors.push(`${name}：配音行 "${span.line}" 第 ${w} 词已被字幕 ${lineCover.get(w)} 覆盖，重复锚定`);
} else lineCover.set(w, cap.id?? `#${i}`);
}
// t0/t1 与编译值比对
const want0 = Math.max(0, span.start - P.leadIn);
const next = captions[i + 1];
const nextT0 = isNum(next?.t0)? next.t0: Infinity;
const spoken = span.end - span.start;
const cutCap = captionCutCap(span.end, boundaries);
let want1 = Math.min(span.end + P.holdAfter, nextT0, dur, cutCap);
const shortClause = spoken < limits.minCaptionDur - (P.leadIn + P.holdAfter) - EPS;
if (shortClause) want1 = Math.max(want1, Math.min(want0 + limits.minCaptionDur, nextT0, dur, cutCap));
if (Math.abs(cap.t0 - want0) > tol) {
errors.push(`${name}：字段 t0=${fmtS(cap.t0)} 应为开口前 ${P.leadIn}s = ${fmtS(want0)}（配音行 "${span.line}" 第 ${span.startWord} 词开口 ${fmtS(span.start)}；查 clause 锚点与 voice.starts 是否与实际混音起点一致）`);
}
if (Math.abs(cap.t1 - want1) > tol) {
const isLast = i === captions.length - 1;
errors.push(`${name}：字段 t1=${fmtS(cap.t1)} 应为句末 +${P.holdAfter}s（且不跨镜头切点）= ${fmtS(want1)}（配音行 "${span.line}" 第 ${span.endWord} 词结束 ${fmtS(span.end)}${isLast? '；末条 t1 不许任意延长到片尾': ''}）`);
}
// 停留时长
const dwell = cap.t1 - cap.t0;
const need = Math.max(limits.minCaptionDur, spoken + P.leadIn + P.holdAfter);
const cappedByNext = nextT0 < span.end + P.holdAfter - EPS; // 连续口播让位封顶，停留物理上达不到 need
const cappedByCut = cutCap < span.end + P.holdAfter - EPS; // 切点钳制封顶，句后保留不跨切点优先于停留
if (dwell < need - tol &&!shortClause &&!cappedByNext &&!cappedByCut) {
dwellSink.push(`${name}：停留 ${fmtS(dwell)} < 参考 ${fmtS(need)}（参考最短 ${limits.minCaptionDur}s 且 ≥朗读 ${fmtS(spoken)}+0.6s）；交审时确认读得完，不为凑停留合并长字幕提前显示`);
}
// 锚词文本 vs en
const anchorText = span.words.map(w => w.word).join(' ');
if (!/[\u4e00-\u9fff]/.test(anchorText)) {
const anchorTokens = normTokens(anchorText);
const enTokens = normTokens(cap.en);
// lines.json 的 asr 预期形（同音误听已在配音步登记）：整行 clause 且锚词与
// asr 预期逐词一致时，en 写正确原句不算锚错；部分 clause 不适用此放行。
const asrExpected = opts.asrLines?.[span.line];
const lineWordCount = timings.get(span.line)?.length ?? 0;
const containsSeq = (hay, needle) => needle.length > 0 && hay.some((_, i) =>
needle.every((tok, j) => hay[i + j] === tok));
// 专名同音误听：锚词是 asr 预期形的连续段、en 是配音原文的
// 连续段时放行，分句 clause 同样适用，不必为专名拆配音句。
const lineText = opts.lineTexts?.[span.line];
const asrOk = typeof asrExpected === 'string'
&& containsSeq(normTokens(asrExpected), anchorTokens)
&& typeof lineText === 'string'
&& containsSeq(normTokens(lineText), enTokens);
if (!asrOk && anchorTokens.join(' ')!== enTokens.join(' ')) {
errors.push(`${name}：clause 锚词「${anchorText}」与 caption.en「${cap.en?? ''}」词不对应（锚错词或 starts 偏移锚到别的句子；en 须为该分句口播原句，数字用数字）`);
}
}
});
// 口播词覆盖率
const noLines = new Set((opts.noCaptionLines || []).map(String));
const noRanges = Array.isArray(opts.noCaptionRanges)? opts.noCaptionRanges: [];
const exempt = (line, w) => noLines.has(line) || noRanges.some(r =>
String(r?.line) === line && Number.isInteger(r?.startWord) && Number.isInteger(r?.endWord)
&& w >= r.startWord && w <= r.endWord);
for (const [line, words] of timings) {
const lineCover = covered.get(line) || new Map();
const uncovered = [];
words.forEach((w, idx) => {
if (!lineCover.has(idx) &&!exempt(line, idx)) uncovered.push(idx);
});
if (uncovered.length) {
const sample = uncovered.slice(0, 8).map(idx => `#${idx}「${words[idx].word}」`).join('、');
errors.push(`配音行 "${line}" 有 ${uncovered.length}/${words.length} 个词无字幕覆盖（${sample}${uncovered.length > 8? '…': ''}）；每行配音词须被字幕 clause 覆盖，无字幕段须在 film.voice.noCaptionLines 明确标记`);
}
}
return errors;
}

// ---------- 整片校验 ----------
function shotOrigin(shot) {
const explicit = shot?.params?.origin?? shot?.origin;
if (isStr(explicit) || isNum(explicit)) return String(explicit);
// a/b 子镜命名：S04a/S04b、shot1a/shot1b（基名以数字或下划线结尾才认，防误伤）
const m = /^(.+[\d_])([a-c])$/.exec(String(shot?.id?? ''));
return m? `id:${m[1]}`: null;
}
function shotSegment(shot) {
const p = shot?.params || {};
const seg = p.srcRange?? shot?.srcRange;
if (Array.isArray(seg) && seg.length === 2 && seg.every(isNum)) return seg;
const a = p.srcIn?? shot?.srcIn, b = p.srcOut?? shot?.srcOut;
if (isNum(a) && isNum(b)) return [a, b];
return null;
}

const PD_RE = /公有领域|公共领域|public domain|cc0/i;
function checkShot(shot, i, ctx) {
const { errors, warnings, dur, pack = PACKS[DEFAULT_PACK],
cutGrid = 60 / (pack.sound.music.bpm || 120), bpm = pack.sound.music.bpm || 120,
soundExceptions = new Set(), creditSeen = new Set(), pdSourcesSeen = new Set(),
gridWarned = new Set(), requireVisual = false, ruleError = (rule, msg) => errors.push(msg)} = ctx;
const limits = pack.validation.limits;
const name = `镜头 ${shot?.id?? `#${i}`}`;
if (!shot || typeof shot!== 'object') { errors.push(`${name}：必须是对象`); return;}
if (!isStr(shot.id) &&!isNum(shot.id)) errors.push(`${name}：字段 id 缺失`);
const type = shot.type;
if (!SHOT_TYPES.includes(type) &&!isCustomType(type)) {
errors.push(`${name}：字段 type="${type}" 不在允许列表 ${SHOT_TYPES.join('|')} 内（定制镜头用 custom 或 custom:<名>）`);
}
if (!isNum(shot.a) ||!isNum(shot.b)) {
errors.push(`${name}：字段 a/b 必须是数字秒，收到 a=${shot.a}、b=${shot.b}`);
return;
}
if (shot.a < -EPS) errors.push(`${name}：字段 a=${fmtS(shot.a)} 为负`);
if (shot.b <= shot.a) errors.push(`${name}：字段 b=${fmtS(shot.b)} 不大于 a=${fmtS(shot.a)}`);
if (isNum(dur) && shot.b > dur + 0.01) errors.push(`${name}：字段 b=${fmtS(shot.b)} 超过 meta.dur=${fmtS(dur)}`);
// 切点参考网格：一拍 = 60/bpm 秒（bpm 单片可调，默认读包），离格只警告——
// 切点优先跟配音句读与动作落点，踩拍是参考不是命令。
for (const f of ['a', 'b']) {
const off = Math.abs(shot[f] / cutGrid - Math.round(shot[f] / cutGrid)) * cutGrid;
if (off > limits.cutGridTolerance && !gridWarned.has(round3(shot[f]))) {
gridWarned.add(round3(shot[f])); // 同一切点是上一镜 b 与下一镜 a，只报一次
warnings.push(`${name}：字段 ${f}=${fmtS(shot[f])} 不在 ${bpm} BPM 切点参考网格（一拍 ${round3(cutGrid)}s 整数倍，容差 ${limits.cutGridTolerance}s）上，确认是跟配音/动作落点而非排错`);
}
}
const len = shot.b - shot.a;
const params = (shot.params && typeof shot.params === 'object')? shot.params: {};
// 无时长下限：切点跟配音句读与画面动作走；只设单镜硬上限，超限须声明例外。
const shotDurLimit = limits.maxShotDur;
if (len > shotDurLimit + EPS && !isStr(params.longShotReason)) {
ruleError('shotDuration', `${name}（${type}）：时长 ${fmtS(len)} 超过单镜上限 ${shotDurLimit}s（a=${fmtS(shot.a)}、b=${fmtS(shot.b)}）；确有信息推进的长镜（文件证据/谈判等）写 params.longShotReason 声明例外`);
} else if (len > limits.longShotWarn && !isStr(params.progression) && !isStr(params.longShotReason)) {
warnings.push(`${name}（${type}）：时长 ${fmtS(len)} 偏长（>${limits.longShotWarn}s）且未写 params.progression，交审时确认镜内持续有动作/叠层推进，不是静态停留`);
}
// 版式硬拦：禁止小窗/左右分栏；低清档案走 layout=archive（同源模糊铺满+约70%宽清晰主画面+下部叠层条）。
if (FORBIDDEN_LAYOUTS.has(params.layout)) {
ruleError('windowLayout', `${name}（${type}）：params.layout="${params.layout}" 是小窗/分栏版式，禁止使用；低清档案用 layout="archive"，数据/示意用半透明面板叠全幅实拍`);
}
if (params.layout === 'archive' && type !== 'footage' && type !== 'photo') {
errors.push(`${name}（${type}）：params.layout="archive" 只用于 footage/photo 档案镜`);
}
if (params.stripRows !== undefined && (!Array.isArray(params.stripRows) || params.stripRows.length > 4
  || params.stripRows.some(r => !r || typeof r !== 'object' || !isStr(r.label)))) {
errors.push(`${name}（${type}）：params.stripRows 须为至多 4 项 [{label,value,unit?,hot?,loss?}]（档案镜下部叠层条）`);
}
if (params.panelAlpha !== undefined && !(isNum(params.panelAlpha)
    && params.panelAlpha >= limits.panelAlphaMin && params.panelAlpha <= limits.panelAlphaMax)) {
errors.push(`${name}（${type}）：params.panelAlpha=${params.panelAlpha} 非法，须在 ${limits.panelAlphaMin}–${limits.panelAlphaMax}（半透明面板叠实拍，既读得清数字、又看得见实拍主体）`);
}
if (isNum(params.bgFrames) && !isStr(params.bgAsset) && !isStr(params.backgroundAsset) && !isStr(shot.asset)) {
errors.push(`${name}（${type}）：params.bgFrames 无 bgAsset 底图引用，底图字段不完整（bgAsset 写帧序列前缀/图片路径，bgFrames 写帧数）`);
}
if (params.compositionKey !== undefined && !isStr(params.compositionKey)) {
errors.push(`${name}（${type}）：params.compositionKey 须为非空字符串（构图标识，如「河道/航拍俯角/左裁」）`);
}
if (params.bgGrade !== undefined && !VISUAL_GRADES.has(params.bgGrade)) {
errors.push(`${name}（${type}）：params.bgGrade=${params.bgGrade} 须为 A/B/C（叠层底图相关性；C 级底图不计主体影像占比）`);
}
// 纯图形镜硬拦（新工程）：数据/示意/标题/片尾/custom/effect 须有全幅影像底，
// 文件证据与地图本身是影像主体不在此列；确须纯图形写 graphicReason 声明。
const needsImageBg = OVERLAY_TYPES.has(type) || isCustomType(type);
const satelliteEffect = pack.id === 'satellite-briefing' && type === 'effect';
if (needsImageBg && !satelliteEffect && !hasImageBackground(shot) && !isStr(params.graphicReason)) {
const msg = `${name}（${type}）：无全幅影像底（params.bgAsset/bgFrames），会成为纯色/纯图形镜；数据与示意一律半透明面板叠实拍，确须纯图形写 params.graphicReason 说明理由`;
if (requireVisual) ruleError('pureGraphic', msg); else warnings.push(`${msg}（有 visualPlan 且 stage>=4 的新工程硬拦）`);
}
if (shot.grade !== undefined && !VISUAL_GRADES.has(shot.grade)) {
errors.push(`${name}：字段 grade=${shot.grade} 须为 A（证据）/B（机制与具体任务）/C（氛围）`);
}
if (shot.sceneTag !== undefined && !isStr(shot.sceneTag)) {
errors.push(`${name}：字段 sceneTag 须为非空字符串（同类场景标签，如「城市全景」）`);
}
if (shot.grade === 'C' && !isStr(shot.sceneTag)) {
errors.push(`${name}：C 级氛围镜须写 sceneTag（同类氛围按标签计数，防换文件绕上限）`);
}
// 静态短停 ≤3s：photo 无推镜/平移、freeze 定格
const hasMotion = params.motion === true || Array.isArray(params.pan)
|| (Array.isArray(params.zoom) && params.zoom.length === 2 && Math.abs(params.zoom[1] - params.zoom[0]) > 0.01);
if ((type === 'freeze' || (type === 'photo' &&!hasMotion)) && len > limits.maxStaticDur + EPS) {
warnings.push(`${name}（${type}）：静态画面停留 ${fmtS(len)} > 参考 ${limits.maxStaticDur}s，交审时确认这段停留有叙事理由（读文件/呼吸/定格提问），不是画面没着落`);
}
const refs = collectAssetRefs(shot);
const asset = shot.asset?? params.asset;
if (ASSET_REQUIRED.has(type) &&!asset &&!params.frames &&!params.bgFrames) {
errors.push(`${name}（${type}）：字段 asset 缺失（${type === 'footage'? '帧序列前缀': '图片路径'}必填）`);
}
if (isCustomType(type) && params.footage === true && refs.length === 0) {
errors.push(`${name}（${type}）：params.footage=true 声称实拍底但无素材引用（asset/frames/bgFrames），不计入主体影像占比且报错`);
}
if (type === 'split' || type === 'grid') {
const panels = params.panels;
if (!Array.isArray(panels) || panels.length < 2) {
errors.push(`${name}（${type}）：字段 params.panels 必须是至少 2 个面板的数组`);
} else panels.forEach((p, j) => {
if (!p?.asset &&!p?.frames) errors.push(`${name}（${type}）：params.panels[${j}] 缺 asset/frames，该面板将是空底`);
});
}
// credit/source 硬校验：CC BY 必 credit，数据镜头必 source，带素材的镜头必 credit
const credit = shot.credit?? params.credit;
const source = shot.source?? params.source;
const licenseText = `${credit?? ''} ${source?? ''} ${shot.license?? params.license?? ''}`;
if (/cc\s*by/i.test(licenseText) &&!isStr(credit)) {
errors.push(`${name}（${type}）：素材为 CC BY 必须有 credit 上屏署名（作者 · CC BY x.x）`);
} else if ((CREDIT_EXPECTED.has(type) || refs.length > 0) &&!isStr(credit)) {
// 公有领域/CC0 只首次上屏：同来源前面镜已署名，本镜可不带 credit。
const pdAlreadyCredited = pdSourcesSeen.has(String(source ?? '').trim())
|| (PD_RE.test(licenseText) && [...pdSourcesSeen].some(k => k && licenseText.includes(k)));
if (!pdAlreadyCredited) {
errors.push(`${name}（${type}）：字段 credit 缺失（素材出处/授权须上屏，如「作者 · CC BY 4.0」或「NASA · 公有领域」；示意只写「示意图」；公有领域同来源已在前面镜头署名时本镜可省）`);
}
}
if (isStr(credit) && PD_RE.test(credit)) {
const key = credit.trim();
if (creditSeen.has(key)) {
warnings.push(`${name}（${type}）：公有领域署名「${credit}」已在前面镜头上屏，只首次上屏即可，本镜 credit 可去掉`);
} else {
creditSeen.add(key);
pdSourcesSeen.add(key.split('·')[0].trim());
if (isStr(source)) pdSourcesSeen.add(source.trim());
}
}
// 画面文字不重复：署名不写无信息量的话，来源标签不与右上署名重复同一来源
if (isStr(credit) && /本片绘制|代码绘制|无第三方版权/.test(credit)) {
errors.push(`${name}（${type}）：credit「${credit}」含无信息量表述；示意只写「示意图」，实拍写来源与许可证`);
}
if (isStr(credit) && [...credit.trim()].length > 48) {
warnings.push(`${name}（${type}）：credit「${credit}」偏长（${[...credit.trim()].length} 字，参考 ≤48 字）；署名准确优先于字数，交审时确认右上 chip 放得下`);
}
if (isStr(credit) && isStr(source) && credit.trim() === source.trim()) {
errors.push(`${name}（${type}）：source 与 credit 重复同一来源「${credit}」；同一信息只出现一次，删其一`);
}
const customData = isCustomType(type)
&& (Array.isArray(params.rows) || Array.isArray(params.points) || Array.isArray(params.items) || isNum(params.value));
if ((SOURCE_EXPECTED.has(type) || customData) &&!isStr(source)) {
errors.push(`${name}（${type}）：字段 source 缺失（数据/文件镜头须有来源标签，如「USDA NASS · 2026.08.03」）`);
}
// params.events / params.foley 声音禁令 + 白名单（防任意塞 whoosh）
if (params.transition && !pack.transitions.includes(params.transition)) {
errors.push(`${name}：params.transition="${params.transition}" 不在 ${pack.id} 包转场集 ${pack.transitions.join('/')} 内`);
}
checkEventList(params.events, `${name} params.events`, errors, warnings, pack.sound, soundExceptions);
checkEventList(params.foley, `${name} params.foley`, errors, warnings, pack.sound, soundExceptions);
// 效果参数校验（type:effect 必写编号；A02/C04/J03 增强参数；fail-closed）。
// K09 拟音白名单/禁令与声音口径一致：警告或声明例外，不硬拦。
for (const e of validateEffectParams(shot, {
onSoundIssue: (msg, cueType) => {
if (!soundExceptions.has(cueType)) warnings.push(msg);
},
})) errors.push(e);
}

function checkCaption(cap, i, ctx) {
const { errors, warnings, dur, pack = PACKS[DEFAULT_PACK], voiceLang = ''} = ctx;
const chineseVoice = /^(cmn|zh)/i.test(String(voiceLang || ''));
const limits = pack.validation.limits;
const captionParams = ctx.captionParams || pack.caption.params;
const name = `字幕 ${cap?.id?? `#${i}`}`;
if (!cap || typeof cap!== 'object') { errors.push(`${name}：必须是对象`); return;}
if (!isStr(cap.id) &&!isNum(cap.id)) errors.push(`${name}：字段 id 缺失`);
const hasTimes = isNum(cap.t0) && isNum(cap.t1);
if (cap.textOnly === true) {
if (cap.clause) errors.push(`${name}：同时有 textOnly 与 clause，二选一`);
if (!hasTimes) errors.push(`${name}（textOnly 无配音拍）：必须自带 t0/t1`);
} else if (!cap.clause) {
errors.push(`${name}：缺 clause 锚点——字幕输入只接受 clause，手写 t0/t1 不作数（无配音拍须显式 textOnly:true）`);
}
if (hasTimes) {
if (cap.t0 < -EPS) errors.push(`${name}：字段 t0=${fmtS(cap.t0)} 为负`);
if (cap.t1 <= cap.t0) errors.push(`${name}：字段 t1=${fmtS(cap.t1)} 不大于 t0=${fmtS(cap.t0)}`);
else if (cap.t1 - cap.t0 < limits.minCaptionDur - EPS && !cap.dwellException) {
warnings.push(`${name}：停留 ${fmtS(cap.t1 - cap.t0)} < 参考 ${limits.minCaptionDur}s，交审时确认读得完（短分句/连续口播封顶属正常，不为凑停留改文案）`);
}
if (isNum(dur) && cap.t1 > dur + 0.01) errors.push(`${name}：字段 t1=${fmtS(cap.t1)} 超过 meta.dur=${fmtS(dur)}`);
}
if (!isStr(cap.zh)) { errors.push(`${name}：字段 zh 缺失或为空`); return;}
// 英文行随配音语言：英文配音必填口播原句；中文配音不强制（写了照常查 fit）。
if (!isStr(cap.en) && !chineseVoice) errors.push(`${name}：字段 en 缺失（英文配音时英文行应为口播原句，一行，必填；中文配音可缺省）`);
const zh = cap.zh;
const opens = (zh.match(/\{/g) || []).length, closes = (zh.match(/\}/g) || []).length;
if (opens!== closes) errors.push(`${name}：字段 zh 高亮括号不配对（{ 共 ${opens} 个、} 共 ${closes} 个）：「${zh}」`);
if (/\{\s*\}/.test(zh)) errors.push(`${name}：字段 zh 有空高亮 {}：「${zh}」`);
const { chunks, keywords, plain} = parseCaptionZh(zh);
if (keywords.length === 0 && cap.textOnly!== true) {
warnings.push(`${name}：字段 zh 无关键词高亮（有明确关键词才标 {关键词}，可多个；过渡/结论句无关键词可不标，不为凑高亮随便圈词）`);
}
chunks.forEach((c, j) => {
if (!c.plain.trim()) errors.push(`${name}：字段 zh 第 ${j + 1} 个语块为空（分块不能有空块）：「${zh}」`);
});
if (chunks.length < limits.minChunks || chunks.length > limits.maxChunks) {
errors.push(`${name}：字段 zh 有 ${chunks.length} 个语块，应为 ${limits.minChunks}–${limits.maxChunks} 个（标点分块）：「${zh}」`);
}
const chars = [...plain].length;
// fit 保守估算：估算宽 × 安全系数后仍须 ≥ minFit 下限，防实测渲染缩得比下限更小
const width = estimateZhWidth(zh, cap.big, captionParams) * limits.fitSafetyZh;
const fit = Math.min(1, captionParams.maxLineWidth / Math.max(1, width));
if (fit < captionParams.minFit) {
errors.push(`${name}：字段 zh 一行保守估算宽 ${Math.round(width)}px（含 ${limits.fitSafetyZh} 安全系数），缩小到下限 ${captionParams.minFit}（约 ${Math.round(captionParams.zhSize * captionParams.minFit)}px）仍超可用 ${captionParams.maxLineWidth}px（去标记 ${chars} 字），一行放不下：「${plain}」（保语义改写，或按自然语义停顿分条，交审确认）`);
} else if (fit < 1) {
warnings.push(`${name}：字段 zh 一行保守估算宽 ${Math.round(width)}px 超可用 ${captionParams.maxLineWidth}px，按长句缩小规则等比缩小到约 ${Math.round(captionParams.zhSize * (cap.big || 1) * fit)}px（fit=${fit.toFixed(2)}，英文同步）保持一句一条，不拆句：「${plain}」`);
} else if (chars > limits.maxZhChars) {
warnings.push(`${name}：字段 zh 去标记 ${chars} 字，超过约 ${limits.maxZhChars} 字（估算宽 ${Math.round(width)}px 尚可一行），确认读得完：「${plain}」`);
}
if (isStr(cap.en)) {
const enW = estimateEnWidth(cap.en, captionParams) * limits.fitSafetyEn;
const enFit = Math.min(1, captionParams.maxLineWidth / Math.max(1, enW));
if (enFit < captionParams.minFit) {
errors.push(`${name}：字段 en 一行保守估算宽 ${Math.round(enW)}px，缩小到下限仍超可用 ${captionParams.maxLineWidth}px，一行放不下：「${cap.en}」（按口播分句的自然停顿分条，交审确认）`);
} else if (enFit < 1) {
warnings.push(`${name}：字段 en 一行保守估算宽 ${Math.round(enW)}px，按长句缩小规则等比缩小（fit=${enFit.toFixed(2)}）保持一句一条：「${cap.en}」`);
}
}
if (cap.big!= null && (!isNum(cap.big) || cap.big <= 0 || cap.big > 1.6)) {
errors.push(`${name}：字段 big=${cap.big} 不合理（应为 0–1.6 的字号倍率，结论句 行约 1.25）`);
}
}

/**
* 只校验字幕与主题（编辑器保存前用）：复用 checkCaption 与 resolveTheme，
* 不查镜头/占比/配音审计——那些在正式 validate 时查，保存时拦住的是
* 改完就渲不出来的字幕与主题错误。返回 errors 数组（空 = 通过）。
*/
export function validateCaptionsAndTheme(film) {
const errors = [], warnings = [];
const resolved = packOf(film?.meta, {});
if (resolved.error) errors.push(resolved.error);
const pack = resolved.pack || PACKS[DEFAULT_PACK];
const resolvedTheme = resolveTheme(film, pack);
for (const e of resolvedTheme.errors) errors.push(e);
const captionParams = resolvedTheme.theme ? resolvedTheme.theme.caption : pack.caption.params;
const dur = isNum(film?.meta?.dur) ? film.meta.dur : null;
const captions = Array.isArray(film?.captions) ? film.captions : [];
if (!Array.isArray(film?.captions)) errors.push('film.captions 必须是数组');
captions.forEach((cap, i) => checkCaption(cap, i, { errors, warnings, dur, pack, captionParams, voiceLang: film?.voice?.config?.lang }));
return errors;
}

/**
* 校验整片 film.json（可传源 film 或 compileCaptions 编译后的 film；
* 生产路径 tools/cn.py 传编译后 film 并另跑 captionTimingErrors 词级审计）。
* 返回 {ok, errors[], warnings[], stats}。硬拦（errors）只含机器能核且真有害的：
* 主体影像占比下限（包下限或规划审定 approvedSubjectRatio，防纯图形堆满）、
* C 级氛围占比上限（防通用画面垫片）、单镜上限（longShotReason 例外）、
* 纯色/纯图形镜、小窗分栏、同构图重复、镜头空档/首末无画面、同素材重叠源时间段、
* credit/source（CC BY 必署名）、字幕 clause/语块 1–3/fit 保守下限、
* 英文配音 en 必填、voice.starts 覆盖 clause 行、等级完整性。
* 风格配额只警告（warnings，分镜交审报分布）：长镜未写推进/静态/切点网格/
* 纯图形连续（文件证据不计）/同素材处数/C 同类镜数/客串超额/无高亮/停留不足/
* 声音禁令与白名单外（music.soundExceptions 声明例外可免）/署名偏长与公有领域重复上屏。
*/
export function validateFilm(film, opts = {}) {
const errors = [], warnings = [];
// 例外声明：meta.restoreExceptions=[{rule,reason}] 显式声明时，指定硬规则降为警告并留痕（不得为过校验改画面）
const restoreEx = new Map((Array.isArray(film?.meta?.restoreExceptions)?film.meta.restoreExceptions:[])
  .filter(e=>e&&typeof e.rule==='string'&&typeof e.reason==='string'&&e.reason.trim())
  .map(e=>[e.rule,e.reason]));
const ruleError=(rule,msg)=>{ if(restoreEx.has(rule)) warnings.push(`例外声明[${rule}] ${msg}（声明：${restoreEx.get(rule)}）`); else errors.push(msg); };
const stats = { shotCount: 0, captionCount: 0,
  gradeDur: { A: 0, B: 0, C: 0, ungraded: 0 },
  gradeRatio: { A: 0, B: 0, C: 0, ungraded: 0 },
  atmosphereDur: 0, atmosphereRatio: 0, atmosphereSceneCounts: {},
  diagramDur: 0, maxDiagramRun: 0, imageSubjectDur: 0, imageSubjectRatio: 0, pureGraphicDur: 0};
if (!film || typeof film!== 'object' || Array.isArray(film)) {
return { ok: false, errors: ['film 必须是对象（film.json 根）'], warnings, stats};
}
if (film.version!== 1) errors.push(`film.version=${film.version}，应为 1`);
const meta = film.meta;
if (!meta || typeof meta!== 'object') {
errors.push('film.meta 缺失（须含 titleZh/titleEn/bugZh/dur/fps/width/height；bugTopicZh 可选，缺省用 titleZh）');
} else {
for (const f of ['titleZh', 'titleEn', 'bugZh']) {
if (!isStr(meta[f])) errors.push(`meta.${f} 缺失或为空`);
}
if (!isNum(meta.dur) || meta.dur <= 0) errors.push(`meta.dur=${meta.dur}，必须是正数秒`);
if (meta.voicePlaceholder === true) {
errors.push('meta.voicePlaceholder=true：占位配音不许校验/渲染/交付，删标记并跑 cn.py voice 生成真配音+ASR');
}
if (meta.fps!== 30) errors.push(`meta.fps=${meta.fps}，字幕新闻规范为 30`);
if (meta.width!== 1920 || meta.height!== 1080) {
errors.push(`meta.width/height=${meta.width}×${meta.height}，字幕新闻只做横屏 1920×1080，版式参数按此规范`);
}
}
const dur = isNum(meta?.dur)? meta.dur: null;
// 风格包：meta.pack 选包；未知包硬报错，
// 其余校验按默认包继续收集（fail-closed，不静默放行）。
const resolved = packOf(meta, opts);
if (resolved.error) errors.push(resolved.error);
const pack = resolved.pack || PACKS[DEFAULT_PACK];
// 主题配置：film.theme 整份副本严格校验（缺字段/类型错/未知字段报错），
// fit 等字幕校验读副本参数；缺 theme 报错（resolveTheme 说明补法）。
const resolvedTheme = resolveTheme(film, pack);
for (const e of resolvedTheme.errors) errors.push(e);
const captionParams = resolvedTheme.theme ? resolvedTheme.theme.caption : pack.caption.params;
const limits = pack.validation.limits;
stats.pack = pack.id;
const hasVisualPlan = checkVisualPlan(film, errors);
if (!hasVisualPlan && isNum(meta?.stage) && meta.stage >= 3) {
errors.push('film.visualPlan 缺失：stage>=3 的新工程须先有素材规划（构图池/相关性/下载预算）再进分镜，不许跳过规划直接排镜');
}
const requireVisual = hasVisualPlan && isNum(meta?.stage) && meta.stage >= 4;
checkMusic(film, dur, errors, warnings, pack);
// 显式声明区间：blackFrames（有意黑场）/ flickerAllow（有意闪烁）
// 格式 [{a,b,reason}]，check 逐帧检测据此放行；格式非法硬报错。
for (const key of ['blackFrames', 'flickerAllow']) {
if (film[key] === undefined) continue;
if (!Array.isArray(film[key])) { errors.push(`film.${key} 须为 [{a,b,reason}] 数组`); continue; }
film[key].forEach((r, i) => {
if (!r || typeof r !== 'object' || !isNum(r.a) || !isNum(r.b) || r.a < 0 || r.b <= r.a
    || !isStr(r.reason)) {
errors.push(`film.${key}[${i}] 非法：须 {a,b,reason} 且 0≤a<b、reason 必填`);
} else if (dur && r.b > dur + 0.05) {
errors.push(`film.${key}[${i}] b=${fmtS(r.b)} 超出片长 ${fmtS(dur)}`);
}
});
}
if (film.voice?.pause !== undefined) {
errors.push('film.voice.pause 已删除：句间停顿只走现行区间规则（见第 2 步），删掉该字段重跑 cn.py voice');
}
if (film.voice?.noCaption !== undefined) {
errors.push('film.voice.noCaption 已合并进 noCaptionLines（一字段两种条目：lineId 字符串或 {line,startWord,endWord}），改名后重跑 validate');
}
if (meta?.cover?.overlayTitle !== undefined) {
errors.push('meta.cover.overlayTitle 已删除：封面只取首页完成帧原帧、不叠标题，删掉该字段');
}

const shots = film.shots;
if (!Array.isArray(shots) || shots.length === 0) {
errors.push('film.shots 必须是非空数组');
} else {
stats.shotCount = shots.length;
const seen = new Set();
const bpm = isNum(film.music?.bpm) && film.music.bpm >= 40 && film.music.bpm <= 240
? film.music.bpm : (pack.sound.music.bpm || 120);
const shotCtx = { errors, warnings, dur, pack, bpm, cutGrid: 60 / bpm,
soundExceptions: soundExceptionTypes(film, []), creditSeen: new Set(), pdSourcesSeen: new Set(), gridWarned: new Set(), requireVisual, ruleError };
shots.forEach((s, i) => {
if (s?.id!= null) {
if (seen.has(String(s.id))) errors.push(`镜头 ${s.id}：字段 id 重复`);
seen.add(String(s.id));
}
checkShot(s, i, shotCtx);
});
// 递增、不重叠、空档、首末画面
for (let i = 1; i < shots.length; i++) {
const prev = shots[i - 1], cur = shots[i];
if (!isNum(prev?.a) ||!isNum(prev?.b) ||!isNum(cur?.a) ||!isNum(cur?.b)) continue;
if (cur.a < prev.a - EPS) {
errors.push(`镜头 ${cur.id?? `#${i}`}：字段 a=${fmtS(cur.a)} 小于上一镜 ${prev.id?? `#${i - 1}`} 的 a=${fmtS(prev.a)}，镜头须按时间递增`);
} else if (cur.a < prev.b - EPS) {
errors.push(`镜头 ${cur.id?? `#${i}`}：字段 a=${fmtS(cur.a)} 与上一镜 ${prev.id?? `#${i - 1}`}（b=${fmtS(prev.b)}）重叠`);
} else if (cur.a > prev.b + 0.01) {
errors.push(`镜头 ${prev.id?? `#${i - 1}`} 与 ${cur.id?? `#${i}`} 之间有 ${fmtS(cur.a - prev.b)} 空档（${fmtS(prev.b)}–${fmtS(cur.a)} 无画面，黑帧来源）`);
}
}
if (isNum(shots[0]?.a) && shots[0].a > 0.01) {
errors.push(`首镜 ${shots[0].id?? '#0'} 的 a=${fmtS(shots[0].a)}，片头有 ${fmtS(shots[0].a)} 无画面`);
}
const last = shots[shots.length - 1];
if (dur && isNum(last?.b) && last.b < dur - 0.01) {
errors.push(`末镜 ${last.id?? ''} 的 b=${fmtS(last.b)} 小于 meta.dur=${fmtS(dur)}，片尾有 ${fmtS(dur - last.b)} 无画面`);
}
// a/b 子镜同 origin 连续合计同单镜上限（拆子镜绕上限堵死）
let originRun = null, originDur = 0, originFrom = null;
for (const s of shots) {
if (!isNum(s?.a) ||!isNum(s?.b)) continue;
const origin = shotOrigin(s);
const len = Math.max(0, s.b - s.a);
if (origin && origin === originRun) {
originDur += len;
if (originDur > limits.maxShotDur + EPS && originDur - len <= limits.maxShotDur + EPS
  && !isStr(originFrom.params?.longShotReason) && !isStr(s.params?.longShotReason)) {
ruleError('shotDuration', `镜头 ${originFrom.id?? ''} 起同 origin（${origin.replace(/^id:/, '')}）子镜连续合计 ${fmtS(originDur)} > 单镜上限 ${limits.maxShotDur}s；拆子镜不绕上限，确为长镜写 params.longShotReason`);
}
} else { originRun = origin; originDur = origin? len: 0; originFrom = s;}
}
// 同构图全片最多 1 次：compositionKey 重复硬拦；新工程主体影像镜必填构图标识。
const compositionUses = new Map();
for (const s of shots) {
const key = s?.params?.compositionKey;
if (isStr(key)) {
const k = key.trim();
if (!compositionUses.has(k)) compositionUses.set(k, []);
compositionUses.get(k).push(s);
} else if (requireVisual && (isFootageShot(s) || s?.type === 'document')) {
errors.push(`镜头 ${s.id?? ''}（${s.type}）：缺 params.compositionKey（构图标识，如「河道/航拍俯角/左裁」；同构图全片最多 1 次，靠它查重）`);
}
}
for (const [key, uses] of compositionUses) {
if (uses.length > 1) {
ruleError('compositionRepeat', `构图「${key}」在镜头 ${uses.map(u => u.id?? '?').join('、')} 重复出现 ${uses.length} 次：同素材同构图全片最多 1 次，第二次必须换源段并换裁切构图（compositionKey 随之改）`);
}
}
// 素材重复：同素材须不同源时间段+不同裁切构图；处数超参考只警告
const assetUses = new Map(); // key -> [{shot, segment, value}]
// 卫星测量镜头（E06–E11）：同素材不同期影像（date 不同）是测量本身，不计复用；
// 同一素材同一期重复出现仍计入上限。期别取该引用所在节点的 date（E09 取 altitudeKm）。
const satRefKey = (s, r) => {
if (!(pack.validation.reuseExemptEffects || []).includes(s.params?.effect)) return r.value;
const p = s.params || {};
let period = p.date ?? '';
const m = r.path.match(/^params\.(before|after)\./);
const pl = r.path.match(/^params\.plates\[(\d+)\]\./) || r.path.match(/^params\.plates\.(\d+)\./);
if (m) period = p[m[1]]?.date ?? '';
else if (pl) period = p.plates?.[Number(pl[1])]?.date ?? p.plates?.[Number(pl[1])]?.altitudeKm ?? '';
return `${r.value}|${period}`;
};
for (const s of shots) {
const refs = collectAssetRefs(s);
const perShot = new Map();
for (const r of refs) { const k = satRefKey(s, r); perShot.set(k, { count: (perShot.get(k)?.count || 0) + 1, value: r.value }); }
for (const [key, { count, value }] of perShot) {
if (count > 1 && s.params?.compareSameAsset!== true) {
errors.push(`镜头 ${s.id?? ''}：素材 "${value}" 在同一时间段内出现 ${count} 处（同镜多面板/多引用重复）；确为同素材对比须显式 params.compareSameAsset=true`);
}
if (!assetUses.has(key)) assetUses.set(key, []);
assetUses.get(key).push({ shot: s, segment: shotSegment(s), value });
}
}
for (const [key, uses] of assetUses) {
const value = uses[0]?.value ?? key;
if (uses.length > limits.maxAssetUses) {
warnings.push(`素材 "${value}" 全片使用 ${uses.length} 处（镜头 ${uses.map(u => u.shot.id?? '?').join('、')}），超过参考上限 ${limits.maxAssetUses} 处，交审时确认每次源段与构图都不同、不是同一画面反复垫时长`);
}
const footageUses = uses.filter(u => u.shot.type === 'footage' || u.shot.params?.frames || u.shot.params?.bgFrames);
if (footageUses.length > 1) {
for (let i = 0; i < footageUses.length; i++) {
if (!footageUses[i].segment) {
errors.push(`素材 "${value}" 在镜头 ${footageUses[i].shot.id?? ''} 复用但未标源时间段（params.srcRange:[起,止] 或 srcIn/srcOut），无法核每次用不同时间段`);
}
for (let j = i + 1; j < footageUses.length; j++) {
const a = footageUses[i].segment, b = footageUses[j].segment;
if (a && b && a[0] < b[1] - EPS && b[0] < a[1] - EPS) {
ruleError('assetReuse',`素材 "${value}" 在镜头 ${footageUses[i].shot.id?? ''} 与 ${footageUses[j].shot.id?? ''} 使用了重叠的源时间段 [${a}] / [${b}]，每次须用不同时间段`);
}
const cropSig = u => {
const p = u.shot.params || {};
const sig = p.crop ?? p.focus ?? null;
return sig == null ? null : JSON.stringify(sig);
};
const ca = cropSig(footageUses[i]), cb = cropSig(footageUses[j]);
if (ca && cb && ca === cb) {
ruleError('compositionRepeat', `素材 "${value}" 在镜头 ${footageUses[i].shot.id?? ''} 与 ${footageUses[j].shot.id?? ''} 裁切构图相同（${ca}）：同素材第二次必须换源段并换裁切构图`);
}
}
}
}
}
// 相关性分布 + 主体影像占比 + 纯图形连续时长（含 custom）
const requireGrades = requireVisual;
let run = 0, runFrom = null;
for (const s of shots) {
if (!isNum(s?.a) ||!isNum(s?.b)) continue;
const len = Math.max(0, s.b - s.a);
if (requireGrades && s.grade === undefined) {
errors.push(`镜头 ${s.id?? ''}：缺 grade（有 visualPlan 且 stage>=4 的新工程须逐镜标 A/B/C 相关性等级）`);
}
const gradeKey = VISUAL_GRADES.has(s.grade) ? s.grade : 'ungraded';
stats.gradeDur[gradeKey] += len;
if (s.grade === 'C') {
stats.atmosphereDur += len;
if (isStr(s.sceneTag)) {
const tag = s.sceneTag.trim();
stats.atmosphereSceneCounts[tag] = (stats.atmosphereSceneCounts[tag] || 0) + 1;
}
}
if (isRelevantFootageShot(s)) stats.imageSubjectDur += len;
if (isDiagramShot(s)) stats.pureGraphicDur += len;
if (isDiagramShot(s)) stats.diagramDur += len;
if (isDiagramRunShot(s)) {
if (run === 0) runFrom = s;
run += len;
if (run > stats.maxDiagramRun) stats.maxDiagramRun = run;
if (run > limits.maxDiagramRun + EPS && run - len <= limits.maxDiagramRun + EPS) {
warnings.push(`自镜头 ${runFrom.id?? ''} 起纯图形镜头（无影像底的数据/示意，文件证据镜不计）连续 ${fmtS(run)}（参考 ≤${limits.maxDiagramRun}s），交审时确认每镜都有新信息推进，不是幻灯片连排`);
}
} else if (s.type !== 'document' && !['D02', 'D04'].includes(s.params?.effect)) { run = 0; runFrom = null;}
}
if (dur) {
stats.imageSubjectRatio = stats.imageSubjectDur / dur;
stats.atmosphereRatio = stats.atmosphereDur / dur;
for (const k of Object.keys(stats.gradeDur)) stats.gradeRatio[k] = stats.gradeDur[k] / dur;
if (stats.atmosphereRatio > limits.maxAtmosphereRatio + EPS) {
ruleError('atmosphereRatio',`C 级氛围画面占比 ${Math.round(stats.atmosphereRatio * 100)}%（${fmtS(stats.atmosphereDur)}/${fmtS(dur)}），超过上限 ${Math.round(limits.maxAtmosphereRatio * 100)}%：氛围只做开场/转场，换成证据、机制或具体任务画面，不拿通用镜头垫时长`);
}
for (const [tag, count] of Object.entries(stats.atmosphereSceneCounts)) {
if (count > limits.maxAtmosphereSceneShots) {
warnings.push(`C 级氛围同类「${tag}」${count} 镜，超过参考上限 ${limits.maxAtmosphereSceneShots} 镜，交审时确认不是同类通用场景扎堆垫片（C 级总占比上限仍硬拦）`);
}
}
// 主体影像下限硬拦（防纯图形堆满）：新工程（visualPlan+stage>=4）或已批准占比时执行；
// 素材规划审定时用户批准的 approvedSubjectRatio 优先（抽象选题主体影像天然不足时
// 在规划表定，不许 Agent 自行放宽，也不许拿 C 级氛围凑）。
const approvedRatio = film.visualPlan?.approvedSubjectRatio;
const imageSubjectFloor = isNum(approvedRatio) && approvedRatio >= 0 && approvedRatio <= 1
? approvedRatio : limits.minImageSubjectRatio;
stats.imageSubjectFloor = imageSubjectFloor;
if ((requireVisual || isNum(approvedRatio)) && stats.imageSubjectRatio < imageSubjectFloor - EPS) {
ruleError('imageSubjectRatio',`主体影像占比 ${Math.round(stats.imageSubjectRatio * 100)}%（${fmtS(stats.imageSubjectDur)}/${fmtS(dur)}），低于${imageSubjectFloor === approvedRatio ? '规划审定批准' : ''}下限 ${Math.round(imageSubjectFloor * 100)}%（口径：A/B 级实拍/照片/档案及数据示意叠层底图占每镜主体，C 级氛围与文件证据镜不计；主体影像不足先在素材规划表报缺口与替代，用户批准的占比写 film.visualPlan.approvedSubjectRatio，不许无关画面凑占比）`);
}
}
}

if (Array.isArray(shots)) {
errors.push(...checkEffectCompat(shots, pack, opts.effects || EFFECTS, warnings));
}
// K04 两次真静默：声明窗口（镜内相对秒）须有 music.silences 绝对段覆盖，
// 否则画面说静默、混音层配乐不停（假静默）——硬报错
if (Array.isArray(shots)) {
const musicSils = Array.isArray(film.music?.silences) ? film.music.silences : [];
for (const shot of shots) {
if (shot?.params?.effect !== 'K04' || !isNum(shot.a)) continue;
for (const [i, sil] of (Array.isArray(shot.params.silences) ? shot.params.silences : []).entries()) {
if (!Array.isArray(sil) || !sil.every(isNum)) continue;
const [a, b] = [shot.a + sil[0], shot.a + sil[1]];
const covered = musicSils.some(r => Array.isArray(r) && r[0] <= a + 0.02 && r[1] >= b - 0.02);
if (!covered) {
errors.push(`镜头 ${shot.id ?? ''}（效果 K04）：静默窗口 [${a.toFixed(2)},${b.toFixed(2)}] 未被 music.silences 覆盖（真静默须同步声明绝对段，混音层据此硬停配乐）`);
void i;
}
}
}
}
const captions = film.captions;
if (!Array.isArray(captions)) {
errors.push('film.captions 必须是数组');
} else {
stats.captionCount = captions.length;
if (captions.length === 0) errors.push('film.captions 为空：字幕新闻无字幕等于没做，不许出片');
const seen = new Set();
captions.forEach((c, i) => {
if (c?.id!= null) {
if (seen.has(String(c.id))) errors.push(`字幕 ${c.id}：字段 id 重复`);
seen.add(String(c.id));
}
checkCaption(c, i, { errors, warnings, dur, pack, captionParams, voiceLang: film.voice?.config?.lang });
});
for (let i = 1; i < captions.length; i++) {
const prev = captions[i - 1], cur = captions[i];
if (!isNum(prev?.t0) ||!isNum(prev?.t1) ||!isNum(cur?.t0)) continue;
if (cur.t0 < prev.t0 - EPS) {
errors.push(`字幕 ${cur.id?? `#${i}`}：字段 t0=${fmtS(cur.t0)} 小于上一条 ${prev.id?? `#${i - 1}`} 的 t0=${fmtS(prev.t0)}，字幕须按时间递增`);
} else if (cur.t0 < prev.t1 - EPS) {
errors.push(`字幕 ${cur.id?? `#${i}`}：字段 t0=${fmtS(cur.t0)} 与上一条 ${prev.id?? `#${i - 1}`}（t1=${fmtS(prev.t1)}）重叠`);
}
}
// clause 覆盖连续性（无 words 时也能核的部份）：同行重叠/中间漏词
const noCaption = Array.isArray(film.voice?.noCaptionLines)? film.voice.noCaptionLines: [];
const noLines = new Set(noCaption.filter(x => typeof x === 'string'));
const noRanges = noCaption.filter(x => x && typeof x === 'object');
const exemptWord = (line, w) => noLines.has(line) || noRanges.some(r =>
String(r?.line) === line && Number.isInteger(r?.startWord) && Number.isInteger(r?.endWord)
&& w >= r.startWord && w <= r.endWord);
const rangesByLine = new Map();
for (const cap of captions) {
const c = cap?.clause;
if (!c || c.line == null ||!Number.isInteger(c.startWord) ||!Number.isInteger(c.endWord)) continue;
const line = String(c.line);
if (!rangesByLine.has(line)) rangesByLine.set(line, []);
rangesByLine.get(line).push({...c, capId: cap.id});
}
for (const [line, ranges] of rangesByLine) {
const sorted = [...ranges].sort((a, b) => a.startWord - b.startWord);
let expect = 0;
for (const r of sorted) {
if (r.startWord < expect) {
errors.push(`字幕 ${r.capId?? ''}：clause 与同行 "${line}" 前一条字幕词范围重叠（startWord=${r.startWord} < 已覆盖到 ${expect - 1}）`);
} else if (r.startWord > expect) {
const missing = [];
for (let w = expect; w < r.startWord; w++) if (!exemptWord(line, w)) missing.push(w);
if (missing.length) {
errors.push(`配音行 "${line}" 第 ${missing.join('、')} 词无字幕覆盖（clause 跳词）；无字幕段须在 film.voice.noCaptionLines 明确标记`);
}
}
expect = Math.max(expect, r.endWord + 1);
}
}
// voice.starts 覆盖全部 clause 行且顺序不倒退（与 lines/wav 的一致性由 cn.py 核）
const starts = film.voice?.starts;
const clauseLines = [...rangesByLine.keys()];
if (clauseLines.length) {
if (!starts || typeof starts!== 'object') {
errors.push('film.voice.starts 缺失（配音行混音起点必填，mix.py 与字幕编译共用同一来源）');
} else {
let prevStart = -Infinity, prevLine = null;
// 按字幕出现顺序核 starts 递增
const orderedLines = [];
for (const cap of captions) {
const line = cap?.clause?.line;
if (line!= null &&!orderedLines.includes(String(line))) orderedLines.push(String(line));
}
for (const line of orderedLines) {
if (!isNum(starts[line])) {
errors.push(`film.voice.starts 缺配音行 "${line}" 的混音起点（或非数字）`);
} else {
if (starts[line] < 0) errors.push(`film.voice.starts["${line}"]=${starts[line]} 为负`);
if (starts[line] < prevStart - EPS) {
errors.push(`film.voice.starts 顺序倒退："${line}" 起点 ${fmtS(starts[line])} 早于前一行 "${prevLine}" ${fmtS(prevStart)}（starts 须与实际混音顺序一致）`);
}
prevStart = starts[line]; prevLine = line;
}
}
}
}
// hook 英文行（params.en）与字幕卡同屏会互相遮挡：同一时段只能保留一套
if (Array.isArray(shots)) {
for (const shot of shots) {
const hookEn = shot?.params?.en;
if (shot?.type!== 'hook' ||!isStr(hookEn) ||!isNum(shot.a) ||!isNum(shot.b)) continue;
for (const cap of captions) {
if (!isNum(cap?.t0) ||!isNum(cap?.t1)) continue;
if (cap.t0 < shot.b - EPS && cap.t1 > shot.a + EPS) {
errors.push(`镜头 ${shot.id?? ''}（hook）：字段 params.en 与字幕 ${cap.id?? ''}（${fmtS(cap.t0)}–${fmtS(cap.t1)}）同时出现，两套英文行叠加且 hook 英文行会被中文大字幕遮挡；同一时段只能保留一套，删 params.en 或删该条字幕`);
}
}
}
}
}

stats.atmosphereDur = round3(stats.atmosphereDur);
for (const k of Object.keys(stats.gradeDur)) {
stats.gradeDur[k] = round3(stats.gradeDur[k]);
stats.gradeRatio[k] = round3(stats.gradeRatio[k]);
}
stats.diagramDur = round3(stats.diagramDur);
stats.maxDiagramRun = round3(stats.maxDiagramRun);
stats.imageSubjectDur = round3(stats.imageSubjectDur);
stats.imageSubjectRatio = round3(stats.imageSubjectRatio);
stats.pureGraphicDur = round3(stats.pureGraphicDur);
stats.atmosphereRatio = round3(stats.atmosphereRatio);
return { ok: errors.length === 0, errors, warnings, stats};
}
