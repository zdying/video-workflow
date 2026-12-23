// effects.mjs — 通用效果库（第一批 + 第二批，动作/结构实现 + 参数校验，单一来源）。
//
// 镜头以 type:"effect" + params.effect="编号" 引用本模块效果；
// A02（title 形变）与 C04（barChart 负值/阈值）在原镜头类型上增强，
// J03（强调色带擦除）走转场 bandWipe 双镜合成（引擎 draw 层），
// 参数校验同样在此。效果只实现动作与结构：颜色/字体/版式皮肤读
// 风格包 tokens 与 caption.params（经 env 传入），代码内无选题文案、
// 无固定秒数（时序按镜头时长比例或 params.at）、无写死颜色。
// validateEffectParams 为纯函数，Node 校验（lib/timeline.mjs）与
// 浏览器引擎共用；参数非法 fail-closed，报错指出哪一镜与原因。

export const EFFECT_IDS = Object.freeze([
  'A02', 'C02', 'C04', 'C05', 'C08', 'C09', 'D02', 'D04', 'D07', 'D08',
  'F05', 'F10', 'G02', 'G03', 'H04', 'I09',
  // 第二批
  'A05', 'L02', 'C06', 'C07', 'C10', 'D06', 'E05', 'F04', 'H05', 'K04',
  'K09', 'J03', 'D03', 'G04', 'B06', 'I02',
  // 卫星简报厂线
  'E06', 'E07', 'E08', 'E09', 'E10', 'E11',
]);
// type:"effect" 可引用的编号（A02/C04 走原镜头类型增强，J03 走转场 bandWipe）
export const EFFECT_SHOT_IDS = Object.freeze(
  EFFECT_IDS.filter(id => !['A02', 'C04', 'J03'].includes(id)));
// 数据/文件类效果（计入示意图连续段）；其余为实拍叠加类
export const DIAGRAM_EFFECT_IDS = new Set([
  'C04', 'C05', 'C08', 'C09', 'D02', 'D04', 'D07', 'D08', 'F10', 'H04',
  'A05', 'L02', 'C06', 'C07', 'D06', 'E05', 'H05', 'D03',
]);
// K09 拟音 cue 可用类型（与包 sound.allowedEvents 同口径，测试锁定；禁 whoosh/铃音）
export const FOLEY_CUE_TYPES = Object.freeze([
  'cut', 'slam', 'counter', 'rattle', 'shutter', 'focus', 'stamp', 'marker',
  'draw', 'paper', 'pop', 'tick', 'hit', 'card', 'end', 'click', 'thump',
]);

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
      errors.push(`${name}（effect）：params.effect="${id}" 不是 type:effect 可引用效果（可选 ${EFFECT_SHOT_IDS.join('/')}；A02 用 type:title、C04 用 type:barChart、J03 用 params.transition="bandWipe"）`);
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
    case 'A05': case 'L02': {
      const items = Array.isArray(p.items) ? p.items : [];
      if (items.length < 3 || items.length > 6) errors.push(`${name}（效果 ${id}）：params.items 须为 3–6 条（清单预告/回归打勾）`);
      items.forEach((it, i) => { if (!isStr(it?.label)) errors.push(`${name}（效果 ${id}）：params.items[${i}].label 缺失`); });
      if (p.selected != null && !(Number.isInteger(p.selected) && p.selected >= 0 && p.selected < items.length)) {
        errors.push(`${name}（效果 ${id}）：params.selected=${p.selected} 须为 items 内的序号`);
      }
      break;
    }
    case 'C06': {
      const pts = Array.isArray(p.points) ? p.points : [];
      if (pts.length < 3) errors.push(`${name}（效果 C06）：params.points 至少 3 个数据点`);
      pts.forEach((d, i) => { if (!isNum(d?.value)) errors.push(`${name}（效果 C06）：params.points[${i}].value 须为有限数`); });
      if (!isNum(p.threshold)) errors.push(`${name}（效果 C06）：params.threshold 须为有限数（阈值线必填）`);
      else if (pts.length >= 2 && pts.every(d => isNum(d?.value))) {
        const crossed = pts.some((d, i) => i > 0
          && (pts[i - 1].value - p.threshold) * (d.value - p.threshold) < 0);
        if (!crossed) errors.push(`${name}（效果 C06）：数据未穿越阈值 ${p.threshold}（跌破/突破须真实发生，不造戏）`);
      }
      needSource();
      break;
    }
    case 'C07': {
      if (!isStr(p.name)) errors.push(`${name}（效果 C07）：params.name 缺失（产品/对象名必填）`);
      const bars = Array.isArray(p.bars) ? p.bars : [];
      if (bars.length < 2) errors.push(`${name}（效果 C07）：params.bars 至少 2 条（整体与部分同尺度对照）`);
      bars.forEach((b, i) => {
        if (!isStr(b?.label)) errors.push(`${name}（效果 C07）：params.bars[${i}].label 缺失`);
        if (!(isNum(b?.value) && b.value > 0)) errors.push(`${name}（效果 C07）：params.bars[${i}].value 须为正数`);
      });
      if (p.units != null && !(Number.isInteger(p.units.count) && p.units.count >= 1 && p.units.count <= 6)) {
        errors.push(`${name}（效果 C07）：params.units.count 须为 1–6 整数`);
      }
      needSource();
      break;
    }
    case 'C10': {
      const panels = Array.isArray(p.panels) ? p.panels : [];
      if (panels.length < 4) errors.push(`${name}（效果 C10）：params.panels 至少 4 格（计数由剪切驱动）`);
      panels.forEach((panel, i) => {
        if (!panel?.asset && !panel?.frames) errors.push(`${name}（效果 C10）：params.panels[${i}] 缺 asset/frames，该格将是空底`);
      });
      if (!(isNum(p.total) && Number.isInteger(p.total) && p.total > 0)) {
        errors.push(`${name}（效果 C10）：params.total=${p.total} 须为正整数（计数终值）`);
      }
      if (!isStr(p.labelZh)) errors.push(`${name}（效果 C10）：params.labelZh 缺失（所数之物必填）`);
      needSource(); needCredit();
      break;
    }
    case 'D06': {
      const lines = Array.isArray(p.lines) ? p.lines : [];
      if (!lines.length || !lines.every(isStr)) errors.push(`${name}（效果 D06）：params.lines 须为非空字符串数组（原话逐行必填）`);
      if (!isStr(p.who)) errors.push(`${name}（效果 D06）：params.who 缺失（说话人/场合必填）`);
      if (p.underline != null) {
        const li = p.underline.line ?? 0;
        if (!Number.isInteger(li) || li < 0 || li >= lines.length || !isStr(p.underline.text)
          || !(lines[li] || '').includes(p.underline.text)) {
          errors.push(`${name}（效果 D06）：params.underline.text 须是 params.lines[underline.line] 的子串（下划线压在原话上）`);
        }
      }
      needSource();
      break;
    }
    case 'E05': {
      const regions = Array.isArray(p.regions) ? p.regions : [];
      if (!asset && !regions.length) errors.push(`${name}（效果 E05）：须给真实地图 asset 或区域几何 regions，不绘制程序化假陆地`);
      if (asset && !regions.length && !isStr(p.mapSource)) errors.push(`${name}（效果 E05）：底图须声明 params.mapSource（如 "Natural Earth"）`);
      regions.forEach((r, i) => {
        if (!Array.isArray(r?.points) || r.points.length < 3) errors.push(`${name}（效果 E05）：params.regions[${i}] 几何点不足 3`);
      });
      if (!Array.isArray(p.origin) || p.origin.length !== 2 || !p.origin.every(in01)) {
        errors.push(`${name}（效果 E05）：params.origin 须为 [x,y] 归一化坐标（发出城市位置）`);
      }
      const docs = Array.isArray(p.docs) ? p.docs : [];
      if (!docs.length) errors.push(`${name}（效果 E05）：params.docs 不能为空（文件收件方必填）`);
      docs.forEach((d, i) => {
        if (!Array.isArray(d?.to) || d.to.length !== 2 || !d.to.every(in01)) {
          errors.push(`${name}（效果 E05）：params.docs[${i}].to 须为 [x,y] 归一化坐标`);
        }
        if (!isStr(d?.label)) errors.push(`${name}（效果 E05）：params.docs[${i}].label 缺失（收件方必填）`);
      });
      needSource(); needCredit();
      break;
    }
    case 'F04': {
      const panels = Array.isArray(p.panels) ? p.panels : [];
      if (panels.length < 4) errors.push(`${name}（效果 F04）：params.panels 至少 4 张静帧（发牌成网格再连播）`);
      panels.forEach((panel, i) => {
        if (!panel?.asset) errors.push(`${name}（效果 F04）：params.panels[${i}] 缺 asset（静帧必填）`);
      });
      if (p.cols != null && !(Number.isInteger(p.cols) && p.cols >= 2 && p.cols <= 5)) {
        errors.push(`${name}（效果 F04）：params.cols=${p.cols} 须为 2–5 整数`);
      }
      needCredit();
      break;
    }
    case 'H05': {
      const items = Array.isArray(p.items) ? p.items : [];
      if (items.length < 2) errors.push(`${name}（效果 H05）：params.items 至少 2 项（计划对已听到清单）`);
      items.forEach((it, i) => {
        if (!isStr(it?.label)) errors.push(`${name}（效果 H05）：params.items[${i}].label 缺失`);
        if (!isStr(it?.planned)) errors.push(`${name}（效果 H05）：params.items[${i}].planned 缺失（计划时刻文本必填）`);
        if (!isNum(it?.at) || it.at < 0 || (len != null && it.at >= len)) {
          errors.push(`${name}（效果 H05）：params.items[${i}].at=${it?.at} 须为镜内相对秒数（计划时刻在本镜的落点）`);
        }
        if (it?.heardAt != null && (!isNum(it.heardAt) || it.heardAt < 0 || (len != null && it.heardAt >= len))) {
          errors.push(`${name}（效果 H05）：params.items[${i}].heardAt=${it.heardAt} 须为镜内相对秒数（现场真说出的落点）`);
        }
      });
      needSource();
      break;
    }
    case 'K04': {
      const sils = Array.isArray(p.silences) ? p.silences : [];
      if (sils.length < 1 || sils.length > 3) errors.push(`${name}（效果 K04）：params.silences 须为 1–3 段 [[起,止],..]（镜内相对秒，真静默窗口）`);
      sils.forEach((s, i) => {
        if (!Array.isArray(s) || s.length !== 2 || !s.every(isNum) || s[0] < 0 || s[1] <= s[0]
          || (len != null && s[1] > len)) {
          errors.push(`${name}（效果 K04）：params.silences[${i}]=${JSON.stringify(s)} 非法（须 0≤起<止≤镜头时长）`);
        }
        if (i > 0 && Array.isArray(s) && Array.isArray(sils[i - 1]) && s[0] < sils[i - 1][1]) {
          errors.push(`${name}（效果 K04）：params.silences 须按时间递增且不重叠`);
        }
      });
      if (!isStr(p.question) && !isStr(p.verdict)) {
        errors.push(`${name}（效果 K04）：params.question 或 params.verdict 至少写一个（静默前的问题/静默后的结论）`);
      }
      break;
    }
    case 'K09': {
      const cues = Array.isArray(p.cues) ? p.cues : [];
      if (!cues.length) errors.push(`${name}（效果 K09）：params.cues 不能为空（拟音点缀须逐个声明落点与类型）`);
      cues.forEach((c, i) => {
        if (!FOLEY_CUE_TYPES.includes(c?.type)) {
          errors.push(`${name}（效果 K09）：params.cues[${i}].type="${c?.type}" 不在拟音白名单（${FOLEY_CUE_TYPES.join('/')}；禁 whoosh/铃音）`);
        }
        if (!isNum(c?.at) || c.at < 0 || (len != null && c.at >= len)) {
          errors.push(`${name}（效果 K09）：params.cues[${i}].at=${c?.at} 须为镜内相对秒数`);
        }
      });
      break;
    }
    case 'J03':
      if (p.transition !== 'bandWipe') {
        errors.push(`${name}（效果 J03）：须写 params.transition="bandWipe"（强调色带擦除是转场，不用 type:effect）`);
      }
      if (p.wipeDur != null && !(isNum(p.wipeDur) && p.wipeDur >= 0.15 && p.wipeDur <= 0.8)) {
        errors.push(`${name}（效果 J03）：params.wipeDur=${p.wipeDur} 不合理（0.15–0.8 秒）`);
      }
      break;
    case 'D03': {
      needAsset(); needSource(); needCredit();
      const marks = Array.isArray(p.marks) ? p.marks : [];
      if (!marks.length) errors.push(`${name}（效果 D03）：params.marks 不能为空（下划线原句 bbox 必填，fail-closed）`);
      marks.forEach((m, i) => checkBbox(m, `params.marks[${i}]`));
      break;
    }
    case 'G04': {
      needAsset(true); needCredit();
      const marks = Array.isArray(p.marks) && p.marks.length ? p.marks : [{ focus: p.focus, radius: p.radius }];
      marks.forEach((m, i) => {
        if (!Array.isArray(m?.focus) || m.focus.length !== 2 || !m.focus.every(in01)) {
          errors.push(`${name}（效果 G04）：params.marks[${i}].focus 须为 [x,y] 归一化坐标（0–1）`);
        }
        if (m?.radius != null && !(isNum(m.radius) && m.radius > 0 && m.radius <= 0.5)) {
          errors.push(`${name}（效果 G04）：params.marks[${i}].radius=${m.radius} 不合理（0–0.5，相对画面高）`);
        }
      });
      if (!isStr(p.labelZh) && !marks.some(m => isStr(m?.label))) {
        errors.push(`${name}（效果 G04）：params.labelZh 缺失（圈出细节的名称必填）`);
      }
      break;
    }
    case 'B06': {
      const title = typeof p.title === 'string' ? [...p.title] : [];
      if (title.length < 2 || title.length > 6) errors.push(`${name}（效果 B06）：params.title 须为 2–6 字（竖排标题宜少字）`);
      needAsset(true); needCredit();
      break;
    }
    case 'I02': {
      needAsset(); needCredit();
      if (!(Number.isInteger(p.frames) && p.frames >= 2)) {
        errors.push(`${name}（效果 I02）：params.frames=${p.frames} 须为 ≥2 整数（延时帧序列总帧数，素材步切足）`);
      }
      if (!(isNum(p.speed) && p.speed >= 1 && p.speed <= 80)) {
        errors.push(`${name}（效果 I02）：params.speed=${p.speed} 不合理（1–80 倍速）`);
      }
      if (p.blend != null && !(Number.isInteger(p.blend) && p.blend >= 2 && p.blend <= 30)) {
        errors.push(`${name}（效果 I02）：params.blend=${p.blend} 须为 2–30 整数（每输出帧混合的源帧数）`);
      }
      break;
    }
    case 'E06': case 'E07': case 'E08': case 'E09': case 'E10': case 'E11': {
      needCredit();
      const pt = (v, where) => {
        if (!Array.isArray(v) || v.length !== 2 || !v.every(in01)) {
          errors.push(`${name}（效果 ${id}）：${where} 须为 [x,y] 归一化坐标（0–1），收到 ${JSON.stringify(v)}`);
        }
      };
      const poly = (pts, where) => {
        if (!Array.isArray(pts) || pts.length < 3) {
          errors.push(`${name}（效果 ${id}）：${where} 须为 ≥3 个点的轮廓（fail-closed，不画假轮廓）`);
          return;
        }
        pts.forEach((q, i) => pt(q, `${where}[${i}]`));
      };
      if (p.scaleKm != null && !(isNum(p.scaleKm) && p.scaleKm > 0)) {
        errors.push(`${name}（效果 ${id}）：params.scaleKm=${p.scaleKm} 须为正数（比例尺口径必填）`);
      }
      // 比例尺 fail-closed：给了 scaleKm 就必须给 scalePx（按影像范围实算），不画估的
      if (isNum(p.scaleKm) && p.scaleKm > 0 && !(isNum(p.scalePx) && p.scalePx > 0)) {
        errors.push(`${name}（效果 ${id}）：params.scalePx 缺失（给了 scaleKm 须按影像范围实算 scalePx，不估）`);
      }
      if (p.showDate != null && typeof p.showDate !== 'boolean') {
        errors.push(`${name}（效果 ${id}）：params.showDate 须为布尔（是否显示大字日期）`);
      }
      if (p.instruments != null && typeof p.instruments !== 'boolean') {
        errors.push(`${name}（效果 ${id}）：params.instruments 须为布尔（false 时不显示日期/高度/比例尺）`);
      }
      if (p.focus != null) pt(p.focus, 'params.focus');
      if (p.outline?.points) poly(p.outline.points, 'params.outline.points');
      (p.labels || []).forEach((l, i) => { if (l?.at) pt(l.at, `params.labels[${i}].at`); });
      if (id === 'E06') {
        needAsset();
        // date 可选：影像拍摄日期默认不进大字；showDate=true 才显示，且须与配音所讲年份一致
        if (p.showDate === true && !isStr(p.date)) {
          errors.push(`${name}（效果 E06）：params.showDate=true 但 params.date 缺失（要显示大字日期须给日期）`);
        }
        if (p.grade != null && !['color', 'grey', 'mixed'].includes(p.grade)) {
          errors.push(`${name}（效果 E06）：params.grade="${p.grade}" 须为 color/grey/mixed`);
        }
        if (p.reticle?.focus) pt(p.reticle.focus, 'params.reticle.focus');
      } else if (id === 'E07') {
        for (const k of ['before', 'after']) {
          if (!isStr(p[k]?.asset)) errors.push(`${name}（效果 E07）：params.${k}.asset 缺失（同机位两期影像必填）`);
          if (!isStr(p[k]?.date)) errors.push(`${name}（效果 E07）：params.${k}.date 缺失（两期日期须上屏）`);
        }
        if (p.mode != null && !['scan', 'slider', 'split'].includes(p.mode)) {
          errors.push(`${name}（效果 E07）：params.mode="${p.mode}" 须为 scan/slider/split`);
        }
        if (p.direction != null && !['forward', 'rewind'].includes(p.direction)) {
          errors.push(`${name}（效果 E07）：params.direction="${p.direction}" 须为 forward/rewind`);
        }
      } else if (id === 'E08') {
        const plates = Array.isArray(p.plates) ? p.plates : [];
        if (plates.length < 3) errors.push(`${name}（效果 E08）：params.plates 须 ≥3 期（时间序列至少三期）`);
        plates.forEach((pl, i) => {
          if (!isStr(pl?.asset)) errors.push(`${name}（效果 E08）：params.plates[${i}].asset 缺失`);
          if (!isStr(pl?.date)) errors.push(`${name}（效果 E08）：params.plates[${i}].date 缺失（逐期日期须上屏）`);
        });
        const years = plates.map(pl => parseFloat(pl?.date)).filter(Number.isFinite);
        if (years.length === plates.length && years.length > 1) {
          const asc = years.every((y, i) => i === 0 || y > years[i - 1]);
          const desc = years.every((y, i) => i === 0 || y < years[i - 1]);
          if (!asc && !desc) errors.push(`${name}（效果 E08）：params.plates 日期须同向递增或递减（时间方向不能乱跳）`);
        }
        (p.rings || []).forEach((r, i) => poly(r?.points, `params.rings[${i}].points`));
      } else if (id === 'E09') {
        const plates = Array.isArray(p.plates) ? p.plates : [];
        if (plates.length < 2) errors.push(`${name}（效果 E09）：params.plates 须 ≥2 级嵌套影像板`);
        if (!isStr(p.altitudeSource) && !plates.every(pl => isStr(pl?.source))) {
          errors.push(`${name}（效果 E09）：params.altitudeSource 缺失（高度口径须可核，或 plates 每级给 source）`);
        }
        plates.forEach((pl, i) => {
          if (!isStr(pl?.asset)) errors.push(`${name}（效果 E09）：params.plates[${i}].asset 缺失`);
          if (!(isNum(pl?.altitudeKm) && pl.altitudeKm > 0)) {
            errors.push(`${name}（效果 E09）：params.plates[${i}].altitudeKm=${pl?.altitudeKm} 须为正数（高度读数口径）`);
          }
        });
        const alts = plates.map(pl => pl?.altitudeKm).filter(isNum);
        if (alts.length === plates.length && alts.length > 1) {
          const desc = alts.every((a, i) => i === 0 || a < alts[i - 1]);
          const asc = alts.every((a, i) => i === 0 || a > alts[i - 1]);
          if (!desc && !asc) errors.push(`${name}（效果 E09）：params.plates 高度须单调（由远到近或由近到远）`);
        }
        if (p.direction != null && !['dive', 'climb'].includes(p.direction)) {
          errors.push(`${name}（效果 E09）：params.direction="${p.direction}" 须为 dive/climb`);
        }
      } else if (id === 'E10') {
        needAsset();
        pt(p.from?.at, 'params.from.at'); pt(p.to?.at, 'params.to.at');
        if (!(isNum(p.distanceKm) && p.distanceKm > 0)) {
          errors.push(`${name}（效果 E10）：params.distanceKm=${p.distanceKm} 须为正数（实测距离必填）`);
        }
        if (p.tickKm != null && !(isNum(p.tickKm) && p.tickKm > 0 && (!isNum(p.distanceKm) || p.tickKm <= p.distanceKm))) {
          errors.push(`${name}（效果 E10）：params.tickKm=${p.tickKm} 须为正数且 ≤distanceKm`);
        }
      } else if (id === 'E11') {
        needAsset();
        if (!isStr(p.claim?.label)) errors.push(`${name}（效果 E11）：params.claim.label 缺失（主张地名必填）`);
        poly(p.claim?.polygon, 'params.claim.polygon');
      }
      break;
    }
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

    case 'A05':
      add(0.1, 'card');
      (p.items || []).forEach((it, i) => add(0.35 + i * 0.28, 'pop'));
      break;
    case 'L02':
      add(0.1, 'card');
      (p.items || []).forEach((it, i) => add(0.35 + i * 0.32, 'tick'));
      add(0.45 + (p.items?.length || 0) * 0.32, 'stamp');
      break;
    case 'C06': {
      add(0.1, 'card');
      const pts = p.points || [];
      pts.forEach((d, i) => { if (i > 0) add(0.35 + i * (len * 0.55 / Math.max(1, pts.length - 1)), 'tick'); });
      add(len * 0.68, 'hit'); // 穿越瞬间最重一击（静默一拍由 K04/music.silences 声明）
      add(len * 0.72, 'stamp');
      break;
    }
    case 'C07':
      add(0.1, 'card'); add(0.35, 'stamp');
      (p.bars || []).forEach((b, i) => add(0.6 + i * 0.45, 'counter', 0.45));
      if (p.units) add(0.7 + (p.bars?.length || 0) * 0.45, 'pop');
      break;
    case 'C10':
      (p.panels || []).forEach((panel, i) => add(0.2 + i * (len * 0.7 / Math.max(1, (p.panels || []).length)), 'cut'));
      add(len * 0.85, 'stamp');
      break;
    case 'D06':
      add(0.1, 'paper');
      (p.lines || []).forEach((l, i) => add(0.3 + i * 0.3, 'pop'));
      if (p.underline) add(len * 0.62, 'marker', 0.35);
      add(len * 0.78, 'stamp');
      break;
    case 'E05':
      add(0.15, 'card');
      (p.docs || []).forEach((d, i) => add(d.at ?? (len * 0.45 + i * 0.45), 'paper', 0.4));
      (p.docs || []).forEach((d, i) => add((d.at ?? (len * 0.45 + i * 0.45)) + 0.55, 'pop'));
      break;
    case 'F04': {
      const n = (p.panels || []).length || 1;
      for (let i = 0; i < n; i++) add(0.15 + i * (len * 0.45 / n), 'shutter');
      add(len * 0.62, 'cut');
      break;
    }
    case 'H05':
      add(0.1, 'card');
      (p.items || []).forEach(it => {
        if (isNum(it.at)) add(it.at, 'tick');
        if (isNum(it.heardAt)) add(it.heardAt, 'pop');
      });
      break;
    case 'K04':
      // 静默段本身无拟音；静默结束落一记闷响（hit），其余靠 music.silences 硬停配乐
      (p.silences || []).forEach(s => { if (Array.isArray(s) && isNum(s[1]) && s[1] < len) add(s[1], 'hit'); });
      break;
    case 'K09':
      (p.cues || []).forEach(c => { if (isNum(c.at) && FOLEY_CUE_TYPES.includes(c.type)) add(c.at, c.type, c.d); });
      break;
    case 'J03': add(0.02, 'card'); add((p.wipeDur ?? 0.35), 'cut'); break;
    case 'D03':
      add(0.1, 'paper');
      (p.marks || []).forEach((m, i) => add(m.at ?? (0.4 + i * 0.45), 'draw', 0.4));
      break;
    case 'G04': {
      add(p.freezeAt ?? 0.35, 'shutter');
      const marks = Array.isArray(p.marks) && p.marks.length ? p.marks : [{}];
      marks.forEach((m, i) => add((p.freezeAt ?? 0.35) + 0.25 + i * 0.4, 'draw', 0.45));
      break;
    }
    case 'B06': {
      const n = [...String(p.title || '')].length;
      for (let i = 0; i < n; i++) add(0.25 + i * 0.16, 'slam');
      if (p.date) add(0.35 + n * 0.16, 'stamp');
      break;
    }
    case 'I02': add(0.1, 'cut'); break;
    case 'E06': add(0.2, 'tick'); add(0.5, 'draw', 0.6); add(len * 0.55, 'counter', 0.8); break;
    case 'E07': add(len * 0.3, 'draw', 0.5); add(len * 0.72, 'hit'); add(len * 0.78, 'tick'); break;
    case 'E08': {
      const n = Math.max(1, (p.plates || []).length);
      for (let i = 1; i < n; i++) add(len * (0.12 + 0.76 * i / n), 'tick');
      add(len * 0.9, 'hit');
      break;
    }
    case 'E09': add(0.2, 'counter', Math.min(2.2, len * 0.7)); add(len * 0.88, 'hit'); break;
    case 'E10': add(len * 0.25, 'draw', len * 0.45); add(len * 0.78, 'counter', 0.5); add(len * 0.86, 'hit'); break;
    case 'E11': add(len * 0.35, 'draw', 0.4); add(len * 0.55, 'hit'); add(len * 0.8, 'tick'); break;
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
    hexA, fmtVal, hash01, bigNumber, pack } = env;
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
    const fake = { ...shot, asset: shot.asset ?? p.asset ?? p.bgAsset, params: p };
    if (p.frames || p.bgFrames) {
      const im = frameAt(fake.asset, p.frames ?? p.bgFrames, ltOf(shot, t), p.pattern, p.dims);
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

  // ---------- 第二批效果 ----------
  // 手绘笔触原语（D03/G04 共用）：抖动双描边、逐段画出（演示 pencil/pencilDark）
  function pencilStroke(pts, u, color, wid = 6) {
    if (u <= 0 || pts.length < 2) return;
    const n = Math.max(2, Math.floor(pts.length * clamp(u)));
    for (const [dx, dy, a, lw] of [[0, 0, 0.92, wid], [1.6, -1.2, 0.42, wid * 0.55]]) {
      ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = color;
      ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const [x, y] = pts[i];
        const j = (hash01(i * 1.7 + x * 0.01) - 0.5) * 2.2;
        i ? ctx.lineTo(x + dx + j, y + dy + j) : ctx.moveTo(x + dx, y + dy);
      }
      ctx.stroke(); ctx.restore();
    }
  }
  const ringPts = (cx, cy, rx, ry, rot = 0, turns = 1.12) => Array.from({ length: 64 }, (_, i) => {
    const a = -2.2 + i / 63 * Math.PI * 2 * turns, r = 1 + 0.05 * Math.sin(i * 0.7);
    return [cx + Math.cos(a + rot) * rx * r, cy + Math.sin(a + rot) * ry * r];
  });
  const linePts = (x0, y0, x1, y1, n = 30) => Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1);
    return [lerp(x0, x1, u), lerp(y0, y1, u) + Math.sin(u * 9) * 2];
  });
  const checkMark = (cx, cy, s, color, lw = 7) => {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 13 * s, cy + 1 * s); ctx.lineTo(cx - 3 * s, cy + 11 * s);
    ctx.lineTo(cx + 15 * s, cy - 10 * s); ctx.stroke(); ctx.restore();
  };

  // A05/L02 节目清单（同一组件两状态）：左日期块、右编号行翻入；
  // A05 末段选中行描边，L02 逐行打勾销项（演示 rundown(t,close)）
  function effectRundown(shot, t, close) {
    const p = shot.params || {}, items = p.items || [];
    dataBg(shot, t);
    const lt = ltOf(shot, t);
    const tabZh = p.tabZh || (close ? '本周回顾' : '本期清单');
    const tabEn = p.tabEn || (close ? 'RECAP' : 'RUNDOWN');
    const tabW = 56 + tw(tabZh, `900 30px ${F.zh9}`) + tw(tabEn, `800 28px ${F.n8}`);
    const kt = eo(seg(lt, 0.05, 0.3));
    ctx.fillStyle = C.honey; ctx.fillRect(120, 170, tabW * kt, 50);
    if (kt > 0.9) {
      const w1 = tw(tabZh, `900 30px ${F.zh9}`);
      text(tabZh, 140, 208, `900 30px ${F.zh9}`, C.bg);
      text(tabEn, 154 + w1, 208, `800 28px ${F.n8}`, C.bg);
    }
    const rise = (y, h, k, fn) => {
      if (k <= 0) return;
      ctx.save(); ctx.beginPath(); ctx.rect(0, y - h, 780, h + 24); ctx.clip();
      ctx.translate(0, (1 - k) * (h + 24)); fn(); ctx.restore();
    };
    const m = (a, b) => close ? 1 : eo(seg(lt, a, b));
    if (p.dateBig) rise(410, 170, m(0.25, 0.55), () => num(p.dateBig, 114, 410, 168, C.ink));
    if (p.dateSub) rise(500, 90, m(0.45, 0.75), () => text(p.dateSub, 120, 500, `800 80px ${F.n8}`, C.honey));
    if (p.titleZh) {
      rise(636, 64, m(0.65, 0.95), () => text(p.titleZh, 120, 636, `900 56px ${F.zh9}`, C.ink));
      pushText(close ? 'fx-l02-title' : 'fx-a05-title', p.titleZh, 120, 570, 760, 650);
    }
    if (p.titleEn) {
      ctx.save(); ctx.globalAlpha = m(0.8, 1.05);
      text(String(p.titleEn).toUpperCase(), 122, 682, `800 27px ${F.n8}`, C.grey);
      ctx.restore();
    }
    const X0 = 800, RW = 1024;
    const RH = items.length > 4 ? 96 : 120, GAP = items.length > 4 ? 18 : 20;
    items.forEach((it, i) => {
      const a = 0.45 + i * 0.28, y = 150 + i * (RH + GAP);
      const k = close ? 1 : seg(lt, a, a + 0.3);
      if (k <= 0) return;
      const sy = close ? 1 : Math.max(0.02, back(k, 2.0));
      const tickAt = 0.35 + i * 0.32;
      const ticked = close && lt >= tickAt;
      ctx.save(); ctx.translate(0, y); ctx.scale(1, sy); ctx.translate(0, -y);
      ctx.save(); ctx.globalAlpha = ticked ? 0.55 : 1;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(X0 + 10, y + 10, RW, RH);
      ctx.fillStyle = V.flipFace; ctx.fillRect(X0, y, RW, RH);
      ctx.strokeStyle = V.effectLine; ctx.lineWidth = 1.5;
      ctx.strokeRect(X0 + .75, y + .75, RW - 1.5, RH - 1.5);
      ctx.fillStyle = C.honey; ctx.fillRect(X0, y, 140, RH);
      num(String(i + 1).padStart(2, '0'), X0 + 70, y + RH / 2 + 30, 80, C.bg, 'center');
      text(it.label, X0 + 176, y + RH / 2 - 4, `900 40px ${F.zh9}`, C.ink);
      if (it.en) text(String(it.en).toUpperCase(), X0 + 178, y + RH / 2 + 38, `800 23px ${F.n8}`, C.honey);
      if (it.date) text(it.date, X0 + RW - (close ? 124 : 26), y + RH / 2 + 8, `500 22px ${F.n5}`, C.grey, 'right'); // 行内垂直居中；L02 让开打勾圈
      // 到达光扫
      const sw = close ? 0 : seg(lt, a + 0.05, a + 0.45);
      if (sw > 0 && sw < 1) {
        const gx = X0 + 140 + (RW - 140) * eio(sw);
        const g = ctx.createLinearGradient(gx - 160, 0, gx, 0);
        g.addColorStop(0, hexA(C.honey, 0)); g.addColorStop(1, hexA(C.honey, 0.28));
        ctx.fillStyle = g;
        ctx.fillRect(Math.max(X0 + 140, gx - 160), y, Math.min(160, gx - X0 - 140), RH);
      }
      ctx.restore();
      if (close) {
        const ck = seg(lt, tickAt, tickAt + 0.22);
        if (ck > 0) {
          const s = back(ck, 2.6), cx = X0 + RW - 64, cy = y + 44;
          ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
          ctx.fillStyle = C.honey;
          ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
          checkMark(0, 0, 1, C.bg);
          ctx.restore();
        }
      }
      ctx.restore();
      pushText(`${close ? 'fx-l02' : 'fx-a05'}:${i}`, it.label, X0, y, X0 + RW, y + RH);
    });
    if (!close) {
      const sel = p.selected ?? 0;
      const hl = seg(lt, 0.55 + items.length * 0.28, 0.85 + items.length * 0.28);
      if (hl > 0 && items[sel]) {
        const y = 150 + sel * (RH + GAP);
        ctx.save();
        ctx.strokeStyle = C.honey; ctx.lineWidth = 5;
        ctx.globalAlpha = 0.6 + 0.4 * Math.cos(lt * Math.PI * 4);
        ctx.strokeRect(X0 - 4, y - 4, RW * eo(hl) + 8, RH + 8);
        ctx.restore();
      }
    }
    veil('c'); srcTag(shot, t);
  }
  const effectRundownOpen = (shot, t) => effectRundown(shot, t, false);
  const effectRundownClose = (shot, t) => effectRundown(shot, t, true);

  // C06 跌破阈值线：折线逐期推进、虚线阈值、穿越震动+圆环、读数面板滑入
  function effectThresholdBreak(shot, t) {
    const p = shot.params || {}, pts = p.points || [];
    dataBg(shot, t);
    const lt = ltOf(shot, t), len = shot.b - shot.a;
    const crossI = pts.findIndex((d, i) => i > 0
      && (pts[i - 1].value - p.threshold) * (d.value - p.threshold) < 0);
    const stepDur = len * 0.55 / Math.max(1, pts.length - 1);
    const crossAt = 0.35 + Math.max(1, crossI) * stepDur;
    const shake = lt > crossAt && lt < crossAt + 0.4 ? 1 - seg(lt, crossAt, crossAt + 0.4) : 0;
    titleBlock(shot, t, p.titleZh, p.titleEn);
    const x0 = 200, x1 = 1160, yt = 360, yb = 760;
    const vals = pts.map(d => d.value);
    const lo = Math.min(...vals, p.threshold), hi = Math.max(...vals, p.threshold);
    const padV = (hi - lo) * 0.18 || 1;
    const X = i => lerp(x0, x1, pts.length > 1 ? i / (pts.length - 1) : 0);
    const Y = v => lerp(yb, yt, (v - (lo - padV)) / ((hi + padV) - (lo - padV)));
    ctx.save();
    ctx.translate(Math.sin(lt * 83) * 12 * shake, Math.cos(lt * 71) * 9 * shake);
    for (let gi = 0; gi <= 4; gi++) {
      const gy = lerp(yb, yt, gi / 4);
      ctx.strokeStyle = 'rgba(247,245,239,.10)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x0 - 60, gy); ctx.lineTo(x1 + 40, gy); ctx.stroke();
    }
    // 阈值虚线
    const bl = eio(seg(lt, 0.25, 0.75));
    const flashLine = lt > crossAt && lt < crossAt + 0.6 ? 0.5 + 0.5 * Math.cos((lt - crossAt) * 30) : 0;
    ctx.save();
    ctx.strokeStyle = flashLine > 0 ? C.ink : C.honey; ctx.lineWidth = 3;
    ctx.setLineDash([16, 12]);
    ctx.beginPath(); ctx.moveTo(x0 - 60, Y(p.threshold));
    ctx.lineTo(lerp(x0 - 60, x1 + 40, bl), Y(p.threshold)); ctx.stroke();
    ctx.restore();
    if (bl > 0.9) {
      text(p.thresholdLabel || `阈值 ${fmtVal(p.threshold, p.decimals ?? 0)}${p.unit || ''}`,
        x0 - 52, Y(p.threshold) + 40, `900 28px ${F.zh9}`, C.honey);
    }
    // 逐期折线
    const drawn = [];
    pts.forEach((d, i) => {
      if (i === 0) { if (lt >= 0.35) drawn.push([X(0), Y(d.value)]); return; }
      const k = seg(lt, 0.35 + (i - 1) * stepDur, 0.35 + i * stepDur);
      if (k <= 0) return;
      drawn.push([lerp(X(i - 1), X(i), k), lerp(Y(pts[i - 1].value), Y(d.value), k)]);
    });
    if (drawn.length > 1) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = C.ink; ctx.lineWidth = 5;
      ctx.beginPath(); drawn.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
      ctx.stroke();
      if (lt >= crossAt && crossI > 0) { // 穿越段强调色
        ctx.strokeStyle = V.mark; ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(X(crossI - 1), Y(pts[crossI - 1].value));
        ctx.lineTo(drawn[drawn.length - 1][0], drawn[drawn.length - 1][1]); ctx.stroke();
      }
      const head = drawn[drawn.length - 1];
      const blink = lt > crossAt - stepDur && lt < crossAt ? (Math.floor(lt * 8) % 2 ? 1 : 0.3) : 1;
      ctx.globalAlpha = blink;
      ctx.fillStyle = lt >= crossAt ? V.mark : C.ink;
      ctx.beginPath(); ctx.arc(head[0], head[1], 10, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    pts.forEach((d, i) => {
      if (d.label) text(d.label, X(i), yb + 52, `500 26px ${F.zh5}`,
        lt >= 0.35 + i * stepDur ? C.dim : C.grey, 'center');
    });
    // 穿越圆环
    const rb = seg(lt, crossAt + 0.05, crossAt + 0.65);
    if (rb > 0 && rb < 1 && crossI >= 0) {
      ctx.save();
      ctx.strokeStyle = hexA(V.mark, 1 - rb); ctx.lineWidth = 8 * (1 - rb) + 1;
      ctx.beginPath(); ctx.arc(X(crossI), Y(pts[crossI].value), 20 + rb * 240, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    // 读数面板滑入（卡高按内容，底边不压字幕）
    const pa = eo(seg(lt, crossAt + 0.1, crossAt + 0.45));
    if (pa > 0) {
      const rows = p.readout || [{ label: p.readoutLabel || '最新读数', value: fmtVal(vals[vals.length - 1], p.decimals ?? 0) + (p.unit || '') }];
      const ph = 210 + rows.length * 92;
      const Xp = 1300 + (1 - pa) * 560, Yp = Math.min(220, 850 - ph);
      ctx.save(); ctx.globalAlpha = clamp(pa * 2);
      panel(Xp, Yp, 480, ph, 1);
      ctx.fillStyle = V.mark; ctx.fillRect(Xp, Yp, 480, 6);
      if (p.readoutTitle) text(p.readoutTitle, Xp + 40, Yp + 60, `800 24px ${F.n8}`, C.honey);
      const last = vals[vals.length - 1];
      const shown = last * eo(seg(lt, crossAt + 0.15, crossAt + 0.6));
      const bigFinal = `${last < 0 ? '−' : ''}${fmtVal(Math.abs(last), p.decimals ?? 2)}${p.unit || ''}`;
      const bigSize = Math.min(104, 104 * 408 / Math.max(1, numWidth(bigFinal, 104))); // 长读数缩字号不溢出面板
      num(`${last < 0 ? '−' : ''}${fmtVal(Math.abs(shown), p.decimals ?? 2)}${p.unit || ''}`,
        Xp + 36, Yp + 180, bigSize, V.mark);
      rows.forEach((r, i) => {
        const y = Yp + 250 + i * 92;
        ctx.fillStyle = V.effectLine; ctx.fillRect(Xp + 40, y - 52, 400, 2);
        text(r.label, Xp + 40, y, `900 30px ${F.zh9}`, C.ink);
        if (r.value != null) num(String(r.value), Xp + 440, y, Math.min(40, 40 * 220 / Math.max(1, numWidth(String(r.value), 40))), C.dim, 'right');
      });
      ctx.restore();
      pushText('fx-c06', `${p.titleZh || ''}${fmtVal(last, p.decimals ?? 2)}${p.unit || ''}`,
        Xp, Yp, Xp + 480, Yp + ph);
    }
    veil('c'); srcTag(shot, t);
  }

  // C07 规格比例卡：眉题、产品名上推、类别印章、同尺度比例条、单位格+括号汇总
  function effectSpecCard(shot, t) {
    const p = shot.params || {}, bars = p.bars || [];
    dataBg(shot, t);
    const lt = ltOf(shot, t), x = 140;
    if (p.kicker) {
      ctx.save(); ctx.globalAlpha = eo(seg(lt, 0.05, 0.3));
      text(String(p.kicker).toUpperCase(), x + 4, 196, `800 24px ${F.n8}`, C.honey);
      ctx.restore();
    }
    const nameSize = Math.min(118, 860 / Math.max(1, [...String(p.name || '')].length * 0.62));
    const k1 = eo(seg(lt, 0.1, 0.45));
    if (k1 > 0) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 210, 1120, 150); ctx.clip();
      text(p.name, x - 4, 330 + (1 - k1) * 140, `800 ${Math.round(nameSize)}px ${F.n8}`, C.ink);
      ctx.restore();
      pushText('fx-c07-name', p.name, x, 220, x + 900, 345);
    }
    if (p.stampText) {
      const sk = seg(lt, 0.5, 0.68);
      if (sk > 0) {
        const s = 1 + 0.8 * (1 - eo(sk));
        const w = tw(p.stampText, `900 38px ${F.zh9}`) + 56;
        ctx.save(); ctx.translate(x + w / 2, 420); ctx.rotate(-0.04); ctx.scale(s, s);
        ctx.globalAlpha = clamp(sk * 3);
        ctx.fillStyle = C.honey; ctx.fillRect(-w / 2, -32, w, 64);
        text(p.stampText, 0, 14, `900 38px ${F.zh9}`, C.bg, 'center');
        ctx.restore();
      }
    }
    const BW = 820, maxV = Math.max(...bars.map(b => b.value));
    bars.forEach((b, i) => {
      const a = 0.75 + i * 0.45, y = 540 + i * 118;
      const la = eo(seg(lt, a - 0.15, a + 0.1));
      if (la <= 0) return;
      ctx.save(); ctx.globalAlpha = la;
      const w1 = tw(b.label, `900 32px ${F.zh9}`);
      text(b.label, x, y - 16, `900 32px ${F.zh9}`, C.ink);
      if (b.en) text(String(b.en).toUpperCase(), x + w1 + 14, y - 17, `800 23px ${F.n8}`, C.grey);
      ctx.restore();
      ctx.fillStyle = V.effectPanel; ctx.fillRect(x, y, BW, 54);
      const k = eio(seg(lt, a, a + 0.5));
      const w = Math.max(4, BW * (b.value / maxV) * k);
      ctx.fillStyle = i === bars.length - 1 ? C.honey : C.dim;
      ctx.fillRect(x, y, w, 54);
      num(`${fmtVal(b.value * k, b.decimals ?? 0)}${b.unit || p.unit || ''}`,
        x + w + 20, y + 44, 52, i === bars.length - 1 ? C.honey : C.ink);
      pushText(`fx-c07:${i}`, `${b.label}${fmtVal(b.value, b.decimals ?? 0)}${b.unit || p.unit || ''}`,
        x, y - 50, x + BW + 220, y + 60);
    });
    if (p.ratioLabel) {
      const pk = seg(lt, 0.9 + bars.length * 0.45, 1.1 + bars.length * 0.45);
      if (pk > 0) {
        const s = back(pk, 2.4);
        const w = tw(p.ratioLabel, `900 30px ${F.zh9}`) + 48;
        ctx.save(); ctx.translate(x + 580, 540 + (bars.length - 1) * 118 + 27); ctx.scale(s, s);
        ctx.fillStyle = C.honey; ctx.fillRect(-w / 2, -26, w, 52);
        text(p.ratioLabel, 0, 11, `900 30px ${F.zh9}`, C.bg, 'center');
        ctx.restore();
      }
    }
    if (p.units) {
      const RX = 1180, count = p.units.count;
      const uh = Math.min(150, 560 / count);
      for (let i = 0; i < count; i++) {
        const a = 1.0 + i * 0.3, k = eo(seg(lt, a, a + 0.35));
        if (k <= 0) continue;
        const y = 300 + i * (uh + 26);
        ctx.save(); ctx.translate((1 - k) * 460, 0); ctx.globalAlpha = clamp(k * 2);
        panel(RX, y, 420, uh);
        ctx.fillStyle = V.effectLine; ctx.fillRect(RX, y, 420, 14);
        if (p.units.label) text(p.units.label, RX + 28, y + 58, `800 27px ${F.n8}`, C.ink);
        const mk = seg(lt, a + 0.3, a + 0.8);
        for (let j = 0; j < 8; j++) {
          ctx.fillStyle = j < Math.floor(mk * 8.999) ? C.honey : V.effectPanel;
          ctx.fillRect(RX + 292 + (j % 4) * 28, y + 34 + Math.floor(j / 4) * 32, 22, 24);
        }
        ctx.restore();
        if (p.units.each && mk >= 1) {
          num(p.units.each, RX + 436, y + uh / 2 + 14, 38, C.ink);
        }
      }
      if (p.units.totalLabel) {
        const yA = 300, yB = 300 + count * (uh + 26) - 26;
        const bk = eio(seg(lt, 1.3 + count * 0.3, 1.65 + count * 0.3));
        if (bk > 0) {
          ctx.save(); ctx.strokeStyle = C.honey; ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(1786, yA); ctx.lineTo(1808, yA); // 括号与右侧 each 文字留间距，不贴字
          ctx.lineTo(1808, lerp(yA, yB, bk));
          if (bk >= 1) ctx.lineTo(1786, yB);
          ctx.stroke(); ctx.restore();
          const tk = seg(lt, 1.55 + count * 0.3, 1.8 + count * 0.3);
          if (tk > 0) {
            const s = back(tk, 2.2);
            ctx.save(); ctx.translate(RX, Math.min(820, yB + 96)); ctx.scale(s, s);
            num(p.units.totalLabel, 0, 0, 92, C.honey);
            ctx.restore();
            pushText('fx-c07-total', p.units.totalLabel, RX, yB + 10, 1820, yB + 110);
          }
        }
      }
    }
    veil('c'); srcTag(shot, t);
  }

  // C10 计数由剪切驱动：网格逐格点亮、计数随切点步进跳动（非连续滚动）
  function effectCutCount(shot, t) {
    const p = shot.params || {}, panels = p.panels || [];
    const cols = p.cols ?? 3;
    const centerCount = panels.length === cols * cols - 1 && cols % 2 === 1;
    const rows = centerCount ? cols : Math.ceil(panels.length / cols);
    const len = shot.b - shot.a, lt = ltOf(shot, t);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const gap = 16, cw = (W - gap * (cols + 1)) / cols, ch = (H - gap * (rows + 1)) / rows;
    const cellAt = i => {
      let idx = i;
      if (centerCount && i >= Math.floor(cols * cols / 2)) idx = i + 1;
      return [idx % cols, Math.floor(idx / cols)];
    };
    let lit = 0;
    panels.forEach((panelDef, i) => {
      const t0 = 0.2 + i * (len * 0.7 / panels.length);
      if (lt < t0) return;
      lit++;
      const [c, r] = cellAt(i);
      const x = gap + c * (cw + gap), y = gap + r * (ch + gap);
      const s = back(seg(lt, t0, t0 + 0.14), 1.6);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + cw * (1 - s) / 2, y + ch * (1 - s) / 2, cw * s, ch * s);
      ctx.clip();
      panelImage(panelDef, shot, t, [x, y, cw, ch]);
      ctx.restore();
      flash(t, t0, 0.1);
    });
    const value = lit >= panels.length ? p.total
      : Math.round((p.total || 0) * lit / panels.length);
    if (centerCount) {
      const ci = Math.floor(cols * cols / 2);
      const cx = gap + (ci % cols) * (cw + gap), cy = gap + Math.floor(ci / cols) * (ch + gap);
      ctx.fillStyle = lit >= panels.length ? C.honey : V.mark;
      ctx.fillRect(cx, cy, cw, ch);
      if (lit > 0) {
        num(fmtVal(value, 0), cx + cw / 2, cy + ch / 2 + 86, 240,
          lit >= panels.length ? C.bg : C.ink, 'center');
        text(`${p.unit || ''} ${p.labelZh || ''}`, cx + cw / 2, cy + ch - 36,
          `900 38px ${F.zh9}`, lit >= panels.length ? C.bg : C.ink, 'center');
      }
      pushText('fx-c10', `${p.labelZh || ''}${fmtVal(p.total || 0, 0)}`, cx, cy, cx + cw, cy + ch);
    } else if (lit > 0) {
      chipLabel(`${p.labelZh} ${fmtVal(value, 0)}${p.unit || ''}`, 120, H - 240,
        { size: 52, bar: V.mark });
      pushText('fx-c10', `${p.labelZh || ''}${fmtVal(p.total || 0, 0)}`, 110, H - 250, 900, H - 140);
    }
    veil(); srcTag(shot, t);
  }

  // D06 引文卡加结论印章：大引号先落、原话逐行上推、关键词下划线、倾斜印章
  function effectQuoteStamp(shot, t) {
    const p = shot.params || {}, lines = p.lines || [];
    dataBg(shot, t);
    const lt = ltOf(shot, t), len = shot.b - shot.a, x = 220;
    const qk = seg(lt, 0.05, 0.3);
    if (qk > 0) {
      const s = back(qk, 2.4);
      ctx.save(); ctx.translate(x - 40, 250); ctx.scale(s, s);
      text('\u201c', -30, 150, `800 320px ${F.n8}`, C.honey);
      ctx.restore();
    }
    const lineH = lines.length > 2 ? 104 : 122;
    const size = lines.length > 2 ? 84 : 100;
    lines.forEach((L, i) => {
      const k = eo(seg(lt, 0.25 + i * 0.2, 0.55 + i * 0.2));
      if (k <= 0) return;
      const y = 320 + i * lineH;
      ctx.save(); ctx.beginPath(); ctx.rect(0, y - lineH + 20, W, lineH + 10); ctx.clip();
      text(L, x + 150, y + (1 - k) * lineH, `800 ${size}px ${F.n8}`, C.ink);
      ctx.restore();
      pushText(`fx-d06:${i}`, L, x + 150, y - size, 1800, y + 16);
    });
    if (p.underline) {
      const li = p.underline.line ?? 0;
      const line = lines[li] || '';
      const idx = line.indexOf(p.underline.text);
      if (idx >= 0) {
        const f = `800 ${size}px ${F.n8}`;
        const sx = x + 150 + tw(line.slice(0, idx), f);
        const sw = tw(p.underline.text, f);
        const ul = eio(seg(lt, len * 0.55, len * 0.7));
        if (ul > 0) {
          ctx.fillStyle = C.honey;
          ctx.fillRect(sx, 320 + li * lineH + 18, sw * ul, 10);
        }
      }
    }
    const ya = 320 + lines.length * lineH + 26;
    const zk = eo(seg(lt, 0.55, 0.85));
    if (zk > 0) {
      ctx.save(); ctx.globalAlpha = zk;
      if (p.zh) text(p.zh, x + 150, ya + 24, `900 46px ${F.zh9}`, C.honey);
      ctx.fillStyle = C.honey; ctx.fillRect(x + 150, ya + 56, 60 * zk, 4);
      text(p.who, x + 150, ya + 112, `800 34px ${F.n8}`, C.ink);
      if (p.src) text(String(p.src).toUpperCase(), x + 150, ya + 154, `500 23px ${F.n5}`, C.grey);
      ctx.restore();
      pushText('fx-d06-who', `${p.zh || ''}${p.who}`, x + 150, ya - 30, 1500, ya + 170);
    }
    if (p.stampText) {
      const sk = seg(lt, len * 0.72, len * 0.72 + 0.18);
      if (sk > 0) {
        const s = 1 + 0.9 * (1 - eo(sk));
        const w = tw(p.stampText, `900 48px ${F.zh9}`) + 72;
        const cx = Math.min(1530, W - w / 2 - 90), cy = Math.min(760, ya + 120);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.1); ctx.scale(s, s);
        ctx.globalAlpha = clamp(sk * 3);
        ctx.fillStyle = C.chip; ctx.fillRect(-w / 2, -56, w, 112);
        ctx.strokeStyle = C.honey; ctx.lineWidth = 4;
        ctx.strokeRect(-w / 2 + 8, -48, w - 16, 96);
        ctx.lineWidth = 1.5; ctx.strokeRect(-w / 2 + 16, -40, w - 32, 80);
        text(p.stampText, 0, 18, `900 48px ${F.zh9}`, C.honey, 'center');
        ctx.restore();
        const rr = seg(lt, len * 0.72 + 0.05, len * 0.72 + 0.5);
        if (rr > 0 && rr < 1) {
          ctx.save();
          ctx.strokeStyle = hexA(C.honey, 0.8 * (1 - rr)); ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(cx, cy, w / 2 + rr * 150, 70 + rr * 56, -0.1, 0, Math.PI * 2);
          ctx.stroke(); ctx.restore();
        }
        pushText('fx-d06-stamp', p.stampText, cx - w / 2, cy - 56, cx + w / 2, cy + 56);
      }
    }
    veil('c'); srcTag(shot, t);
  }

  // E05 城市发出文件：地图一镜到底，地区按距中心点亮，文件弧线飞向收件方
  function effectCityDocs(shot, t) {
    const p = shot.params || {}, regions = p.regions || [], docs = p.docs || [];
    const lt = ltOf(shot, t), len = shot.b - shot.a;
    const [ox, oy] = [p.origin[0] * W, p.origin[1] * H];
    // 相机：全图 → 推近发出城市 → 平移让出右侧文件区（标签随地理贴合）
    const z = eio(seg(lt, len * 0.3, len * 0.55));
    const pn = eio(seg(lt, len * 0.55, len * 0.75));
    const S = lerp(lerp(1, 1.45, z), 1.25, pn);
    const F0 = [lerp(W / 2, ox, z), lerp(H * 0.45, oy, z)];
    const O = [lerp(lerp(W / 2, W * 0.46, z), W * 0.3, pn), lerp(H * 0.45, H * 0.44, z)];
    const tf = (x, y) => [O[0] + (x - F0[0]) * S, O[1] + (y - F0[1]) * S];
    ledger(t, shot.a, true, { bg: p.bg });
    const asset = shot.asset ?? p.asset;
    if (asset) {
      const im = getImg(asset, p.dims);
      ctx.save();
      ctx.translate(O[0], O[1]); ctx.scale(S, S); ctx.translate(-F0[0], -F0[1]);
      coverPhoto(im, [0, 0, W, H], 1.02, 0.5, 0.5, p.filter || GRADE);
      ctx.restore();
    }
    regions.forEach(region => {
      const pts = (region.points || []).map(([x, y]) => [x <= 1.5 ? x * W : x, y <= 1.5 ? y * H : y]);
      if (pts.length < 3) return;
      const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length;
      const cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
      const d = Math.hypot(cx - ox, cy - oy);
      const k = seg(lt, 0.2 + d / 2400, 0.35 + d / 2400);
      ctx.save();
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        const [sx, sy] = tf(x, y);
        i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
      });
      ctx.closePath();
      ctx.globalAlpha = 0.35 + 0.65 * k;
      ctx.fillStyle = region.subject ? hexA(C.honey, 0.55)
        : k > 0 ? hexA(C.honey, 0.32) : V.effectPanel;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = V.effectLine; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    });
    const [bx, by] = tf(ox, oy);
    const da = eo(seg(lt, len * 0.18, len * 0.32));
    if (da > 0) {
      const rb = seg(lt, len * 0.18, len * 0.18 + 0.55);
      if (rb < 1) {
        ctx.save();
        ctx.strokeStyle = hexA(C.honey, 1 - rb); ctx.lineWidth = 6 * (1 - rb) + 1;
        ctx.beginPath(); ctx.arc(bx, by, 20 + rb * 280, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      const pr = (lt * 1.3) % 1;
      ctx.save();
      ctx.strokeStyle = hexA(C.honey, 1 - pr); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(bx, by, 12 + pr * 34, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      if (p.originLabel) {
        ctx.save(); ctx.globalAlpha = da;
        chipLabel(p.originLabel, clamp(bx - 300, 110, W - 560), by + 76, { size: 36, bar: C.honey });
        ctx.restore();
        pushText('fx-e05-origin', p.originLabel, bx - 300, by + 30, bx + 260, by + 110);
      }
    }
    // 文件弧线飞行：小纸片自城市放大飞向收件方，落点成文件卡
    docs.forEach((d, i) => {
      const a = d.at ?? (len * 0.45 + i * 0.45);
      const k = seg(lt, a, a + 0.55);
      if (k <= 0) return;
      const e = eio(k);
      const tx = d.to[0] * W, ty = d.to[1] * H;
      const cx = lerp(bx, tx, e), cy = lerp(by, ty, e) - Math.sin(e * Math.PI) * 150;
      const s = lerp(0.1, 1, eo(k));
      const rot = lerp(i % 2 ? 0.5 : -0.5, i % 2 ? 0.02 : -0.025, eo(k));
      // 弧线轨迹
      ctx.save();
      ctx.strokeStyle = hexA(C.honey, 0.5); ctx.lineWidth = 3; ctx.setLineDash([10, 9]);
      ctx.beginPath();
      for (let j = 0; j <= 24; j++) {
        const u = j / 24 * e;
        const qx = lerp(bx, tx, u), qy = lerp(by, ty, u) - Math.sin(u * Math.PI) * 150;
        j ? ctx.lineTo(qx, qy) : ctx.moveTo(qx, qy);
      }
      ctx.stroke(); ctx.restore();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(s, s);
      ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14;
      ctx.fillStyle = V.paperTop; ctx.fillRect(-170, -220, 340, 440);
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.fillStyle = C.bg; ctx.fillRect(-170, -220, 340, 84);
      text(p.docTitle || '文件', -142, -168, `900 34px ${F.zh9}`, C.honey);
      if (p.docTitleEn) text(String(p.docTitleEn).toUpperCase(), -142, -136, `800 18px ${F.n8}`, C.ink);
      text('致 TO', -142, -96, `500 20px ${F.n5}`, C.grey);
      let labelSize = 54; // 收件方 label 按卡内宽 284 实测缩字号，长名不溢出
      while (labelSize > 20 && tw(d.label, `800 ${labelSize}px ${F.n8}`) > 284) labelSize -= 2;
      text(d.label, -144, -36, `800 ${labelSize}px ${F.n8}`, C.bg);
      ctx.fillStyle = 'rgba(14,14,12,.18)'; ctx.fillRect(-142, -14, 284, 2);
      const lk = seg(lt, a + 0.4, a + 1.1);
      [270, 240, 260, 190, 250].forEach((w, j) => {
        const kk = clamp(lk * 5 - j);
        if (kk > 0) {
          ctx.fillStyle = 'rgba(14,14,12,.22)';
          ctx.fillRect(-142, 16 + j * 30, w * kk, 11);
        }
      });
      if (p.docFoot) {
        let footSize = 19;
        while (footSize > 12 && tw(p.docFoot, `500 ${footSize}px ${F.n5}`) > 284) footSize -= 1;
        text(p.docFoot, -142, 196, `500 ${footSize}px ${F.n5}`, C.grey);
      }
      ctx.restore();
      pushText(`fx-e05:${i}`, d.label, tx - 170, ty - 220, tx + 170, ty + 220);
    });
    veil('c'); srcTag(shot, t);
  }

  // F04 静帧发牌成网格再连播：逐格发牌落入网格，dive 进第一格后踩拍连播
  function effectDealFlip(shot, t) {
    const p = shot.params || {}, panels = p.panels || [];
    const cols = p.cols ?? 3, rows = Math.ceil(panels.length / cols);
    const len = shot.b - shot.a, lt = ltOf(shot, t);
    const dealEnd = len * 0.55, diveDur = 0.35;
    if (V.glowAlpha > 0) backdrop(t, { seed: 47, stars: 40, glow: 'honey' });
    else { ctx.fillStyle = V.desk; ctx.fillRect(0, 0, W, H); }
    const cw = Math.min(430, (W - 240) / cols - 24);
    const ch = cw * 1.18;
    const gridW = cols * cw + (cols - 1) * 24, gridH = rows * (ch + 54) - 54;
    const gx = (W - gridW) / 2, gy = Math.max(90, (H - gridH) / 2 - 30);
    const cellPos = i => [gx + (i % cols) * (cw + 24), gy + Math.floor(i / cols) * (ch + 54)];
    const drawGrid = () => {
      panels.forEach((panelDef, i) => {
        const t0 = 0.15 + i * (dealEnd / panels.length);
        const u = eo(seg(lt, t0, t0 + 0.18));
        if (u <= 0) return;
        const [x, y] = cellPos(i);
        const drop = (1 - u) * -70, sc = lerp(1.22, 1, u);
        const rot = (hash01(i * 3.3) - 0.5) * 0.05 * (1 + (1 - u) * 3);
        ctx.save();
        ctx.translate(x + cw / 2, y + ch / 2 + drop); ctx.rotate(rot); ctx.scale(sc, sc);
        ctx.globalAlpha = clamp(u * 2);
        ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 9;
        ctx.fillStyle = V.paperTop; ctx.fillRect(-cw / 2 - 10, -ch / 2 - 10, cw + 20, ch + 52);
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        const im = getImg(panelDef.asset, panelDef.dims);
        ctx.save(); ctx.beginPath(); ctx.rect(-cw / 2, -ch / 2, cw, ch); ctx.clip();
        coverPhoto(im, [-cw / 2, -ch / 2, cw, ch], 1.02,
          panelDef.focus?.[0] ?? 0.5, panelDef.focus?.[1] ?? 0.5, panelDef.filter || GRADE);
        ctx.restore();
        text(panelDef.label || `STEP ${i + 1}`, 0, ch / 2 + 34, `800 25px ${F.n8}`, C.bg, 'center');
        ctx.restore();
      });
    };
    if (lt < dealEnd + diveDur) {
      drawGrid();
      const zi = eo(seg(lt, dealEnd, dealEnd + diveDur));
      if (zi > 0 && panels[0]) {
        const [x, y] = cellPos(0);
        const s = lerp(ch / H, 1, zi);
        const cx = lerp(x + cw / 2, W / 2, zi), cy = lerp(y + ch / 2, H / 2, zi);
        ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
        const im = getImg(panels[0].asset, panels[0].dims);
        coverPhoto(im, [-W / 2, -H / 2, W, H], 1.02, 0.5, 0.5, GRADE);
        ctx.restore();
      }
    } else {
      const beat = p.beat ?? 0.25;
      const k = Math.floor((lt - dealEnd - diveDur) / beat + 1e-6);
      const i = ((k % panels.length) + panels.length) % panels.length;
      const panelDef = panels[i];
      const kick = Math.exp(-((lt - dealEnd - diveDur) % beat) * 20);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(1 + kick * 0.02, 1 + kick * 0.02);
      const im = getImg(panelDef.asset, panelDef.dims);
      coverPhoto(im, [-W / 2, -H / 2, W, H], 1.03,
        panelDef.focus?.[0] ?? 0.5, panelDef.focus?.[1] ?? 0.5, GRADE);
      ctx.restore();
      num(String(i + 1), W - 120, H - 240, 64, C.ink, 'right');
      if (panelDef.label) chipLabel(panelDef.label, 120, H - 240, { size: 40, bar: C.honey });
      pushText('fx-f04', panelDef.label || `STEP ${i + 1}`, 110, H - 260, 900, H - 140);
    }
    veil();
  }

  // H05 计划对已听到清单：计划时刻打勾，现场真说出时红牌+小波形
  function effectPlannedHeard(shot, t) {
    const p = shot.params || {}, items = p.items || [];
    if (p.bgAsset || shot.asset) {
      assetImage(shot, t, [0, 0, W, H], { zoom: lerp(1, 1.04, uOf(shot, t)) });
      ctx.fillStyle = 'rgba(8,8,6,.55)'; ctx.fillRect(0, 0, W, H);
    } else dataBg(shot, t);
    const lt = ltOf(shot, t);
    titleBlock(shot, t, p.titleZh || '计划对已听到', p.titleEn || 'PLANNED VS HEARD');
    const rh = Math.min(92, 470 / items.length);
    const cardH = 70 + items.length * rh;
    const x = 140, y0 = 350, w = 1640;
    panel(x, y0, w, cardH);
    ctx.fillStyle = C.honey; ctx.fillRect(x, y0, w, 6);
    items.forEach((it, i) => {
      const ry = y0 + 34 + i * rh;
      const cy = ry + rh / 2; // 行内所有元素对齐行中心垂直居中
      const passed = lt >= it.at;
      const pk = eo(seg(lt, it.at, it.at + 0.25));
      ctx.save();
      ctx.strokeStyle = passed ? C.honey : C.grey; ctx.lineWidth = 3;
      ctx.strokeRect(x + 36, cy - 17, 34, 34);
      if (passed) {
        ctx.fillStyle = C.honey; ctx.fillRect(x + 36, cy - 17, 34 * pk, 34);
        checkMark(x + 53, cy, 0.95, C.bg, 5);
      }
      num(it.planned, x + 96, cy + 13, 36, passed ? C.ink : C.grey);
      text(it.label, x + 300, cy + 13, `900 36px ${F.zh9}`, passed ? C.ink : C.grey);
      if (it.en) {
        const lw = tw(it.label, `900 36px ${F.zh9}`);
        text(String(it.en).toUpperCase(), x + 318 + lw, cy + 8, `800 22px ${F.n8}`, C.grey);
      }
      if (it.heardAt != null && lt >= it.heardAt) {
        const a = eo(seg(lt, it.heardAt, it.heardAt + 0.3));
        const lab = `已听到 ${it.heardLabel || ''}`.trim();
        const lw = tw(lab, `900 26px ${F.zh9}`) + 64;
        ctx.globalAlpha = a;
        ctx.fillStyle = hexA(V.mark, 0.2); ctx.fillRect(x + w - lw - 28, cy - 22, lw, 44);
        ctx.strokeStyle = V.mark; ctx.lineWidth = 2;
        ctx.strokeRect(x + w - lw - 28, cy - 22, lw, 44);
        ctx.fillStyle = V.mark;
        [10, 20, 14, 24].forEach((bh, b) => {
          ctx.fillRect(x + w - lw - 14 + b * 7, cy - bh / 2, 3.5, bh);
        });
        text(lab, x + w - lw + 22, cy + 10, `900 26px ${F.zh9}`, C.ink);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = V.effectLine; ctx.fillRect(x + 32, ry + rh - 8, w - 64, 1.5);
      ctx.restore();
      pushText(`fx-h05:${i}`, `${it.planned}${it.label}`, x + 30, ry, x + w - 30, ry + rh);
    });
    if (p.note) text(p.note, x + 6, y0 + cardH + 44, `500 25px ${F.zh5}`, C.grey);
    veil('c'); srcTag(shot, t);
  }

  // K04 两次真静默：问题/结论画面 + 静默窗口条；配乐硬停由 music.silences
  // 同步声明并在混音层门控（见 template/audio/mix.py），本镜声明窗口与落点
  function effectSilences(shot, t) {
    const p = shot.params || {}, sils = p.silences || [];
    if (p.bgAsset || shot.asset) {
      assetImage(shot, t, [0, 0, W, H], { zoom: lerp(1, 1.04, uOf(shot, t)) });
      ctx.fillStyle = 'rgba(8,8,6,.5)'; ctx.fillRect(0, 0, W, H);
    } else dataBg(shot, t);
    const lt = ltOf(shot, t), len = shot.b - shot.a;
    const inSil = sils.some(s => lt >= s[0] && lt < s[1]);
    const afterSil = sils.length && lt >= sils[sils.length - 1][1];
    const main = afterSil && p.verdict ? p.verdict : (p.question || p.verdict || '');
    if (main) {
      const size = Math.min(96, 1500 / Math.max(1, [...main].length * 1.02));
      const k = eo(seg(lt, 0.1, 0.45));
      ctx.save(); ctx.globalAlpha = k;
      text(main, 140, 470, `900 ${Math.round(size)}px ${F.zh9}`, C.ink);
      if (p.en) text(String(p.en).toUpperCase(), 144, 530, `800 28px ${F.n8}`, C.honey);
      ctx.restore();
      pushText('fx-k04', main, 130, 370, 1700, 545);
    }
    // 静默窗口条：窗口内电平条压平、标「静默」，窗口外律动
    const bx = 140, bw = 1640, by = 700;
    panel(bx, by, bw, 104);
    sils.forEach(s => {
      const sx = bx + bw * (s[0] / len), sw = bw * ((s[1] - s[0]) / len);
      ctx.fillStyle = hexA(V.mark, 0.22); ctx.fillRect(sx, by, sw, 104);
      ctx.strokeStyle = V.mark; ctx.lineWidth = 2; ctx.strokeRect(sx, by, sw, 104);
      text('静默', sx + sw / 2, by + 44, `900 28px ${F.zh9}`, V.mark, 'center');
    });
    for (let i = 0; i < 56; i++) {
      const x = bx + 24 + i * ((bw - 48) / 56);
      const tt = (x - bx) / bw * len;
      const sil = sils.some(s => tt >= s[0] && tt < s[1]);
      const h = sil ? 4 : 14 + 34 * Math.abs(Math.sin(i * 1.7 + lt * 6)) * (tt <= lt ? 1 : 0.35);
      ctx.fillStyle = sil ? V.mark : C.honey;
      ctx.fillRect(x, by + 78 - h / 2, 7, h);
    }
    const px = bx + bw * clamp(lt / len);
    ctx.fillStyle = C.ink; ctx.fillRect(px - 2, by - 8, 4, 120);
    if (inSil) chipLabel('配乐停 · 只留现场声', 140, 660, { size: 34, bar: V.mark });
    veil('c'); srcTag(shot, t);
  }

  // K09 拟音点缀系统：底画面 + 拟音落点时间线，cues 逐个声明、事件展开到混音
  function effectFoleyCues(shot, t) {
    const p = shot.params || {}, cues = p.cues || [];
    if (p.bgAsset || shot.asset || p.frames) {
      assetImage(shot, t, [0, 0, W, H], { zoom: lerp(1, 1.04, uOf(shot, t)) });
      ctx.fillStyle = 'rgba(8,8,6,.42)'; ctx.fillRect(0, 0, W, H);
    } else dataBg(shot, t);
    const lt = ltOf(shot, t), len = shot.b - shot.a;
    titleBlock(shot, t, p.titleZh || '拟音点缀', p.titleEn || 'FOLEY');
    const bx = 140, bw = 1640, by = 720;
    panel(bx, by, bw, 96);
    ctx.fillStyle = V.effectLine; ctx.fillRect(bx + 24, by + 48, bw - 48, 3);
    const px = bx + 24 + (bw - 48) * clamp(lt / len);
    ctx.fillStyle = C.honey; ctx.fillRect(px - 2, by + 10, 4, 76);
    cues.forEach((c, i) => {
      const x = bx + 24 + (bw - 48) * clamp(c.at / len);
      const on = lt >= c.at;
      const pop = on ? 1 + 0.35 * Math.max(0, 1 - (lt - c.at) / 0.25) : 1;
      ctx.save(); ctx.translate(x, by + 48); ctx.scale(pop, pop);
      ctx.fillStyle = on ? C.honey : C.grey;
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      const lab = c.label || c.type;
      text(lab, x, by - 18 - (i % 2) * 44, `900 27px ${F.zh9}`, on ? C.honey : C.grey, 'center');
      pushText(`fx-k09:${i}`, lab, x - 90, by - 110, x + 90, by);
    });
    veil('c'); srcTag(shot, t);
  }

  // J03 强调色带擦除（带面本身；双镜合成在引擎 draw 层）
  function effectBandWipe(shot, t) {
    const p = shot.params || {};
    const dur = p.wipeDur ?? 0.35;
    const bx = lerp(-160, W + 160, eio(seg(ltOf(shot, t), 0, dur)));
    drawWipeBand(bx, p);
  }
  function drawWipeBand(bx, p = {}) {
    if (p.slant) {
      ctx.save(); ctx.fillStyle = V.mark;
      ctx.beginPath();
      ctx.moveTo(bx, 0); ctx.lineTo(bx + 120, 0);
      ctx.lineTo(bx - 220, H); ctx.lineTo(bx - 340, H);
      ctx.closePath(); ctx.fill(); ctx.restore();
      return;
    }
    ctx.fillStyle = C.honey; ctx.fillRect(bx - 84, 0, 84, H);
    ctx.fillStyle = C.bg; ctx.fillRect(bx, 0, 5, H);
    ctx.fillStyle = V.mark; ctx.fillRect(bx + 5, 0, 14, H);
  }

  // D03 铅笔下划线（客串）：文件页推近段落，软铅笔逐词下划线（演示 sceneBook）
  function effectPencilUnderline(shot, t) {
    const p = shot.params || {}, marks = p.marks || [];
    const lt = ltOf(shot, t);
    // 大页裁切（同 D02 量级）：页宽约占画面八成、左侧只留大引号窄条，
    // 以 marks 中心对齐画面 42% 高，行文字放大看得清、无大片暗背景
    const im = getImg(shot.asset ?? p.asset, p.dims);
    const aspect = (im.width || 1240) / (im.height || 1754);
    let ph = (W * 0.80) / aspect;
    const fys = marks.map(m => (Math.abs(m.y) <= 1.5 ? m.y + (m.h || 0) / 2 : 0.5));
    const fyLo = fys.length ? Math.min(...fys) : 0.5, fyHi = fys.length ? Math.max(...fys) : 0.5;
    if (fyHi - fyLo > 0.05) ph = Math.min(ph, H * 0.60 / (fyHi - fyLo)); // marks 跨度大时收倍率，首尾行不压字幕
    ph *= lerp(0.98, 1.02, eio(uOf(shot, t))); // 缓推
    const page = docPage(shot, t, { cx: W * 0.58, cy: H * 0.42 - ((fyLo + fyHi) / 2 - 0.5) * ph, ph });
    marks.forEach((m, i) => {
      const [x, y, w, h] = page.box(m);
      const at = m.at ?? (0.4 + i * 0.45);
      const u = seg(lt, at, at + 0.4);
      if (u <= 0) return;
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      pencilStroke(linePts(x - 6, y + h + 7, x + w + 6, y + h + 7, 36), u, 'rgba(20,18,16,.9)', 5);
      ctx.restore();
    });
    const vg = ctx.createRadialGradient(W * 0.58, H * 0.42, 340, W * 0.58, H * 0.42, 1250);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    veil('c');
    const kq = eo(seg(lt, 0.12, 0.38));
    ctx.save(); ctx.globalAlpha = kq;
    text('\u201c', 120, 540, `800 260px ${F.n8}`, C.honey);
    ctx.restore();
    if (p.label) chipLabel(p.label, 120, 640, { size: 32, bar: C.honey });
    if (p.label) pushText('fx-d03', p.label, 110, 580, 340, 680);
    srcTag(shot, t);
  }

  // G04 油性铅笔圈（客串）：定格抖动、手绘圈+箭头，标记随画面层晃动
  function effectGreasePencil(shot, t) {
    const p = shot.params || {};
    const marks = Array.isArray(p.marks) && p.marks.length
      ? p.marks : [{ focus: p.focus, radius: p.radius, label: p.labelZh }];
    const tf = shot.a + (p.freezeAt ?? 0.35);
    const frozen = t >= tf;
    const fake = { ...shot, asset: shot.asset ?? p.asset, params: p };
    const im = p.frames
      ? frameAt(fake.asset, p.frames, Math.min(t, tf) - shot.a, p.pattern, p.dims)
      : getImg(fake.asset, p.dims);
    const d = t - tf;
    const jolt = frozen && d < 0.6 ? Math.exp(-d * 12) * Math.sin(d * 60) * 10 : 0;
    ctx.save(); ctx.translate(0, jolt);
    coverPhoto(im, [0, 0, W, H], lerp(1, 1.07, uOf(shot, t)), 0.5, 0.5,
      frozen ? `${GRADE} saturate(.5)` : GRADE);
    ctx.restore();
    veil();
    if (frozen) {
      // 标记层随定格画面轻晃（量化到 1/12s，确定性）
      const wob = Math.sin(Math.floor(t * 12) * 2.3) * 2.5;
      marks.forEach((m, i) => {
        const [fx, fy] = m.focus || [0.5, 0.5];
        const cx = fx * W + wob, cy = fy * H + jolt;
        const r = (m.radius ?? 0.14) * H;
        const u = seg(t, tf + 0.2 + i * 0.4, tf + 0.65 + i * 0.4);
        pencilStroke(ringPts(cx, cy, r * 1.15, r, i * 0.7), u, 'rgba(250,248,240,.95)', 8);
        const label = m.label || p.labelZh;
        if (u >= 1 && label) {
          const lx = clamp(cx + r + 110, 140, W - 560), ly = clamp(cy - r * 0.5, 180, H - 300);
          ctx.save();
          ctx.strokeStyle = 'rgba(250,248,240,.9)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(cx + r * 0.8, cy - r * 0.6); ctx.lineTo(lx - 26, ly); ctx.stroke();
          ctx.fillStyle = 'rgba(250,248,240,.95)';
          ctx.beginPath();
          ctx.moveTo(cx + r * 0.8, cy - r * 0.6);
          ctx.lineTo(cx + r * 0.8 + 26, cy - r * 0.6 - 4);
          ctx.lineTo(cx + r * 0.8 + 8, cy - r * 0.6 + 24);
          ctx.closePath(); ctx.fill();
          ctx.restore();
          chipLabel(label, lx, ly + 16, { size: 44, bar: V.mark });
          pushText(`fx-g04:${i}`, label, lx, ly - 40, lx + 520, ly + 80);
        }
      });
    }
    flash(t, tf, 0.12);
  }

  // B06 竖排标题（客串）：高窗口影像左、中文竖排右、英文旋转 90°、日期压色带
  function effectVerticalTitle(shot, t) {
    const p = shot.params || {};
    const lt = ltOf(shot, t);
    ctx.fillStyle = V.paperTop; ctx.fillRect(0, 0, W, H);
    // 左侧高窗口（右缘斜切）
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(1340, 0); ctx.lineTo(1180, H); ctx.lineTo(0, H);
    ctx.closePath(); ctx.clip();
    assetImage(shot, t, [0, 0, 1340, H], { zoom: lerp(1, 1.05, uOf(shot, t)), fx: p.focus?.[0] ?? 0.5, fy: p.focus?.[1] ?? 0.5 });
    ctx.restore();
    flash(t, shot.a, 0.1);
    const chars = [...String(p.title || '')];
    const size = chars.length > 4 ? 138 : 164;
    const stepY = size * 1.06;
    const boxes = [];
    // 日期色带先画（在竖排文字下方图层），右端收在标题区之前不压字
    if (p.date) {
      const k = seg(lt, 0.45 + chars.length * 0.14, 0.62 + chars.length * 0.14);
      if (k > 0) {
        const o = (1 - back(k, 1.8)) * 1500;
        ctx.save();
        ctx.translate(700 - o, 742); ctx.rotate(-0.045);
        ctx.fillStyle = V.mark; ctx.fillRect(-680, -64, 1360, 128); // 右端 x=1380 < 标题 x=1460
        num(p.date, -580, 42, 104, C.ink);
        ctx.restore();
        pushText('fx-b06-date', p.date, 60, 660, 1380, 810);
      }
    }
    chars.forEach((ch, i) => {
      const k = seg(lt, 0.2 + i * 0.14, 0.34 + i * 0.14);
      if (k <= 0) return;
      const o = (1 - back(k, 1.8)) * 620;
      const x = 1460 + o, y = 210 + i * stepY;
      text(ch, x, y, `900 ${size}px ${F.zh9}`, C.bg);
      boxes.push([x, y - size, x + size, y + 20]);
    });
    if (boxes.length === chars.length && chars.length) {
      pushText('fx-b06', p.title, 1450, 60, 1450 + size + 40, 230 + chars.length * stepY);
    }
    if (p.en && lt >= 0.2 + chars.length * 0.14) {
      ctx.save();
      ctx.translate(1690, 830); ctx.rotate(-Math.PI / 2);
      text(String(p.en).toUpperCase(), 0, 0, `800 42px ${F.n8}`, C.bg);
      ctx.restore();
    }
    veil('c');
  }

  // I02 延时光河：输出帧覆盖的源时间窗内多帧等权平均（360° 快门），
  // 车灯/云层/人群化作连续光河。帧混合在引擎内逐帧合成：N 帧以
  // alpha=1/(i+1) 顺序叠加即等权平均（与演示 prep.py 的窗口平均同口径；
  // 演示为离线预处理，本实现为渲染时合成，帧序列须在素材步切足）。
  function effectLightRiver(shot, t) {
    const p = shot.params || {};
    const lt = ltOf(shot, t);
    const fps = env.fps || 30;
    const speed = p.speed ?? 8;
    const blend = Math.min(p.blend ?? Math.max(2, Math.round(speed)), 30);
    const total = Math.max(2, p.frames || 2);
    const center = lt * fps * speed; // 源帧位置（帧序列按 fps 切）
    const span = Math.max(1, speed); // 输出帧覆盖的源帧窗宽
    const zoom = lerp(p.zoom?.[0] ?? 1, p.zoom?.[1] ?? 1.05, uOf(shot, t));
    for (let i = 0; i < blend; i++) {
      const u = blend === 1 ? 0.5 : i / (blend - 1);
      const idx = clamp(Math.round(center + (u - 0.5) * span) + 1, 1, total);
      const im = env.frameImage
        ? env.frameImage(shot.asset ?? p.asset, idx, p.pattern, p.dims)
        : getImg(shot.asset ?? p.asset, p.dims);
      ctx.save();
      ctx.globalAlpha = 1 / (i + 1); // 顺序叠加等权平均
      if (env.coverRaw) env.coverRaw(im, [0, 0, W, H], zoom, p.focus?.[0] ?? 0.5, p.focus?.[1] ?? 0.5, GRADE);
      else coverPhoto(im, [0, 0, W, H], zoom, p.focus?.[0] ?? 0.5, p.focus?.[1] ?? 0.5, GRADE);
      ctx.restore();
    }
    veil();
    if (p.label) {
      chipLabel(p.label, 120, H - 240, { size: 40, bar: C.honey });
      pushText('fx-i02', p.label, 110, H - 250, 1000, H - 140);
    }
    if (p.showSpeed !== false) {
      chipLabel(`${fmtVal(speed, 0)}× 延时`, W - 420, 150, { size: 36, bar: C.honey, color: C.honey });
    }
  }


  // ---------- 卫星简报厂线（E06–E11） ----------
  // 语法：真实影像全屏为证据层；标注为发丝白线（带暗晕）贴在地面上；
  // 分析层灰度、真彩只在轨道与故事转折处回来；一屏一个琥珀读数；
  // 时间变化用软扫描前锋换图，不用溶解。皮肤读包 tokens。
  const satFilter = mode => mode === 'color'
    ? 'contrast(1.05) saturate(1.02) brightness(0.99)'
    : 'contrast(1.08) saturate(0.18) brightness(0.96)';
  // 卫星标注字号读包 visual.satellite，缺省回退现值（按手机观看校准）
  const FS = { date: 54, label: 40, readingLabel: 36, readingUnit: 48, readingNote: 30,
    scale: 32, altitude: 32, claim: 64, claimNote: 32, tick: 28,
    ...(pack?.visual?.satellite || {}) };
  const satPlate = (asset, zoom = 1.02, fx = .5, fy = .5, mode = 'grey', alpha = 1) => {
    ctx.save(); ctx.globalAlpha = alpha;
    coverPhoto(getImg(asset), [0, 0, W, H], zoom, fx, fy, satFilter(mode));
    ctx.restore();
  };
  const hair = (pathFn, { w = 1.6, col = C.ink, alpha = 1, dash = null } = {}) => {
    if (alpha <= 0.003) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, alpha);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); pathFn();
    ctx.strokeStyle = 'rgba(3,6,8,.5)'; ctx.lineWidth = w + 3; ctx.stroke();
    ctx.beginPath(); pathFn();
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
    ctx.restore();
  };
  const satText = (str, x, y, size, col = C.ink, align = 'left', weight = 500) => {
    ctx.save();
    ctx.shadowColor = 'rgba(3,6,8,.85)'; ctx.shadowBlur = 7;
    text(str, x, y, `${weight} ${size}px ${weight >= 700 ? F.zh9 : F.zh5}`, col, align);
    ctx.restore();
  };
  const satInstruments = (shot, t, { date, scaleKm, scaleLabel, altitudeKm } = {}) => {
    const k = eo(seg(t, shot.a + 0.1, shot.a + 0.5));
    if (k <= 0) return;
    if (shot.params?.instruments === false) return; // 封面镜显式写 instruments:false，不显示日期/高度/比例尺
    ctx.save(); ctx.globalAlpha = k;
    if (date) satText(String(date), 96, 168, FS.date, C.ink, 'left', 700);
    if (isNum(altitudeKm)) satText(`ALT ${fmtVal(Math.round(altitudeKm), 0)} KM`, 96, 216, FS.altitude, C.grey);
    if (isNum(scaleKm) && scaleKm > 0) {
      // 比例尺：scaleKm 对应像素由 params.scalePx 声明（素材步按影像范围算）；缺失不画（校验已报错）
      const px = shot.params?.scalePx;
      if (!(isNum(px) && px > 0)) { ctx.restore(); return; }
      const x1 = W - 96, x0 = x1 - px, y = H - 64;
      hair(() => { ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.moveTo(x0, y - 7); ctx.lineTo(x0, y + 7); ctx.moveTo(x1, y - 7); ctx.lineTo(x1, y + 7); }, { w: 1.6, alpha: .9 });
      satText(scaleLabel || `${fmtVal(scaleKm, 0)} km`, (x0 + x1) / 2, y - 18, FS.scale, C.ink, 'center');
    }
    ctx.restore();
  };
  const satReading = (shot, t, reading, shownValue) => {
    if (!reading) return;
    const k = eo(seg(t, shot.a + (shot.b - shot.a) * 0.35, shot.a + (shot.b - shot.a) * 0.55));
    if (k <= 0) return;
    const x = (reading.at?.[0] ?? .68) * W, y = (reading.at?.[1] ?? .44) * H;
    ctx.save(); ctx.globalAlpha = k;
    if (reading.label) satText(reading.label, x + 2, y - 100, FS.readingLabel, C.ink);
    const dec = reading.decimals ?? 0;
    const val = shownValue != null ? fmtVal(shownValue, dec)
      : (isNum(reading.value) ? fmtVal(reading.value, dec) : String(reading.value ?? ''));
    num(val, x, y, 112, V.mark);
    const vw = numWidth(val, 112);
    if (reading.unit) satText(reading.unit, x + vw + 14, y, FS.readingUnit, V.mark);
    hair(() => { ctx.moveTo(x + 2, y + 24); ctx.lineTo(x + 2 + Math.max(230, vw + 70), y + 24); }, { w: 1, alpha: .55 });
    if (reading.note && reading.showNote !== false) satText(reading.note, x + 2, y + 66, FS.readingNote, C.grey); // 封面镜写 reading.showNote:false
    ctx.restore();
    pushText('fx-sat-reading', `${reading.label || ''}${val}${reading.unit || ''}`, x, y - 130, x + vw + 160, y + 80);
  };
  const satReticle = (cx, cy, r, k, label) => {
    if (k <= 0) return;
    const s = r * lerp(1.35, 1, back(Math.min(1, k), 1.6));
    const L = Math.min(34, s * .45);
    hair(() => {
      ctx.moveTo(cx - s, cy - s + L); ctx.lineTo(cx - s, cy - s); ctx.lineTo(cx - s + L, cy - s);
      ctx.moveTo(cx + s - L, cy - s); ctx.lineTo(cx + s, cy - s); ctx.lineTo(cx + s, cy - s + L);
      ctx.moveTo(cx + s, cy + s - L); ctx.lineTo(cx + s, cy + s); ctx.lineTo(cx + s - L, cy + s);
      ctx.moveTo(cx - s + L, cy + s); ctx.lineTo(cx - s, cy + s); ctx.lineTo(cx - s, cy + s - L);
    }, { w: 1.8, alpha: k });
    hair(() => { ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy + 12); }, { w: 1.4, alpha: k });
    if (label) satText(label, cx, cy + s + 52, FS.label, C.ink, 'center', 700);
  };
  // 影像归一化坐标 → 当前推镜下的屏幕坐标（与 coverPhoto 同变换，标注贴地不漂移）
  const satPt = (shot, t, [x, y]) => {
    const { zoom, fx, fy } = satZoomPan(shot, t, shot.params || {});
    const dx = clamp(W / 2 - fx * W * zoom, W - W * zoom, 0);
    const dy = clamp(H / 2 - fy * H * zoom, H - H * zoom, 0);
    return [dx + x * W * zoom, dy + y * H * zoom];
  };
  const satOutline = (points, frac = 1, { dash = null, alpha = 1, col = C.ink } = {}, shot = null, t = 0) => {
    if (!Array.isArray(points) || points.length < 2 || frac <= 0) return;
    const pts = points.map(q => shot ? satPt(shot, t, q) : [q[0] * W, q[1] * H]);
    const total = pts.length;
    const lim = Math.max(2, Math.floor(total * Math.min(1, frac)));
    hair(() => {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < lim; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (frac >= 1) ctx.closePath();
    }, { w: 1.8, alpha, dash, col });
  };
  const satLabels = (shot, t, labels) => {
    (labels || []).forEach((l, i) => {
      const k = eo(seg(t, shot.a + 0.5 + i * 0.3, shot.a + 0.9 + i * 0.3));
      if (k <= 0 || !l?.text) return;
      const [lx, ly] = [(l.at?.[0] ?? .5) * W, (l.at?.[1] ?? .5) * H];
      ctx.save(); ctx.globalAlpha = k;
      if (l.leaderTo) {
        const [tx, ty] = satPt(shot, t, l.leaderTo);
        hair(() => { ctx.moveTo(lx, ly); ctx.lineTo(tx, ty); }, { w: 1.2, alpha: .8 });
        hair(() => { ctx.arc(tx, ty, 5, 0, Math.PI * 2); }, { w: 1.6 });
      }
      satText(l.text, lx, ly, FS.label, C.ink, l.align || 'left', 700);
      ctx.restore();
      pushText(`fx-sat-label:${i}`, l.text, lx - 10, ly - 36, lx + 420, ly + 14);
    });
  };
  const satColorReturn = (shot, t, asset, zoom, fx, fy, cr) => {
    if (!cr) return;
    const k = eio(seg(t, shot.a + (shot.b - shot.a) * .45, shot.a + (shot.b - shot.a) * .8));
    if (k <= 0) return;
    const _dx = clamp(W / 2 - fx * W * zoom, W - W * zoom, 0), _dy = clamp(H / 2 - fy * H * zoom, H - H * zoom, 0);
    const cx = _dx + (cr.focus?.[0] ?? fx) * W * zoom, cy = _dy + (cr.focus?.[1] ?? fy) * H * zoom;
    const r = (cr.radius ?? .28) * H * k;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    coverPhoto(getImg(asset), [0, 0, W, H], zoom, fx, fy, satFilter('color'));
    ctx.restore();
  };
  const satZoomPan = (shot, t, p) => {
    const u = eio(uOf(shot, t));
    const zoom = lerp(p.zoom?.[0] ?? 1.02, p.zoom?.[1] ?? 1.08, u); // 相机不停：慢推 creep
    const fx = clamp((p.focus?.[0] ?? .5) + (p.pan?.[0] ?? 0) * (u - .5), 0, 1);
    const fy = clamp((p.focus?.[1] ?? .5) + (p.pan?.[1] ?? 0) * (u - .5), 0, 1);
    return { zoom, fx, fy, u };
  };

  // E06 卫星影像全屏测量：影像为证据，标注发丝线，一屏一读数
  function effectSatPlate(shot, t) {
    const p = shot.params || {};
    const { zoom, fx, fy } = satZoomPan(shot, t, p);
    const mode = p.grade === 'color' ? 'color' : 'grey';
    satPlate(shot.asset ?? p.asset, zoom, fx, fy, mode);
    if (p.grade === 'mixed' || p.colorReturn) satColorReturn(shot, t, shot.asset ?? p.asset, zoom, fx, fy, p.colorReturn || {});
    veil();
    if (p.outline?.points) {
      satOutline(p.outline.points, eo(seg(t, shot.a + .4, shot.a + 1.6)), { dash: p.outline.dash ? [10, 8] : null }, shot, t);
      if (p.outline.label) satLabels(shot, t, [{ at: p.outline.labelAt || [.12, .82], text: p.outline.label }]);
    }
    if (p.reticle) {
      const [rx, ry] = satPt(shot, t, p.reticle.focus || [fx, fy]);
      satReticle(rx, ry, (p.reticle.radius ?? .09) * H, eo(seg(t, shot.a + .3, shot.a + .8)), p.reticle.label);
    }
    satLabels(shot, t, p.labels);
    satInstruments(shot, t, { date: p.showDate === true ? p.date : null, scaleKm: p.scaleKm, scaleLabel: p.scaleLabel, altitudeKm: p.altitudeKm });
    satReading(shot, t, p.reading);
  }

  // E07 今昔对照：软扫描前锋换图（forward 北→南 / rewind 南→北），或滑杆/分屏
  function effectSatCompare(shot, t) {
    const p = shot.params || {};
    const { zoom, fx, fy } = satZoomPan(shot, t, p);
    const mode = p.mode || 'scan';
    const k = eio(seg(t, shot.a + (shot.b - shot.a) * .22, shot.a + (shot.b - shot.a) * .78));
    satPlate(p.before?.asset, zoom, fx, fy, 'grey');
    ctx.save();
    if (mode === 'scan') {
      const y = (p.direction === 'rewind' ? 1 - k : k) * H;
      ctx.beginPath();
      if (p.direction === 'rewind') ctx.rect(0, y, W, H - y); else ctx.rect(0, 0, W, y);
      ctx.clip();
      coverPhoto(getImg(p.after?.asset), [0, 0, W, H], zoom, fx, fy, satFilter('grey'));
      ctx.restore();
      if (k > 0 && k < 1) { // 软扫描前锋：一条柔光带，不是发丝线
        const g = ctx.createLinearGradient(0, y - 46, 0, y + 46);
        g.addColorStop(0, 'rgba(242,245,246,0)'); g.addColorStop(.5, 'rgba(242,245,246,.34)'); g.addColorStop(1, 'rgba(242,245,246,0)');
        ctx.fillStyle = g; ctx.fillRect(0, y - 46, W, 92);
      }
    } else {
      const x = mode === 'split' ? W / 2 : lerp(W * .12, W * .88, k);
      ctx.beginPath(); ctx.rect(x, 0, W - x, H); ctx.clip();
      coverPhoto(getImg(p.after?.asset), [0, 0, W, H], zoom, fx, fy, satFilter('grey'));
      ctx.restore();
      hair(() => { ctx.moveTo(x, 0); ctx.lineTo(x, H); }, { w: 2 });
      if (mode === 'slider') satReticle(x, H / 2, 44, 1);
    }
    veil();
    if (p.outline?.points) satOutline(p.outline.points, eo(seg(t, shot.a + .5, shot.a + 1.8)), { dash: [10, 8], alpha: .85 }, shot, t);
    satLabels(shot, t, p.labels);
    satText(String(p.before?.date || ''), 96, 168, FS.date, C.ink, 'left', 700);
    satText(String(p.after?.date || ''), W - 96, 168, FS.date, V.mark, 'right', 700);
    satInstruments(shot, t, { scaleKm: p.scaleKm, scaleLabel: p.scaleLabel });
    satReading(shot, t, p.reading);
  }

  // E08 时间序列：锁定画框，逐期扫描换图，年份环与读数同步推进
  function effectSatTimeSeries(shot, t) {
    const p = shot.params || {};
    const plates = p.plates || [];
    const { zoom, fx, fy } = satZoomPan(shot, t, p);
    const len = shot.b - shot.a, lt = ltOf(shot, t);
    const segDur = len * .86 / Math.max(1, plates.length - 1 || 1);
    const idx = clamp(Math.floor(Math.max(0, lt - len * .07) / segDur), 0, Math.max(0, plates.length - 2));
    const local = clamp((lt - len * .07 - idx * segDur) / segDur, 0, 1);
    const scanK = eio(seg(local, .55, .95));
    const cur = plates[Math.min(idx, plates.length - 1)] || {};
    const nxt = plates[Math.min(idx + 1, plates.length - 1)] || cur;
    satPlate(cur.asset, zoom, fx, fy, 'grey');
    if (scanK > 0 && nxt !== cur) {
      const y = (p.direction === 'rewind' ? 1 - scanK : scanK) * H;
      ctx.save(); ctx.beginPath();
      if (p.direction === 'rewind') ctx.rect(0, y, W, H - y); else ctx.rect(0, 0, W, y);
      ctx.clip();
      coverPhoto(getImg(nxt.asset), [0, 0, W, H], zoom, fx, fy, satFilter('grey'));
      ctx.restore();
      const g = ctx.createLinearGradient(0, y - 40, 0, y + 40);
      g.addColorStop(0, 'rgba(242,245,246,0)'); g.addColorStop(.5, 'rgba(242,245,246,.30)'); g.addColorStop(1, 'rgba(242,245,246,0)');
      ctx.fillStyle = g; ctx.fillRect(0, y - 40, W, 80);
    }
    if (p.colorReturn) satColorReturn(shot, t, nxt.asset, zoom, fx, fy, p.colorReturn);
    veil();
    (p.rings || []).forEach((r, i) => {
      const on = lt > len * .07 + i * segDur;
      if (on) satOutline(r.points, eo(seg(lt, len * .07 + i * segDur, len * .07 + i * segDur + .7)),
        { alpha: i === idx ? .95 : .45, dash: i === idx ? null : [8, 7] }, shot, t);
    });
    const shown = scanK > .5 ? nxt : cur;
    satText(String(shown.date || ''), 96, 168, FS.date, C.ink, 'left', 700);
    satInstruments(shot, t, { scaleKm: p.scaleKm, scaleLabel: p.scaleLabel });
    // 读数不插值编造：只显示当前期实测值，期与期之间保持上一期值，扫过中线才切下一期
    if (p.reading && isNum(shown.value)) satReading(shot, t, p.reading, shown.value);
    else satReading(shot, t, p.reading);
    satLabels(shot, t, p.labels);
  }

  // E09 轨道俯冲/拉回：嵌套影像板对数缩放，高度读数同相机
  function effectSatDive(shot, t) {
    const p = shot.params || {};
    const plates = [...(p.plates || [])];
    if (p.direction === 'climb') plates.reverse();
    const u = eio(uOf(shot, t));
    const pos = u * (plates.length - 1);
    const i = clamp(Math.floor(pos), 0, Math.max(0, plates.length - 2));
    const f = clamp(pos - i, 0, 1);
    const a = plates[i] || {}, b = plates[Math.min(i + 1, plates.length - 1)] || a;
    const fx = p.focus?.[0] ?? .5, fy = p.focus?.[1] ?? .5;
    satPlate(a.asset, lerp(1.0, 1.22, f), fx, fy, i === 0 && p.direction !== 'climb' ? 'color' : 'grey');
    if (f > 0) satPlate(b.asset, lerp(.92, 1.04, f), fx, fy, 'grey', eo(seg(f, .25, .9)));
    veil();
    const alt = Math.exp(lerp(Math.log(a.altitudeKm || 1), Math.log(b.altitudeKm || 1), f));
    satReticle(fx * W, fy * H, 74, eo(seg(t, shot.a + .2, shot.a + .7)), p.reticle?.label);
    satInstruments(shot, t, { altitudeKm: alt, scaleKm: b.scaleKm || p.scaleKm, scaleLabel: p.scaleLabel });
    satReading(shot, t, p.reading, alt);
    satLabels(shot, t, p.labels);
  }

  // E10 测距线：刻度线自 A 生长到 B，读数滚到实测距离
  function effectSatRange(shot, t) {
    const p = shot.params || {};
    const { zoom, fx, fy } = satZoomPan(shot, t, p);
    satPlate(shot.asset ?? p.asset, zoom, fx, fy, 'grey');
    veil();
    const A = satPt(shot, t, p.from?.at || [.2, .6]);
    const B = satPt(shot, t, p.to?.at || [.75, .4]);
    const k = eio(seg(t, shot.a + (shot.b - shot.a) * .18, shot.a + (shot.b - shot.a) * .72));
    const tip = [lerp(A[0], B[0], k), lerp(A[1], B[1], k)];
    const dx = B[0] - A[0], dy = B[1] - A[1], dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist, ny = dx / dist;
    hair(() => { ctx.moveTo(A[0], A[1]); ctx.lineTo(tip[0], tip[1]); }, { w: 2.4, col: V.mark });
    const tickKm = p.tickKm || 10;
    const nTicks = Math.floor((p.distanceKm || 0) / tickKm);
    for (let i = 1; i <= nTicks; i++) {
      const u = i * tickKm / (p.distanceKm || 1);
      if (u > k) break;
      const x = lerp(A[0], B[0], u), y = lerp(A[1], B[1], u);
      const big = i % 5 === 0;
      hair(() => { ctx.moveTo(x - nx * (big ? 16 : 9), y - ny * (big ? 16 : 9)); ctx.lineTo(x + nx * (big ? 16 : 9), y + ny * (big ? 16 : 9)); }, { w: 1.4 });
      if (big) satText(`${i * tickKm}`, x + nx * 40, y + ny * 40 + 10, FS.tick, C.grey, 'center');
    }
    satReticle(A[0], A[1], 40, eo(seg(t, shot.a + .1, shot.a + .5)), p.from?.label);
    if (k > .02) satReticle(tip[0], tip[1], 34, 1, k >= 1 ? p.to?.label : null);
    satInstruments(shot, t, { date: p.showDate === true ? p.date : null, scaleKm: p.scaleKm, scaleLabel: p.scaleLabel });
    const reading = p.reading || { label: '实测距离', unit: 'km', note: '影像测量' };
    satReading(shot, t, reading, (p.distanceKm || 0) * k);
  }

  // E11 地图对照片：印刷主张层被扫描条撕开，地名留在真实地表上
  function effectSatClaim(shot, t) {
    const p = shot.params || {};
    const { zoom, fx, fy } = satZoomPan(shot, t, p);
    satPlate(shot.asset ?? p.asset, zoom, fx, fy, 'grey');
    const claim = p.claim || {};
    const pts = (claim.polygon || []).map(q => satPt(shot, t, q));
    const tear = eio(seg(t, shot.a + (shot.b - shot.a) * .38, shot.a + (shot.b - shot.a) * .62));
    const scanY = tear * H;
    if (pts.length >= 3 && tear < 1) {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, scanY, W, H - scanY); ctx.clip();
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      pts.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.closePath();
      ctx.fillStyle = V.claim || 'rgb(46,112,206)';
      ctx.globalAlpha = .88; ctx.fill(); ctx.globalAlpha = 1;
      ctx.clip();
      // 经纬网与水深线：主张层的印刷质感
      ctx.strokeStyle = 'rgba(236,226,203,.35)'; ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 160) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 160) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.restore();
      satOutline(claim.polygon, 1, { col: V.claimInk || '#D6EAFF', alpha: .9 }, shot, t);
    }
    if (tear > 0 && tear < 1) {
      const g = ctx.createLinearGradient(0, scanY - 30, 0, scanY + 30);
      g.addColorStop(0, 'rgba(242,245,246,0)'); g.addColorStop(.5, 'rgba(242,245,246,.45)'); g.addColorStop(1, 'rgba(242,245,246,0)');
      ctx.fillStyle = g; ctx.fillRect(0, scanY - 30, W, 60);
    }
    veil();
    const cx = pts.length ? pts.reduce((s, q) => s + q[0], 0) / pts.length : W / 2;
    const cy = pts.length ? pts.reduce((s, q) => s + q[1], 0) / pts.length : H / 2;
    satText(claim.label || '', cx, cy, FS.claim, V.claimInk || '#D6EAFF', 'center', 700); // 全程高对比，不深蓝压蓝
    if (claim.note) satText(claim.note, cx, cy + 58, FS.claimNote, C.ink, 'center');
    pushText('fx-sat-claim', claim.label || '', cx - 220, cy - 70, cx + 220, cy + 70);
    satInstruments(shot, t, { date: p.showDate === true ? p.date : null, scaleKm: p.scaleKm, scaleLabel: p.scaleLabel });
    satReading(shot, t, p.reading);
  }

  return {
    A02: effectTitleToBug, C04: effectBarRanking,
    C02: effectProportion, C05: effectSplitFlap, C08: effectNumberLock,
    C09: effectDots, D02: effectDocRows, D04: effectDocMark,
    D07: effectClaimCheck, D08: effectKnown, F05: effectGridStages,
    F10: effectStaircase, G02: effectPunchCircle, G03: effectFreezeMagnify,
    H04: effectControlStrip, I09: effectPrintObject,
    A05: effectRundownOpen, L02: effectRundownClose,
    C06: effectThresholdBreak, C07: effectSpecCard, C10: effectCutCount,
    D06: effectQuoteStamp, E05: effectCityDocs, F04: effectDealFlip,
    H05: effectPlannedHeard, K04: effectSilences, K09: effectFoleyCues,
    J03: effectBandWipe, D03: effectPencilUnderline, G04: effectGreasePencil,
    B06: effectVerticalTitle, I02: effectLightRiver,
    E06: effectSatPlate, E07: effectSatCompare, E08: effectSatTimeSeries,
    E09: effectSatDive, E10: effectSatRange, E11: effectSatClaim,
    drawWipeBand,
  };
}
