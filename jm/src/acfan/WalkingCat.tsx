import { useEffect, useRef } from "react";

/**
 * Port of Han1meViewer's WalkingCatAnimation (Apache-2.0).
 * Drawn on a canvas so it stays crisp on every Android WebView density.
 */
export default function WalkingCat(props: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const size = 160 * dpr;
    canvas.width = size;
    canvas.height = size;
    const started = performance.now();
    let frame = 0;

    const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    };

    const leg = (
      pivotX: number,
      pivotY: number,
      angle: number,
      length: number,
      thickness: number,
      color: string,
    ) => {
      ctx.save();
      ctx.translate(pivotX, pivotY);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.fillStyle = color;
      roundRect(-thickness / 2, -thickness * 0.35, thickness, length, thickness / 2);
      ctx.fill();
      ctx.restore();
    };

    const draw = (phase: number, tailSwing: number) => {
      const scale = canvas.width / 100;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(scale, scale);
      const angle = phase * Math.PI * 2;
      const bob = -Math.abs(Math.sin(angle)) * 2.2;
      const body = "#ffffff";
      const far = "rgba(255,255,255,0.82)";
      const farBack = Math.sin(angle) * 26;
      const farFront = Math.sin(angle + Math.PI * 0.55) * 26;
      const nearBack = Math.sin(angle + Math.PI) * 26;
      const nearFront = Math.sin(angle + Math.PI * 1.55) * 26;

      leg(34, 64 + bob, farBack, 17, 8.5, far);
      leg(61, 64 + bob, farFront, 17, 8.5, far);

      // Tail
      const startX = 26;
      const startY = 54 + bob;
      const tipX = startX - 14 + tailSwing * 4;
      const tipY = startY - 20 + tailSwing * 5;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(startX - 11, startY - 6, startX - 17 + tailSwing * 2, startY - 16, tipX, tipY);
      ctx.strokeStyle = body;
      ctx.lineWidth = 7.5;
      ctx.lineCap = "round";
      ctx.stroke();

      // Body
      ctx.fillStyle = body;
      roundRect(24, 46 + bob, 45, 23, 11.5);
      ctx.fill();

      leg(32, 65 + bob, nearBack, 17.5, 9, body);
      leg(59, 65 + bob, nearFront, 17.5, 9, body);

      // Head
      const hx = 68;
      const hy = 41 + bob * 1.15;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(hx - 11, hy - 6);
      ctx.lineTo(hx - 13, hy - 20);
      ctx.lineTo(hx - 2, hy - 12);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hx - 1, hy - 10);
      ctx.lineTo(hx + 4, hy - 22);
      ctx.lineTo(hx + 11, hy - 9);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f472b6";
      ctx.beginPath();
      ctx.moveTo(hx + 1.5, hy - 11);
      ctx.lineTo(hx + 4.5, hy - 18);
      ctx.lineTo(hx + 8.5, hy - 10.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(hx, hy, 14.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.arc(hx + 6.5, hy - 1.5, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f472b6";
      ctx.beginPath();
      ctx.arc(hx + 12.2, hy + 2.2, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const tick = (now: number) => {
      const elapsed = now - started;
      const phase = (elapsed % 680) / 680;
      const tailT = (elapsed % 918) / 918;
      const eased = tailT < 0.5 ? 4 * tailT * tailT * tailT : 1 - Math.pow(-2 * tailT + 2, 3) / 2;
      const tail = -1 + 2 * eased;
      draw(phase, tail);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="正在加载"
      className={props.className ?? "h-20 w-20"}
      style={{ width: undefined, height: undefined }}
    />
  );
}
