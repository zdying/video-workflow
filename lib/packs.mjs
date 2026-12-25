// packs.mjs — 风格包与效果登记（单一来源，浏览器与 Node 共用，无外部依赖）。
//
// 风格包定整体语法：设计参数 tokens、字幕形态与参数、调色、转场集、
// 声音体系、校验阈值。效果只实现动作/结构，皮肤读包参数，不写死。
// 工程以 meta.pack 选包，不写用默认包；未知包一律报错，不回退默认。
// 规范全文见 docs/PACKS.md。

const freezeDeep = o => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    for (const v of Object.values(o)) freezeDeep(v);
    Object.freeze(o);
  }
  return o;
};

// ---------- 字幕新闻包的语法参数（两包共用同一份，变体包只换 tokens） ----------

// 字幕参数：语块错峰/入场/缩放/黄块展开/英文淡入/时钟提前与保留/版式坐标/色义。
const CAPTION_PARAMS = {
  chunkStagger: 0.22,   // 语块错峰（秒）
  chunkIn: 0.38,        // 单语块入场时长（秒）
  scaleFrom: 1.12,      // 入场缩放 1.12 → 1
  chunkEase: 'easeOutCubic', // 入场缓动；overshoot 0 = 无过冲
  overshoot: 0,
  highlightWipe: 0.30,  // 关键词黄块展开时长（秒）
  highlightDelay: 0.30, // 黄块起始延后（秒，相对本语块入场起点）
  enDelay: 0.10,        // 英文行相对字幕起点的延迟（秒）
  enFade: 0.40,         // 英文行淡入时长（秒）
  leadIn: 0.2,          // 字幕在开口前提前出现的秒数（clause 编译用）
  holdAfter: 0.4,       // 字幕在句末后多停留的秒数（clause 编译用）
  zhSize: 88, enSize: 44,
  x: 120, zhY: 948, enY: 1014, // 版式坐标
  maxLineWidth: 1680,
  minFit: 0.82,         // 长句等比缩小下限（88px→约72px，英文同步）
  chunkGap: 10, keywordGap: 10, keywordPad: 10, // 黄块实测宽 + 前后留距
  shadowBlur: 20, shadowOffsetY: 4, shadowColor: 'rgba(0,0,0,.6)', // 软阴影，单层防重影
  enShadowBlur: 12, enShadowColor: 'rgba(0,0,0,.7)',
  honey: '#FFC21A', ivory: '#F7F5EF', ink: '#0E0E0C',
  red: '#FF4A3D', grey: '#8D8B83', panel: '#151512', barDim: '#5E5C55',
};

// 转场固定集：集外转场（dissolve/pageTurn/flip3d 等）抛错。
const TRANSITIONS = [
  'hardCut',    // 默认硬切
  'flash',      // 转折/定格 1–2 帧白闪
  'cardSlide',  // 卡片入场（账本卡；背景静止，无速度线）
  'splitOpen',  // 分屏自中缝打开
  'gridRise',   // 网格面板错峰升起（0.1s 间隔）
  'punchIn',    // 推近主体 0.3s ease-out 至约 1.25×（定格/圈选）
  'mask',       // 照片自地图区域轮廓长出
  'bandWipe',   // J03 强调色带擦除（双镜合成，params.effect="J03" 声明）
];

// 调色：全片统一滤镜 + 白闪强度上限（白色覆盖起始不透明度 ≤0.30）。
const GRADE = {
  filter: 'contrast(1.07) saturate(0.92) brightness(0.98)',
  flash: { alphaMax: 0.30 },
};

// 声音体系：拟音白名单（校验口径）、引擎事件白名单（custom 镜 params.events
// 口径）、禁用声音 token、配乐口径。禁转场 whoosh、叮声/铃音类点缀、
// 只剩环境声；数字滚轮 counter/rattle 保留。
const SOUND = {
  allowedEvents: [
    'cut', 'slam', 'counter', 'rattle', 'shutter', 'focus', 'stamp', 'marker',
    'draw', 'paper', 'pop', 'tick', 'hit', 'card', 'end', 'click', 'thump',
  ],
  engineEvents: [
    'slam', 'counter', 'card', 'stamp', 'pop', 'shutter',
    'marker', 'tick', 'rattle', 'draw', 'paper', 'hit', 'cut', 'end',
  ],
  bannedTokens: [
    'whoosh', 'ding', 'bell', 'bells', 'chime', 'chimes', 'glockenspiel', 'vibraphone',
    'tubular', 'celesta', 'crotales', 'handbell', 'handbells', 'sleigh', 'jingle', 'jingles',
    'wind', 'ambience', 'ambient', 'roomtone',
  ],
  music: { bpm: 120, renderer: 'original-synth', samplerRequiresApproval: true },
};

// 校验阈值分两档：硬拦只留机器能核且真有害的（主体影像占比下限防纯图形
// 堆满、C 级氛围占比上限防通用画面垫片、单镜上限、纯色底/小窗分栏/同构图
// 重复、事实/权利/字体等）；其余风格配额（静态/停留/切点网格/客串/同素材
// 处数/同类氛围/示意连续）只报警告，分镜交审时报分布由用户判断。
const VALIDATION = {
  guestLimit: 2, // 客串效果全片参考上限（镜数），超额警告（guestReason 必填仍硬拦）
  limits: {
    maxShotDur: 10, // 单镜头硬上限（秒，全类型同口径），无 params.longShotReason 超限硬拦；a/b 子镜同 origin 连续合计同口径
    longShotWarn: 7, // 超过此值须在 params.progression 写明镜内推进（动作/叠层逐项/推镜），未写警告；无时长下限
    maxStaticDur: 3, // 静态短停参考上限（秒）：无推镜/平移的 photo、freeze，超限警告
    minCaptionDur: 1.8, // 字幕停留参考下限（秒）；且参考 ≥ 朗读时长 + 0.6（leadIn+holdAfter），不足警告
    maxZhChars: 14, // 中文去标记后字数上限（约），超限警告（fit 硬校验另行把关）
    minChunks: 1, maxChunks: 3, // 无标点整句一块合法
    minImageSubjectRatio: 0.85, // A/B 级主体影像（实拍/照片/档案/数据示意叠层底图）时长占比下限，硬报错；C 级与文件证据镜不计，规划审定批准值优先
    maxAtmosphereRatio: 0.2, // C 级氛围画面时长占全片上限，硬报错
    maxAtmosphereSceneShots: 3, // 同一 sceneTag 的 C 级氛围镜数参考上限，超限警告
    maxDiagramRun: 12, // 纯图形镜（无影像底的数据/示意，含 custom，文件证据镜不计）连续时长参考上限（秒），超限警告
    timingTolerance: 0.15, // 手写 t0/t1 与编译值、审计提前量/句后保留允许偏差（秒）
    // 切点网格不写死：随单片 film.music.bpm 推导（一拍 = 60/bpm 秒，默认 bpm 见 sound.music）
    cutGridTolerance: 0.02, // 切点网格容差（秒，约半帧@30fps）
    fitSafetyZh: 1.08, // fit 估算保守系数
    fitSafetyEn: 1.12, // 英文估算保守系数
    panelAlphaMin: 0.45, panelAlphaMax: 0.72, // params.panelAlpha 叠层面板透明度范围（渲染钳制读 tokens 同值）
    maxAssetUses: 5, // 同一素材源全片使用处数参考上限（须不同源段+不同裁切构图），超限警告；同构图重复硬拦
  },
};

// ---------- 设计参数 tokens（原 LOOKS 视觉预设） ----------

const LEDGER_TOKENS = {
  name: 'overlay', backdrop: 'overlay', placeholderBg: '#23221E',
  bgTop: '#151512', bgMid: '#151512', bgBottom: '#151512', // 叠层面板色/无底图回退色，不作整镜纯色底
  vignette: 0, starCount: 0, grainAlpha: 0, glowAlpha: 0,
  glowTeal: '#1E7A6B', glowBlue: '#2A5FA8', glowHoney: '#FFC21A',
  rowBandAlpha: 0,         // 无逐行半透明条带（与 params.panelAlpha 叠层面板透明度是两回事）
  overlayPanelColor: '#151512', overlayPanelAlpha: 0.62, // 账本/图表/示意半透明面板叠全幅实拍，实拍始终是主体
  overlayPanelAlphaMin: 0.45, overlayPanelAlphaMax: 0.72,
  archiveMainWidth: 0.70, archiveMainMaxHeight: 0.70, // 低清档案清晰主画面约 70% 宽，同源模糊铺满背景
  rowBarWidth: 8, rowHeight: 96, rowGap: 22,
  scanAlpha: 0, scanWidth: 90, scanPeriod: 4, // 无扫描光带
  accents: ['#FFC21A', '#FF4A3D', '#8D8B83', '#5E5C55'],
  atomRadius: 74, atomGlowRadius: 190, atomGlowAlpha: 0,
  particleColor: '#FFC21A', particleSize: 3.4, particleSlope: 0, particleAlpha: 0.98, particleGlow: 10,
  discGlow: 0, discTerminator: 0.26,
  fieldLineColor: 'rgba(247,245,239,.85)', fieldLineWidth: 3,
  routeColor: '#FFC21A', routeWidth: 6, routeGlowWidth: 0,
  paperTop: '#FFFFFF', paperBottom: '#FFFFFF', desk: '#23221E',
  highlightAlpha: 0.88,    // multiply 荧光（rgba(255,200,30,.88)）
  photoTint: '#000000', photoTintAlpha: 0, photoVignette: 0, photoGrain: 0,
  warm: 0.06, warmDocument: 0.04, // 6% 暖 soft-light，文件 4%
  pushFrom: 1, pushTo: 1.028,     // 照片推镜默认终点 1.025–1.03
  chip: 'rgba(14,14,12,.62)', chipLine: 'rgba(14,14,12,0)',
  sourceChip: 'rgba(14,14,12,.82)', creditChip: 'rgba(14,14,12,.5)',
  lowerChip: 'rgba(14,14,12,.78)',
  mark: '#FF4A3D', ok: '#FFC21A', effectPanel: 'rgba(247,245,239,.06)',
  effectLine: 'rgba(247,245,239,.28)', flipFace: '#23221E',
};

const AURORA_TOKENS = {
  name: 'aurora-night', backdrop: 'starfield', placeholderBg: '#101A30',
  bgTop: '#0A1226', bgMid: '#0B1020', bgBottom: '#04060E', // 深蓝渐变
  vignette: 0.55, starCount: 200, grainAlpha: 0.05, glowAlpha: 1,
  glowTeal: '#1E7A6B', glowBlue: '#2A5FA8', glowHoney: '#FFC21A',
  rowBandAlpha: 0.08, overlayPanelColor: '#0B1020', overlayPanelAlpha: 0.62,
  overlayPanelAlphaMin: 0.45, overlayPanelAlphaMax: 0.72, archiveMainWidth: 0.70, archiveMainMaxHeight: 0.70, rowBarWidth: 26, rowHeight: 96, rowGap: 22,
  scanAlpha: 0.16, scanWidth: 90, scanPeriod: 4,
  accents: ['#3DFF7A', '#FF5A5A', '#5AA2FF', '#FF8FD6', '#FFC21A'],
  atomRadius: 74, atomGlowRadius: 190, atomGlowAlpha: 0.55,
  particleColor: '#FFC21A', particleSize: 3.4, particleSlope: 0, particleAlpha: 0.98, particleGlow: 10,
  discGlow: 0.14, discTerminator: 0.26,
  fieldLineColor: 'rgba(120,200,255,0.85)', fieldLineWidth: 3,
  routeColor: '#FFC21A', routeWidth: 6, routeGlowWidth: 22,
  paperTop: '#FBF7EC', paperBottom: '#EFE6D2', desk: '#0B1020',
  highlightAlpha: 0.45,
  photoTint: '#0E2A3A', photoTintAlpha: 0.07, photoVignette: 0.30, photoGrain: 0.03,
  warm: 0.03, warmDocument: 0.035,
  pushFrom: 1.03, pushTo: 1.11,
  chip: 'rgba(8,14,30,.72)', chipLine: 'rgba(247,245,239,.16)',
  sourceChip: 'rgba(8,14,30,.72)', creditChip: 'rgba(8,14,30,.55)',
  lowerChip: 'rgba(8,14,30,.72)',
  mark: '#FF5A5A', ok: '#3DFF7A', effectPanel: 'rgba(120,200,255,.10)',
  effectLine: 'rgba(120,200,255,.40)', flipFace: '#16233F',
};


// ---------- 卫星简报包（Satellite Briefing） ----------
// 画面语法与字幕新闻不同，独立成包：分析层灰度调色、发丝标注、
// 扫描换图/甩镜转场、单强调色读数。所有风格包共用同一套大字幕：与字幕新闻
// 同一套大字幕（中文大字+英文小字、语块高亮，字号版式一致），
// 只有皮肤色读本包（高亮琥珀、字色冷白）；风格包差异只在画面语法。
// 影像是证据：真实卫星/航拍影像全屏，标注只画发丝线与一个读数。

const SAT_CAPTION_PARAMS = {
  ...CAPTION_PARAMS,
  honey: '#FFBE55', ivory: '#F2F5F6', ink: '#070B0E',
  red: '#FFBE55', grey: 'rgba(242,245,246,.55)', panel: '#0A0F13', barDim: 'rgba(242,245,246,.35)',
};
const SAT_TOKENS = {
  ...LEDGER_TOKENS,
  name: 'satellite-briefing',
  bgTop: '#070B0E', bgMid: '#070B0E', bgBottom: '#070B0E', overlayPanelColor: '#070B0E',
  vignette: 0.35, starCount: 0, grainAlpha: 0.03, glowAlpha: 0,
  glowHoney: '#FFBE55', accents: ['#FFBE55'],
  routeColor: '#F2F5F6', routeWidth: 2, routeGlowWidth: 0,
  paperTop: '#ECE2CB', paperBottom: '#ECE2CB', desk: '#070B0E',
  photoTint: '#0A141C', photoTintAlpha: 0.06, photoVignette: 0.22, photoGrain: 0.02,
  warm: 0, warmDocument: 0, pushFrom: 1, pushTo: 1.04,
  chip: 'rgba(6,9,12,.62)', chipLine: 'rgba(242,245,246,.25)',
  sourceChip: 'rgba(6,9,12,.62)', creditChip: 'rgba(6,9,12,.5)',
  lowerChip: 'rgba(6,9,12,.62)',
  mark: '#FFBE55', ok: '#FFBE55', effectPanel: 'rgba(6,9,12,.45)',
  effectLine: 'rgba(242,245,246,.55)', flipFace: '#0A0F13',
  claim: 'rgb(46,112,206)', claimInk: '#D6EAFF', paper: '#ECE2CB',
};
const SAT_VISUAL = { satellite: { date: 54, label: 40, readingLabel: 36, readingUnit: 48,
  readingNote: 30, scale: 32, altitude: 32, claim: 64, claimNote: 32, tick: 28 } };
const SAT_GRADE = { filter: 'contrast(1.05) saturate(0.42) brightness(0.97)', flash: { alphaMax: 0.12 } };
const SAT_TRANSITIONS = ['hardCut', 'scanSwap', 'whipPan', 'punchIn', 'mask'];
const SAT_SOUND = {
  ...SOUND,
  music: { bpm: 120, renderer: 'original-synth', samplerRequiresApproval: true },
};
const SAT_VALIDATION = {
  guestLimit: 2,
  // 卫星测量镜头同素材不同期影像不计复用（timeline 读此配置，不硬编码名单）
  reuseExemptEffects: ['E06', 'E07', 'E08', 'E09', 'E10', 'E11'],
  limits: {
    ...VALIDATION.limits,
    maxStaticDur: 10, // 单镜上限/长镜警告同默认包（继承），只放宽静态停留
    // 字幕规则全包一致（语块 1–3、高亮有明确关键词才标、fit 下限），不放宽；
    // 主体影像占比不设下限：卫星影像本身是主体，靠扫描换图与推镜推进；
    // 示意连续上限与默认包一致，不放宽
    minImageSubjectRatio: 0,
  },
};

// ---------- 风格包 ----------
// 字段：id / nameZh / nameEn / inherits（继承语法与原生效果的包）/
// tokens / caption{form,params} / grade / transitions / sound / validation。
// 变体包只换 tokens，其余语法与母包共用同一份参数对象。

export const PACKS = freezeDeep({
  'caption-news': {
    id: 'caption-news',
    nameZh: '字幕新闻',
    nameEn: 'Caption News',
    inherits: [],
    tokens: LEDGER_TOKENS,
    caption: { form: 'chunk-card', params: CAPTION_PARAMS },
    grade: GRADE,
    transitions: TRANSITIONS,
    sound: SOUND,
    validation: VALIDATION,
  },
  'aurora-night': {
    id: 'aurora-night',
    nameZh: '深蓝星尘',
    nameEn: 'Aurora Night',
    inherits: ['caption-news'],
    tokens: AURORA_TOKENS,
    caption: { form: 'chunk-card', params: CAPTION_PARAMS },
    grade: GRADE,
    transitions: TRANSITIONS,
    sound: SOUND,
    validation: VALIDATION,
  },
  'satellite-briefing': {
    id: 'satellite-briefing',
    nameZh: '卫星简报',
    nameEn: 'Satellite Briefing',
    inherits: [],
    tokens: SAT_TOKENS,
    caption: { form: 'chunk-card', params: SAT_CAPTION_PARAMS },
    visual: SAT_VISUAL,
    grade: SAT_GRADE,
    transitions: SAT_TRANSITIONS,
    sound: SAT_SOUND,
    validation: SAT_VALIDATION,
  },
});

export const DEFAULT_PACK = 'caption-news';

/**
 * 解析工程选用的风格包。meta.pack 写包 id，不写用默认包；
 * opts.pack 同口径覆盖 meta。返回 {pack, packId} 或 {error}
 * （未知包），调用方决定抛错或记校验错误，不回退默认。
 */
export function resolvePack(meta = {}, opts = {}) {
  if (meta?.look != null || opts.look != null) {
    return { error: 'meta.look 已删除：选包只写 meta.pack（caption-news / aurora-night / satellite-briefing）' };
  }
  const packId = opts.pack ?? meta?.pack ?? DEFAULT_PACK;
  if (!PACKS[packId]) {
    return { error: `未知风格包 "${packId}"（可选 ${Object.keys(PACKS).join(' / ')}）` };
  }
  return { pack: PACKS[packId], packId };
}

// ---------- 主题配置 theme（单片副本，编辑器可改） ----------
// 全局默认只在代码里（包 caption.params + 下面的 THEME_COLORS）；新建影片时
// 整份复制进该片 film.json 的 theme 字段，之后渲染/校验只读这份副本，用户
// 直接改副本。不做继承合并、不做「提升为默认」：改全局默认由 AI 改代码，
// 只影响以后新建的片。theme 必填且必须是完整副本——缺 theme、缺字段、
// 类型不对、未知字段一律报错，
// 不静默补齐（补齐等于变相合并，改了什么就说不清了）。
// theme.caption = 包 caption.params 全集（字号/间距/坐标/入场/阴影/色义）；
// theme.colors = 原写死在 caption-news.js C 对象里的三色（其余颜色由
// caption 色义与包 tokens 派生，不重复存）。

export const THEME_COLORS = freezeDeep({
  dim: 'rgba(247,245,239,.74)',   // 次级文字（英文行/标签/单位）
  rule: 'rgba(255,255,255,.045)',  // 账本规则线
  margin: 'rgba(255,74,61,.38)',   // 账本红双边距
});

/** 生成某风格包的主题默认整份副本（新建影片复制进 film.json 用）。 */
export function defaultTheme(pack) {
  return { caption: { ...pack.caption.params }, colors: { ...THEME_COLORS } };
}

const isPlainObject = v => v != null && typeof v === 'object' && !Array.isArray(v);

/**
 * 解析 film.theme。theme 必填，严格校验完整性与类型，
 * 返回 {theme} 或 {errors:[...]}；缺 theme 报错并说明补法。
 * 校验口径以当前包 caption.params 的字段集与类型为基准（数字须有限数，
 * 字符串须非空）；_comment 字段放行（工程文件惯例）。
 */
export function resolveTheme(film, pack) {
  const theme = film?.theme;
  if (theme === undefined || theme === null) {
    return { theme: null, errors: ['film.theme 缺失（主题配置整份副本必填）：新建影片由 cn.py new 从 lib/packs.mjs 默认整份复制；已有工程把 defaultTheme(当前包) 的整份副本补进 film.json 再改，不做回退合并'] };
  }
  const errors = [];
  if (!isPlainObject(theme)) {
    return { theme: null, errors: ['film.theme 必须是对象 {caption:{...}, colors:{...}}（新建影片时整份复制的默认副本，直接改副本）'] };
  }
  for (const k of Object.keys(theme)) {
    if (!['caption', 'colors', '_comment'].includes(k)) {
      errors.push(`film.theme.${k} 未知字段（theme 只含 caption 与 colors，拼写错了就删掉重写）`);
    }
  }
  const checkGroup = (name, actual, defaults) => {
    if (!isPlainObject(actual)) {
      errors.push(`film.theme.${name} 必须是对象（整份默认副本，缺了就从 packs 默认整份复制补齐）`);
      return null;
    }
    for (const k of Object.keys(actual)) {
      if (k !== '_comment' && !(k in defaults)) {
        errors.push(`film.theme.${name}.${k} 未知字段（不在默认配置里，拼写错了就删掉）`);
      }
    }
    const out = {};
    for (const [k, dv] of Object.entries(defaults)) {
      const v = actual[k];
      if (v === undefined) {
        errors.push(`film.theme.${name}.${k} 缺失（theme 是整份副本，不做合并补齐；从 packs 默认整份复制完整副本再改）`);
      } else if (typeof dv === 'number' && !(typeof v === 'number' && Number.isFinite(v))) {
        errors.push(`film.theme.${name}.${k}=${JSON.stringify(v)} 必须是数字（默认 ${dv}）`);
      } else if (typeof dv === 'string' && !(typeof v === 'string' && v.trim().length > 0)) {
        errors.push(`film.theme.${name}.${k}=${JSON.stringify(v)} 必须是非空字符串（默认 ${JSON.stringify(dv)}）`);
      } else {
        out[k] = v;
      }
    }
    return out;
  };
  const caption = checkGroup('caption', theme.caption, pack.caption.params);
  const colors = checkGroup('colors', theme.colors, THEME_COLORS);
  if (errors.length) return { theme: null, errors };
  return { theme: { caption, colors }, errors: [] };
}

// ---------- 效果登记表 ----------
// 条目字段：id（效果编号，无编号的既有组件用 slug）/ nameZh / nameEn /
// compat（universal 通用 | native 原生 | guest 客串）/
// status（implemented 已实现 | partial 部分实现）/ pack（native 的所属包）/
// shotTypes（映射的
// 现有镜头类型）/ components（映射的共享组件）/ params（参数口径）/
// requires（素材/数据前提）/ sound（声音事件）/ validation（校验口径）。
// 本表只登记已有实现；未登记效果不得在工程中引用（校验报错）。
// 镜头以 params.effect="编号" 引用；不写 effect 的旧工程按 shotTypes
// 映射推定，不受兼容校验影响（见 docs/PACKS.md）。
// 数据/示意类效果一律 params.bgAsset/bgFrames 全幅影像底 + 半透明面板叠层，
// 纯图形例外写 params.graphicReason；无影像底新工程 validate 硬拦。

export const EFFECTS = freezeDeep([
  { id: 'A01', nameZh: '第 4 帧大数字钩子', nameEn: 'Frame-4 hook', compat: 'universal', status: 'implemented',
    shotTypes: ['hook'], components: ['hook'],
    params: 'params:{kicker,kickerGap,value,decimals,unit,unitGap,unitInBlock,subject,subjectGap,blockPadX,blockPadRight,en,bgAsset,bgFrames,delay}（版式量均为标量，编辑器可调）',
    requires: ['数字来源（source 必填）'], sound: ['slam', 'counter'],
    validation: ['source 必填', 'hook 英文行与字幕互斥'] },
  { id: 'B01', nameZh: '语块砸入加关键词高亮', nameEn: 'Chunk slam with keyword highlight',
    compat: 'universal', status: 'implemented',
    shotTypes: [], components: ['captionCard'],
    params: 'captions:[{clause,zh（标点分语块、{关键词} 高亮，有明确关键词才标、可无高亮）,en（随配音语言，中文配音可缺省）,big?}]，参数读包 caption.params',
    requires: ['配音词级时码'], sound: ['slam'],
    validation: ['clause 必填', '高亮可多个可无（无高亮警告）', '语块 1–3', '停留不足警告、fit 下限硬拦'] },
  { id: 'B03', nameZh: '地点日期牌与下三分之一条', nameEn: 'Place card / Lower third',
    compat: 'universal', status: 'implemented', shotTypes: [], components: ['lowerThird', 'bug'],
    params: 'params.lowerThird:{zh,en}；角标读 meta.bug*',
    requires: [], sound: ['pop'], validation: [] },
  { id: 'B04', nameZh: '来源标签与素材署名牌', nameEn: 'Source tag & credit',
    compat: 'universal', status: 'implemented', shotTypes: [], components: ['sourceTag', 'credit'],
    params: 'shot.source / shot.credit（或 params 内同名字段）',
    requires: ['逐件素材来源与许可登记'], sound: ['pop'],
    validation: ['credit/source 按镜头类型必填', 'CC BY 必 credit'] },
  { id: 'C01', nameZh: '等宽滚动计数器', nameEn: 'Rolling counter', compat: 'universal', status: 'implemented',
    shotTypes: [], components: ['num', 'bigNumber'],
    params: '由 hook/ledger/split 等镜头参数驱动（value/decimals/unit）',
    requires: [], sound: ['counter'], validation: [] },
  { id: 'C03', nameZh: '折线逐段绘制加关键点', nameEn: 'Line chart draw-on', compat: 'universal', status: 'implemented',
    shotTypes: ['lineChart'], components: ['lineChart'],
    params: 'params:{titleZh,titleEn,unit,points:[{label,value}],yMin,yMax,hotIndex,hotLabel}',
    requires: ['真实数据序列', 'source 必填'], sound: ['card', 'counter'],
    validation: ['source 必填'] },
  { id: 'C04', nameZh: '柱状排名生长', nameEn: 'Bar ranking', compat: 'universal', status: 'implemented',
    shotTypes: ['barChart'], components: ['barChart'],
    params: 'type:barChart + params.effect="C04"；params:{titleZh,titleEn,unit,items:[{label,value（可负）,en,hot,loss}],max,threshold:{value,label}}；负值自零线向下、阈值参考线+徽章',
    requires: ['真实数据', 'source 必填'], sound: ['card', 'counter'],
    validation: ['source 必填'] },
  { id: 'E01', nameZh: '分级填色地图', nameEn: 'Choropleth map', compat: 'universal', status: 'implemented',
    shotTypes: ['mapRoute'], components: ['mapRoute'],
    params: 'asset（真实底图）或 params.regions + params.projection；params.scale 五阶填色',
    requires: ['真实底图或区域几何', '分区数据', 'source 必填'], sound: ['card', 'counter', 'tick'],
    validation: ['缺底图/几何抛错（fail-closed）', 'source/credit 必填'] },
  { id: 'E02', nameZh: '地图落到实地', nameEn: 'Map to ground', compat: 'universal', status: 'implemented',
    shotTypes: ['mapRoute'], components: ['mapRoute'],
    params: 'params.maskAsset + params.maskRegion（形状遮罩转场）',
    requires: ['地区轮廓几何', '该地照片'], sound: ['card'],
    validation: ['转场须在包 transitions 内'] },
  { id: 'F01', nameZh: '账本分屏双计数', nameEn: 'Ledger split', compat: 'universal', status: 'implemented',
    shotTypes: ['split'], components: ['split'],
    params: 'params.panels:[{asset,frames,label,en,value,unit,decimals,bad}]、params.stamp',
    requires: ['两组可比数字', '面板素材'], sound: ['counter', 'stamp'],
    validation: ['panels ≥2 且每面板有 asset/frames', 'credit/source 必填'] },
  { id: 'F02', nameZh: '三格逐格点亮', nameEn: 'Lit grid', compat: 'universal', status: 'implemented',
    shotTypes: ['grid'], components: ['grid'],
    params: 'params.panels:[{asset,frames,label,en,hitAt}]',
    requires: ['并列条目与对应画面'], sound: ['pop'],
    validation: ['panels ≥2 且每面板有 asset/frames', 'credit/source 必填'] },
  { id: 'G01', nameZh: '定格提问', nameEn: 'Freeze and question', compat: 'universal', status: 'implemented',
    shotTypes: ['freeze'], components: ['freeze'],
    params: 'asset + params:{freezeAt,focus,box,timecode,timecodeChip}',
    requires: [], sound: ['shutter'],
    validation: ['静态停留超包阈值 maxStaticDur 警告', 'credit 必填'] },
  { id: 'I08', nameZh: '全幅实拍统一调色', nameEn: 'Full-bleed footage, unified grade', compat: 'universal', status: 'implemented',
    shotTypes: ['footage', 'photo'], components: ['footage', 'photo'],
    params: 'asset/frames + params:{zoom,focus,pan,lowerThird,filter}',
    requires: ['授权素材', 'credit 必填'], sound: ['cut'],
    validation: ['asset 必填', 'credit 必填', '素材重复与源时间段口径'] },
  { id: 'A02', nameZh: '标题片头变角标', nameEn: 'Title sting becomes bug', compat: 'universal', status: 'implemented',
    shotTypes: ['title'], components: ['titleCard', 'bug'],
    params: 'type:title + params.effect="A02"；params:{titleZh,titleEn,dateline,bgAsset,bgFrames,morphDur}；片尾段标题牌缩小飞入角标位与常驻角标衔接',
    requires: [], sound: ['slam', 'pop'], validation: [] },
  { id: 'E03', nameZh: '地图弧线传播', nameEn: 'Map spread', compat: 'universal', status: 'implemented',
    shotTypes: ['mapRoute'], components: ['mapRoute', 'num', 'diagramLabel'],
    params: 'params.route/points 叠加层（弧线、节点、年份计数由原语组合）',
    requires: ['地点与年份节点', 'source 必填'], sound: ['card', 'tick'],
    validation: ['source/credit 必填'] },
  { id: 'F06', nameZh: '今昔对位分屏', nameEn: 'Counterpoint split', compat: 'universal', status: 'implemented',
    shotTypes: ['split'], components: ['split'],
    params: 'params.panels 双面板 + panel.label 年份牌 + bad 去饱和',
    requires: ['同机位或同类今昔素材'], sound: ['counter'],
    validation: ['panels ≥2 且每面板有 asset/frames', 'credit/source 必填'] },
  { id: 'J05', nameZh: '踩拍硬切', nameEn: 'Hard cut on the beat', compat: 'universal', status: 'implemented',
    shotTypes: [], components: [],
    params: 'params.transition="hardCut"（默认）；切点参考网格随 film.music.bpm 推导（一拍）',
    requires: [], sound: ['cut'], validation: ['切点离网格警告'] },
  { id: 'L01', nameZh: '两段式结论', nameEn: 'Two-part verdict ending', compat: 'universal', status: 'implemented',
    shotTypes: [], components: ['captionCard'],
    params: '结论字幕 big 放大 + music.silences/hits 组合（无专用预设）',
    requires: [], sound: ['slam', 'end'], validation: ['字幕停留不足警告、fit 下限硬拦'] },
  { id: 'L04', nameZh: '片尾卡', nameEn: 'End card', compat: 'universal', status: 'implemented',
    shotTypes: ['end'], components: ['endCard'],
    params: 'params:{titleZh,titleEn,signoff,lines,bgAsset,bgFrames}',
    requires: [], sound: ['slam', 'end'], validation: [] },
  { id: 'C02', nameZh: '以变暗表现比例', nameEn: 'Proportion by darkness', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectProportion'],
    params: 'type:effect + params:{effect:"C02",ratio（0–1）,label,valueText,zoom,focus} + asset/frames',
    requires: ['可视化整体的实拍/照片', 'source 必填', 'credit 必填'], sound: ['card', 'counter'],
    validation: ['ratio 须 0–1', 'asset/frames 必填', 'source/credit 必填'] },
  { id: 'C05', nameZh: '翻牌前后对照', nameEn: 'Split-flap before/after', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSplitFlap'],
    params: 'type:effect + params:{effect:"C05",labelZh,labelEn,from,to,decimals,unit,deltaLabel}',
    requires: ['明确前后两值', 'source 必填'], sound: ['card', 'tick', 'stamp'],
    validation: ['from/to 须为有限数且不相等', 'source 必填'] },
  { id: 'C08', nameZh: '数字逐位锁定', nameEn: 'Number lock', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectNumberLock'],
    params: 'type:effect + params:{effect:"C08",value（整数或数字串）,labelZh,labelEn,unit}',
    requires: ['官方统计数字', 'source 必填'], sound: ['tick', 'stamp'],
    validation: ['value 须为非负整数', 'source 必填', '逐位锁定用 tick 不用铃音'] },
  { id: 'C09', nameZh: '一人一点点阵', nameEn: 'Dots for people', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectDots'],
    params: 'type:effect + params:{effect:"C09",total,affected,labelZh,labelEn,unit}',
    requires: ['准确人数', 'source 必填'], sound: ['card', 'counter'],
    validation: ['total 为正整数且 ≤2000', '0≤affected≤total', 'source 必填'] },
  { id: 'D02', nameZh: '文件逐行窗口', nameEn: 'Document by rows', compat: 'universal', status: 'implemented',
    shotTypes: ['effect', 'document'], components: ['effectDocRows'],
    params: 'type:effect + params:{effect:"D02",rows:[{bbox:{x,y,w,h},note,at}]} + asset',
    requires: ['真实文件页图', '逐行 bbox 坐标', 'source/credit 必填'], sound: ['card', 'marker', 'paper'],
    validation: ['缺 asset 或行 bbox 报错（fail-closed）', 'bbox 须在页内'] },
  { id: 'D04', nameZh: '标记条压原句', nameEn: 'The document is marked', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectDocMark'],
    params: 'type:effect + params:{effect:"D04",marks:[{x,y,w,h,at}],big:{value,decimals,unit,label},sideAsset} + asset',
    requires: ['文件扫描件', '原句 bbox 坐标', 'source/credit 必填'], sound: ['card', 'marker', 'stamp'],
    validation: ['缺 asset 或 marks 报错（fail-closed）', 'source/credit 必填'] },
  { id: 'D07', nameZh: '当年说法对核查', nameEn: 'Then vs. record', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectClaimCheck'],
    params: 'type:effect + params:{effect:"D07",claim:{who,when,lines:[{text,strike}]},verdict:{label,lines:[..]}}',
    requires: ['说法原文', '核查依据', 'source 必填'], sound: ['card', 'marker', 'stamp'],
    validation: ['claim.lines 与 verdict.lines 非空', 'strike 须是该行子串', 'source 必填'] },
  { id: 'D08', nameZh: '已知与未解两栏', nameEn: 'Known / unresolved', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectKnown'],
    params: 'type:effect + params:{effect:"D08",titleZh,titleEn,known:[..],unresolved:[..]}',
    requires: ['事实分清已证实/未解决', 'source 必填'], sound: ['card', 'pop'],
    validation: ['两栏各 1–6 项', 'source 必填'] },
  { id: 'F05', nameZh: '网格逐级扩张', nameEn: 'Grid stages', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectGridStages'],
    params: 'type:effect + params:{effect:"F05",panels:[{asset,frames,label}],stages:[[列,行],..]}',
    requires: ['多路同类素材', 'credit 必填'], sound: ['pop', 'cut'],
    validation: ['panels ≥2 且每面板有 asset/frames', 'stages 须递增且格数 ≤16', 'credit 必填'] },
  { id: 'F10', nameZh: '流程阶梯', nameEn: 'Process staircase', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectStaircase'],
    params: 'type:effect + params:{effect:"F10",steps:[{label,en,asset,value,unit}],counter:{value,unit,label}}',
    requires: ['2–4 步流程', '有 counter 时 source 必填'], sound: ['card', 'pop', 'counter'],
    validation: ['steps 2–4 且每步有 label'] },
  { id: 'G02', nameZh: '推近画圈引线标注', nameEn: 'Punch and circle', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectPunchCircle'],
    params: 'type:effect + params:{effect:"G02",focus:[x,y]（0–1）,radius（0–1）,labelZh,labelEn,zoomTo} + asset/frames',
    requires: ['主体可定位', 'credit 必填'], sound: ['shutter', 'draw'],
    validation: ['focus 须在画面内', 'asset/frames 与 credit 必填'] },
  { id: 'G03', nameZh: '定格画圈放大镜', nameEn: 'Freeze, circle, magnify', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectFreezeMagnify'],
    params: 'type:effect + params:{effect:"G03",focus:[x,y]（0–1）,radius（0–1）,zoom（1.5–3）,labelZh,labelEn,freezeAt} + asset/frames',
    requires: ['源分辨率撑得起放大', 'credit 必填'], sound: ['shutter', 'draw'],
    validation: ['focus 须在画面内', 'zoom 1.5–3', 'asset/frames 与 credit 必填'] },
  { id: 'H04', nameZh: '控制权条与同步徽章', nameEn: 'Control strip & sync badge', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectControlStrip'],
    params: 'type:effect + params:{effect:"H04",titleZh,segments:[{label,at}],badges:[{label,state:live|window|slow}],bgAsset}',
    requires: ['交接节点与各源同步状态'], sound: ['card', 'tick', 'pop'],
    validation: ['segments ≥2 且 at 递增在镜内', 'badge state 须为 live/window/slow'] },
  { id: 'I09', nameZh: '印刷品实物拍摄', nameEn: 'Print as physical object', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectPrintObject'],
    params: 'type:effect + params:{effect:"I09",mode:spin|slam|pan|tilt|push,label} + asset；透视/去边等预处理在素材步完成',
    requires: ['印刷品扫描件（已裁切去边）', 'credit 必填'], sound: ['paper', 'slam'],
    validation: ['mode 须为 spin/slam/pan/tilt/push', 'asset 与 credit 必填'] },
  { id: 'A05', nameZh: '节目清单预告', nameEn: 'Rundown', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectRundownOpen'],
    params: 'type:effect + params:{effect:"A05",tabZh,tabEn,dateBig,dateSub,titleZh,titleEn,items:[{label,en,date}],selected}',
    requires: ['3–6 条可枚举条目'], sound: ['card', 'pop'],
    validation: ['items 3–6 且每条有 label', 'selected 须在 items 内'] },
  { id: 'L02', nameZh: '清单回归打勾', nameEn: 'Rundown ticked off', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectRundownClose'],
    params: 'type:effect + params:{effect:"L02",tabZh,tabEn,dateBig,dateSub,titleZh,titleEn,items:[{label,en,date}]}；与 A05 同一组件 close 状态',
    requires: ['开场已用 A05 清单（同 items）'], sound: ['card', 'tick', 'stamp'],
    validation: ['items 3–6 且每条有 label'] },
  { id: 'C06', nameZh: '跌破阈值线', nameEn: 'Breaking the threshold', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectThresholdBreak'],
    params: 'type:effect + params:{effect:"C06",titleZh,titleEn,points:[{label,value}],threshold,thresholdLabel,unit,decimals,readoutTitle,readout:[{label,value}]}',
    requires: ['真实序列加有意义的阈值', 'source 必填'], sound: ['card', 'tick', 'hit', 'stamp'],
    validation: ['points ≥3 且 value 有限', '数据须真实穿越阈值', 'source 必填'] },
  { id: 'C07', nameZh: '规格比例卡', nameEn: 'Spec card', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSpecCard'],
    params: 'type:effect + params:{effect:"C07",kicker,name,stampText,bars:[{label,en,value,unit}],ratioLabel,units:{count,label,each,totalLabel}}',
    requires: ['官方规格数据', 'source 必填'], sound: ['card', 'stamp', 'counter', 'pop'],
    validation: ['bars ≥2 且 value 为正数（同尺度对照）', 'units.count 1–6', 'source 必填'] },
  { id: 'C10', nameZh: '计数由剪切驱动', nameEn: 'Count the many', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectCutCount'],
    params: 'type:effect + params:{effect:"C10",panels:[{asset,frames,label}],cols,total,unit,labelZh}；3×3 且 8 格时中心格为计数',
    requires: ['可枚举的重复单元素材', 'source/credit 必填'], sound: ['cut', 'stamp'],
    validation: ['panels ≥4 且每格有 asset/frames', 'total 为正整数', 'source/credit 必填'] },
  { id: 'D06', nameZh: '引文卡加结论印章', nameEn: 'Quote card + verdict stamp', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectQuoteStamp'],
    params: 'type:effect + params:{effect:"D06",lines:[..],zh,who,src,underline:{line,text},stampText}',
    requires: ['原话出处与日期', 'source 必填'], sound: ['paper', 'pop', 'marker', 'stamp'],
    validation: ['lines 非空', 'who 必填', 'underline.text 须是该行子串', 'source 必填'] },
  { id: 'E05', nameZh: '城市发出文件', nameEn: 'City sends the letters', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectCityDocs'],
    params: 'type:effect + params:{effect:"E05",regions:[{points,subject}] 或 asset+mapSource,origin:[x,y],originLabel,docs:[{to:[x,y],label,at}],docTitle,docFoot}',
    requires: ['真实地图加机构/城市节点', 'source/credit 必填'], sound: ['card', 'paper', 'pop'],
    validation: ['缺地图/几何报错（fail-closed）', 'origin/docs 坐标须在画面内', 'source/credit 必填'] },
  { id: 'F04', nameZh: '静帧发牌成网格再连播', nameEn: 'Grid deal to flip-book', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectDealFlip'],
    params: 'type:effect + params:{effect:"F04",panels:[{asset,label,focus}],cols,beat}',
    requires: ['同系列静帧组', 'credit 必填'], sound: ['shutter', 'cut'],
    validation: ['panels ≥4 且每张有 asset', 'cols 2–5', 'credit 必填'] },
  { id: 'H05', nameZh: '计划对已听到清单', nameEn: 'Planned vs heard checklist', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectPlannedHeard'],
    params: 'type:effect + params:{effect:"H05",titleZh,titleEn,items:[{planned,label,en,at,heardAt,heardLabel}],note,bgAsset}',
    requires: ['官方里程碑表加现场音频落点', 'source 必填'], sound: ['card', 'tick', 'pop'],
    validation: ['items ≥2 且 planned/label 必填', 'at/heardAt 须为镜内相对秒数', 'source 必填'] },
  { id: 'K04', nameZh: '两次真静默', nameEn: 'Two silences', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSilences'],
    params: 'type:effect + params:{effect:"K04",question,verdict,en,silences:[[起,止],..]（镜内相对秒）,bgAsset}；须同步写 music.silences 绝对段，混音层硬停配乐只留现场声/配音',
    requires: ['转折/结论落点与 music.silences 同步声明'], sound: ['hit'],
    validation: ['silences 1–3 段递增不重叠且在镜内', 'question/verdict 至少一个', 'validateFilm 核 music.silences 覆盖声明窗口'] },
  { id: 'K09', nameZh: '拟音点缀系统', nameEn: 'Procedural foley set', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectFoleyCues'],
    params: 'type:effect + params:{effect:"K09",titleZh,titleEn,cues:[{at,type,label,d}],bgAsset/frames}；cue 类型走包拟音白名单，混音层逐类型合成（card/counter/cut/end/click/thump/focus 已接线）',
    requires: ['拟音与画面动作一一对应'], sound: ['cues 逐个声明（白名单内）'],
    validation: ['cues 非空', 'cue type 白名单外/禁令内警告（music.soundExceptions 声明例外可免）', 'cue at 须为镜内相对秒数'] },
  { id: 'J03', nameZh: '强调色带擦除', nameEn: 'Band wipe', compat: 'universal', status: 'implemented',
    shotTypes: [], components: ['effectBandWipe'],
    params: '入场镜 params:{effect:"J03",transition:"bandWipe",wipeDur,slant}；引擎双镜合成：带后露新镜、带前留旧镜，旧新标题不重叠',
    requires: ['段落切换落点'], sound: ['card', 'cut'],
    validation: ['transition 须为 bandWipe', 'wipeDur 0.15–0.8'] },
  { id: 'D03', nameZh: '铅笔下划线', nameEn: 'Document underline', compat: 'guest', status: 'implemented',
    shotTypes: ['effect'], components: ['effectPencilUnderline'],
    params: 'type:effect + params:{effect:"D03",guest:true,guestReason,marks:[{x,y,w,h,at}],label} + asset',
    requires: ['文件扫描件', '原句 bbox 坐标', 'source/credit 必填'], sound: ['paper', 'draw'],
    validation: ['缺 asset 或 marks 报错（fail-closed）', '客串须声明理由，超参考限额警告'] },
  { id: 'G04', nameZh: '油性铅笔圈', nameEn: 'Grease-pencil freeze', compat: 'guest', status: 'implemented',
    shotTypes: ['effect'], components: ['effectGreasePencil'],
    params: 'type:effect + params:{effect:"G04",guest:true,guestReason,marks:[{focus:[x,y],radius,label}],freezeAt} + asset/frames',
    requires: ['档案素材', 'credit 必填'], sound: ['shutter', 'draw'],
    validation: ['focus 须在画面内', 'label 必填', '客串须声明理由，超参考限额警告'] },
  { id: 'B06', nameZh: '竖排标题', nameEn: 'Vertical title', compat: 'guest', status: 'implemented',
    shotTypes: ['effect'], components: ['effectVerticalTitle'],
    params: 'type:effect + params:{effect:"B06",guest:true,guestReason,title（2–6 字）,en,date,focus} + asset/frames',
    requires: ['标题字数宜少', 'credit 必填'], sound: ['slam', 'stamp'],
    validation: ['title 2–6 字', 'asset/frames 与 credit 必填', '客串须声明理由，超参考限额警告'] },
  { id: 'I02', nameZh: '延时光河', nameEn: 'Light river', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectLightRiver'],
    params: 'type:effect + params:{effect:"I02",frames,pattern（如 frames/city/f_{i:03d}.jpg）,speed（1–80）,blend（2–30）,label,focus,zoom} + asset；输出帧源时间窗内多帧等权平均（360° 快门）',
    requires: ['延时或可加速的固定机位帧序列（素材步按 speed 切足帧数）', 'credit 必填'], sound: ['cut'],
    validation: ['frames ≥2 整数', 'speed 1–80', 'blend 2–30', 'asset 与 credit 必填'] },
  { id: 'E06', nameZh: '卫星影像全屏测量', nameEn: 'Satellite plate, measured', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSatPlate'],
    params: 'type:effect + params:{effect:"E06",asset,date,showDate,instruments,scaleKm,scalePx,scaleLabel,altitudeKm,grade:color|grey|mixed,colorReturn:{focus,radius},zoom:[from,to],focus,pan:[dx,dy],reticle:{focus,label},outline:{points,label,dash},labels:[{at:[x,y],text,leaderTo}],reading:{label,value,unit,note,decimals}}；影像全屏慢推/平移，发丝标注，右三分之一单读数',
    requires: ['真实卫星/航拍影像（公有领域或 CC BY，禁 Google Earth/Esri/Mapbox/Planet/Maxar 与生成图冒充）', '比例尺口径（scaleKm 与实算 scalePx）', 'credit 必填'], sound: ['tick', 'draw', 'counter'],
    validation: ['asset/credit 必填', 'date 可选（showDate=true 才显示大字日期且须给 date）', 'scaleKm>0 且 scalePx 必填', 'grade 须为 color/grey/mixed', 'outline 点 ≥3 且坐标在画面内'] },
  { id: 'E07', nameZh: '今昔对照扫描换图', nameEn: 'Then / now scan compare', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSatCompare'],
    params: 'type:effect + params:{effect:"E07",before:{asset,date},after:{asset,date},mode:scan|slider|split,direction:forward|rewind,scaleKm,focus,zoom,outline,labels,reading}；同机位同范围两期影像，软扫描前锋换图（不用溶解）',
    requires: ['同地点同范围两期真实影像', '两期日期', 'credit 必填'], sound: ['tick', 'draw', 'hit'],
    validation: ['before/after asset 与 date 必填', 'mode/direction 合法', 'credit 必填'] },
  { id: 'E08', nameZh: '时间序列逐年推进', nameEn: 'Time rings in a locked frame', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSatTimeSeries'],
    params: 'type:effect + params:{effect:"E08",plates:[{asset,date,value}],direction:forward|rewind,scaleKm,focus,zoom:[from,to],rings:[{points,date}],reading:{label,unit,note,decimals},colorReturn}；锁定画框内逐期扫描换图，年份与读数同步；读数只显示逐期实测值，不插值',
    requires: ['同一网格多期真实影像（≥3 期）', '逐期日期', 'credit 必填'], sound: ['tick', 'counter', 'hit'],
    validation: ['plates ≥3 且 asset/date 齐全', '日期须同向递增或递减', 'credit 必填'] },
  { id: 'E09', nameZh: '轨道俯冲与拉回', nameEn: 'Dive and climb', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSatDive'],
    params: 'type:effect + params:{effect:"E09",plates:[{asset,altitudeKm,scaleKm,source}],altitudeSource,direction:dive|climb,focus,reticle:{label},reading}；嵌套影像板对数缩放，高度与比例尺读数同相机',
    requires: ['由远到近嵌套的真实影像板（≥2 级）', '逐级高度口径与来源（altitudeSource 或 plates 每级 source）', 'credit 必填'], sound: ['tick', 'counter', 'hit'],
    validation: ['plates ≥2 且 altitudeKm 为正且单调', 'altitudeSource 必填（或 plates 每级 source）', 'credit 必填'] },
  { id: 'E10', nameZh: '测距线', nameEn: 'Range line', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSatRange'],
    params: 'type:effect + params:{effect:"E10",asset,date,scaleKm,from:{at:[x,y],label},to:{at:[x,y],label},distanceKm,tickKm,focus,zoom,reading}；刻度线自 A 生长到 B，读数滚到实测距离',
    requires: ['真实影像与实测距离（注明测量口径）', 'credit 必填'], sound: ['draw', 'tick', 'counter', 'hit'],
    validation: ['asset/from/to/distanceKm 必填', '坐标在画面内', 'tickKm>0 且 ≤distanceKm'] },
  { id: 'E11', nameZh: '地图对照片', nameEn: 'Map against photograph', compat: 'universal', status: 'implemented',
    shotTypes: ['effect'], components: ['effectSatClaim'],
    params: 'type:effect + params:{effect:"E11",asset,date,claim:{label,polygon:[[x,y],..],note},scaleKm,focus,zoom,reading}；印刷地图主张层被扫描条撕开，露出真实地表，地名留在原地',
    requires: ['真实影像', '主张轮廓几何（历史地图/规划范围）', 'credit 必填'], sound: ['draw', 'hit', 'tick'],
    validation: ['asset/claim.label 必填', 'polygon ≥3 点且坐标在画面内', 'credit 必填'] },
  { id: 'ledger-card', nameZh: '账本数据卡', nameEn: 'Ledger card', compat: 'universal', status: 'implemented',
    shotTypes: ['ledger'], components: ['ledgerCard', 'dataRows'],
    params: 'params:{titleZh,titleEn,unit,rows:[{label,value,unit,hot,loss,decimals}]}',
    requires: ['真实数据', 'source 必填'], sound: ['card', 'counter'],
    validation: ['source 必填'] },
  { id: 'custom-shot', nameZh: '定制镜头', nameEn: 'Custom shot', compat: 'universal', status: 'implemented',
    shotTypes: ['custom'], components: [],
    params: 'type:"custom" 或 "custom:<名>" + params.kind，工程 custom.js 注册回调',
    requires: ['工程 custom.js 注册'], sound: ['params.events 须在包 sound.engineEvents 内'],
    validation: ['未注册画可见报错面板', '声音白名单与禁令'] },
]);

export const EFFECT_BY_ID = freezeDeep(Object.fromEntries(EFFECTS.map(e => [e.id, e])));

/**
 * 效果兼容校验（纯函数）：逐镜核 params.effect 引用与客串声明。
 * - 引用未登记效果：报错。
 * - native 效果：只许所属包（含继承该包的变体包）使用，异包报错。
 * - guest 效果：须显式声明 params.guest=true 并写 params.guestReason（缺一硬报错）；
 *   全片客串镜数超过包 validation.guestLimit 只警告（传入 warnings 数组时进警告，
 *   不传时仍进 errors，兼容直接调用方）。
 * - universal 效果：任意包可用；写了 guest 声明同样计入客串计数。
 * - 不写 params.effect 的镜头不参与本校验（旧工程兼容）。
 * 返回错误字符串数组，口径与 validateFilm 一致（指出哪一镜、为什么）。
 */
export function checkEffectCompat(shots, pack, effects = EFFECTS, warnings = null) {
  const errors = [];
  const byId = new Map(effects.map(e => [e.id, e]));
  const guestShots = [];
  for (const [i, shot] of (Array.isArray(shots) ? shots : []).entries()) {
    const p = shot?.params || {};
    const name = `镜头 ${shot?.id ?? `#${i}`}`;
    const declared = p.guest === true;
    if (p.effect == null) {
      if (declared) errors.push(`${name}：params.guest=true 客串声明须同时写 params.effect（客串哪个效果）`);
      continue;
    }
    const effect = byId.get(p.effect);
    if (!effect) {
      errors.push(`${name}：params.effect="${p.effect}" 未在效果登记表登记（未登记效果不得引用，先登记再用）`);
      continue;
    }
    if (effect.compat === 'native') {
      const allowed = effect.pack === pack.id || (pack.inherits || []).includes(effect.pack);
      if (!allowed) {
        errors.push(`${name}：效果 ${effect.id}「${effect.nameZh}」是 ${effect.pack} 包的原生效果，当前包 ${pack.id} 不得使用（原生效果只在所属包成立）`);
        continue;
      }
    }
    if (effect.compat === 'guest' && !declared) {
      errors.push(`${name}：效果 ${effect.id}「${effect.nameZh}」是客串效果，须显式声明 params.guest=true 并写 params.guestReason`);
      continue;
    }
    if (declared) {
      if (typeof p.guestReason !== 'string' || !p.guestReason.trim()) {
        errors.push(`${name}：客串声明须写 params.guestReason（为什么借这个效果）`);
      }
      guestShots.push(shot?.id ?? `#${i}`);
    }
  }
  const limit = pack.validation?.guestLimit;
  if (typeof limit === 'number' && guestShots.length > limit) {
    (warnings ?? errors).push(`客串效果全片 ${guestShots.length} 镜（镜头 ${guestShots.join('、')}），超过 ${pack.id} 包客串参考限额 ${limit} 镜：交审时说明每处借用理由，风格是否串味由用户判断`);
  }
  return errors;
}
