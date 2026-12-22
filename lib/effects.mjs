// effects.mjs — 第一批通用效果（动作/结构实现 + 参数校验，单一来源）。
//
// 镜头以 type:"effect" + params.effect="编号" 引用本模块效果；
// A02（title 形变）与 C04（barChart 负值/阈值）在原镜头类型上增强，
// 参数校验同样在此。效果只实现动作与结构：颜色/字体/版式皮肤读
// 风格包 tokens 与 caption.params（经 env 传入），代码内无选题文案、
// 无固定秒数（时序按镜头时长比例或 params.at）、无写死颜色。
// validateEffectParams 为纯函数，Node 校验（lib/timeline.mjs）与
// 浏览器引擎共用；参数非法 fail-closed，报错指出哪一镜与原因。

export const EFFECT_IDS = Object.freeze([
  'A02', 'C02', 'C04', 'C05', 'C08', 'C09', 'D02', 'D04', 'D07', 'D08',
  'F05', 'F10', 'G02', 'G03', 'H04', 'I09',
]);
// type:"effect" 可引用的编号（A02/C04 走原镜头类型增强）
export const EFFECT_SHOT_IDS = Object.freeze(EFFECT_IDS.filter(id => id !== 'A02' && id !== 'C04'));
// 数据/文件类效果（计入示意图连续段）；其余为实拍叠加类
export const DIAGRAM_EFFECT_IDS = new Set(['C04', 'C05', 'C08', 'C09', 'D02', 'D04', 'D07', 'D08', 'F10', 'H04']);

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const in01 = v => isNum(v) && v >= 0 && v <= 1;

/**
 * 效果参数校验（纯函数）。只校验引用了第一批效果的镜头：
 * type:"effect" 必须写 params.effect 且为可引用编号；
 * title+effect A02、barChart+effect C04 校验其增强参数；
 * 其他镜头返回空数组。返回错误字符串数组。
 */
export function validateEffectParams(shot) {
  const errors = [];
  if (!shot || typeof shot !== 'object') return errors;
  const p = (shot.params && typeof shot.params === 'object') ? shot.params : {};
  const name = `镜头 ${shot.id ?? '(无 id)'}`;
  const id = p.effect;
  const len = isNum(shot.a) && isNum(shot.b) ? shot.b - shot.a : null;
  const asset = shot.asset ?? p.asset;
  const source = shot.source ?? p.source;
  const credit = shot.credit ?? p.credit;
  const needSource = () => { if (!isStr(source)) errors.push(`${name}（效果 ${id}）：字段 source 缺失（数据/文件效果须有来源标签）`); };
  const needCredit = () => { if (!isStr(credit)) errors.push(`${name}（效果 ${id}）：字段 credit 缺失（素材出处/授权须上屏）`); };
  const needAsset = (framesOk = false) => {
    if (!asset && !(framesOk && (p.frames || p.bgFrames))) {
      errors.push(`${name}（效果 ${id}）：字段 asset 缺失（真实素材必填，不绘制程序化替代）`);
    }
  };
  const checkBbox = (b, where) => {
    if (!b || ![b.x, b.y, b.w, b.h].every(isNum)) {
      errors.push(`${name}（效果 ${id}）：${where} 缺完整 bbox {x,y,w,h}（坐标必填，fail-closed）`);
      return;
    }
    const norm = [b.x, b.y, b.w, b.h].every(v => v >= 0 && v <= 1.5);
    if (norm && (b.x + b.w > 1.001 || b.y + b.h > 1.001 || b.w <= 0 || b.h <= 0)) {
      errors.push(`${name}（效果 ${id}）：${where} bbox 超出页面范围（x+w/y+h 须 ≤1，w/h>0）`);
    }
  };
  const checkFocus = () => {
    const f = p.focus;
    if (!Array.isArray(f) || f.length !== 2 || !f.every(in01)) {
      errors.push(`${name}（效果 ${id}）：params.focus 须为 [x,y] 归一化坐标（0–1），收到 ${JSON.stringify(f)}`);
    }
    if (p.radius != null && !(isNum(p.radius) && p.radius > 0 && p.radius <= 0.5)) {
      errors.push(`${name}（效果 ${id}）：params.radius=${p.radius} 不合理（0–0.5，相对画面高）`);
    }
  };

  if (shot.type === 'effect') {
    if (!isStr(id)) { errors.push(`${name}（effect）：params.effect 缺失（须写效果编号，如 "C05"）`); return errors; }
    if (!EFFECT_SHOT_IDS.includes(id)) {
      errors.push(`${name}（effect）：params.effect="${id}" 不是 type:effect 可引用效果（可选 ${EFFECT_SHOT_IDS.join('/')}；A02 用 type:title、C04 用 type:barChart）`);
      return errors;
    }
  } else if (id == null || !EFFECT_IDS.includes(id)) {
    return errors; // 非第一批效果引用：兼容校验在 packs.checkEffectCompat
  }

  switch (id) {
    case 'A02':
      if (shot.type !== 'title') errors.push(`${name}（效果 A02）：须用 type:title 镜头（片头形变变角标），收到 type="${shot.type}"`);
      if (p.morphDur != null && !(isNum(p.morphDur) && p.morphDur > 0.1 && (len == null || p.morphDur < len))) {
        errors.push(`${name}（效果 A02）：params.morphDur=${p.morphDur} 不合理（须 >0.1 且小于镜头时长）`);
      }
      break;
    case 'C04': {
      if (shot.type !== 'barChart') errors.push(`${name}（效果 C04）：须用 type:barChart 镜头，收到 type="${shot.type}"`);
      const items = Array.isArray(p.items) ? p.items : [];
      if (!items.length) errors.push(`${name}（效果 C04）：params.items 不能为空`);
      items.forEach((d, i) => {
        if (!isNum(d?.value)) errors.push(`${name}（效果 C04）：params.items[${i}].value 须为有限数（可负），收到 ${JSON.stringify(d?.value)}`);
      });
      if (p.threshold != null && !isNum(p.threshold.value)) {
        errors.push(`${name}（效果 C04）：params.threshold.value 须为有限数`);
      }
      needSource();
      break;
    }
    case 'C02':
      if (!in01(p.ratio)) errors.push(`${name}（效果 C02）：params.ratio=${p.ratio} 不合理（须 0–1 比例）`);
      needAsset(true); needSource(); needCredit();
      break;
    case 'C05':
      if (!isNum(p.from) || !isNum(p.to)) errors.push(`${name}（效果 C05）：params.from/to 须为有限数，收到 from=${p.from} to=${p.to}`);
      else if (p.from === p.to) errors.push(`${name}（效果 C05）：params.from 与 to 相等（${p.from}），翻牌对照须有变化`);
      if (!isStr(p.labelZh)) errors.push(`${name}（效果 C05）：params.labelZh 缺失（所比指标名必填）`);
      needSource();
      break;
    case 'C08': {
      const v = typeof p.value === 'string' ? p.value.replace(/[,\s]/g, '') : p.value;
      if (!(isNum(v) && Number.isInteger(v) && v >= 0) && !(typeof v === 'string' && /^\d+$/.test(v))) {
        errors.push(`${name}（效果 C08）：params.value=${JSON.stringify(p.value)} 须为非负整数`);
      }
      if (!isStr(p.labelZh)) errors.push(`${name}（效果 C08）：params.labelZh 缺失（所数之物必填）`);
      needSource();
      break;
    }
    case 'C09':
      if (!(isNum(p.total) && Number.isInteger(p.total) && p.total > 0 && p.total <= 2000)) {
        errors.push(`${name}（效果 C09）：params.total=${p.total} 须为 1–2000 正整数（一人一点，超限改用比例表达）`);
      }
      if (!(isNum(p.affected) && Number.isInteger(p.affected) && p.affected >= 0
        && (!isNum(p.total) || p.affected <= p.total))) {
        errors.push(`${name}（效果 C09）：params.affected=${p.affected} 须为 0–total 的整数`);
      }
      if (!isStr(p.labelZh)) errors.push(`${name}（效果 C09）：params.labelZh 缺失`);
      needSource();
      break;
    case 'D02': {
      needAsset(); needSource(); needCredit();
      const rows = Array.isArray(p.rows) ? p.rows : [];
      if (!rows.length) errors.push(`${name}（效果 D02）：params.rows 不能为空（逐行 bbox+注释必填，fail-closed）`);
      rows.forEach((r, i) => {
        checkBbox(r?.bbox, `params.rows[${i}].bbox`);
        if (!isStr(r?.note)) errors.push(`${name}（效果 D02）：params.rows[${i}].note 缺失（该行注释/翻译必填）`);
      });
      break;
    }
    case 'D04': {
      needAsset(); needSource(); needCredit();
      const marks = Array.isArray(p.marks) ? p.marks : [];
      if (!marks.length) errors.push(`${name}（效果 D04）：params.marks 不能为空（原句 bbox 必填，fail-closed）`);
      marks.forEach((m, i) => checkBbox(m, `params.marks[${i}]`));
      if (p.big != null && !isNum(p.big.value)) errors.push(`${name}（效果 D04）：params.big.value 须为有限数`);
      break;
    }
    case 'D07': {
      needSource();
      const claimLines = p.claim?.lines, verdictLines = p.verdict?.lines;
      if (!Array.isArray(claimLines) || !claimLines.length) errors.push(`${name}（效果 D07）：params.claim.lines 不能为空（说法原文逐行必填）`);
      else claimLines.forEach((l, i) => {
        if (!isStr(l?.text)) errors.push(`${name}（效果 D07）：params.claim.lines[${i}].text 缺失`);
        else if (l.strike != null && !l.text.includes(l.strike)) {
          errors.push(`${name}（效果 D07）：params.claim.lines[${i}].strike="${l.strike}" 不是该行子串（划线须压在原文上）`);
        }
      });
      if (!Array.isArray(verdictLines) || !verdictLines.length || !verdictLines.every(isStr)) {
        errors.push(`${name}（效果 D07）：params.verdict.lines 须为非空字符串数组（核查结论必填）`);
      }
      break;
    }
    case 'D08':
      for (const k of ['known', 'unresolved']) {
        const arr = p[k];
        if (!Array.isArray(arr) || arr.length < 1 || arr.length > 6 || !arr.every(isStr)) {
          errors.push(`${name}（效果 D08）：params.${k} 须为 1–6 项非空字符串数组`);
        }
      }
      needSource();
      break;
    case 'F05': {
      const panels = Array.isArray(p.panels) ? p.panels : [];
      if (panels.length < 2) errors.push(`${name}（效果 F05）：params.panels 至少 2 个面板`);
      panels.forEach((panel, i) => {
        if (!panel?.asset && !panel?.frames) errors.push(`${name}（效果 F05）：params.panels[${i}] 缺 asset/frames，该格将是空底`);
      });
      if (p.stages != null) {
        const st = p.stages;
        const okStage = s => Array.isArray(s) && s.length === 2
          && s.every(v => Number.isInteger(v) && v >= 1) && s[0] * s[1] <= 16;
        if (!Array.isArray(st) || !st.length || !st.every(okStage)) {
          errors.push(`${name}（效果 F05）：params.stages 须为 [[列,行],..] 且每级格数 ≤16`);
        } else {
          for (let i = 1; i < st.length; i++) {
            if (st[i][0] * st[i][1] <= st[i - 1][0] * st[i - 1][1]) {
              errors.push(`${name}（效果 F05）：params.stages 须逐级扩张（第 ${i + 1} 级格数未大于上一级）`);
              break;
            }
          }
        }
      }
      needCredit();
      break;
    }
    case 'F10': {
      const steps = Array.isArray(p.steps) ? p.steps : [];
      if (steps.length < 2 || steps.length > 4) errors.push(`${name}（效果 F10）：params.steps 须为 2–4 步`);
      steps.forEach((s, i) => { if (!isStr(s?.label)) errors.push(`${name}（效果 F10）：params.steps[${i}].label 缺失`); });
      if (p.counter != null) {
        if (!isNum(p.counter.value)) errors.push(`${name}（效果 F10）：params.counter.value 须为有限数`);
        needSource();
      }
      break;
    }
    case 'G02':
      checkFocus(); needAsset(true); needCredit();
      if (!isStr(p.labelZh)) errors.push(`${name}（效果 G02）：params.labelZh 缺失（标注名称必填）`);
      break;
    case 'G03':
      checkFocus(); needAsset(true); needCredit();
      if (p.zoom != null && !(isNum(p.zoom) && p.zoom >= 1.5 && p.zoom <= 3)) {
        errors.push(`${name}（效果 G03）：params.zoom=${p.zoom} 不合理（1.5–3）`);
      }
      if (!isStr(p.labelZh)) errors.push(`${name}（效果 G03）：params.labelZh 缺失（标注名称必填）`);
      break;
    case 'H04': {
      const segs = Array.isArray(p.segments) ? p.segments : [];
      if (segs.length < 2) errors.push(`${name}（效果 H04）：params.segments 至少 2 段（控制权交接须有分段）`);
      segs.forEach((s, i) => {
        if (!isStr(s?.label)) errors.push(`${name}（效果 H04）：params.segments[${i}].label 缺失`);
        if (!isNum(s?.at) || s.at < 0 || (len != null && s.at >= len)) {
          errors.push(`${name}（效果 H04）：params.segments[${i}].at=${s?.at} 须为镜内相对秒数（0≤at<镜头时长）`);
        }
        if (i > 0 && isNum(s?.at) && isNum(segs[i - 1]?.at) && s.at <= segs[i - 1].at) {
          errors.push(`${name}（效果 H04）：params.segments 的 at 须递增`);
        }
      });
      (Array.isArray(p.badges) ? p.badges : []).forEach((b, i) => {
        if (!['live', 'window', 'slow'].includes(b?.state)) {
          errors.push(`${name}（效果 H04）：params.badges[${i}].state="${b?.state}" 须为 live/window/slow（同步状态诚实标注）`);
        }
      });
      break;
    }
    case 'I09':
      if (!['spin', 'slam', 'pan', 'tilt', 'push'].includes(p.mode ?? 'push')) {
        errors.push(`${name}（效果 I09）：params.mode="${p.mode}" 须为 spin/slam/pan/tilt/push`);
      }
      needAsset(); needCredit();
      break;
  }
  return errors;
}

// 效果声音事件（相对镜头的事件表，供引擎 events() 展开；类型均在包白名单内）
export function effectSoundEvents(shot) {
  const p = shot?.params || {};
  const id = p.effect;
  const len = Math.max(0.5, (shot?.b ?? 0) - (shot?.a ?? 0));
  const ev = [];
  const add = (at, type, d) => ev.push({ at: Math.round(at * 1000) / 1000, type, ...(d ? { d } : {}) });
  switch (id) {
    case 'A02': add(Math.max(0, len - (p.morphDur ?? 0.5)), 'pop'); break;
    case 'C02': add(0.1, 'card'); add(0.25, 'counter', Math.min(1.2, len * 0.4)); break;
    case 'C05': {
      add(0.1, 'card');
      const digits = Math.max(String(Math.trunc(Math.abs(p.from ?? 0))).length,
        String(Math.trunc(Math.abs(p.to ?? 0))).length);
      for (let i = 0; i < digits; i++) add(0.35 + i * 0.22, 'tick');
      add(0.4 + digits * 0.22, 'stamp');
      break;
    }
    case 'C08': {
      const digits = String(p.value ?? '').replace(/[,\s]/g, '').length || 1;
      for (let i = 0; i < digits; i++) add(0.3 + i * 0.28, 'tick'); // 逐位锁定：tick，不用铃音
      add(0.35 + digits * 0.28, 'stamp');
      break;
    }
    case 'C09': add(0.1, 'card'); add(0.3, 'counter', Math.min(1.6, len * 0.5)); break;
    case 'D02':
      add(0.1, 'card');
      (p.rows || []).forEach((r, i) => add(r.at ?? (0.3 + i * (len * 0.7 / Math.max(1, (p.rows || []).length))), 'marker', 0.35));
      break;
    case 'D04':
      add(0.1, 'card');
      (p.marks || []).forEach(m => add(m.at ?? 0.35, 'marker', 0.4));
      if (p.big) add(p.big.at ?? len * 0.55, 'stamp');
      break;
    case 'D07': add(0.1, 'card'); add(len * 0.45, 'marker', 0.4); add(len * 0.6, 'stamp'); break;
    case 'D08': {
      add(0.1, 'card');
      const n = (p.known?.length || 0) + (p.unresolved?.length || 0);
      for (let i = 0; i < n; i++) add(0.3 + i * 0.18, 'pop');
      break;
    }
    case 'F05': {
      const stages = Array.isArray(p.stages) && p.stages.length ? p.stages : [[1, 2], [2, 2], [3, 3], [4, 4]];
      stages.forEach((s, i) => add(0.15 + i * (len * 0.75 / stages.length), i === stages.length - 1 ? 'cut' : 'pop'));
      break;
    }
    case 'F10':
      add(0.1, 'card');
      (p.steps || []).forEach((s, i) => add(0.3 + i * 0.35, 'pop'));
      if (p.counter) add(0.4 + (p.steps?.length || 0) * 0.35, 'counter', 0.8);
      break;
    case 'G02': add(0.15, 'shutter'); add(0.45, 'draw', 0.5); break;
    case 'G03': add(p.freezeAt ?? 0.4, 'shutter'); add((p.freezeAt ?? 0.4) + 0.3, 'draw', 0.5); break;
    case 'H04':
      add(0.1, 'card');
      (p.segments || []).forEach(s => { if (s.at > 0) add(s.at, 'tick'); });
      break;
    case 'I09': add(0.15, 'paper'); if ((p.mode ?? 'push') === 'slam' || p.mode === 'spin') add(0.55, 'slam'); break;
  }
  return ev;
}

// ---------- 渲染 ----------
// env 由引擎注入：{ctx,W,H,V(tokens),P(caption.params),C,F,GRADE,meta,
// text,tw,num,numWidth,ledger,backdrop,veil,flash,coverPhoto,panelImage,
// getImg,frameAt,sourceTag,chipLabel,pushText,clamp,lerp,seg,eo,eio,back,
// hexA,fmtVal,hash01,bigNumber,annotate,diagramLabel}
export function createEffectRenderers(env) {
  const { ctx, W, H, V, P, C, F, GRADE, text, tw, num, numWidth, ledger,
    backdrop, veil, flash, coverPhoto, panelImage, getImg, frameAt,
    sourceTag, chipLabel, pushText, clamp, lerp, seg, eo, eio, back,
    hexA, fmtVal, hash01, bigNumber } = env;
  const accent = i => V.accents[i % V.accents.length];
  const ltOf = (shot, t) => t - shot.a;
  const uOf = (shot, t) => seg(t, shot.a, shot.b);
  // 数据类效果底：账本/星尘随包（ledger() 已按包切换）
  const dataBg = (shot, t) => {
    const bgAsset = shot.params?.bgAsset;
    if (bgAsset) {
      coverPhoto(getImg(bgAsset, shot.params?.bgDims), [0, 0, W, H], lerp(1, 1.04, uOf(shot, t)), .5, .5, GRADE);
      ctx.fillStyle = 'rgba(10,10,8,.70)'; ctx.fillRect(0, 0, W, H);
    } else ledger(t, shot.a, true, { bg: shot.params?.bg });
  };
  const titleBlock = (shot, t, zh, en, x = 140, y = 210) => {
    if (!zh && !en) return y;
    const k = eo(seg(t, shot.a + 0.05, shot.a + 0.35));
    ctx.save(); ctx.globalAlpha = k; ctx.translate((1 - k) * -24, 0);
    if (zh) { text(zh, x, y, `900 62px ${F.zh9}`, C.ink); pushText('fx-title', zh, x, y - 62, x + 900, y + 10); }
    if (en) text(String(en).toUpperCase(), x + 4, y + 44, `800 26px ${F.n8}`, C.honey);
    ctx.restore();
    return y + (en ? 78 : 30);
  };
  const panel = (x, y, w, h, alpha = 1) => {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = V.effectPanel; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = V.effectLine; ctx.lineWidth = 1.5;
    ctx.strokeRect(x + .75, y + .75, w - 1.5, h - 1.5);
    ctx.restore();
  };
  const assetImage = (shot, t, box, opts = {}) => {
    const p = shot.params || {};
    const fake = { ...shot, asset: shot.asset ?? p.asset, params: p };
    if (p.frames) {
      const im = frameAt(fake.asset, p.frames, ltOf(shot, t), p.pattern, p.dims);
      coverPhoto(im, box, opts.zoom ?? 1.02, opts.fx ?? .5, opts.fy ?? .5, opts.filter || GRADE);
    } else {
      const im = getImg(fake.asset, p.dims);
      coverPhoto(im, box, opts.zoom ?? 1.02, opts.fx ?? .5, opts.fy ?? .5, opts.filter || GRADE);
    }
  };
  const srcTag = (shot, t, at = 0.15) => {
    const s = shot.source || shot.params?.source;
    if (s) sourceTag(t, shot.a + at, s);
  };

  // F05 网格逐级扩张：1×2→…→4×4，新格散序点亮不回黑，末级高频重切
  function effectGridStages(shot, t) {
    const p = shot.params || {}, panels = p.panels || [];
    const stages = Array.isArray(p.stages) && p.stages.length ? p.stages : [[1, 2], [2, 2], [3, 3], [4, 4]];
    const len = shot.b - shot.a, lt = ltOf(shot, t);
    const stageDur = len * 0.82 / stages.length;
    const si = Math.min(stages.length - 1, Math.floor(Math.max(0, lt - 0.1) / stageDur));
    const [cols, rows] = stages[si];
    const gap = 10, cw = (W - gap * (cols + 1)) / cols, ch = (H - gap * (rows + 1)) / rows;
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    // 上一级网格作底图保留，新级格子在其上点亮，不露黑格
    if (si > 0) {
      const [pc, pr] = stages[si - 1];
      const pgap = 10, pcw = (W - pgap * (pc + 1)) / pc, pch = (H - pgap * (pr + 1)) / pr;
      for (let r = 0; r < pr; r++) for (let c = 0; c < pc; c++) {
        const idx = r * pc + c;
        panelImage(panels[idx % panels.length] || {}, shot, t, [pgap + c * (pcw + pgap), pgap + r * (pch + pgap), pcw, pch]);
      }
      ctx.fillStyle = 'rgba(10,10,8,.35)'; ctx.fillRect(0, 0, W, H);
    }
    // 散序：格序按哈希打散后逐格点亮（确定性）
    const cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r]);
    const order = cells.map((cell, i) => [hash01(i * 7 + si * 131), cell]).sort((a, b) => a[0] - b[0]);
    const stageLt = lt - 0.1 - si * stageDur;
    order.forEach(([h, [c, r]], rank) => {
      const onAt = rank * (stageDur * 0.55 / Math.max(1, cells.length));
      const k = eo(seg(stageLt, onAt, onAt + 0.22));
      if (k <= 0) return;
      const idx = r * cols + c;
      const panelDef = panels[idx % panels.length] || {};
      // 末级高频重切：格内素材按节拍轮换
      const swap = (si === stages.length - 1 && panels[idx % panels.length]?.frames) ? Math.floor(Math.max(0, lt) * 4 + idx) % panels.length : idx % panels.length;
      const src = panels[swap] || panelDef;
      const x = gap + c * (cw + gap), y = gap + r * (ch + gap);
      ctx.save(); ctx.globalAlpha = k;
      panelImage(src, shot, t, [x, y, cw, ch]);
      ctx.strokeStyle = hexA(accent(idx), 0.55); ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
      if (src.label && cw > 260) {
        ctx.fillStyle = V.chip; ctx.fillRect(x + 14, y + ch - 54, tw(src.label, `900 26px ${F.zh9}`) + 28, 40);
        text(src.label, x + 28, y + ch - 26, `900 26px ${F.zh9}`, C.ink);
      }
      ctx.restore();
      void h;
    });
    veil();
    if (p.label) chipLabel(p.label, 120, H - 64, { size: 34, bar: C.honey });
  }

  // C02 以变暗表现比例：竖线横扫至 ratio，扫过侧去饱和变暗，百分比落暗侧
  function effectProportion(shot, t) {
    const p = shot.params || {};
    const ratio = clamp(p.ratio ?? 0, 0, 1);
    const k = eio(seg(t, shot.a + 0.25, shot.a + 1.15));
    const xLine = W * ratio * k;
    assetImage(shot, t, [0, 0, W, H], { zoom: lerp(1, 1.03, uOf(shot, t)), fx: p.focus?.[0] ?? .5, fy: p.focus?.[1] ?? .5 });
    if (xLine > 0) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, xLine, H); ctx.clip();
      assetImage(shot, t, [0, 0, W, H], { zoom: lerp(1, 1.03, uOf(shot, t)), fx: p.focus?.[0] ?? .5, fy: p.focus?.[1] ?? .5, filter: `${GRADE} grayscale(.92) brightness(.42) contrast(1.1)` });
      ctx.fillStyle = 'rgba(10,10,8,.28)'; ctx.fillRect(0, 0, xLine, H);
      ctx.restore();
      ctx.save(); ctx.shadowColor = hexA(C.honey, .7); ctx.shadowBlur = 14 * V.glowAlpha;
      ctx.fillStyle = C.honey; ctx.fillRect(xLine - 3, 0, 6, H); ctx.restore();
    }
    veil();
    const pct = p.valueText || `≈${Math.round(ratio * 100)}%`;
    const kp = eo(seg(t, shot.a + 0.9, shot.a + 1.25));
    if (kp > 0) {
      ctx.save(); ctx.globalAlpha = kp;
      const x = clamp(xLine / 2, 220, W - 420);
      num(pct, x, 470, 150, C.honey, 'center');
      if (p.label) text(p.label, x, 545, `900 44px ${F.zh9}`, C.ink, 'center');
      ctx.restore();
      pushText('fx-c02', `${pct}${p.label || ''}`, x - 300, 330, x + 300, 560);
    }
    srcTag(shot, t);
  }

  // C05 翻牌前后对照：每位牌片上下翻动旧→新，右侧变化量
  function effectSplitFlap(shot, t) {
    const p = shot.params || {};
    dataBg(shot, t);
    const top = titleBlock(shot, t, p.labelZh, p.labelEn);
    const dec = p.decimals ?? 0;
    const fmt = v => Math.abs(v).toFixed(dec);
    const fromS = fmt(p.from ?? 0), toS = fmt(p.to ?? 0);
    const width = Math.max(fromS.length, toS.length);
    const pad = s => s.padStart(width, ' ');
    const A = pad(fromS), B = pad(toS);
    const tileW = Math.min(200, Math.floor(980 / width)), tileH = Math.round(tileW * 1.42), gap = 14;
    const totalW = width * tileW + (width - 1) * gap;
    const x0 = 140, y0 = Math.max(400, top + 90);
    // 旧值行标签
    text(p.fromLabel || '此前', x0, y0 - 26, `900 32px ${F.zh9}`, C.grey);
    for (let i = 0; i < width; i++) {
      const x = x0 + i * (tileW + gap);
      const flipAt = shot.a + 0.45 + i * 0.22;
      const fk = seg(t, flipAt, flipAt + 0.34); // 0 旧 1 新
      const ch = fk < 0.5 ? A[i] : B[i];
      const squash = fk > 0 && fk < 1 ? Math.abs(Math.cos(fk * Math.PI)) : 1;
      ctx.save();
      ctx.fillStyle = V.flipFace; ctx.fillRect(x, y0, tileW, tileH);
      ctx.strokeStyle = V.effectLine; ctx.lineWidth = 1.5;
      ctx.strokeRect(x + .75, y0 + .75, tileW - 1.5, tileH - 1.5);
      ctx.fillStyle = hexA(C.honey, .9); ctx.fillRect(x, y0, tileW, 6);
      ctx.beginPath(); ctx.rect(x, y0, tileW, tileH); ctx.clip();
      ctx.translate(x + tileW / 2, y0 + tileH / 2); ctx.scale(1, Math.max(.08, squash));
      if (ch.trim()) num(ch, 0, tileH * 0.31, Math.round(tileW * 1.08), fk >= 1 ? C.honey : C.ink, 'center');
      ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(x, y0 + tileH / 2 - 2, tileW, 4);
    }
    if ((p.from ?? 0) < 0 || (p.to ?? 0) < 0) num('−', x0 - 70, y0 + 118, 110, C.loss, 'center');
    if (p.unit) text(p.unit, x0 + totalW + 30, y0 + 128, `900 52px ${F.zh9}`, C.dim);
    const kd = eo(seg(t, shot.a + 0.55 + width * 0.22, shot.a + 0.9 + width * 0.22));
    if (kd > 0) {
      const delta = p.deltaLabel || (() => {
        const d = (p.to ?? 0) - (p.from ?? 0);
        return `${d >= 0 ? '+' : '−'}${fmtVal(Math.abs(d), dec)}${p.unit || ''}`;
      })();
      ctx.save(); ctx.globalAlpha = kd; ctx.translate(x0, y0 + tileH + 96);
      const sc = lerp(1.25, 1, back(kd, 1.4)); ctx.scale(sc, sc);
      ctx.fillStyle = (p.to ?? 0) >= (p.from ?? 0) ? C.honey : V.mark;
      const w = tw(delta, `900 64px ${F.zh9}`) + 56;
      ctx.fillRect(0, -72, w, 96);
      text(delta, 28, 0, `900 64px ${F.zh9}`, C.bg);
      ctx.restore();
      pushText('fx-c05', `${p.labelZh || ''}${fromS}→${toS}${delta}`, x0, y0 - 60, x0 + totalW + 300, y0 + tileH + 110);
    }
    veil('c'); srcTag(shot, t);
  }

  // C08 数字逐位锁定：逐位踩拍锁定、未锁位滚动，细线+双语说明
  function effectNumberLock(shot, t) {
    const p = shot.params || {};
    dataBg(shot, t);
    const digits = String(p.value ?? '').replace(/[,\s]/g, '');
    const size = digits.length > 9 ? 150 : digits.length > 6 ? 190 : 230;
    const cw = numWidth('0', size);
    const totalW = cw * digits.length;
    const x0 = (W - totalW) / 2, y0 = 520;
    const lt = ltOf(shot, t);
    [...digits].forEach((ch, i) => {
      const lockAt = 0.3 + i * 0.28;
      const locked = lt >= lockAt;
      const shown = locked ? ch : String(Math.floor(hash01(i * 31 + Math.floor(lt * 14)) * 10));
      const pop = locked ? 1 + 0.12 * Math.max(0, 1 - (lt - lockAt) / 0.18) : 1;
      ctx.save(); ctx.translate(x0 + cw * (i + .5), y0); ctx.scale(pop, pop);
      num(shown, 0, 0, size, locked ? C.honey : C.grey, 'center');
      ctx.restore();
      if (locked) { ctx.fillStyle = C.honey; ctx.fillRect(x0 + cw * i + 8, y0 + 34, cw - 16, 6); }
    });
    const kl = eo(seg(t, shot.a + 0.3, shot.a + 0.3 + digits.length * 0.28));
    ctx.fillStyle = V.effectLine; ctx.fillRect(x0, y0 + 74, totalW, 2);
    ctx.fillStyle = C.honey; ctx.fillRect(x0, y0 + 74, totalW * kl, 2);
    const kt = eo(seg(t, shot.a + 0.5 + digits.length * 0.28, shot.a + 0.9 + digits.length * 0.28));
    if (kt > 0) {
      ctx.save(); ctx.globalAlpha = kt;
      text(`${p.labelZh || ''}${p.unit ? `（${p.unit}）` : ''}`, W / 2, y0 + 160, `900 52px ${F.zh9}`, C.ink, 'center');
      if (p.labelEn) text(String(p.labelEn).toUpperCase(), W / 2, y0 + 210, `800 26px ${F.n8}`, C.grey, 'center');
      ctx.restore();
    }
    pushText('fx-c08', `${digits}${p.labelZh || ''}`, x0, y0 - size, x0 + totalW, y0 + 220);
    veil('c'); srcTag(shot, t);
  }

  // C09 一人一点点阵：受影响者逐个变强调色空心环，大数字收束
  function effectDots(shot, t) {
    const p = shot.params || {};
    dataBg(shot, t);
    const top = titleBlock(shot, t, p.labelZh, p.labelEn);
    const total = p.total ?? 0, affected = p.affected ?? 0;
    const cols = Math.ceil(Math.sqrt(total * 2.1));
    const rows = Math.ceil(total / cols);
    const areaW = 1180, areaH = 520;
    const cell = Math.min(areaW / cols, areaH / rows);
    const x0 = 140 + (areaW - cell * cols) / 2, y0 = Math.max(360, top + 40);
    const k = eo(seg(t, shot.a + 0.3, shot.a + Math.min(2.2, (shot.b - shot.a) * 0.55)));
    const shownAffected = Math.round(affected * k);
    for (let i = 0; i < total; i++) {
      const cx = x0 + (i % cols + .5) * cell, cy = y0 + (Math.floor(i / cols) + .5) * cell;
      const r = Math.max(3, cell * 0.30);
      if (i < shownAffected) {
        ctx.strokeStyle = V.mark; ctx.lineWidth = Math.max(2, r * 0.42);
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
      } else {
        ctx.fillStyle = hexA(C.ink, .55);
        ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, 7); ctx.fill();
      }
    }
    const kx = eo(seg(t, shot.a + 0.5, shot.a + 1.4));
    if (kx > 0) {
      ctx.save(); ctx.globalAlpha = kx;
      num(fmtVal(affected * kx, 0), 1420, y0 + 190, 170, V.mark, 'left');
      text(`${p.unit || '人'} / 共 ${fmtVal(total, 0)}`, 1426, y0 + 262, `900 40px ${F.zh9}`, C.dim);
      ctx.restore();
      pushText('fx-c09', `${p.labelZh || ''}${affected}/${total}`, 140, y0 - 40, 1780, y0 + areaH);
    }
    veil('c'); srcTag(shot, t);
  }

  // 文件页绘制（D02/D04 共用）：纸面+阴影，返回页几何；bbox 归一化或 px
  function docPage(shot, t, opts = {}) {
    const p = shot.params || {};
    const im = getImg(shot.asset ?? p.asset, p.dims);
    if (V.glowAlpha > 0) backdrop(t, { seed: 43, stars: 40, glow: 'honey' });
    else { ctx.fillStyle = V.desk; ctx.fillRect(0, 0, W, H); }
    const aspect = (im.width || 1240) / (im.height || 1754);
    const ph = (opts.ph ?? H * 0.88), pw = ph * aspect;
    const cx = opts.cx ?? W * 0.40, cy = opts.cy ?? H * 0.47;
    const x0 = cx - pw / 2, y0 = cy - ph / 2;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-0.012); ctx.translate(-cx, -cy);
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 46; ctx.shadowOffsetY = 16;
    ctx.fillStyle = V.paperTop; ctx.fillRect(x0, y0, pw, ph);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.filter = 'contrast(1.06) sepia(0.06)';
    ctx.drawImage(im, x0, y0, pw, ph);
    ctx.filter = 'none';
    ctx.restore();
    const toPx = (v, total) => (Math.abs(v) <= 1.5 ? v * total : v);
    return { im, x0, y0, pw, ph, box: b => [x0 + toPx(b.x, pw), y0 + toPx(b.y, ph), toPx(b.w, pw), toPx(b.h, ph)] };
  }

  // D02 文件逐行窗口：大页裁切聚焦当前行（页超出画框、镜头在行间移动），
  // 高亮 multiply 扫过，左侧大引号压场（文件原句版式）
  function effectDocRows(shot, t) {
    const p = shot.params || {}, rows = p.rows || [];
    const len = shot.b - shot.a, lt = ltOf(shot, t);
    const rowAt = rows.map((r, i) => r.at ?? (0.35 + i * (len * 0.72 / Math.max(1, rows.length))));
    let cur = 0;
    rowAt.forEach((at, i) => { if (lt >= at) cur = i; });
    const ph = H * lerp(2.25, 2.42, eio(uOf(shot, t)));
    const fyOf = i => { const b = rows[i].bbox; return Math.abs(b.y) <= 1.5 ? b.y + b.h / 2 : 0.5; };
    const cyOf = i => H * 0.40 - (fyOf(i) - 0.5) * ph;
    let cy = cyOf(cur);
    if (cur > 0) { const k = eio(seg(lt, rowAt[cur], rowAt[cur] + 0.55)); cy = lerp(cyOf(cur - 1), cyOf(cur), k); }
    const page = docPage(shot, t, { cx: W * 0.58, cy, ph });
    // 已扫过的行保留高亮，当前行扫入
    rows.forEach((r, i) => {
      if (i > cur) return;
      const [x, y, w, h] = page.box(r.bbox);
      const k = i === cur ? eo(seg(lt, rowAt[cur] + 0.15, rowAt[cur] + 0.6)) : 1;
      if (k <= 0) return;
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(255,200,30,${V.highlightAlpha})`;
      ctx.fillRect(x - 12, y - 7, (w + 24) * k, h + 14);
      ctx.restore();
    });
    // 暗角（桌面氛围）
    const vg = ctx.createRadialGradient(W * 0.56, H * 0.4, 320, W * 0.56, H * 0.4, 1250);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    veil('c');
    // 大引号（文件原句版式）：左侧桌面区以引号压场，不另加色块
    const kq = eo(seg(lt, 0.15, 0.4));
    ctx.save(); ctx.globalAlpha = kq;
    text('\u201c', 150, 560, `900 300px ${F.n8}`, C.honey);
    ctx.restore();
    srcTag(shot, t);
  }
  function wrapText(s, x, y, maxW, size, lineH, color, weight = 900) {
    const f = `${weight} ${size}px ${F.zh9}`;
    let line = '', yy = y;
    for (const ch of String(s || '')) {
      if (tw(line + ch, f) > maxW && line) { text(line, x, yy, f, color); yy += lineH; line = ch; }
      else line += ch;
    }
    if (line) text(line, x, yy, f, color);
    return yy;
  }

  // D04 标记条压原句：强调色标记条压扫描件原句，数字变同色大块
  function effectDocMark(shot, t) {
    const p = shot.params || {}, marks = p.marks || [];
    const page = docPage(shot, t, { cx: p.big ? W * 0.36 : W * 0.46 });
    marks.forEach((m, i) => {
      const [x, y, w, h] = page.box(m);
      const k = eo(seg(t, shot.a + (m.at ?? (0.35 + i * 0.4)), shot.a + (m.at ?? (0.35 + i * 0.4)) + 0.4));
      if (k <= 0) return;
      ctx.save(); ctx.globalAlpha = 0.88;
      ctx.fillStyle = V.mark;
      ctx.fillRect(x - 10, y + h * 0.55, (w + 20) * k, Math.max(10, h * 0.42));
      ctx.restore();
    });
    if (p.sideAsset) {
      const im = getImg(p.sideAsset, p.sideDims);
      coverPhoto(im, [W - 430, 0, 430, H], lerp(1.02, 1.1, uOf(shot, t)), .5, .5, GRADE);
      ctx.fillStyle = V.mark; ctx.fillRect(W - 436, 0, 6, H);
    }
    veil('c');
    if (p.big) {
      bigNumber({
        x: p.big.x ?? 1180, y: p.big.y ?? 600, size: p.big.size ?? 150,
        value: p.big.value ?? 0, decimals: p.big.decimals ?? 0,
        unit: p.big.unit || '', label: p.big.label || '',
        t, t0: shot.a + (p.big.at ?? (shot.b - shot.a) * 0.55), rollDur: .45,
      });
    }
    srcTag(shot, t);
  }

  // D07 当年说法对核查：说法卡→核查卡，错误词红线划掉
  function effectClaimCheck(shot, t) {
    const p = shot.params || {};
    dataBg(shot, t);
    const len = shot.b - shot.a, lt = ltOf(shot, t);
    const claim = p.claim || {}, verdict = p.verdict || {};
    const k1 = eo(seg(t, shot.a + 0.1, shot.a + 0.45));
    ctx.save(); ctx.globalAlpha = k1;
    panel(140, 210, 1080, 430);
    ctx.fillStyle = C.grey; ctx.fillRect(140, 210, 10, 430);
    text(claim.label || '当年的说法', 190, 292, `900 40px ${F.zh9}`, C.grey);
    if (claim.who || claim.when) {
      text([claim.who, claim.when].filter(Boolean).join(' · '), 190, 344, `500 28px ${F.zh5}`, C.dim);
    }
    (claim.lines || []).forEach((l, i) => {
      const y = 440 + i * 84;
      text(l.text, 190, y, `900 56px ${F.zh9}`, C.ink);
      if (l.strike) {
        const idx = l.text.indexOf(l.strike);
        const sx = 190 + tw(l.text.slice(0, idx), `900 56px ${F.zh9}`);
        const sw = tw(l.strike, `900 56px ${F.zh9}`);
        const ks = eo(seg(t, shot.a + len * 0.45, shot.a + len * 0.62));
        if (ks > 0) {
          ctx.save(); ctx.strokeStyle = V.mark; ctx.lineWidth = 7; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(sx - 6, y - 20); ctx.lineTo(sx - 6 + (sw + 12) * ks, y - 20); ctx.stroke();
          ctx.restore();
        }
      }
      pushText(`fx-d07-claim:${i}`, l.text, 190, y - 56, 1180, y + 14);
    });
    ctx.restore();
    const k2 = eo(seg(t, shot.a + len * 0.55, shot.a + len * 0.75));
    if (k2 > 0) {
      ctx.save(); ctx.globalAlpha = k2; ctx.translate((1 - k2) * 60, 0);
      panel(700, 560, 1080, 270);
      ctx.fillStyle = V.ok; ctx.fillRect(700, 560, 10, 270);
      text(verdict.label || '核查结果', 750, 642, `900 40px ${F.zh9}`, V.ok);
      (verdict.lines || []).forEach((l, i) => {
        text(l, 750, 760 + i * 72, `900 50px ${F.zh9}`, C.ink);
        pushText(`fx-d07-verdict:${i}`, l, 750, 680 + i * 68, 1740, 748 + i * 68);
      });
      // 印章
      const kst = seg(t, shot.a + len * 0.66, shot.a + len * 0.78);
      if (kst > 0) {
        ctx.save(); ctx.translate(1620, 632); ctx.rotate(-0.14);
        const sc = lerp(1.7, 1, back(kst, 1.4)); ctx.scale(sc, sc); ctx.globalAlpha = clamp(kst * 3);
        ctx.strokeStyle = V.mark; ctx.lineWidth = 5; ctx.strokeRect(-86, -42, 172, 84);
        text(p.stampText || '不成立', 0, 20, `900 52px ${F.zh9}`, V.mark, 'center');
        ctx.restore();
      }
      ctx.restore();
    }
    void lt;
    veil('c'); srcTag(shot, t);
  }

  // D08 已知与未解两栏：打勾框对虚线框，逐项入场
  function effectKnown(shot, t) {
    const p = shot.params || {};
    dataBg(shot, t);
    titleBlock(shot, t, p.titleZh || '已知与未解', p.titleEn || 'KNOWN / UNRESOLVED');
    const cols = [
      { items: p.known || [], label: p.knownLabel || '已证实', col: V.ok, dashed: false, x: 140 },
      { items: p.unresolved || [], label: p.unresolvedLabel || '未解决', col: C.grey, dashed: true, x: 990 },
    ];
    cols.forEach((col, ci) => {
      panel(col.x, 330, 790, Math.min(450, 180 + col.items.length * 80));
      ctx.fillStyle = col.col; ctx.fillRect(col.x, 330, 790, 8);
      text(col.label, col.x + 40, 418, `900 46px ${F.zh9}`, col.col);
      col.items.forEach((item, i) => {
        const t0 = shot.a + 0.3 + (ci * col.items.length + i) * 0.18;
        const k = eo(seg(t, t0, t0 + 0.35));
        if (k <= 0) return;
        const y = 500 + i * Math.min(78, 250 / Math.max(1, col.items.length));
        ctx.save(); ctx.globalAlpha = k; ctx.translate((1 - k) * 26, 0);
        ctx.strokeStyle = col.col; ctx.lineWidth = 4;
        if (col.dashed) ctx.setLineDash([9, 7]);
        ctx.strokeRect(col.x + 40, y - 34, 40, 40);
        ctx.setLineDash([]);
        if (!col.dashed) {
          ctx.beginPath(); ctx.lineCap = 'round';
          ctx.moveTo(col.x + 49, y - 14); ctx.lineTo(col.x + 58, y - 4); ctx.lineTo(col.x + 74, y - 28);
          ctx.stroke();
        } else text('?', col.x + 60, y - 2, `900 34px ${F.zh9}`, col.col, 'center');
        text(item, col.x + 104, y, `900 42px ${F.zh9}`, C.ink);
        ctx.restore();
        pushText(`fx-d08:${ci}:${i}`, item, col.x + 40, y - 44, col.x + 750, y + 16);
      });
    });
    veil('c'); srcTag(shot, t);
  }

  // F10 流程阶梯：窗口沿对角逐级升高，三角箭头，计数器爬向宣称值
  function effectStaircase(shot, t) {
    const p = shot.params || {}, steps = p.steps || [];
    dataBg(shot, t);
    titleBlock(shot, t, p.titleZh, p.titleEn);
    const n = steps.length;
    const bw = 400, bh = 300;
    const xStep = (W - 280 - bw) / Math.max(1, n - 1 || 1);
    steps.forEach((s, i) => {
      const t0 = shot.a + 0.3 + i * 0.35;
      const k = eo(seg(t, t0, t0 + 0.4));
      if (k <= 0) return;
      const x = 140 + i * xStep, y = 620 - i * 120;
      ctx.save(); ctx.globalAlpha = k; ctx.translate(0, (1 - k) * 60);
      if (s.asset || s.frames) panelImage(s, shot, t, [x, y - bh, bw, bh]);
      else { panel(x, y - bh, bw, bh); num(String(i + 1), x + bw / 2, y - bh / 2 + 60, 150, hexA(accent(i), .85), 'center'); }
      ctx.strokeStyle = accent(i); ctx.lineWidth = 5;
      ctx.strokeRect(x + 2, y - bh + 2, bw - 4, bh - 4);
      ctx.fillStyle = accent(i); ctx.fillRect(x, y, bw, 64);
      text(s.label, x + 24, y + 45, `900 40px ${F.zh9}`, C.bg);
      if (s.en) text(String(s.en).toUpperCase(), x + bw - 24, y + 43, `800 24px ${F.n8}`, C.bg, 'right');
      if (s.value != null) num(`${fmtVal(s.value, s.decimals ?? 0)}${s.unit || ''}`, x + 24, y - bh + 64, 54, C.honey);
      ctx.restore();
      pushText(`fx-f10:${i}`, s.label, x, y - bh, x + bw, y + 64);
      if (i < n - 1) {
        const ka = eo(seg(t, t0 + 0.3, t0 + 0.55));
        if (ka > 0) {
          const ax = x + bw + (xStep - bw) / 2, ay = y - bh / 2 - 60;
          ctx.save(); ctx.globalAlpha = ka; ctx.fillStyle = C.honey;
          ctx.beginPath(); ctx.moveTo(ax - 26, ay - 34); ctx.lineTo(ax + 34, ay); ctx.lineTo(ax - 26, ay + 34);
          ctx.closePath(); ctx.fill(); ctx.restore();
        }
      }
    });
    if (p.counter) {
      const t0 = shot.a + 0.4 + n * 0.35;
      const k = eo(seg(t, t0, t0 + 0.8));
      if (k > 0) {
        ctx.save(); ctx.globalAlpha = clamp(k * 2);
        num(fmtVal((p.counter.value || 0) * k, p.counter.decimals ?? 0), 140, 920, 110, C.honey);
        text(`${p.counter.unit || ''} ${p.counter.label || ''}`, 150, 978, `900 38px ${F.zh9}`, C.dim);
        ctx.restore();
      }
    }
    veil('c'); srcTag(shot, t);
  }

  // G02 推近画圈引线标注
  function effectPunchCircle(shot, t) {
    const p = shot.params || {};
    const [fx, fy] = p.focus || [.5, .5];
    const k = eio(seg(t, shot.a + 0.15, shot.a + 0.75));
    const z = lerp(1, p.zoomTo ?? 1.45, k) + 0.03 * seg(t, shot.a + 0.75, shot.b);
    assetImage(shot, t, [0, 0, W, H], { zoom: z, fx, fy });
    veil();
    // 推近后主体屏幕位置（coverPhoto 以 focus 为中心缩放的近似）
    const cx = lerp(fx * W, W / 2, k * 0.85), cy = lerp(fy * H, H / 2, k * 0.85);
    const r = (p.radius ?? 0.16) * H * lerp(0.7, 1, k);
    const kc = seg(t, shot.a + 0.55, shot.a + 1.15);
    if (kc > 0) {
      ctx.save(); ctx.strokeStyle = V.mark; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.shadowColor = hexA(V.mark, .6); ctx.shadowBlur = 16 * V.glowAlpha;
      ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * eo(kc)); ctx.stroke();
      ctx.restore();
      const kl = eo(seg(t, shot.a + 1.0, shot.a + 1.35));
      if (kl > 0 && p.labelZh) {
        const lx = clamp(cx + r + 90, 140, W - 560), ly = clamp(cy - r * 0.4, 190, H - 260);
        ctx.save(); ctx.globalAlpha = kl;
        ctx.strokeStyle = C.honey; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(cx + r * 0.72, cy - r * 0.72);
        ctx.lineTo(lx - 24, ly); ctx.stroke();
        ctx.fillStyle = C.honey; ctx.beginPath(); ctx.arc(cx + r * 0.72, cy - r * 0.72, 9, 0, 7); ctx.fill();
        chipLabel(p.labelZh, lx, ly + 16, { size: 46, bar: V.mark });
        if (p.labelEn) text(p.labelEn, lx + 6, ly + 78, `italic 500 30px ${F.it}`, C.dim);
        ctx.restore();
        pushText('fx-g02', p.labelZh, lx, ly - 40, lx + 520, ly + 90);
      }
    }
    flash(t, shot.a + 0.15, 0.1);
  }

  // G03 定格画圈放大镜：白闪定格、红圈顺时针、旁开放大窗取同一源像素
  function effectFreezeMagnify(shot, t) {
    const p = shot.params || {};
    const [fx, fy] = p.focus || [.5, .5];
    const tf = shot.a + (p.freezeAt ?? 0.4);
    const frozen = t >= tf;
    const fake = { ...shot, asset: shot.asset ?? p.asset, params: p };
    const im = p.frames
      ? frameAt(fake.asset, p.frames, Math.min(t, tf) - shot.a, p.pattern, p.dims)
      : getImg(fake.asset, p.dims);
    coverPhoto(im, [0, 0, W, H], lerp(1, 1.06, uOf(shot, t)), fx, fy,
      frozen ? `${GRADE} saturate(.55)` : GRADE);
    veil();
    if (frozen) {
      const cx = fx * W, cy = fy * H;
      const r = (p.radius ?? 0.15) * H;
      const kc = seg(t, tf + 0.15, tf + 0.85);
      ctx.save(); ctx.strokeStyle = V.mark; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.shadowColor = hexA(V.mark, .6); ctx.shadowBlur = 16 * V.glowAlpha;
      ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * eo(kc)); ctx.stroke();
      ctx.restore();
      // 放大窗：同源裁切放大 zoom 倍
      const zoom = p.zoom ?? 2;
      const mw = 560, mh = 420;
      const mx = cx < W / 2 ? W - mw - 130 : 130;
      const my = clamp(cy - mh / 2, 150, H - mh - 190);
      const km = eo(seg(t, tf + 0.55, tf + 0.95));
      if (km > 0) {
        ctx.save(); ctx.globalAlpha = km;
        ctx.strokeStyle = C.honey; ctx.lineWidth = 3; ctx.setLineDash([12, 9]);
        ctx.beginPath(); ctx.moveTo(cx + (mx > cx ? r : -r), cy); ctx.lineTo(mx > cx ? mx : mx + mw, my + mh / 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 12;
        ctx.fillStyle = C.bg; ctx.fillRect(mx - 8, my - 8, mw + 16, mh + 16);
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        ctx.save(); ctx.beginPath(); ctx.rect(mx, my, mw, mh); ctx.clip();
        // 源图 cover 到全屏的几何反推：以 focus 为中心取 1/zoom 区域
        const iw = im.width || W, ih = im.height || H;
        const coverScale = Math.max(W / iw, H / ih) * lerp(1, 1.06, uOf(shot, t));
        const srcW = mw / (coverScale * zoom), srcH = mh / (coverScale * zoom);
        const srcX = clamp(fx * iw - srcW / 2, 0, Math.max(0, iw - srcW));
        const srcY = clamp(fy * ih - srcH / 2, 0, Math.max(0, ih - srcH));
        ctx.filter = GRADE;
        ctx.drawImage(im, srcX, srcY, srcW, srcH, mx, my, mw, mh);
        ctx.filter = 'none';
        ctx.restore();
        ctx.strokeStyle = C.honey; ctx.lineWidth = 5; ctx.strokeRect(mx - 2, my - 2, mw + 4, mh + 4);
        num(`×${zoom}`, mx + mw - 18, my + 52, 44, C.honey, 'right');
        if (p.labelZh) {
          chipLabel(p.labelZh, mx, my + mh + 66, { size: 42, bar: V.mark });
          if (p.labelEn) text(p.labelEn, mx + 6, my + mh + 122, `italic 500 28px ${F.it}`, C.dim);
          pushText('fx-g03', p.labelZh, mx, my + mh + 10, mx + mw, my + mh + 130);
        }
        ctx.restore();
      }
    }
    flash(t, tf, 0.12);
  }

  // H04 控制权条与同步徽章
  function effectControlStrip(shot, t) {
    const p = shot.params || {};
    if (p.bgAsset || shot.asset) {
      assetImage(shot, t, [0, 0, W, H], { zoom: lerp(1, 1.04, uOf(shot, t)) });
      ctx.fillStyle = 'rgba(8,8,6,.42)'; ctx.fillRect(0, 0, W, H);
    } else dataBg(shot, t);
    veil();
    const lt = ltOf(shot, t);
    const segs = p.segments || [];
    let active = 0;
    segs.forEach((s, i) => { if (lt >= s.at) active = i; });
    titleBlock(shot, t, p.titleZh || '控制权交接', p.titleEn || 'CONTROL');
    if (p.clockLabel) {
      chipLabel(p.clockLabel, W - 560, 216, { size: 40, bar: C.honey, color: C.honey });
    }
    // 分段条：段宽按时长比例（末段到镜尾）
    const len = shot.b - shot.a;
    const x0 = 140, totalW = W - 280, y0 = 430, bh = 120;
    segs.forEach((s, i) => {
      const end = i + 1 < segs.length ? segs[i + 1].at : len;
      const x = x0 + totalW * (s.at / len), w = totalW * ((end - s.at) / len);
      const on = i === active, done = i < active;
      const flashK = on ? Math.max(0, 1 - (lt - s.at) / 0.35) : 0;
      ctx.save();
      ctx.fillStyle = on ? C.honey : done ? hexA(C.honey, .38) : V.effectPanel;
      ctx.fillRect(x + 4, y0, w - 8, bh);
      if (flashK > 0) { ctx.fillStyle = `rgba(255,255,255,${flashK * 0.45})`; ctx.fillRect(x + 4, y0, w - 8, bh); }
      ctx.strokeStyle = on ? C.honey : V.effectLine; ctx.lineWidth = on ? 4 : 1.5;
      ctx.strokeRect(x + 4.75, y0 + .75, w - 9.5, bh - 1.5);
      text(s.label, x + w / 2, y0 + 58, `900 42px ${F.zh9}`, on ? C.bg : C.ink, 'center');
      if (s.en) text(String(s.en).toUpperCase(), x + w / 2, y0 + 96, `800 22px ${F.n8}`, on ? C.bg : C.grey, 'center');
      ctx.restore();
      pushText(`fx-h04-seg:${i}`, s.label, x, y0, x + w, y0 + bh);
    });
    // 同步徽章：诚实标注各源状态
    const badgeText = { live: '● 实时同步 LIVE SYNC', window: '○ 同一时段 · 未逐帧同步', slow: '慢动作还原 1× REAL-TIME' };
    (p.badges || []).forEach((b, i) => {
      const y = 640 + i * 92;
      const k = eo(seg(t, shot.a + 0.3 + i * 0.2, shot.a + 0.6 + i * 0.2));
      if (k <= 0) return;
      ctx.save(); ctx.globalAlpha = k;
      const col = b.state === 'live' ? V.ok : b.state === 'window' ? C.grey : C.honey;
      panel(140, y - 52, 860, 76);
      ctx.fillStyle = col; ctx.fillRect(140, y - 52, 8, 76);
      if (b.label) text(b.label, 176, y, `900 36px ${F.zh9}`, C.ink);
      text(badgeText[b.state] || b.state, 980, y, `800 30px ${F.n8}`, col, 'right');
      ctx.restore();
      pushText(`fx-h04-badge:${i}`, `${b.label || ''}${badgeText[b.state] || ''}`, 140, y - 52, 1000, y + 24);
    });
    srcTag(shot, t);
  }

  // I09 印刷品实物拍摄：旋转/砸放/横摇/竖摇/慢推猛推，桌面+阴影实物感
  function effectPrintObject(shot, t) {
    const p = shot.params || {};
    const im = getImg(shot.asset ?? p.asset, p.dims);
    if (V.glowAlpha > 0) backdrop(t, { seed: 71, stars: 36, glow: 'honey' });
    else { ctx.fillStyle = V.desk; ctx.fillRect(0, 0, W, H); }
    const mode = p.mode ?? 'push';
    const len = shot.b - shot.a, lt = ltOf(shot, t), u = uOf(shot, t);
    const aspect = (im.width || 1240) / (im.height || 1754);
    let ph = H * 0.86, rot = p.tilt ?? -0.014, cx = W / 2, cy = H / 2;
    if (mode === 'spin') {
      const k = seg(t, shot.a, shot.a + Math.min(1.1, len * 0.4));
      rot = lerp(-2.6, p.tilt ?? -0.014, 1 - Math.pow(1 - k, 3)) ;
      ph = H * lerp(0.25, 0.86, Math.pow(k, 1.6));
      cy = H / 2 + Math.sin(clamp(k) * Math.PI) * -26 * (1 - k);
    } else if (mode === 'slam') {
      const k = seg(t, shot.a, shot.a + 0.42);
      ph = H * lerp(1.5, 0.86, eo(k));
      rot = lerp(0.09, p.tilt ?? -0.014, eo(k));
      cy = H / 2 + (k >= 1 ? Math.sin(Math.min(1, (lt - 0.42) / 0.3) * Math.PI) * 7 : 0);
    } else if (mode === 'pan') {
      ph = H * 1.25; cx = lerp(W * 0.72, W * 0.28, eio(u)); rot = 0;
    } else if (mode === 'tilt') {
      ph = H * 1.45; cy = lerp(H * 0.78, H * 0.24, eio(u)); rot = 0;
    } else { // push：慢推后猛推细节
      const slow = lerp(0.8, 0.92, eio(seg(t, shot.a, shot.a + len * 0.62)));
      const punch = eio(seg(t, shot.a + len * 0.62, shot.a + len * 0.8));
      ph = H * lerp(slow, 1.65, punch);
      cx = lerp(W / 2, W * (1 - (p.focus?.[0] ?? .5)) + W * 0.0, punch * 0.55);
      cy = lerp(H / 2, H * (1 - (p.focus?.[1] ?? .5)), punch * 0.55);
      rot = lerp(p.tilt ?? -0.014, 0, punch);
    }
    const pw = ph * aspect;
    const drawPaper = (alpha, dx = 0, drot = 0) => {
      ctx.save(); ctx.globalAlpha = alpha;
      ctx.translate(cx + dx, cy); ctx.rotate(rot + drot);
      ctx.shadowColor = 'rgba(0,0,0,.62)'; ctx.shadowBlur = 52; ctx.shadowOffsetY = 20;
      ctx.fillStyle = V.paperTop; ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.filter = 'contrast(1.06) sepia(0.06)';
      ctx.drawImage(im, -pw / 2, -ph / 2, pw, ph);
      ctx.filter = 'none';
      ctx.restore();
    };
    if (mode === 'spin' && lt < Math.min(1.1, len * 0.4)) {
      drawPaper(0.25, -34, -0.22); drawPaper(0.45, -16, -0.1); // 残影
    }
    drawPaper(1);
    veil('c');
    if (p.label) chipLabel(p.label, 120, H - 170, { size: 38, bar: C.honey });
    if (p.label) pushText('fx-i09', p.label, 120, H - 230, 900, H - 130);
  }


  // A02 标题片头变角标：标题牌占左部，尾段缩小飞入角标位与常驻角标衔接
  function effectTitleToBug(shot, t) {
    const p = shot.params || {}, meta = env.meta || {};
    const titleZh = p.titleZh || meta.titleZh || '';
    const titleEn = p.titleEn || meta.titleEn || '';
    const channel = meta.bugChannel ?? meta.bugZh ?? '';
    const topicZh = meta.bugTopicZh ?? meta.titleZh ?? '';
    const topicEn = meta.bugTopicEn ?? meta.bugEn ?? '';
    if (p.bgAsset || shot.asset) {
      const fake = { ...shot, asset: p.bgAsset ?? shot.asset, params: p };
      if (p.bgFrames || p.frames) {
        const im = frameAt(fake.asset, p.bgFrames ?? p.frames, ltOf(shot, t), p.pattern, p.dims);
        coverPhoto(im, [0, 0, W, H], lerp(1, 1.04, uOf(shot, t)), .62, .5, GRADE);
      } else coverPhoto(getImg(fake.asset, p.dims), [0, 0, W, H], 1.03, .62, .5, GRADE);
      ctx.fillStyle = 'rgba(8,8,6,.38)'; ctx.fillRect(0, 0, W, H);
    } else if (V.glowAlpha > 0) backdrop(t, { seed: 61 });
    else { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); }
    const morphDur = p.morphDur ?? 0.55;
    const mk = eio(seg(t, shot.b - morphDur, shot.b));
    // 起始牌几何（左部大牌）→ 角标几何（x96 y52 高46，与 bug() 一致）
    const wCh = Math.max(92, tw(channel, `900 30px ${F.zh9}`) + 36);
    const wTopic = topicZh ? tw(topicZh, `900 26px ${F.zh9}`) : 0;
    const wEn = topicEn ? tw(topicEn, `800 17px ${F.n8}`) : 0;
    const bugW = wCh + ((topicZh || topicEn) ? 16 + wTopic + (topicZh && topicEn ? 18 : 0) + wEn + 16 : 0);
    const x = lerp(120, 96, mk), y = lerp(470, 52, mk);
    const w = lerp(980, bugW, mk), h = lerp(320, 46, mk);
    const kin = eo(seg(t, shot.a, shot.a + 0.3));
    ctx.save(); ctx.globalAlpha = kin;
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 40 * (1 - mk); ctx.shadowOffsetY = 14 * (1 - mk);
    ctx.fillStyle = C.honey; ctx.fillRect(x, y, Math.min(w, wCh + (w - wCh) * (1 - mk) + (bugW - wCh) * mk), h);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (mk < 0.98) {
      // 大牌内容随形变淡出缩小
      ctx.save(); ctx.globalAlpha = kin * (1 - mk);
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      const size = Math.min(150, (980 - 140) / Math.max(1, [...titleZh].length) * 1.02);
      const sc = lerp(1, 0.24, mk);
      ctx.translate(x + 56, y + lerp(128, h * 0.58, mk)); ctx.scale(sc, sc);
      if (titleZh) text(titleZh, 0, 0, `900 ${Math.round(size)}px ${F.zh9}`, C.bg);
      if (titleEn) text(titleEn.toUpperCase(), 6, 86, `800 52px ${F.n8}`, C.bg);
      if (p.dateline) text(p.dateline, 6, 150, `800 30px ${F.n8}`, C.bg);
      ctx.restore();
      pushText('title', titleZh, x, y, x + w, y + h);
    }
    if (mk > 0.55) {
      // 角标内容淡入（与下一镜常驻角标同几何，无缝衔接）
      const kb = eo(seg(mk, 0.55, 1));
      ctx.save(); ctx.globalAlpha = kb;
      ctx.fillStyle = C.honey; ctx.fillRect(96, 52, wCh, 46);
      text(channel, 96 + wCh / 2, 86, `900 30px ${F.zh9}`, C.bg, 'center');
      if (bugW > wCh) {
        ctx.fillStyle = C.chip; ctx.fillRect(96 + wCh, 52, bugW - wCh, 46);
        if (topicZh) text(topicZh, 96 + wCh + 16, 85, `900 26px ${F.zh9}`, C.ink);
        if (topicEn) text(topicEn, 96 + wCh + 16 + wTopic + (topicZh ? 18 : 0), 83, `800 17px ${F.n8}`, C.honey);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // C04 柱状排名（负值+阈值）：零线居中，负值向下/向左，阈值参考线+徽章
  function effectBarRanking(shot, t) {
    const p = shot.params || {}, items = p.items || [];
    dataBg(shot, t);
    const top = env.chartTitle(shot, t);
    const vals = items.map(d => d.value || 0);
    const th = p.threshold?.value;
    const maxV = Math.max(0, ...vals, th ?? 0, p.max ?? 0);
    const minV = Math.min(0, ...vals, th ?? 0);
    const span = Math.max(1e-9, maxV - minV);
    const bx = 560, maxW = 1040;
    const zeroX = bx + maxW * (0 - minV) / span;
    const X = v => bx + maxW * (v - minV) / span;
    const y0 = Math.max(380, top + 30), rh = items.length > 6 ? 76 : 104;
    const bh = items.length > 6 ? 46 : 58;
    // 零线
    ctx.strokeStyle = V.effectLine; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(zeroX, y0 - 26); ctx.lineTo(zeroX, y0 + items.length * rh - 10); ctx.stroke();
    items.forEach((d, i) => {
      const hot = !!d.hot, neg = (d.value || 0) < 0;
      const col = d.color || (neg || d.loss ? V.mark : hot ? C.honey : (V.glowAlpha > 0 ? accent(i) : C.barDim));
      const t0 = shot.a + .25 + i * .16;
      const k = eo(seg(t, t0, t0 + .55));
      if (k <= 0) return;
      const y = y0 + i * rh;
      env.rowBand(140, y - 8, 1640, bh + 22, col, k);
      ctx.save(); ctx.globalAlpha = k;
      text(d.label || '', bx - 36, y + bh - 12, `900 ${hot ? 44 : 38}px ${F.zh9}`, hot ? C.honey : C.ink, 'right');
      const targetX = X(d.value || 0);
      const curX = lerp(zeroX, targetX, eio(seg(t, t0, t0 + (hot ? .75 : .5))));
      ctx.fillStyle = col;
      ctx.fillRect(Math.min(zeroX, curX), y + 4, Math.abs(curX - zeroX), bh - 8);
      const roll = eo(seg(t, t0, t0 + .8));
      const shown = fmtVal((d.value || 0) * roll, d.decimals ?? p.decimals ?? 0) + (p.valueSuffix || '');
      num(shown, neg ? Math.min(zeroX, curX) - 24 : Math.max(zeroX, curX) + 24, y + bh - 8,
        hot ? 52 : 42, neg ? V.mark : hot ? C.honey : C.dim, neg ? 'right' : 'left');
      ctx.restore();
      pushText(`bar:${i}`, `${d.label || ''}${fmtVal(d.value || 0, d.decimals ?? p.decimals ?? 0)}`, 150, y - 10, 1780, y + bh + 14);
    });
    if (th != null) {
      const tx = X(th);
      const k = eo(seg(t, shot.a + 0.7, shot.a + 1.1));
      if (k > 0) {
        ctx.save(); ctx.globalAlpha = k;
        ctx.strokeStyle = V.mark; ctx.lineWidth = 3; ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.moveTo(tx, y0 - 44); ctx.lineTo(tx, y0 + items.length * rh); ctx.stroke();
        ctx.setLineDash([]);
        chipLabel(p.threshold.label || `阈值 ${fmtVal(th, p.decimals ?? 0)}`,
          clamp(tx - 90, 150, W - 460), y0 - 58, { size: 32, bar: V.mark, color: V.mark });
        ctx.restore();
      }
    }
    veil('c'); srcTag(shot, t);
  }

  return {
    A02: effectTitleToBug, C04: effectBarRanking,
    C02: effectProportion, C05: effectSplitFlap, C08: effectNumberLock,
    C09: effectDots, D02: effectDocRows, D04: effectDocMark,
    D07: effectClaimCheck, D08: effectKnown, F05: effectGridStages,
    F10: effectStaircase, G02: effectPunchCircle, G03: effectFreezeMagnify,
    H04: effectControlStrip, I09: effectPrintObject,
  };
}
