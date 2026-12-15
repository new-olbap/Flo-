"use client";
import { useRef, useState } from "react";
import { secondaryBtn } from "@/components/ui";

// Signature au doigt (ou à la souris) ; envoyée au formulaire en image PNG dans un champ caché.
export default function SignaturePad({ name }: { name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [data, setData] = useState("");
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * e.currentTarget.width) / r.width, y: ((e.clientY - r.top) * e.currentTarget.height) / r.height };
  };
  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext("2d")!, p = pos(e);
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#111";
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p;
  };
  const end = () => { if (last.current) { last.current = null; setData(ref.current!.toDataURL("image/png")); } };
  const clear = () => { ref.current!.getContext("2d")!.clearRect(0, 0, 600, 220); setData(""); };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Signature du client</p>
      <canvas ref={ref} width={600} height={220} aria-label="Zone de signature : signer avec le doigt"
        className="block w-full max-w-xl cursor-crosshair touch-none border border-dashed border-ink/40 bg-white"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = pos(e); }}
        onPointerMove={draw} onPointerUp={end} onPointerCancel={end} />
      <input type="hidden" name={name} value={data} />
      <button type="button" onClick={clear} className={secondaryBtn}>Effacer la signature</button>
    </div>
  );
}
