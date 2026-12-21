// 定制镜头示例（可选）：film.json 中 type:"custom" 且 params.kind:"demoBadge"
// （或 type:"custom:demoBadge"）的镜头走这里。
// registerShot(名, fn)：fn 收到 {ctx,t,shot,lt,u,W,H,components,helpers,pushText}
//   lt 镜头内秒，u 镜头进度 0-1；components/helpers 为共享库组件与工具。
// 选题专属 kind（如太阳风 solarWind）只写在本工程 custom.js，不进共享库。
// 不需要定制镜头时保持原样（注册了没被引用无副作用）。
export function register(registerShot) {
  registerShot('demoBadge', ({ ctx, shot, u }) => {
    ctx.save();
    ctx.globalAlpha = Math.min(1, u * 4);
    ctx.fillStyle = '#FFC21A';
    ctx.font = '900 64px SC9, "Noto Sans CJK SC", sans-serif';
    ctx.fillText(shot.params?.text || '定制镜头', 120, 240);
    ctx.restore();
  });
}
