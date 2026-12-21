// 极光32秒样片定制镜头：只写选题逻辑（元素位置/时点/标注，参数来自film.json）。
// 深蓝星尘是具名预设 look:'aurora-night'（film.json meta.look 显式选用），
// 不是共享库默认（默认 ledger 账本）；通用原语走共享库 components/helpers。
// 极光选题 kind（excitedAtoms/solarWind/magnetosphere/reconnection/burst/
// spiralDescent/auroralOval/altitudeRuler）只在本工程注册，不进共享库。
// 叙事方向逻辑（太阳风）：源在左、目标在右，粒子必须水平向右（slope:0, dir:1）、
// 流向箭头向右；方向与旁白因果一致，改版式时先核方向再核位置。
// origin锚定：太阳风/磁层因单镜时长校验拆a/b子镜，动画以origin为零点连续，
// 子镜切点不重启粒子/生长/淡入。兼容当前lib API（components/helpers注入）。
export function register(registerShot) {
  // 钩子：lib hook组件 + 实拍底。样片4.6秒硬切，lib hook末0.28秒滑出无关闭参数，
  // 故以合成镜头b=4.88锚定滑出起点到切点之后，画面内不滑出（选题时点逻辑）。
  registerShot('auroraHook', ({ t, shot, components }) => {
    components.footage(shot, t);
    components.veil();
    components.hook({ ...shot, b: shot.b + 0.28 }, t);
  });

  // 太阳风：左侧太阳圆盘慢推 + 黄色粒子流（fastAt后加速）+ 箭头 + 地球淡入
  registerShot('auroraWind', ({ t, shot, components, helpers }) => {
    const p = shot.params || {};
    const lt = t - (p.origin ?? shot.a);
    const { backdrop, discImage, particleField, flowArrows, diagramLabel, veil } = components;
    backdrop(t, { seed: p.seed ?? 7 });
    const R = 318 + 18 * helpers.seg(lt, 0, 8.2);
    discImage({
      asset: p.sunAsset, x: 365, y: 470, r: R, rim: '#FFB03A',
      label: p.sunLabel, labelX: 295, labelY: 150, glow: 0.26, imgScale: 1.0, terminator: 0.12,
    });
    const speed = lt < (p.fastAt ?? 1.5) ? (p.speed?.[0] ?? 260) : (p.speed?.[1] ?? 520);
    // 方向规则：太阳在左、地球在右 → 粒子水平向右（slope 0 / dir 1），箭头向右
    particleField({
      t, t0: p.origin ?? shot.a, count: p.particles ?? 170,
      x: 620, y: 70, w: 1300, h: 760, speed, seed: 17, size: 3.2, alpha: 1, lanes: 7,
      slope: 0, dir: 1,
    });
    flowArrows({ t, at: [[700, 300], [760, 500], [700, 700]] }); // 箭头恒向右
    diagramLabel(p.streamLabel, 980, 240);
    const ep = helpers.eo(helpers.seg(lt, p.earthAt ?? 5, (p.earthAt ?? 5) + 1));
    if (ep > 0) {
      discImage({
        asset: p.earthAsset, x: 1500, y: 470, r: 132, // 中心约78%宽（原片同款）
        label: p.earthLabel, labelX: 1450, labelY: 662, alpha: ep,
      });
    }
    veil();
  });

  // 磁层：地球圆盘 + 磁力线生长 + 粒子绕障偏转 + 引线标注
  registerShot('auroraMagnetosphere', ({ ctx, t, shot, components, helpers }) => {
    const p = shot.params || {};
    const lt = t - (p.origin ?? shot.a);
    const { backdrop, discImage, particleField, fieldLines, diagramLabel, glowDisc, veil } = components;
    const cx = 1180, cy = 480, R = 190;
    backdrop(t, { seed: p.seed ?? 11 });
    const grow = helpers.eo(helpers.seg(lt, 0, 1.9));
    glowDisc(cx, cy, R * 2.2, helpers.VISUAL_PARAMS?.glowBlue || '#2A5FA8', 0.07 * grow);
    fieldLines(cx, cy, R, { p: grow, loops: 5 });
    particleField({ // 太阳风自左向右撞磁层后绕障偏转（方向规则同上）
      t, t0: p.origin ?? shot.a, count: p.particles ?? 130,
      x: 0, y: 70, w: 1920, h: 780, speed: p.speed ?? 430, seed: 29, size: 3.0, alpha: 0.92, lanes: 8,
      slope: 0, dir: 1,
      obstacle: { x: cx, y: cy, r: R },
    });
    discImage({
      asset: p.earthAsset, x: cx, y: cy, r: R,
      label: p.earthLabel, labelX: cx - 40, labelY: cy + R + 58,
    });
    diagramLabel(p.streamLabel, 150, 250);
    if (p.fieldLabel) {
      const lx = cx + R * 2.15, ly = cy - R * 1.55;
      diagramLabel(p.fieldLabel, lx, ly);
      ctx.save();
      ctx.strokeStyle = 'rgba(247,245,239,.75)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lx - 14, ly + 14);
      ctx.lineTo(cx + R * 1.72, cy - R * 1.05);
      ctx.stroke();
      ctx.restore();
    }
    veil();
  });

  // 颜色账本卡（还原原 v2 colorCard）：标题 + 四行逐行入场 + 83.5s 后扫光
  registerShot('auroraColorCard', ({ ctx, t, shot, components, helpers }) => {
    const p = shot.params || {};
    const { eo, seg, text, C, F } = helpers;
    components.backdrop(t, { seed: 29 });
    text(p.title || '颜色从哪里来', 140, 210, `900 54px ${F.zh9}`, C.ink);
    const cols = ['#3DFF7A', '#FF5A5A', '#5AA2FF', '#FF8FD6'];
    const rowT = [76.2, 77.8, 80.8, 82.8];
    (p.rows || []).forEach(([gas, alt, colName], i) => {
      const pr = eo(seg(t, rowT[i] ?? shot.a + i, (rowT[i] ?? shot.a + i) + 0.7));
      if (pr <= 0) return;
      const yy = 300 + i * 118;
      ctx.save(); ctx.globalAlpha = pr;
      ctx.fillStyle = 'rgba(247,245,239,0.08)'; ctx.fillRect(140, yy - 64, 1500 * pr, 96);
      ctx.fillStyle = cols[i]; ctx.fillRect(140, yy - 64, 26, 96);
      text(gas, 210, yy, `900 52px ${F.zh9}`, C.ink);
      text(alt, 430, yy, `800 46px ${F.n8}`, C.ink);
      text(colName, 980, yy, `900 52px ${F.zh9}`, cols[i]);
      ctx.restore();
    });
    if (t > 83.5) {
      const sweep = ((t - 83.5) % 4) / 4;
      ctx.fillStyle = 'rgba(255,194,26,0.16)';
      ctx.fillRect(140 + 1500 * sweep, 236, 90, 472);
    }
    components.veil();
  });

  // 片尾（还原原 v2 ending）：实拍幕布，116s 后压暗出标题与署名
  registerShot('auroraEnding', ({ ctx, t, shot, components, helpers }) => {
    const p = shot.params || {};
    const { eo, seg, text, C, F, W, H } = helpers;
    components.footage(shot, t);
    if (t >= 116) {
      ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fillRect(0, 0, W, H);
      const pr = eo(seg(t, 116, 116.9));
      ctx.save(); ctx.globalAlpha = pr;
      text(p.titleZh || '', W / 2, 520, `900 92px ${F.zh9}`, C.ink, 'center');
      text(p.titleEn || '', W / 2, 600, `600 40px ${F.n8}`, C.honey, 'center');
      text(p.credits || '素材：Harriniva Hotels & Safaris（CC BY 3.0）· NASA（公有领域）· HachiBoy（CC BY 4.0）',
        W / 2, 685, `900 24px ${F.zh9}`, 'rgba(247,245,239,0.85)', 'center');
      ctx.restore();
    }
    components.veil();
  });

  // ---- 极光选题 kind（自共享库移出，只在本工程注册）----
  // 工厂按帧注入 components/helpers；V 为当前 look 参数（本片 aurora-night）。
  function auroraKinds({ ctx, components, helpers }) {
    const { backdrop, particleField, flowArrows, fieldLines, discImage, diagramLabel, glowDisc } = components;
    const { eo, seg, tw, text, num, pushText, hash01, hexA, normX, normY, C, F, W, H } = helpers;
    const V = helpers.lookParams;
    // excitedAtoms：碰撞激发（极光碰撞镜同级）。params {atoms:[{x,y,symbol,color,label,at}],
    //   leftLabel,rightLabel,titleZh,electrons:{count,speed,color},bg}
    function excitedAtoms(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a;
      if (p.bg !== false) backdrop(t, { seed: 23, ...(p.bg || {}) });
      const atoms = p.atoms || [
        { x: .32, y: .36, symbol: 'O', color: V.accents[0] },
        { x: .50, y: .30, symbol: 'O', color: V.accents[1] },
        { x: .68, y: .38, symbol: 'N', color: V.accents[2] },
        { x: .41, y: .60, symbol: 'N', color: V.accents[3] },
        { x: .60, y: .62, symbol: 'O', color: V.accents[0] },
      ];
      atoms.forEach((at, i) => {
        const ax = normX(at.x), ay = normY(at.y), R = at.r ?? V.atomRadius;
        const col = at.color || V.accents[i % V.accents.length];
        const litAt = a + (at.at ?? (.9 + i * .85));
        const lit = eo(seg(t, litAt, litAt + .5));
        const pulse = lit > 0 ? .88 + .12 * Math.sin(t * 3.2 + i * 1.9) : 1;
        if (lit > 0) glowDisc(ax, ay, V.atomGlowRadius * (R / V.atomRadius), col, V.atomGlowAlpha * lit * pulse);
        ctx.save();
        ctx.fillStyle = hexA(col, .07 + .10 * lit);
        ctx.beginPath(); ctx.arc(ax, ay, R, 0, 7); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 4;
        ctx.shadowColor = hexA(col, .75); ctx.shadowBlur = 10 + 26 * lit;
        ctx.beginPath(); ctx.arc(ax, ay, R, 0, 7); ctx.stroke();
        ctx.shadowBlur = 0;
        // 激发后外圈扩散环
        if (lit > 0) {
          const pr = ((t - litAt) % 1.6) / 1.6;
          ctx.strokeStyle = hexA(col, (1 - pr) * .55); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(ax, ay, R + pr * 56, 0, 7); ctx.stroke();
        }
        text(at.symbol || '', ax, ay + 26, `800 72px ${F.n8}`, C.ink, 'center');
        ctx.restore();
        if (at.label) diagramLabel(at.label, ax, ay + R + 52, { size: 32, align: 'center', color: col });
        pushText(`atom:${i}`, `${at.symbol || ''}${at.label || ''}`, ax - R, ay - R, ax + R, ay + R);
      });
      const el = p.electrons || {};
      particleField({
        t, t0: a, count: el.count ?? 60, x: 0, y: 80, w: W, h: 660,
        speed: el.speed ?? 560, color: el.color || V.particleColor, seed: 41, trail: el.trail ?? false,
      });
      if (p.titleZh) diagramLabel(p.titleZh, 140, 210, { size: 54 });
      diagramLabel(p.leftLabel, 150, 200);
      if (p.rightLabel) {
        const w = tw(p.rightLabel, `900 40px ${F.zh9}`);
        diagramLabel(p.rightLabel, W - 150 - w, 200);
      }
    }
    // solarWind：源天体 + 粒子流 + 流向箭头 + 目标天体（极光太阳风镜数据驱动版）
    function solarWind(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a, lt = t - a;
      if (p.bg !== false) backdrop(t, { seed: 7, ...(p.bg || {}) });
      const src = p.source || {};
      const R = src.r ?? 300;
      discImage({
        asset: src.asset, x: src.x ?? 300, y: src.y ?? 470,
        r: R + 18 * seg(lt, 0, (isShot ? shotOrOpts.b - a : 8)),
        rim: src.rim || '#FFB03A', light: '#FFE9B0', mid: '#E8871E', dark: '#7A3A08',
        label: src.label, labelX: src.labelX ?? 210, labelY: src.labelY ?? 150, glow: src.glow ?? .26,
      });
      const speed = lt < (p.fastAt ?? 1.5) ? (p.speed?.[0] ?? 260) : (p.speed?.[1] ?? 520);
      // 方向规则：源左目标右，粒子水平向右、箭头向右（叙事因果方向）
      particleField({
        t, t0: a, count: p.particles ?? 260, x: p.streamX ?? 620, y: 70,
        w: W - (p.streamX ?? 620), h: 760, speed, seed: 17, slope: 0, dir: 1,
      });
      flowArrows({ t, at: p.arrows || [[700, 300], [760, 500], [700, 700]] });
      if (p.streamLabel) diagramLabel(p.streamLabel, p.streamLabelX ?? 980, p.streamLabelY ?? 240);
      const tgt = p.target || {};
      const ep = eo(seg(lt, tgt.at ?? 5, (tgt.at ?? 5) + 1));
      if (ep > 0) discImage({
        asset: tgt.asset, x: tgt.x ?? 1620, y: tgt.y ?? 470, r: tgt.r ?? 120,
        label: tgt.label, alpha: ep,
      });
    }
    // magnetosphere：磁力线护盾 + 粒子绕障 + 天体（极光磁层镜数据驱动版）
    function magnetosphere(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a, lt = t - a;
      if (p.bg !== false) backdrop(t, { seed: 11, ...(p.bg || {}) });
      const cx = normX(p.x ?? 1180), cy = normY(p.y ?? 480), R = p.r ?? 190;
      const grow = eo(seg(lt, p.growAt ?? 0, (p.growAt ?? 0) + 1.9));
      glowDisc(cx, cy, R * 2.2, V.glowBlue, .07 * grow);
      fieldLines(cx, cy, R, { p: grow, loops: p.loops ?? 5 });
      particleField({
        t, t0: a, count: p.particles ?? 210, x: 0, y: 70, w: W, h: 780,
        speed: p.speed ?? 430, seed: 29,
        obstacle: { x: cx, y: cy, r: R },
      });
      discImage({ asset: p.asset, x: cx, y: cy, r: R, label: p.label });
      diagramLabel(p.streamLabel, 150, 250);
      if (p.fieldLabel) {
        const lx = cx + R * 2.15, ly = cy - R * 1.55;
        diagramLabel(p.fieldLabel, lx, ly);
        ctx.strokeStyle = 'rgba(247,245,239,.75)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(lx - 14, ly + 14); ctx.lineTo(cx + R * 1.72, cy - R * 1.05); ctx.stroke();
      }
    }

    // reconnection：磁尾拉伸 + 能量储存辉光 + 粒子汇入（极光磁重联镜）
    function reconnection(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a, lt = t - a;
      if (p.bg !== false) backdrop(t, { seed: 13, ...(p.bg || {}) });
      const dur = isShot ? shotOrOpts.b - a : (p.dur ?? 8);
      const cx = normX(p.x ?? 760) - 150 * eo(seg(lt, dur * .55, dur * .8));
      const cy = normY(p.y ?? 480), R = p.r ?? 170;
      const store = seg(lt, dur * .25, dur);
      // 磁尾：向右拉伸的力线束
      ctx.save(); ctx.lineCap = 'round';
      for (const [lw, st] of [[8, 'rgba(120,200,255,.14)'], [3, 'rgba(120,200,255,.8)']]) {
        ctx.lineWidth = lw; ctx.strokeStyle = st;
        for (let k = -3; k <= 3; k++) {
          ctx.beginPath(); ctx.moveTo(cx + R * 0.7, cy + k * R * 0.28);
          ctx.bezierCurveTo(cx + 420, cy + k * R * 0.55, cx + 760, cy + k * R * 0.42,
            W - 60, cy + k * R * 0.30);
          ctx.stroke();
        }
      }
      ctx.restore();
      glowDisc(1500, cy, 540, V.glowHoney, .30 * store); // 储存能量辉光
      fieldLines(cx, cy, R, { p: 1 });
      particleField({
        t, t0: a, count: p.particles ?? 90, x: 0, y: 80, w: 900, h: 740,
        speed: p.speed ?? 380, seed: 37,
        obstacle: { x: cx, y: cy, r: R * .8 },
      });
      discImage({ asset: p.asset, x: cx, y: cy, r: R, label: p.label });
      diagramLabel(p.streamLabel, 150, 250);
      diagramLabel(p.tailLabel, 1380, 240);
    }
    // burst：能量释放环 + 向两极喷流粒子（极光爆发镜）
    function burst(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a, lt = t - a;
      if (p.bg !== false) backdrop(t, { seed: 13, ...(p.bg || {}) });
      const cx = normX(p.x ?? 760), cy = normY(p.y ?? 480), R = p.r ?? 170;
      const bx = normX(p.burstX ?? 1500);
      fieldLines(cx, cy, R, { p: 1 });
      const q = seg(lt, 0, 1.9);
      glowDisc(bx, cy, 420, V.glowHoney, .34 * (1 - q * .6));
      ctx.save();
      ctx.strokeStyle = C.honey; ctx.lineWidth = 6; ctx.globalAlpha = 1 - q;
      ctx.shadowColor = 'rgba(255,194,26,.7)'; ctx.shadowBlur = 24;
      ctx.beginPath(); ctx.arc(bx, cy, 60 + 520 * eo(q), 0, 7); ctx.stroke();
      ctx.restore();
      // 喷流：沿弧线奔向两极（确定性相位）
      ctx.save(); ctx.fillStyle = p.jetColor || '#7CFFB2';
      for (let i = 0; i < (p.particles ?? 70); i++) {
        const side = i % 2 ? 1 : -1;
        const u = ((lt * .55 + hash01(5000 + i)) % 1);
        const px = bx - (bx - cx) * u;
        const py = cy + side * (40 + R * 1.15 * Math.sin(u * Math.PI * .5)) * (1 - u * .3);
        ctx.globalAlpha = .9 * (1 - u * .35);
        ctx.beginPath(); ctx.arc(px, py, 3.4, 0, 7); ctx.fill();
      }
      ctx.restore();
      discImage({ asset: p.asset, x: cx, y: cy, r: R, label: p.label });
      diagramLabel(p.burstLabel, 1380, 240);
    }
    // spiralDescent：电子沿磁力线螺旋沉降极地 + 极光辉光（极光螺旋镜）
    function spiralDescent(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a, lt = t - a;
      if (p.bg !== false) backdrop(t, { seed: 17, ...(p.bg || {}) });
      const cx = normX(p.x ?? 960), cy = normY(p.y ?? 560), R = p.r ?? 260;
      glowDisc(cx, cy - R * 1.1, 480 + 80 * Math.sin(t * 2.6), '#3DFF7A', .26);
      fieldLines(cx, cy, R, { p: 1 });
      ctx.save(); ctx.fillStyle = p.color || '#7CFFB2';
      for (let i = 0; i < (p.particles ?? 110); i++) {
        const side = i % 2 ? 1 : -1;
        const u = ((lt * .16 + hash01(6000 + i)) % 1); // 0 力线顶 → 1 极地
        const ext = R * (0.8 + (i % 5) * 0.42);
        const px = cx + side * ext * Math.sin((1 - u) * Math.PI * 0.62) + 14 * Math.sin(t * 9 + i);
        const py = cy - R * 0.98 - (1 - u) * R * 1.5;
        if (py > 36) {
          ctx.globalAlpha = .35 + .65 * u;
          ctx.beginPath(); ctx.arc(px, py, 3.4, 0, 7); ctx.fill();
        }
      }
      ctx.restore();
      discImage({ asset: p.asset, x: cx, y: cy, r: R, label: p.label });
      diagramLabel(p.streamLabel, 300, 220);
      diagramLabel(p.poleLabel, cx + 70, cy - R - 30);
    }
    // auroralOval：极光卵辉光环 + 磁极标记（expand 0–1 扩张，地磁暴镜复用）
    function auroralOval(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a, lt = t - a;
      if (p.bg !== false) backdrop(t, { seed: 19, ...(p.bg || {}) });
      const cx = normX(p.x ?? 960), cy = normY(p.y ?? 500), R = p.r ?? 300;
      const expand = p.expand != null ? p.expand
        : eo(seg(lt, p.expandAt ?? 0, (p.expandAt ?? 0) + 3.5)) * (p.expandTo ?? 0);
      discImage({ asset: p.asset, x: cx, y: cy, r: R, label: p.label });
      const rr = R * (0.52 + expand * 0.30), oy = cy - R * 0.52;
      ctx.save();
      ctx.strokeStyle = p.color || '#3DFF7A';
      ctx.lineWidth = 26 + 7 * Math.sin(t * 2.2);
      ctx.globalAlpha = .45 + .22 * Math.sin(t * 2.2);
      ctx.shadowColor = 'rgba(61,255,122,.8)'; ctx.shadowBlur = 36;
      ctx.beginPath(); ctx.ellipse(cx, oy, rr, rr * 0.34, 0, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#B6FFD2'; ctx.lineWidth = 5; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.ellipse(cx, oy, rr, rr * 0.34, 0, 0, 7); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = C.honey; ctx.beginPath(); ctx.arc(cx, oy, 9, 0, 7); ctx.fill();
      if (p.poleLabel) {
        diagramLabel(p.poleLabel, cx - 215, oy + 12);
        ctx.strokeStyle = 'rgba(247,245,239,.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx - 58, oy); ctx.lineTo(cx - 14, oy); ctx.stroke();
      }
      if (p.ovalLabel) {
        diagramLabel(p.ovalLabel, cx + rr + 40, oy + 12);
        ctx.strokeStyle = 'rgba(247,245,239,.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx + rr + 28, oy - 8); ctx.lineTo(cx + rr * 0.82, oy - rr * 0.20); ctx.stroke();
      }
    }
    // altitudeRuler：高度标尺叠层（实拍上叠加；params.marks=[{km,y}] 或默认 300/200/100/0）
    function altitudeRuler(shotOrOpts, tArg) {
      const isShot = shotOrOpts && shotOrOpts.params !== undefined;
      const p = isShot ? (shotOrOpts.params || {}) : (shotOrOpts || {});
      const a = isShot ? shotOrOpts.a : (p.t0 ?? 0);
      const t = tArg ?? p.t ?? a, lt = t - a;
      const x0 = p.x ?? 1690, yTop = p.yTop ?? 170, yBot = p.yBot ?? 760;
      const k = eo(seg(lt, p.at ?? .2, (p.at ?? .2) + .6));
      ctx.save(); ctx.globalAlpha = k;
      // 标尺承托条带
      ctx.fillStyle = 'rgba(8,14,30,.42)'; ctx.fillRect(x0 - 118, yTop - 34, 300, yBot - yTop + 68);
      ctx.strokeStyle = C.chipLine; ctx.lineWidth = 1.5;
      ctx.strokeRect(x0 - 117.25, yTop - 33.25, 298.5, yBot - yTop + 66.5);
      ctx.strokeStyle = C.ink; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x0, yTop); ctx.lineTo(x0, yBot); ctx.stroke();
      const marks = p.marks || [300, 200, 100, 0].map((km, i) => ({ km, f: i / 3 }));
      for (const m of marks) {
        const yy = yTop + (yBot - yTop) * (m.f ?? (1 - m.km / 300));
        ctx.beginPath(); ctx.moveTo(x0 - 16, yy); ctx.lineTo(x0 + 16, yy); ctx.stroke();
        num(`${m.km} km`, x0 + 30, yy + 12, 34, C.ink);
      }
      // 高亮高度带（如极光层 100–200km）
      const band = p.band || { f0: 1 / 3, f1: 2 / 3 };
      const bp = eo(seg(lt, (p.at ?? .2) + .5, (p.at ?? .2) + 1.5));
      if (bp > 0) {
        const by = yTop + (yBot - yTop) * band.f0, bh = (yBot - yTop) * (band.f1 - band.f0) * bp;
        ctx.save(); ctx.shadowColor = 'rgba(255,194,26,.6)'; ctx.shadowBlur = 20;
        ctx.fillStyle = 'rgba(255,194,26,.85)'; ctx.fillRect(x0 - 90, by, 74, bh);
        ctx.restore();
      }
      ctx.restore();
      if (p.label) diagramLabel(p.label, x0 - 330, yTop + (yBot - yTop) / 2, { alpha: k });
      pushText('altitude', marks.map(m => `${m.km}km`).join(' '), x0 - 118, yTop - 34, x0 + 182, yBot + 34);
    }
    return {
      excitedAtoms, solarWind, magnetosphere, reconnection, burst,
      spiralDescent, auroralOval, altitudeRuler,
    };
  }
  for (const name of ['excitedAtoms', 'solarWind', 'magnetosphere', 'reconnection',
    'burst', 'spiralDescent', 'auroralOval', 'altitudeRuler']) {
    registerShot(name, arg => auroraKinds(arg)[name](arg.shot, arg.t));
  }
  // 别名（旧 kind 名）：spiral / oval / altitude
  registerShot('spiral', arg => auroraKinds(arg).spiralDescent(arg.shot, arg.t));
  registerShot('oval', arg => auroraKinds(arg).auroralOval(arg.shot, arg.t));
  registerShot('altitude', arg => {
    const p = arg.shot.params || {};
    if (p.bgAsset || p.asset || arg.shot.asset) {
      const fake = { ...arg.shot, asset: p.bgAsset ?? p.asset ?? arg.shot.asset };
      if (p.bgFrames || p.frames) arg.components.footage(fake, arg.t);
      else arg.components.photo(fake, arg.t);
    } else arg.components.backdrop(arg.t, { seed: 19, ...(p.bg || {}) });
    auroraKinds(arg).altitudeRuler(arg.shot, arg.t);
  });
}
