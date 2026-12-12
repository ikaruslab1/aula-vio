'use client';

import { Award } from 'lucide-react';
import type { QuestionBreakdownStat } from '@/types/database';

interface GroupCorrectAnswerPreviewProps {
  stat: QuestionBreakdownStat;
  isProjector?: boolean;
}

export function GroupCorrectAnswerPreview({
  stat,
  isProjector = false,
}: GroupCorrectAnswerPreviewProps) {
  if (stat.question_type === 'hotspot' && stat.hotspot_preview) {
    const { image_url, zone } = stat.hotspot_preview;
    return (
      <div className="mt-2 space-y-1.5">
        <p className="flex items-center gap-1.5 text-xs text-emerald-300">
          <Award className="h-3.5 w-3.5 shrink-0" />
          Zona objetivo correcta:
        </p>
        <div className="inline-block overflow-hidden rounded-lg border border-white/10 bg-[#080A10] p-1">
          <div className="relative inline-block overflow-hidden rounded">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image_url}
              alt="Zona objetivo Hotspot"
              className={`block w-auto max-w-full object-contain ${
                isProjector ? 'max-h-40' : 'max-h-28'
              }`}
            />
            {zone.shape === 'rect' ? (
              <div
                style={{
                  left: `${zone.x * 100}%`,
                  top: `${zone.y * 100}%`,
                  width: `${zone.width * 100}%`,
                  height: `${zone.height * 100}%`,
                }}
                className="pointer-events-none absolute rounded-sm border-2 border-emerald-400 bg-emerald-400/30"
              />
            ) : (
              <div
                style={{
                  left: `${(zone.cx - zone.rx) * 100}%`,
                  top: `${(zone.cy - zone.ry) * 100}%`,
                  width: `${zone.rx * 200}%`,
                  height: `${zone.ry * 200}%`,
                }}
                className="pointer-events-none absolute rounded-full border-2 border-emerald-400 bg-emerald-400/30"
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <p className="mt-1 flex items-start gap-1.5 text-xs text-emerald-300">
      <Award className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        Respuesta correcta:{' '}
        <span className="font-semibold">
          {stat.correct_summary || stat.correct_option_label}
        </span>
      </span>
    </p>
  );
}
