'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { AlertCircle, Circle, Square } from 'lucide-react';
import type { HotspotZone } from '@/types/quiz-types';

export interface HotspotDraftState {
  image_url: string;
  zone: HotspotZone;
}

interface HotspotEditorProps {
  value: HotspotDraftState;
  onChange: (next: HotspotDraftState) => void;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

export function HotspotEditor({ value, onChange }: HotspotEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imageError, setImageError] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<number>(16 / 9);
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(
    null
  );

  const shape = value.zone.shape;

  function switchShape(nextShape: 'rect' | 'circle') {
    if (nextShape === shape) return;
    if (nextShape === 'rect') {
      onChange({
        ...value,
        zone: { shape: 'rect', x: 0.35, y: 0.35, width: 0.3, height: 0.3 },
      });
    } else {
      const rx = 0.12;
      const ry = clamp01(rx * aspectRatio);
      onChange({
        ...value,
        zone: { shape: 'circle', cx: 0.5, cy: 0.5, rx, ry: Math.max(0.02, ry) },
      });
    }
  }

  function getNormalizedPoint(e: PointerEvent<HTMLDivElement>): {
    x: number;
    y: number;
  } | null {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    };
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragOrigin(pt);

    if (shape === 'circle') {
      const rx = 0.08;
      const ry = Math.min(0.45, Math.max(0.02, rx * aspectRatio));
      onChange({
        ...value,
        zone: { shape: 'circle', cx: pt.x, cy: pt.y, rx, ry },
      });
    } else {
      const w = 0.05;
      const h = 0.05;
      onChange({
        ...value,
        zone: {
          shape: 'rect',
          x: Math.min(pt.x, 1 - w),
          y: Math.min(pt.y, 1 - h),
          width: w,
          height: h,
        },
      });
    }
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragOrigin) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;

    if (shape === 'rect') {
      const rawX = Math.min(dragOrigin.x, pt.x);
      const rawY = Math.min(dragOrigin.y, pt.y);
      const width = Math.min(1, Math.max(0.03, Math.abs(pt.x - dragOrigin.x)));
      const height = Math.min(1, Math.max(0.03, Math.abs(pt.y - dragOrigin.y)));
      const x = Math.min(rawX, 1 - width);
      const y = Math.min(rawY, 1 - height);
      onChange({
        ...value,
        zone: {
          shape: 'rect',
          x,
          y,
          width,
          height,
        },
      });
    } else {
      // Distancia visual en fracción del ancho de la imagen para dibujar círculo exacto
      const dx = pt.x - dragOrigin.x;
      const dyInWidthUnits = (pt.y - dragOrigin.y) / (aspectRatio || 1);
      const rx = Math.min(
        0.5,
        Math.max(0.02, Math.hypot(dx, dyInWidthUnits))
      );
      const ry = Math.min(0.5, Math.max(0.02, rx * (aspectRatio || 1)));
      onChange({
        ...value,
        zone: {
          shape: 'circle',
          cx: dragOrigin.x,
          cy: dragOrigin.y,
          rx,
          ry,
        },
      });
    }
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!dragOrigin) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragOrigin(null);
  }

  const trimmedUrl = value.image_url.trim();

  return (
    <div className="space-y-3.5">
      <div>
        <label className="mb-1.5 block text-xs font-medium text-zinc-300">
          URL externa de la imagen (https:// o http://) *
        </label>
        <input
          type="url"
          placeholder="https://ejemplo.com/diagrama.png"
          value={value.image_url}
          onChange={(e) => {
            setImageError(false);
            onChange({ ...value, image_url: e.target.value });
          }}
          className="w-full rounded-xl border border-white/12 bg-[#141824] px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 outline-none focus:border-blue-500"
          required
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-white/10 bg-[#0B0D14] p-1">
          <button
            type="button"
            onClick={() => switchShape('rect')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              shape === 'rect'
                ? 'badge-accent'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Square className="h-3.5 w-3.5" />
            Rectángulo
          </button>
          <button
            type="button"
            onClick={() => switchShape('circle')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              shape === 'circle'
                ? 'badge-accent'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Circle className="h-3.5 w-3.5" />
            Círculo
          </button>
        </div>

        <span className="text-[11px] text-zinc-400">
          Haz clic y arrastra sobre la imagen para trazar la zona correcta.
        </span>
      </div>

      {trimmedUrl ? (
        imageError ? (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            No se pudo cargar la imagen desde esa URL. Verifica que el enlace sea público y apunte directo a una imagen.
          </div>
        ) : (
          <div className="flex justify-center rounded-xl border border-white/10 bg-[#080A10] p-2">
            <div
              ref={containerRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative inline-block max-w-full cursor-crosshair select-none touch-none overflow-hidden rounded-lg"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={imgRef}
                src={trimmedUrl}
                alt="Vista previa Hotspot"
                draggable={false}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setAspectRatio(img.naturalWidth / img.naturalHeight);
                  }
                  setImageError(false);
                }}
                onError={() => setImageError(true)}
                className="block max-h-[340px] w-auto max-w-full object-contain"
              />

              {/* Capa visual de la zona objetivo */}
              {value.zone.shape === 'rect' ? (
                <div
                  style={{
                    left: `${value.zone.x * 100}%`,
                    top: `${value.zone.y * 100}%`,
                    width: `${value.zone.width * 100}%`,
                    height: `${value.zone.height * 100}%`,
                  }}
                  className="pointer-events-none absolute rounded-md border-2 border-emerald-400 bg-emerald-400/25 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                />
              ) : (
                <div
                  style={{
                    left: `${(value.zone.cx - value.zone.rx) * 100}%`,
                    top: `${(value.zone.cy - value.zone.ry) * 100}%`,
                    width: `${value.zone.rx * 200}%`,
                    height: `${value.zone.ry * 200}%`,
                  }}
                  className="pointer-events-none absolute rounded-full border-2 border-emerald-400 bg-emerald-400/25 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                />
              )}
            </div>
          </div>
        )
      ) : (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#0B0D14] p-6 text-center text-xs text-zinc-500">
          Pega la URL de una imagen arriba para activar el lienzo y dibujar la zona objetivo.
        </div>
      )}
    </div>
  );
}
