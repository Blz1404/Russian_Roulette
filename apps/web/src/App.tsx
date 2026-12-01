import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyAction,
  createCryptoRng,
  createGame,
  filterEventsFor,
  getLegalActions,
  heuristicBot,
  randomBot,
  viewFor,
  type Action,
  type CharacterId,
  type GameEvent,
  type GameState,
} from '@rr/engine';
import { AuthModal } from './components/AuthModal';
import { CharacterSelect } from './components/CharacterSelect';
import { GameOver } from './components/GameOver';
import { GameTable } from './components/GameTable';
import { LeaderboardView } from './components/LeaderboardView';
import { OnlinePanel } from './components/OnlineGame';
import { ProfileView } from './components/ProfileView';
import { UpdateNewsModal } from './components/UpdateNewsModal';
import { GAME_VERSION, PATCH_NOTES } from './lib/changelog';
import { formatEvent, type LogEntry } from './lib/eventFormat';
import { music } from './lib/music';
import { useReactionDirector } from './lib/reactions';
import { sfx } from './lib/sound';
import { isSupabaseConfigured, supabase } from './lib/supabase';

type Mode = 'BOTS' | 'HOTSEAT';
type BotSkill = 'SMART' | 'EASY';
type ActiveScreen = 'MENU' | 'LOCAL' | 'ONLINE' | 'PROFILE' | 'LEADERBOARD';

const rng = createCryptoRng();

export function App() {
  const [mode, setMode] = useState<Mode>('BOTS');
  const [playerCount, setPlayerCount] = useState<number>(4);
  const [botSkill, setBotSkill] = useState<BotSkill>('SMART');
  const [muted, setMuted] = useState(false);
  const [musicOn, setMusicOn] = useState(music.isEnabled());
  const [trackTitle, setTrackTitle] = useState(music.currentTrack().title);

  useEffect(() => {
    return music.subscribe(() => {
      setMusicOn(music.isEnabled());
      setTrackTitle(music.currentTrack().title);
    });
  }, []);

  // Supabase Auth state
  const [userId, setUserId] = useState<string | null>(null);
  const [userLabel, setUserLabel] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [authModal, setAuthModal] = useState<'NONE' | 'AUTH' | 'UPGRADE'>('NONE');
  const [newsOpen, setNewsOpen] = useState(false);

  // Screen & Game state
  const [screen, setScreen] = useState<ActiveScreen>('MENU');
  const [game, setGame] = useState<GameState | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [flashBang, setFlashBang] = useState(false);
  const [callout, setCallout] = useState<{ text: string; tone: 'danger' | 'safe' | 'neutral' } | null>(null);
  const [curtainFor, setCurtainFor] = useState<string | null>(null);
  const { transientPoses, popups, arenaBurst, spotlightHoldId, triggerEvents, resetReactions } =
    useReactionDirector();

  const logSeq = useRef(1);
  const botTimer = useRef<number | null>(null);

  // Check existing Supabase session + fetch profile username
  useEffect(() => {
    const client = supabase;
    if (!client) return;

    const loadUser = async (uid: string, anonymous: boolean, email?: string) => {
      setUserId(uid);
      setIsGuest(anonymous);
      const { data } = await client.from('profiles').select('username').eq('id', uid).single();
      setUserLabel(
        (data?.username as string | undefined) ??
          (anonymous ? `Guest_${uid.slice(0, 6)}` : (email ?? 'Player')),
      );
    };

    client.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        void loadUser(
          data.session.user.id,
          Boolean(data.session.user.is_anonymous),
          data.session.user.email,
        );
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_ev, session) => {
      if (session?.user) {
        void loadUser(
          session.user.id,
          Boolean(session.user.is_anonymous),
          session.user.email,
        );
      } else {
        setUserId(null);
        setUserLabel(null);
        setIsGuest(false);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    if (screen === 'PROFILE') setScreen('MENU');
  };

  const toggleMute = () => {
    sfx.muted = !muted;
    setMuted(!muted);
  };

  const isBotPlayer = useCallback(
    (playerId: string) => mode === 'BOTS' && playerId !== 'p0',
    [mode],
  );

  const startNewGame = useCallback(
    (nextMode = mode, count = playerCount) => {
      if (botTimer.current) window.clearTimeout(botTimer.current);
      const players = Array.from({ length: count }, (_, i) => ({
        id: `p${i}`,
        name:
          nextMode === 'BOTS'
            ? i === 0
              ? userLabel ?? 'You'
              : `Bot ${i}`
            : `Player ${i + 1}`,
      }));
      setGame(createGame({ players }));
      setScreen('LOCAL');
      setLog([]);
      setCallout(null);
      setSpinning(false);
      setFlashBang(false);
      setCurtainFor(null);
      resetReactions();
    },
    [mode, playerCount, userLabel, resetReactions],
  );

  const playEventFeedback = useCallback((events: GameEvent[]) => {
    for (const ev of events) {
      if (ev.type === 'POWERUP_USED') {
        if (ev.powerUp === 'HEALTH_PACK') sfx.heal();
        if (ev.powerUp === 'ADD_BULLET') sfx.loadBullet();
        if (ev.powerUp === 'DEATH_WISH') sfx.deathWishActivate();
        if (ev.powerUp === 'LUCKY_DRAW') {
          sfx.luckyDraw();
          setCallout({ text: '♦ LUCKY DRAW! −1 HP', tone: 'danger' });
        }
      } else if (ev.type === 'CLICK') {
        sfx.click();
        setCallout({ text: 'CLICK — SAFE', tone: 'safe' });
      } else if (ev.type === 'BANG') {
        sfx.bang();
        if (ev.deathWish) {
          window.setTimeout(() => sfx.deathWishTrigger(), 140);
        }
        setFlashBang(true);
        window.setTimeout(() => setFlashBang(false), 600);
        setCallout({
          text: ev.deathWish ? '☠ BANG! DEATH WISH BLAST!' : '💥 BANG! −1 HP',
          tone: 'danger',
        });
      } else if (ev.type === 'DEATH_WISH_BACKFIRED') {
        sfx.deathWishTrigger();
      } else if (ev.type === 'PLAYER_ELIMINATED') {
        window.setTimeout(() => sfx.eliminated(), 220);
      } else if (ev.type === 'TENSION_BULLET_ADDED') {
        window.setTimeout(() => sfx.loadBullet(), 180);
        setCallout({
          text: `☠ RISING TENSION · +1 BULLET (${ev.liveBullets}/6)`,
          tone: 'danger',
        });
      } else if (ev.type === 'TURN_STARTED' && ev.playerId === 'p0' && mode === 'BOTS') {
        sfx.yourTurn();
      }
    }
  }, [mode]);

  const commitAction = useCallback(
    (state: GameState, action: Action) => {
      const res = applyAction(state, action, rng);
      if (!res.ok) return;

      const viewerId =
        mode === 'BOTS' ? 'p0' : (res.state.activePlayerId ?? state.activePlayerId);
      const visibleEvents = filterEventsFor(res.events, viewerId);
      const viewPlayers = viewFor(res.state, viewerId).players;

      const newEntries = visibleEvents
        .map((e) => formatEvent(e, viewPlayers, logSeq.current++))
        .filter((x): x is LogEntry => x !== null);

      if (newEntries.length > 0) {
        setLog((prev) => [...newEntries.reverse(), ...prev].slice(0, 60));
      }

      playEventFeedback(visibleEvents);
      triggerEvents(visibleEvents);
      setGame(res.state);

      // In pass-and-play, show a privacy curtain when switching between two human players
      if (
        mode === 'HOTSEAT' &&
        res.state.phase !== 'GAME_OVER' &&
        res.state.activePlayerId &&
        res.state.activePlayerId !== state.activePlayerId
      ) {
        const nextP = res.state.players.find((p) => p.id === res.state.activePlayerId);
        if (nextP) setCurtainFor(nextP.name);
      }
    },
    [mode, playEventFeedback, triggerEvents],
  );

  const dispatchAction = useCallback(
    (action: Action) => {
      if (!game) return;
      if (action.type === 'PULL_TRIGGER') {
        setSpinning(true);
        setCallout(null);
        sfx.spin();
        window.setTimeout(() => {
          setSpinning(false);
          commitAction(game, action);
        }, 560);
      } else {
        commitAction(game, action);
      }
    },
    [game, commitAction],
  );

  // Bot loop: handles both character select and in-game bot turns
  useEffect(() => {
    if (!game || game.phase === 'GAME_OVER' || spinning) return;

    if (game.phase === 'CHARACTER_SELECT') {
      const unpickedBot = game.players.find((p) => !p.character && isBotPlayer(p.id));
      if (!unpickedBot) return;
      // Wait for human p0 to pick first so the experience feels intentional
      const humanUnpicked = game.players.find((p) => !p.character && !isBotPlayer(p.id));
      if (humanUnpicked) return;

      botTimer.current = window.setTimeout(() => {
        const legal = getLegalActions(game, unpickedBot.id);
        const pick = randomBot(viewFor(game, unpickedBot.id), legal, rng);
        commitAction(game, pick);
      }, 220);
      return () => {
        if (botTimer.current) window.clearTimeout(botTimer.current);
      };
    }

    if (game.activePlayerId && isBotPlayer(game.activePlayerId)) {
      const botId = game.activePlayerId;
      const botFn = botSkill === 'SMART' ? heuristicBot : randomBot;
      botTimer.current = window.setTimeout(() => {
        const legal = getLegalActions(game, botId);
        if (legal.length === 0) return;
        const action = botFn(viewFor(game, botId), legal, rng);
        dispatchAction(action);
      }, 750);
      return () => {
        if (botTimer.current) window.clearTimeout(botTimer.current);
      };
    }
  }, [game, spinning, isBotPlayer, botSkill, commitAction, dispatchAction]);

  // Determine who is currently picking or viewing
  const unpickedHuman =
    game?.phase === 'CHARACTER_SELECT'
      ? game.players.find((p) => !p.character && !isBotPlayer(p.id))
      : null;

  const viewerId =
    !game
      ? null
      : mode === 'BOTS'
        ? 'p0'
        : (game.activePlayerId ?? 'p0');

  const view = game && viewerId ? viewFor(game, viewerId) : null;
  const legal = game && viewerId ? getLegalActions(game, viewerId) : [];
  const isHumanTurn = Boolean(
    game &&
      game.activePlayerId &&
      !isBotPlayer(game.activePlayerId) &&
      game.activePlayerId === viewerId,
  );
  const waitingOnBot = Boolean(game?.activePlayerId && isBotPlayer(game.activePlayerId));

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand font-display">
          <span className="brand-dot" />
          <span>RUSSIAN ROULETTE ONLINE</span>
          <button
            type="button"
            className="version-badge"
            title="View Update News & Patch Notes"
            onClick={() => setNewsOpen(true)}
          >
            {GAME_VERSION}
          </button>
        </div>
        <div className="topbar-right">
          {isSupabaseConfigured && (
            <button
              type="button"
              className="pill pill-btn"
              onClick={() => {
                setGame(null);
                setScreen('LEADERBOARD');
              }}
            >
              🏆 Leaderboard
            </button>
          )}
          {isSupabaseConfigured ? (
            userId ? (
              <>
                <button
                  type="button"
                  className="pill pill-btn"
                  onClick={() => {
                    setGame(null);
                    setScreen('PROFILE');
                  }}
                >
                  ● {userLabel ?? 'Profile'}
                </button>
                <button type="button" className="pill pill-btn" onClick={handleSignOut}>
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                className="pill pill-btn"
                onClick={() => setAuthModal('AUTH')}
              >
                Sign In / Guest
              </button>
            )
          ) : (
            <span className="pill" style={{ color: 'var(--muted)' }}>
              Offline Mode
            </span>
          )}
          <button
            type="button"
            className="pill pill-btn"
            title={`Current track: ${trackTitle}`}
            onClick={() => music.toggle()}
          >
            {musicOn ? `🎵 ${trackTitle}` : '🎵 Music Off'}
          </button>
          {musicOn && (
            <button
              type="button"
              className="pill pill-btn"
              title="Next music track"
              onClick={() => music.next()}
            >
              ⏭
            </button>
          )}
          <button type="button" className="pill pill-btn" onClick={toggleMute}>
            {muted ? '🔇 SFX Off' : '🔊 SFX On'}
          </button>
          {screen !== 'MENU' && (
            <button
              type="button"
              className="pill pill-btn"
              onClick={() => {
                setGame(null);
                setScreen('MENU');
              }}
            >
              Main Menu
            </button>
          )}
        </div>
      </header>

      {authModal !== 'NONE' && (
        <AuthModal
          isGuestUpgrade={authModal === 'UPGRADE' || (isGuest && authModal !== 'AUTH')}
          onClose={() => setAuthModal('NONE')}
        />
      )}

      {newsOpen && <UpdateNewsModal onClose={() => setNewsOpen(false)} />}

      {/* Profile & Stats */}
      {screen === 'PROFILE' && userId && (
        <ProfileView
          userId={userId}
          onUpgradeGuest={() => setAuthModal('UPGRADE')}
          onUsernameChanged={(newName) => setUserLabel(newName)}
          onBack={() => setScreen('MENU')}
        />
      )}

      {/* Leaderboard */}
      {screen === 'LEADERBOARD' && (
        <LeaderboardView currentUserId={userId} onBack={() => setScreen('MENU')} />
      )}

      {/* Online Multiplayer */}
      {screen === 'ONLINE' && (
        <OnlinePanel
          defaultName={userLabel ?? 'Player'}
          onExit={() => setScreen('MENU')}
        />
      )}

      {/* Main Menu */}
      {screen === 'MENU' && (
        <section className="panel hero">
          <h1>Pull the Trigger.</h1>
          <p>
            A 2–4 player character-based Russian Roulette game. Spin a 6-chamber revolver every
            shot, bluff with hidden Death Wishes, and play around each character&apos;s passive.
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 22 }}>
            <button
              type="button"
              className="btn btn-brass"
              style={{ padding: '12px 28px', fontSize: '0.98rem' }}
              onClick={() => setScreen('ONLINE')}
            >
              🌐 Play Online (Private Rooms)
            </button>
          </div>

          <div className="setup-grid">
            <div className="option-group">
              <label>Game Mode</label>
              <div className="seg">
                <button
                  type="button"
                  className={mode === 'BOTS' ? 'active' : ''}
                  onClick={() => setMode('BOTS')}
                >
                  Solo vs Bots
                </button>
                <button
                  type="button"
                  className={mode === 'HOTSEAT' ? 'active' : ''}
                  onClick={() => setMode('HOTSEAT')}
                >
                  Pass &amp; Play
                </button>
              </div>
            </div>

            <div className="option-group">
              <label>Players</label>
              <div className="seg">
                {[2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={playerCount === n ? 'active' : ''}
                    onClick={() => setPlayerCount(n)}
                  >
                    {n}P
                  </button>
                ))}
              </div>
            </div>

            {mode === 'BOTS' && (
              <div className="option-group">
                <label>Bot Difficulty</label>
                <div className="seg">
                  <button
                    type="button"
                    className={botSkill === 'EASY' ? 'active' : ''}
                    onClick={() => setBotSkill('EASY')}
                  >
                    Easy
                  </button>
                  <button
                    type="button"
                    className={botSkill === 'SMART' ? 'active' : ''}
                    onClick={() => setBotSkill('SMART')}
                  >
                    Smart
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '14px 36px', fontSize: '1.05rem' }}
            onClick={() => startNewGame()}
          >
            Start Match
          </button>

          {/* Inline Update News banner in Main Menu */}
          {PATCH_NOTES[0] && (
            <div className="menu-news-card">
              <div className="menu-news-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="mini-badge brass">NEW · {PATCH_NOTES[0].version}</span>
                  <strong style={{ fontSize: '0.9rem' }}>{PATCH_NOTES[0].title}</strong>
                </div>
                <button
                  type="button"
                  className="pill pill-btn"
                  style={{ fontSize: '0.74rem', padding: '4px 10px' }}
                  onClick={() => setNewsOpen(true)}
                >
                  All Patch Notes →
                </button>
              </div>
              <ul className="patch-list compact">
                {PATCH_NOTES[0].highlights.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Character Select */}
      {game && game.phase === 'CHARACTER_SELECT' && unpickedHuman && (
        <CharacterSelect
          playerName={unpickedHuman.name}
          onSelect={(character: CharacterId) =>
            commitAction(game, {
              type: 'SELECT_CHARACTER',
              playerId: unpickedHuman.id,
              character,
            })
          }
        />
      )}

      {game && game.phase === 'CHARACTER_SELECT' && !unpickedHuman && (
        <section className="panel" style={{ textAlign: 'center', padding: 40 }}>
          <h2 style={{ margin: 0 }}>Bots are choosing their characters…</h2>
        </section>
      )}

      {/* Pass-and-play privacy curtain */}
      {game &&
        (game.phase === 'POWERUP' || game.phase === 'SHOOTING') &&
        curtainFor && (
          <section className="panel curtain">
            <h2 style={{ margin: 0 }}>Pass device to {curtainFor}</h2>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              Hands and armed Death Wishes stay hidden until you reveal your turn.
            </p>
            <button
              type="button"
              className="btn btn-brass"
              onClick={() => setCurtainFor(null)}
            >
              I&apos;m {curtainFor} — Reveal Turn
            </button>
          </section>
        )}

      {/* Active Game Table */}
      {game &&
        view &&
        (game.phase === 'POWERUP' || game.phase === 'SHOOTING') &&
        !curtainFor && (
          <GameTable
            view={view}
            legal={legal}
            isHumanTurn={isHumanTurn}
            waitingOnBot={waitingOnBot}
            spinning={spinning}
            flashBang={flashBang}
            callout={callout}
            transientPoses={transientPoses}
            popups={popups}
            arenaBurst={arenaBurst}
            spotlightHoldId={spotlightHoldId}
            log={log}
            onAction={dispatchAction}
          />
        )}

      {/* Game Over */}
      {screen === 'LOCAL' && game && game.phase === 'GAME_OVER' && (
        <GameOver
          state={game}
          onRematch={() => startNewGame()}
          onMenu={() => {
            setGame(null);
            setScreen('MENU');
          }}
        />
      )}
    </div>
  );
}
