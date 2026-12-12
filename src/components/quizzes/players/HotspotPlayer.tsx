'use client';

import { useRef, useState, type MouseEvent } from 'react';
import { AlertCircle, Crosshair } from 'lucide-react';
import type { HotspotAnswer, HotspotPublicConfig } from '@/types/database';

interface HotspotPlayerProps {
  config: HotspotPublicConfig;
  value: HotspotAnswer | undefined;
  onChange: (next: HotspotAnswer) => void;
  disabled?: boolean;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

export function HotspotPlayer({
  config,
  value,
  onChange,
  disabled,
}: HotspotPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [imageError, setImageError] = useState(false);

  function handleImageClick(e: MouseEvent<HTMLDivElement>) {
    if (disabled) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = clamp01((e.clientX - rect.left) / rect.width);
    const y = clamp01((e.clientY - rect.top) / rect.height);
    onChange({
      x: Math.round(x * 10000) / 10000,
      y: Math.round(y * 10000) / 10000,
    });
  }

  return (
    <div className="space-y-2.5">
      <p className="text-xs text-zinc-400">
        Toca o haz clic directamente sobre la zona correcta en la imagen (puedes reubicar tu marcador antes de enviar).
      </p>

      {imageError || !config.image_url ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          No se pudo cargar la imagen de esta pregunta.
        </div>
      ) : (
        <div className="flex justify-center rounded-xl border border-white/10 bg-[#080A10] p-2">
          <div
            ref={containerRef}
            onClick={handleImageClick}
            className={`relative inline-block max-w-full select-none overflow-hidden rounded-lg ${
              disabled ? 'pointer-events-none opacity-75' : 'cursor-crosshair'
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={config.image_url}
              alt="Imagen de pregunta Hotspot"
              draggable={false}
              onError={() => setImageError(true)}
              className="block max-h-[420px] w-auto max-w-full object-contain"
            />

            {value && (
              <div
                style={{
                  left: `${value.x * 100}%`,
                  top: `${value.y * 100}%`,
                }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-500/90 text-white shadow-[0_0_0_4px_rgba(59,130,246,0.35)]">
                  <Crosshair className="h-4 w-4" />
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
