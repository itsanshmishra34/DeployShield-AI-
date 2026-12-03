import type { Product } from '../types';

interface ProductArtworkProps {
  illustrationKey: Product['illustrationKey'];
  name: string;
}

export function ProductArtwork({ illustrationKey, name }: ProductArtworkProps) {
  return (
    <div
      className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#354D36]/12 bg-[#E5E8CE]/60 flex items-center justify-center p-6"
      role="img"
      aria-label={name}
    >
      {illustrationKey === 'kettle' && (
        <svg viewBox="0 0 240 180" className="h-full w-full max-w-[200px]" fill="none">
          {/* Base plate */}
          <rect x="52" y="138" width="124" height="14" rx="4" fill="#354D36" />
          <rect x="148" y="133" width="18" height="6" rx="2" fill="#789575" />
          {/* Gooseneck spout */}
          <path
            d="M78 124 C50 124, 46 84, 34 54 C31 46, 26 44, 22 44"
            stroke="#354D36"
            strokeWidth="7"
            strokeLinecap="round"
          />
          {/* Body */}
          <path
            d="M84 52 L144 52 L156 134 C156 136 154 138 152 138 L76 138 C74 138 72 136 72 134 L84 52 Z"
            fill="#789575"
            stroke="#354D36"
            strokeWidth="2.5"
          />
          {/* Subtle highlight */}
          <path d="M92 60 L84 128" stroke="#F5F6EC" strokeOpacity="0.45" strokeWidth="4" strokeLinecap="round" />
          {/* Lid & walnut knob */}
          <rect x="82" y="47" width="64" height="7" rx="3" fill="#354D36" />
          <rect x="104" y="34" width="20" height="10" rx="4" fill="#5D4735" />
          <rect x="111" y="42" width="6" height="6" fill="#354D36" />
          {/* Walnut handle */}
          <path
            d="M148 64 L180 64 C187 64 190 70 187 77 L172 124 C170 129 164 130 160 127"
            stroke="#5D4735"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {illustrationKey === 'lamp' && (
        <svg viewBox="0 0 240 180" className="h-full w-full max-w-[200px]" fill="none">
          {/* Warm light cone */}
          <path d="M132 54 L194 54 L218 148 L108 148 Z" fill="#F5F6EC" fillOpacity="0.7" />
          {/* Base */}
          <rect x="46" y="138" width="84" height="14" rx="3" fill="#354D36" />
          {/* Lower arm */}
          <path d="M84 138 L58 76" stroke="#354D36" strokeWidth="10" strokeLinecap="round" />
          {/* Upper arm */}
          <path d="M58 76 L154 44" stroke="#789575" strokeWidth="9" strokeLinecap="round" />
          {/* Lamp head */}
          <rect x="134" y="40" width="62" height="12" rx="3" fill="#354D36" />
          <rect x="142" y="51" width="46" height="3" rx="1.5" fill="#E5E8CE" />
          {/* Brass pivot joints */}
          <circle cx="84" cy="134" r="8" fill="#B5985A" stroke="#354D36" strokeWidth="2" />
          <circle cx="58" cy="76" r="8" fill="#B5985A" stroke="#354D36" strokeWidth="2" />
          <circle cx="144" cy="46" r="6" fill="#B5985A" stroke="#354D36" strokeWidth="2" />
        </svg>
      )}

      {illustrationKey === 'keyboard' && (
        <svg viewBox="0 0 240 180" className="h-full w-full max-w-[210px]" fill="none">
          {/* Desk mat */}
          <rect x="18" y="48" width="204" height="92" rx="8" fill="#354D36" fillOpacity="0.14" />
          {/* Aluminum chassis */}
          <rect x="28" y="56" width="184" height="76" rx="7" fill="#354D36" />
          {/* Inner key well */}
          <rect x="35" y="63" width="170" height="62" rx="4" fill="#151A16" />
          {/* Row 1 */}
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <rect
              key={`r1-${i}`}
              x={39 + i * 16}
              y={67}
              width="13"
              height="11"
              rx="2"
              fill={i === 0 || i === 9 ? '#789575' : '#F5F6EC'}
            />
          ))}
          {/* Row 2 */}
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <rect
              key={`r2-${i}`}
              x={39 + i * 16}
              y={81}
              width={i === 8 ? 29 : 13}
              height="11"
              rx="2"
              fill={i === 8 ? '#789575' : '#F5F6EC'}
            />
          ))}
          {/* Row 3 */}
          <rect x="39" y="95" width="22" height="11" rx="2" fill="#789575" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <rect
              key={`r3-${i}`}
              x={64 + i * 16}
              y={95}
              width="13"
              height="11"
              rx="2"
              fill="#F5F6EC"
            />
          ))}
          <rect x="176" y="95" width="25" height="11" rx="2" fill="#789575" />
          {/* Spacebar row */}
          <rect x="39" y="109" width="28" height="11" rx="2" fill="#789575" />
          <rect x="70" y="109" width="84" height="11" rx="2" fill="#F5F6EC" />
          <rect x="157" y="109" width="13" height="11" rx="2" fill="#789575" />
          <rect x="173" y="109" width="13" height="11" rx="2" fill="#789575" />
          <rect x="188" y="109" width="13" height="11" rx="2" fill="#789575" />
        </svg>
      )}

      {illustrationKey === 'tumbler' && (
        <svg viewBox="0 0 240 180" className="h-full w-full max-w-[200px]" fill="none">
          {/* Stone plinth */}
          <rect x="58" y="142" width="124" height="12" rx="3" fill="#354D36" fillOpacity="0.16" />
          {/* Clear lid */}
          <rect x="86" y="34" width="68" height="10" rx="4" fill="#F5F6EC" stroke="#354D36" strokeWidth="2" />
          <rect x="134" y="29" width="14" height="6" rx="2" fill="#354D36" />
          {/* Insulated matte green vessel */}
          <path
            d="M84 44 L156 44 L148 122 L92 122 Z"
            fill="#354D36"
          />
          {/* Subtle reflection */}
          <path d="M97 52 L102 114" stroke="#789575" strokeWidth="5" strokeLinecap="round" strokeOpacity="0.55" />
          {/* Cork base */}
          <path
            d="M92 122 L148 122 L145 140 C145 142 143 143 140 143 L100 143 C97 143 95 142 95 140 Z"
            fill="#B79263"
            stroke="#5D4735"
            strokeWidth="1.5"
          />
          <circle cx="106" cy="131" r="1.5" fill="#5D4735" fillOpacity="0.5" />
          <circle cx="122" cy="135" r="1.5" fill="#5D4735" fillOpacity="0.5" />
          <circle cx="135" cy="129" r="1.5" fill="#5D4735" fillOpacity="0.5" />
        </svg>
      )}
    </div>
  );
}
