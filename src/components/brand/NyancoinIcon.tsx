'use client';

import type { SVGProps } from 'react';

export type NyancoinAnimation = 'none' | 'spin' | 'pop' | 'idle';

export interface NyancoinIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** Habilita animación de giro/orejas al hacer hover (como ShiroLogo). */
  interactive?: boolean;
  /** Animación explícita para celebrar abonos o destacar la moneda. */
  animate?: NyancoinAnimation;
  /** Título accesible para lectores de pantalla. */
  title?: string;
}

/**
 * Ícono vectorial animable de la moneda Nyancoin, inspirado en Shiro-03.
 * Conserva la convención de ShiroLogo (viewBox 128×128, trazo #0A0A0A, relleno blanco
 * y capas semánticas `data-part` animables por CSS).
 */
export function NyancoinIcon({
  interactive = true,
  animate = 'none',
  title = 'Nyancoin',
  className = 'h-7 w-7',
  ...props
}: NyancoinIconProps) {
  const isDecorative =
    props['aria-hidden'] === true || props['aria-hidden'] === 'true';

  const animClass =
    animate === 'pop'
      ? 'nyancoin-pop'
      : animate === 'spin'
        ? 'nyancoin-spin'
        : animate === 'idle'
          ? 'nyancoin-idle'
          : '';

  return (
    <svg
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={isDecorative ? undefined : 'img'}
      aria-label={isDecorative ? undefined : title}
      className={`overflow-visible ${interactive ? 'nyancoin-interactive' : ''} ${animClass} ${className}`.trim()}
      {...props}
    >
      {!isDecorative && <title>{title}</title>}

      {/* Canto 3D inferior de la moneda */}
      <g data-part="edge">
        <circle
          cx="66.5"
          cy="73.5"
          r="46"
          fill="#E5E5E5"
          stroke="#0A0A0A"
          strokeWidth="3.5"
        />
      </g>

      {/* Oreja izquierda (pirámide de dos caras estilo Shiro-03) */}
      <g data-part="ear-left">
        <path
          d="M 30.5 13.5 L 25.5 42.5 L 48.0 34.0 Z"
          fill="#FFFFFF"
          stroke="#0A0A0A"
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <path
          d="M 30.5 13.5 L 48.0 34.0 L 55.5 24.5 Z"
          fill="#F5F5F5"
          stroke="#0A0A0A"
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
      </g>

      {/* Oreja derecha (pirámide de dos caras estilo Shiro-03) */}
      <g data-part="ear-right">
        <path
          d="M 97.5 13.5 L 80.0 34.0 L 102.5 42.5 Z"
          fill="#FFFFFF"
          stroke="#0A0A0A"
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <path
          d="M 97.5 13.5 L 72.5 24.5 L 80.0 34.0 Z"
          fill="#F5F5F5"
          stroke="#0A0A0A"
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
      </g>

      {/* Cuerpo principal y anillo acuñado */}
      <g data-part="rim">
        <circle
          cx="64"
          cy="68"
          r="46"
          fill="#FFFFFF"
          stroke="#0A0A0A"
          strokeWidth="3.6"
        />
        <circle
          cx="64"
          cy="68"
          r="38.5"
          fill="#FFFFFF"
          stroke="#0A0A0A"
          strokeWidth="2.1"
          strokeDasharray="6 4"
          strokeOpacity="0.45"
        />
      </g>

      {/* Destello diagonal */}
      <g data-part="shine" opacity="0.22">
        <path
          d="M 42 38 L 54 34 L 34 86 L 26 78 Z"
          fill="#0A0A0A"
        />
      </g>

      {/* Placa facial de Shiro */}
      <g data-part="face-plate">
        <g data-part="face">
          {/* Ojo izquierdo feliz */}
          <path
            data-part="eye-left"
            d="M 43.5 64.5 Q 49.5 56.5 55.5 64.5"
            stroke="#0A0A0A"
            strokeWidth="3.3"
            strokeLinecap="round"
          />

          {/* Ojo derecho feliz */}
          <path
            data-part="eye-right"
            d="M 72.5 64.5 Q 78.5 56.5 84.5 64.5"
            stroke="#0A0A0A"
            strokeWidth="3.3"
            strokeLinecap="round"
          />

          {/* Nariz y boca (:3) */}
          <g data-part="nose-mouth">
            <path
              d="M 60.5 70.5 L 67.5 70.5 L 64.0 74.8 Z"
              fill="#0A0A0A"
              stroke="#0A0A0A"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M 64.0 74.5
                 C 63.2 79.8 57.5 81.5 54.5 77.2
                 M 64.0 74.5
                 C 64.8 79.8 70.5 81.5 73.5 77.2"
              stroke="#0A0A0A"
              strokeWidth="3.0"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>

          {/* Bigotes izquierdos */}
          <g
            data-part="whiskers-left"
            stroke="#0A0A0A"
            strokeWidth="2.6"
            strokeLinecap="round"
          >
            <path d="M 33.5 69.5 L 40.5 71.2" />
            <path d="M 32.5 75.5 L 40.0 75.5" />
            <path d="M 34.5 81.2 L 41.0 79.6" />
          </g>

          {/* Bigotes derechos */}
          <g
            data-part="whiskers-right"
            stroke="#0A0A0A"
            strokeWidth="2.6"
            strokeLinecap="round"
          >
            <path d="M 94.5 69.5 L 87.5 71.2" />
            <path d="M 95.5 75.5 L 88.0 75.5" />
            <path d="M 93.5 81.2 L 87.0 79.6" />
          </g>
        </g>
      </g>
    </svg>
  );
}
