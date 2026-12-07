import React, { useId, useState } from 'react';
import {
  LearnerAvatar3DConfig,
  normalizeAvatar3DConfig,
} from '../shared/avatar3dCatalog';

interface Avatar3DRendererProps {
  config?: Partial<LearnerAvatar3DConfig> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'stage';
  interactive?: boolean;
  className?: string;
  label?: string;
}

const SIZE_CLASSES: Record<NonNullable<Avatar3DRendererProps['size']>, string> = {
  xs: 'w-8 h-8 rounded-xl',
  sm: 'w-11 h-11 rounded-2xl',
  md: 'w-16 h-16 rounded-2xl',
  lg: 'w-24 h-24 rounded-3xl',
  stage: 'w-60 h-64 sm:w-64 sm:h-72 rounded-3xl',
};

const BG_THEMES: Record<string, { top: string; mid: string; bot: string; ring: string }> = {
  aura_none: { top: '#e0f2fe', mid: '#f0f9ff', bot: '#cbd5e1', ring: 'border-sky-200' },
  aura_matrix_ring: { top: '#0f172a', mid: '#0e7490', bot: '#083344', ring: 'border-cyan-400' },
  aura_solar_flare: { top: '#451a03', mid: '#b45309', bot: '#78350f', ring: 'border-amber-400' },
  aura_quantum_galaxy: { top: '#1e1b4b', mid: '#6d28d9', bot: '#831843', ring: 'border-fuchsia-400' },
};

export const Avatar3DRenderer: React.FC<Avatar3DRendererProps> = ({
  config,
  size = 'md',
  interactive = false,
  className = '',
  label,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const cfg = normalizeAvatar3DConfig(config);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 30 });
  const isStage = size === 'stage';
  const theme = BG_THEMES[cfg.auraId] ?? BG_THEMES.aura_none;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    const ry = (px - 0.5) * 34;
    const rx = (0.5 - py) * 24;
    setTilt({
      rx,
      ry,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
    });
  };

  const handlePointerLeave = () => {
    if (!interactive) return;
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 30 });
  };

  const isDarkStage = cfg.auraId !== 'aura_none';

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label={label || 'Nhân vật 3D Công dân Số'}
      className={`relative select-none overflow-hidden border shadow-sm ${theme.ring} ${SIZE_CLASSES[size]} ${
        interactive ? 'cursor-grab active:cursor-grabbing' : ''
      } ${className}`}
      style={{
        perspective: isStage ? '900px' : '500px',
        background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, ${theme.mid}, ${theme.top} 55%, ${theme.bot} 100%)`,
      }}
    >
      {/* Dynamic 3D Specular Sheen */}
      {interactive && (
        <div
          className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.34), transparent 58%)`,
          }}
        />
      )}

      {/* 3D Rotating Character Stage */}
      <div
        className="w-full h-full flex items-center justify-center transition-transform duration-150 ease-out"
        style={{
          transformStyle: 'preserve-3d',
          transform: interactive
            ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.02)`
            : undefined,
        }}
      >
        <svg
          viewBox="0 0 220 240"
          className="w-full h-full drop-shadow-[0_10px_14px_rgba(15,23,42,0.28)]"
          role="img"
          aria-hidden="true"
        >
          <defs>
            {/* Base 3D Gradients */}
            <radialGradient id={`${uid}-bot-head`} cx="35%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="52%" stopColor="#bae6fd" />
              <stop offset="100%" stopColor="#0284c7" />
            </radialGradient>
            <radialGradient id={`${uid}-bear-head`} cx="35%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="55%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#78350f" />
            </radialGradient>
            <radialGradient id={`${uid}-fox-head`} cx="35%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#fed7aa" />
              <stop offset="50%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#9a3412" />
            </radialGradient>
            <radialGradient id={`${uid}-dragon-head`} cx="35%" cy="25%" r="72%">
              <stop offset="0%" stopColor="#fda4af" />
              <stop offset="48%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#6b0f2b" />
            </radialGradient>

            {/* Metallic Gold & Diamond Gradients */}
            <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="45%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#92400e" />
            </linearGradient>
            <linearGradient id={`${uid}-diamond`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="45%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#4f46e5" />
            </linearGradient>
            <linearGradient id={`${uid}-visor`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="50%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#020617" />
            </linearGradient>
            <linearGradient id={`${uid}-holo`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.88" />
              <stop offset="50%" stopColor="#818cf8" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#f472b6" stopOpacity="0.88" />
            </linearGradient>
            <radialGradient id={`${uid}-pedestal`} cx="50%" cy="40%" r="55%">
              <stop offset="0%" stopColor={isDarkStage ? '#38bdf8' : '#0284c7'} stopOpacity="0.65" />
              <stop offset="100%" stopColor={isDarkStage ? '#0f172a' : '#94a3b8'} stopOpacity="0.1" />
            </radialGradient>
            <radialGradient id={`${uid}-galaxy`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fde047" stopOpacity="0.55" />
              <stop offset="45%" stopColor="#c084fc" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#ec4899" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* ---------- LAYER 1: 3D AURA (BEHIND CHARACTER) ---------- */}
          {cfg.auraId === 'aura_matrix_ring' && (
            <g opacity="0.95">
              <ellipse
                cx="110"
                cy="128"
                rx="86"
                ry="34"
                fill="none"
                stroke="#22d3ee"
                strokeWidth="3.5"
                strokeDasharray="10 6"
                transform="rotate(-14 110 128)"
              />
              <ellipse
                cx="110"
                cy="128"
                rx="78"
                ry="28"
                fill="none"
                stroke="#67e8f9"
                strokeWidth="1.5"
                transform="rotate(16 110 128)"
              />
              <circle cx="30" cy="112" r="5" fill="#67e8f9" />
              <circle cx="190" cy="138" r="4.5" fill="#22d3ee" />
              <circle cx="176" cy="84" r="3.5" fill="#a5f3fc" />
            </g>
          )}

          {cfg.auraId === 'aura_solar_flare' && (
            <g>
              <circle cx="110" cy="112" r="82" fill="#fbbf24" opacity="0.18" />
              <circle
                cx="110"
                cy="112"
                r="70"
                fill="none"
                stroke={`url(#${uid}-gold)`}
                strokeWidth="4"
                strokeDasharray="14 6"
              />
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                <polygon
                  key={deg}
                  points="110,22 104,40 116,40"
                  fill="#fde047"
                  opacity="0.72"
                  transform={`rotate(${deg} 110 112)`}
                />
              ))}
            </g>
          )}

          {cfg.auraId === 'aura_quantum_galaxy' && (
            <g>
              <circle cx="110" cy="115" r="90" fill={`url(#${uid}-galaxy)`} />
              <ellipse
                cx="110"
                cy="118"
                rx="88"
                ry="32"
                fill="none"
                stroke={`url(#${uid}-holo)`}
                strokeWidth="4.5"
                transform="rotate(-22 110 118)"
              />
              <ellipse
                cx="110"
                cy="118"
                rx="84"
                ry="28"
                fill="none"
                stroke="#fde047"
                strokeWidth="2"
                strokeDasharray="6 8"
                transform="rotate(24 110 118)"
              />
              <circle cx="36" cy="70" r="4" fill="#fef08a" />
              <circle cx="186" cy="78" r="4.5" fill="#f472b6" />
              <circle cx="44" cy="166" r="3.5" fill="#38bdf8" />
              <circle cx="178" cy="164" r="4" fill="#a78bfa" />
            </g>
          )}

          {/* ---------- LAYER 2: 3D PEDESTAL / FLOOR SHADOW ---------- */}
          <ellipse cx="110" cy="214" rx="68" ry="16" fill={`url(#${uid}-pedestal)`} />
          <ellipse
            cx="110"
            cy="214"
            rx="54"
            ry="10"
            fill="none"
            stroke={isDarkStage ? '#38bdf8' : '#0284c7'}
            strokeOpacity="0.45"
            strokeWidth="2"
          />

          {/* ---------- LAYER 3: BACK ACCESSORIES (CAPE / DRAGON WINGS / FOX TAIL) ---------- */}
          {cfg.outfitId === 'outfit_royal_cape' && (
            <path
              d="M64 134 C42 162 36 196 44 212 C76 222 144 222 176 212 C184 196 178 162 156 134 Z"
              fill="#991b1b"
              stroke={`url(#${uid}-gold)`}
              strokeWidth="4"
            />
          )}

          {cfg.outfitId === 'outfit_ambassador_armor' && (
            <g>
              <path
                d="M68 142 L24 106 L34 148 L58 166 Z"
                fill={`url(#${uid}-diamond)`}
                stroke="#e0f2fe"
                strokeWidth="2"
              />
              <path
                d="M152 142 L196 106 L186 148 L162 166 Z"
                fill={`url(#${uid}-diamond)`}
                stroke="#e0f2fe"
                strokeWidth="2"
              />
            </g>
          )}

          {cfg.baseId === 'cyber_fox' && (
            <path
              d="M148 182 C184 180 198 152 184 132 C172 142 162 156 146 168 Z"
              fill="#f97316"
              stroke="#fed7aa"
              strokeWidth="2.5"
            />
          )}

          {cfg.baseId === 'mecha_dragon' && (
            <g>
              <path
                d="M72 146 L26 116 L40 162 L66 172 Z"
                fill="#be123c"
                stroke={`url(#${uid}-gold)`}
                strokeWidth="2.5"
              />
              <path
                d="M148 146 L194 116 L180 162 L154 172 Z"
                fill="#be123c"
                stroke={`url(#${uid}-gold)`}
                strokeWidth="2.5"
              />
            </g>
          )}

          {/* ---------- LAYER 4: 3D TORSO & OUTFIT ---------- */}
          <g>
            {/* Arms */}
            <rect
              x="54"
              y="142"
              width="22"
              height="48"
              rx="11"
              fill={
                cfg.outfitId === 'outfit_explorer'
                  ? '#059669'
                  : cfg.outfitId === 'outfit_cyber_jacket'
                    ? '#0e7490'
                    : cfg.outfitId === 'outfit_space_suit'
                      ? '#e2e8f0'
                      : cfg.outfitId === 'outfit_royal_cape'
                        ? '#b45309'
                        : cfg.outfitId === 'outfit_ambassador_armor'
                          ? '#9f1239'
                          : '#2563eb'
              }
              transform="rotate(14 65 166)"
            />
            <rect
              x="144"
              y="142"
              width="22"
              height="48"
              rx="11"
              fill={
                cfg.outfitId === 'outfit_explorer'
                  ? '#059669'
                  : cfg.outfitId === 'outfit_cyber_jacket'
                    ? '#0e7490'
                    : cfg.outfitId === 'outfit_space_suit'
                      ? '#e2e8f0'
                      : cfg.outfitId === 'outfit_royal_cape'
                        ? '#b45309'
                        : cfg.outfitId === 'outfit_ambassador_armor'
                          ? '#9f1239'
                          : '#2563eb'
              }
              transform="rotate(-14 155 166)"
            />

            {/* Main 3D Torso */}
            <rect
              x="70"
              y="134"
              width="80"
              height="70"
              rx="24"
              fill={
                cfg.outfitId === 'outfit_explorer'
                  ? '#10b981'
                  : cfg.outfitId === 'outfit_cyber_jacket'
                    ? '#0f172a'
                    : cfg.outfitId === 'outfit_space_suit'
                      ? '#f8fafc'
                      : cfg.outfitId === 'outfit_royal_cape'
                        ? '#7c2d12'
                        : cfg.outfitId === 'outfit_ambassador_armor'
                          ? '#be123c'
                          : '#1d4ed8'
              }
              stroke={
                cfg.outfitId === 'outfit_cyber_jacket'
                  ? '#22d3ee'
                  : cfg.outfitId === 'outfit_royal_cape'
                    ? '#fbbf24'
                    : cfg.outfitId === 'outfit_ambassador_armor'
                      ? '#7dd3fc'
                      : '#ffffff'
              }
              strokeWidth="2.5"
            />

            {/* Outfit Details */}
            {cfg.outfitId === 'outfit_student' && (
              <g>
                <polygon points="94,134 110,158 126,134" fill="#ffffff" />
                <polygon points="106,144 114,144 112,174 110,180 108,174" fill="#f43f5e" />
                <circle cx="132" cy="158" r="6" fill="#fde047" />
              </g>
            )}

            {cfg.outfitId === 'outfit_explorer' && (
              <g>
                <line x1="84" y1="136" x2="138" y2="196" stroke="#fde68a" strokeWidth="7" strokeLinecap="round" />
                <circle cx="110" cy="166" r="10" fill={`url(#${uid}-gold)`} stroke="#fff" strokeWidth="1.5" />
                <circle cx="110" cy="166" r="4" fill="#065f46" />
              </g>
            )}

            {cfg.outfitId === 'outfit_cyber_jacket' && (
              <g>
                <path d="M84 146 L110 166 L136 146" fill="none" stroke="#22d3ee" strokeWidth="3.5" />
                <rect x="98" y="166" width="24" height="16" rx="5" fill="#0891b2" stroke="#67e8f9" strokeWidth="2" />
                <circle cx="110" cy="174" r="4" fill="#ecfeff" />
              </g>
            )}

            {cfg.outfitId === 'outfit_space_suit' && (
              <g>
                <rect x="76" y="140" width="68" height="10" rx="5" fill="#7c3aed" />
                <circle cx="110" cy="172" r="13" fill="#4f46e5" stroke="#c4b5fd" strokeWidth="3" />
                <circle cx="110" cy="172" r="6" fill="#38bdf8" />
                <rect x="86" y="190" width="48" height="8" rx="4" fill="#7c3aed" />
              </g>
            )}

            {cfg.outfitId === 'outfit_royal_cape' && (
              <g>
                <line x1="80" y1="138" x2="140" y2="198" stroke={`url(#${uid}-gold)`} strokeWidth="9" />
                <polygon
                  points="110,152 115,163 127,164 118,172 121,184 110,178 99,184 102,172 93,164 105,163"
                  fill="#fef08a"
                />
              </g>
            )}

            {cfg.outfitId === 'outfit_ambassador_armor' && (
              <g>
                <polygon
                  points="110,146 128,166 110,190 92,166"
                  fill={`url(#${uid}-diamond)`}
                  stroke="#ffffff"
                  strokeWidth="2.5"
                />
                <path d="M76 142 L94 156 M144 142 L126 156" stroke="#fde047" strokeWidth="3.5" strokeLinecap="round" />
              </g>
            )}

            {/* Torso 3D Highlight */}
            <ellipse cx="92" cy="154" rx="10" ry="22" fill="#ffffff" opacity="0.16" />
          </g>

          {/* ---------- LAYER 5: 3D HEAD BY CHARACTER BASE ---------- */}
          {cfg.baseId === 'edubot_classic' && (
            <g>
              {/* Antenna */}
              <line x1="110" y1="36" x2="110" y2="54" stroke="#0284c7" strokeWidth="5" strokeLinecap="round" />
              <circle cx="110" cy="32" r="8" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="2.5" />
              {/* Side Ears */}
              <rect x="50" y="76" width="14" height="32" rx="7" fill="#0284c7" />
              <rect x="156" y="76" width="14" height="32" rx="7" fill="#0284c7" />
              {/* Main 3D Head Sphere */}
              <rect
                x="58"
                y="50"
                width="104"
                height="86"
                rx="34"
                fill={`url(#${uid}-bot-head)`}
                stroke="#ffffff"
                strokeWidth="3"
              />
              {/* Glossy Face Visor */}
              <rect x="72" y="68" width="76" height="48" rx="18" fill={`url(#${uid}-visor)`} />
              {/* Glowing Expressive LED Eyes */}
              <circle cx="94" cy="91" r="8" fill="#38bdf8" />
              <circle cx="91" cy="88" r="2.8" fill="#ffffff" />
              <circle cx="126" cy="91" r="8" fill="#38bdf8" />
              <circle cx="123" cy="88" r="2.8" fill="#ffffff" />
              {/* Cute Smile */}
              <path
                d="M100 104 Q110 112 120 104"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              {/* Specular Top Gloss */}
              <ellipse cx="92" cy="61" rx="22" ry="6" fill="#ffffff" opacity="0.55" />
            </g>
          )}

          {cfg.baseId === 'astro_cub' && (
            <g>
              {/* Round 3D Bear Ears */}
              <circle cx="70" cy="56" r="18" fill={`url(#${uid}-bear-head)`} stroke="#fef3c7" strokeWidth="2" />
              <circle cx="70" cy="56" r="9" fill="#fde68a" />
              <circle cx="150" cy="56" r="18" fill={`url(#${uid}-bear-head)`} stroke="#fef3c7" strokeWidth="2" />
              <circle cx="150" cy="56" r="9" fill="#fde68a" />
              {/* Bear Head */}
              <circle
                cx="110"
                cy="94"
                r="46"
                fill={`url(#${uid}-bear-head)`}
                stroke="#fef3c7"
                strokeWidth="2.5"
              />
              {/* Snout */}
              <ellipse cx="110" cy="108" rx="20" ry="15" fill="#fef3c7" />
              <ellipse cx="110" cy="102" rx="7" ry="5" fill="#451a03" />
              <path d="M102 112 Q110 118 118 112" fill="none" stroke="#78350f" strokeWidth="2.8" strokeLinecap="round" />
              {/* Starry Eyes */}
              <circle cx="92" cy="88" r="7" fill="#1e293b" />
              <circle cx="89.5" cy="85.5" r="2.6" fill="#ffffff" />
              <circle cx="128" cy="88" r="7" fill="#1e293b" />
              <circle cx="125.5" cy="85.5" r="2.6" fill="#ffffff" />
              {/* Rosy Cheeks */}
              <ellipse cx="78" cy="102" rx="7" ry="4" fill="#fb7185" opacity="0.55" />
              <ellipse cx="142" cy="102" rx="7" ry="4" fill="#fb7185" opacity="0.55" />
              <ellipse cx="94" cy="62" rx="18" ry="6" fill="#ffffff" opacity="0.35" />
            </g>
          )}

          {cfg.baseId === 'cyber_fox' && (
            <g>
              {/* Pointed 3D Fox Ears */}
              <polygon points="64,74 56,30 96,56" fill={`url(#${uid}-fox-head)`} stroke="#fed7aa" strokeWidth="2" />
              <polygon points="68,66 64,42 88,58" fill="#fef3c7" />
              <polygon points="156,74 164,30 124,56" fill={`url(#${uid}-fox-head)`} stroke="#fed7aa" strokeWidth="2" />
              <polygon points="152,66 156,42 132,58" fill="#fef3c7" />
              {/* Fox Head */}
              <path
                d="M62 88 C62 56 84 48 110 48 C136 48 158 56 158 88 C158 118 134 136 110 138 C86 136 62 118 62 88 Z"
                fill={`url(#${uid}-fox-head)`}
                stroke="#ffedd5"
                strokeWidth="2.5"
              />
              {/* White Cheek Fur */}
              <path d="M66 100 Q88 94 110 120 Q132 94 154 100 C150 122 130 136 110 138 C90 136 70 122 66 100 Z" fill="#fff7ed" />
              {/* Cyber Eyes */}
              <ellipse cx="91" cy="88" rx="8" ry="7" fill="#0f172a" />
              <circle cx="91" cy="87" r="4" fill="#22d3ee" />
              <circle cx="89" cy="85" r="1.8" fill="#ffffff" />
              <ellipse cx="129" cy="88" rx="8" ry="7" fill="#0f172a" />
              <circle cx="129" cy="87" r="4" fill="#22d3ee" />
              <circle cx="127" cy="85" r="1.8" fill="#ffffff" />
              {/* Nose & Smile */}
              <polygon points="104,104 116,104 110,111" fill="#1e293b" />
              <path d="M102 117 Q110 123 118 117" fill="none" stroke="#9a3412" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          )}

          {cfg.baseId === 'mecha_dragon' && (
            <g>
              {/* Sculpted Golden Horns */}
              <path d="M74 62 L52 24 L88 50 Z" fill={`url(#${uid}-gold)`} stroke="#fef9c3" strokeWidth="1.5" />
              <path d="M146 62 L168 24 L132 50 Z" fill={`url(#${uid}-gold)`} stroke="#fef9c3" strokeWidth="1.5" />
              {/* Armored Dragon Head */}
              <path
                d="M60 88 C60 56 82 46 110 46 C138 46 160 56 160 88 C160 116 138 136 110 138 C82 136 60 116 60 88 Z"
                fill={`url(#${uid}-dragon-head)`}
                stroke={`url(#${uid}-gold)`}
                strokeWidth="3"
              />
              {/* Forehead Crystal */}
              <polygon points="110,54 118,68 110,78 102,68" fill={`url(#${uid}-diamond)`} stroke="#ffffff" strokeWidth="1.5" />
              {/* Radiant Dragon Eyes */}
              <polygon points="78,86 102,82 98,96 82,95" fill="#0f172a" />
              <circle cx="91" cy="89" r="4.5" fill="#fde047" />
              <polygon points="142,86 118,82 122,96 138,95" fill="#0f172a" />
              <circle cx="129" cy="89" r="4.5" fill="#fde047" />
              {/* Lower Jaw Plate */}
              <path d="M84 114 Q110 126 136 114" fill="none" stroke="#fde047" strokeWidth="3.5" strokeLinecap="round" />
              <ellipse cx="94" cy="60" rx="16" ry="5" fill="#ffffff" opacity="0.3" />
            </g>
          )}

          {/* ---------- LAYER 6: 3D HEADGEAR ---------- */}
          {cfg.headgearId === 'head_headphones' && (
            <g>
              <path
                d="M52 92 C52 40 168 40 168 92"
                fill="none"
                stroke="#0284c7"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <path
                d="M56 88 C56 45 164 45 164 88"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <rect x="42" y="74" width="18" height="38" rx="9" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
              <rect x="160" y="74" width="18" height="38" rx="9" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
            </g>
          )}

          {cfg.headgearId === 'head_vr_visor' && (
            <g>
              <rect
                x="62"
                y="74"
                width="96"
                height="30"
                rx="13"
                fill={`url(#${uid}-holo)`}
                stroke="#ffffff"
                strokeWidth="2.5"
              />
              <line x1="74" y1="84" x2="108" y2="84" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
              <circle cx="144" cy="89" r="4" fill="#fef08a" />
            </g>
          )}

          {cfg.headgearId === 'head_leader_crown' && (
            <g>
              <path
                d="M72 56 L78 24 L98 42 L110 18 L122 42 L142 24 L148 56 Z"
                fill={`url(#${uid}-gold)`}
                stroke="#fef9c3"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <circle cx="110" cy="40" r="5" fill="#e11d48" stroke="#fff" strokeWidth="1.2" />
              <circle cx="88" cy="46" r="3.5" fill="#38bdf8" />
              <circle cx="132" cy="46" r="3.5" fill="#38bdf8" />
            </g>
          )}

          {cfg.headgearId === 'head_celestial_halo' && (
            <g>
              <ellipse
                cx="110"
                cy="26"
                rx="46"
                ry="11"
                fill="none"
                stroke={`url(#${uid}-gold)`}
                strokeWidth="6"
              />
              <ellipse
                cx="110"
                cy="26"
                rx="46"
                ry="11"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2"
                strokeDasharray="10 6"
              />
              <polygon points="110,8 113,16 121,18 113,20 110,28 107,20 99,18 107,16" fill="#fef08a" />
            </g>
          )}

          {/* ---------- LAYER 7: FLOATING 3D AI COMPANION ---------- */}
          {cfg.companionId === 'pet_mini_drone' && (
            <g transform="translate(154, 128)">
              <ellipse cx="24" cy="10" rx="16" ry="4" fill="#38bdf8" opacity="0.55" />
              <circle cx="24" cy="24" r="15" fill={`url(#${uid}-bot-head)`} stroke="#ffffff" strokeWidth="2" />
              <rect x="14" y="18" width="20" height="11" rx="5" fill="#0f172a" />
              <circle cx="20" cy="23.5" r="2.6" fill="#22d3ee" />
              <circle cx="28" cy="23.5" r="2.6" fill="#22d3ee" />
            </g>
          )}

          {cfg.companionId === 'pet_phoenix_spark' && (
            <g transform="translate(148, 108)">
              <path
                d="M28 24 C16 10 8 18 12 30 C16 26 22 28 28 32 Z"
                fill="#f97316"
                stroke="#fef08a"
                strokeWidth="1.5"
              />
              <path
                d="M36 24 C48 10 56 18 52 30 C48 26 42 28 36 32 Z"
                fill="#f97316"
                stroke="#fef08a"
                strokeWidth="1.5"
              />
              <circle cx="32" cy="24" r="11" fill={`url(#${uid}-gold)`} stroke="#ffffff" strokeWidth="1.5" />
              <circle cx="29" cy="22" r="2" fill="#0f172a" />
              <circle cx="35" cy="22" r="2" fill="#0f172a" />
              <polygon points="30,25 34,25 32,29" fill="#e11d48" />
              <path d="M32 35 L26 48 L32 43 L38 48 Z" fill="#fbbf24" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
