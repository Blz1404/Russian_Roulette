interface RevolverCylinderProps {
  liveBullets: number;
  chambers: number;
  spinning: boolean;
  flashBang: boolean;
  callout: { text: string; tone: 'danger' | 'safe' | 'neutral' } | null;
  turnActor?: {
    name: string;
    avatarUrl: string | null;
    isViewer: boolean;
    prompt: string;
  } | null;
}

export function RevolverCylinder({
  liveBullets,
  chambers,
  spinning,
  flashBang,
  callout,
  turnActor,
}: RevolverCylinderProps) {
  const odds = Math.round((liveBullets / chambers) * 100);
  const holes = Array.from({ length: chambers }, (_, i) => {
    const angle = (i * 2 * Math.PI) / chambers - Math.PI / 2;
    const cx = 60 + Math.cos(angle) * 32;
    const cy = 60 + Math.sin(angle) * 32;
    return { i, cx, cy, loaded: i < liveBullets };
  });

  return (
    <div className={`revolver-stage ${flashBang ? 'flash-bang' : ''} ${turnActor?.isViewer ? 'viewer-turn-stage' : ''}`}>
      {turnActor && (
        <div className={`stage-turn-spotlight ${turnActor.isViewer ? 'mine' : 'other'}`}>
          {turnActor.avatarUrl && (
            <img src={turnActor.avatarUrl} alt="" className="stage-turn-avatar" />
          )}
          <div className="stage-turn-text">
            <span className="stage-turn-tag">
              {turnActor.isViewer ? '⚡ YOUR TURN' : `▶ ${turnActor.name.toUpperCase()}'S TURN`}
            </span>
            <span className="stage-turn-prompt">{turnActor.prompt}</span>
          </div>
        </div>
      )}

      <svg
        viewBox="0 0 120 120"
        className={`cylinder-svg ${spinning ? 'spinning' : ''}`}
        aria-label={`${liveBullets} of ${chambers} chambers loaded`}
      >
        <defs>
          <radialGradient id="steel" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#4c475c" />
            <stop offset="65%" stopColor="#262330" />
            <stop offset="100%" stopColor="#14121a" />
          </radialGradient>
          <radialGradient id="brassBullet" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="60%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#78350f" />
          </radialGradient>
        </defs>

        {/* Outer cylinder body */}
        <circle cx="60" cy="60" r="54" fill="url(#steel)" stroke="#675f7d" strokeWidth="2.5" />
        {/* Center axle */}
        <circle cx="60" cy="60" r="10" fill="#121017" stroke="#524b66" strokeWidth="2" />

        {/* 6 chambers */}
        {holes.map((h) => (
          <g key={h.i}>
            <circle
              cx={h.cx}
              cy={h.cy}
              r="11.5"
              fill={h.loaded ? 'url(#brassBullet)' : '#0d0b12'}
              stroke={h.loaded ? '#fbbf24' : '#3a3449'}
              strokeWidth="2"
            />
            {h.loaded && <circle cx={h.cx} cy={h.cy} r="4.5" fill="#92400e" opacity="0.8" />}
          </g>
        ))}
      </svg>

      <div className="odds-readout">
        <span className="odds-big">
          {liveBullets} / {chambers} LIVE
        </span>
        <span style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
          {odds}% shot chance (re-spins every shot)
        </span>
      </div>

      {callout && (
        <div className={`callout ${callout.tone === 'neutral' ? '' : callout.tone}`}>
          {callout.text}
        </div>
      )}
    </div>
  );
}
