export function TransferIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 520 300"
      className={className}
      role="img"
      aria-label="A file travelling from a sender's laptop to a receiver's phone using a six-digit key"
    >
      <defs>
        <linearGradient id="beam-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#DEE7FE" />
          <stop offset="1" stopColor="#FFE4DA" />
        </linearGradient>
        <filter id="beam-soft" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="18" />
        </filter>
      </defs>

      <rect x="36" y="18" width="448" height="264" rx="44" fill="url(#beam-bg)" opacity="0.75" />
      <circle cx="120" cy="70" r="46" fill="#3B6CF6" opacity="0.22" filter="url(#beam-soft)" />
      <circle cx="410" cy="230" r="56" fill="#FF6A3D" opacity="0.26" filter="url(#beam-soft)" />

      {/* route */}
      <path
        id="beam-route"
        d="M 176 150 C 220 50, 300 50, 344 150"
        fill="none"
        stroke="#2454E6"
        strokeWidth="2.5"
        strokeDasharray="8 9"
        strokeLinecap="round"
        className="animate-dash"
      />
      <circle cx="176" cy="150" r="5" fill="#2454E6" />
      <circle cx="344" cy="150" r="5" fill="#FF6A3D" />

      {/* travelling packet */}
      <g className="motion-reduce:hidden">
        <rect x="-17" y="-13" width="34" height="26" rx="9" fill="#FF6A3D" />
        <path d="M-6 0H6M2 -4 6 0 2 4" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <animateMotion dur="3.4s" repeatCount="indefinite" rotate="auto">
          <mpath href="#beam-route" />
        </animateMotion>
      </g>

      {/* floating chip */}
      <g className="animate-float">
        <rect x="196" y="22" width="128" height="36" rx="18" fill="#fff" stroke="#E6EAF1" />
        <text x="260" y="45" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0B1220" fontFamily="inherit">
          10 GB · 10:00
        </text>
      </g>

      {/* laptop (sender) */}
      <g>
        <rect x="66" y="112" width="124" height="84" rx="10" fill="#0B1220" />
        <rect x="74" y="120" width="108" height="68" rx="6" fill="#FFFDF8" />
        <rect x="82" y="128" width="92" height="14" rx="5" fill="#DEE7FE" />
        <rect x="86" y="132" width="10" height="6" rx="2" fill="#3B6CF6" />
        <rect x="82" y="148" width="92" height="14" rx="5" fill="#F1F3F7" />
        <rect x="86" y="152" width="10" height="6" rx="2" fill="#98A2B3" />
        <rect x="82" y="168" width="92" height="8" rx="4" fill="#F1F3F7" />
        <rect x="82" y="168" width="60" height="8" rx="4" fill="#12B76A" />
        <rect x="48" y="196" width="160" height="10" rx="5" fill="#33415C" />
        <text x="128" y="228" textAnchor="middle" fontSize="12" fontWeight="700" fill="#475467" fontFamily="inherit">
          Sender
        </text>
      </g>

      {/* phone (receiver) */}
      <g>
        <rect x="338" y="96" width="86" height="152" rx="18" fill="#0B1220" />
        <rect x="344" y="102" width="74" height="140" rx="13" fill="#FFFDF8" />
        <rect x="373" y="106" width="16" height="3" rx="1.5" fill="#0B1220" />
        {[0, 1, 2].map((row) =>
          [0, 1, 2].map((col) => (
            <rect key={`${row}-${col}`} x={352 + col * 21} y={116 + row * 27} width="17" height="22" rx="5" fill="#FF6A3D" opacity={0.35 + (row * 3 + col) * 0.07} />
          )),
        )}
        <rect x="352" y="200" width="58" height="6" rx="3" fill="#F1F3F7" />
        <rect x="352" y="200" width="38" height="6" rx="3" fill="#3B6CF6" />
        <rect x="372" y="230" width="18" height="4" rx="2" fill="#0B1220" opacity="0.3" />
        <text x="381" y="270" textAnchor="middle" fontSize="12" fontWeight="700" fill="#475467" fontFamily="inherit">
          Receiver
        </text>
      </g>

      <g className="animate-float-late">
        <rect x="150" y="236" width="112" height="32" rx="16" fill="#fff" stroke="#E6EAF1" />
        <circle cx="170" cy="252" r="7" fill="#D8F5E5" />
        <path d="m167 252 2 2 4-4" stroke="#0E9F5E" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <text x="184" y="257" fontSize="12" fontWeight="700" fill="#0B1220" fontFamily="inherit">
          Encrypted
        </text>
      </g>
    </svg>
  );
}
