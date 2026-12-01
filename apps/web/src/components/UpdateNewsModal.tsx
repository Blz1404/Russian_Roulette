import { GAME_VERSION, PATCH_NOTES } from '../lib/changelog';

interface UpdateNewsModalProps {
  onClose: () => void;
}

export function UpdateNewsModal({ onClose }: UpdateNewsModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="panel modal-card news-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                color: 'var(--brass)',
                textTransform: 'uppercase',
              }}
            >
              Current Build · {GAME_VERSION}
            </div>
            <h2 style={{ margin: '2px 0 0' }}>Update News &amp; Patch Notes</h2>
          </div>
          <button type="button" className="pill pill-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="news-modal-list">
          {PATCH_NOTES.map((patch, idx) => (
            <article
              key={patch.version}
              className={`patch-block ${idx === 0 ? 'latest' : ''}`}
            >
              <div className="patch-block-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`mini-badge ${idx === 0 ? 'brass' : ''}`}>
                    {patch.version}
                  </span>
                  <strong>{patch.title}</strong>
                </div>
                <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                  {patch.date}
                </span>
              </div>
              <ul className="patch-list">
                {patch.highlights.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
