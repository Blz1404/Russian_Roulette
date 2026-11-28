import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

interface AuthModalProps {
  isGuestUpgrade?: boolean;
  onClose: () => void;
}

export function AuthModal({ isGuestUpgrade = false, onClose }: AuthModalProps) {
  const [tab, setTab] = useState<'SIGNIN' | 'SIGNUP'>(isGuestUpgrade ? 'SIGNUP' : 'SIGNIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const client = supabase;
  if (!client) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);

    try {
      if (isGuestUpgrade) {
        const { error: upErr } = await client.auth.updateUser({
          email: email.trim(),
          password,
        });
        if (upErr) throw upErr;
        if (username.trim().length >= 2) {
          const { data: u } = await client.auth.getUser();
          if (u.user) {
            await client
              .from('profiles')
              .update({ username: username.trim(), is_guest: false })
              .eq('id', u.user.id);
          }
        }
        setInfo('Account upgraded! Check your email if confirmation is enabled.');
        window.setTimeout(onClose, 1200);
        return;
      }

      if (tab === 'SIGNIN') {
        const { error: signInErr } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        onClose();
      } else {
        const cleanUser = username.trim();
        if (cleanUser.length < 2 || cleanUser.length > 24) {
          setError('Username must be 2–24 characters.');
          return;
        }
        const { data, error: signUpErr } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { username: cleanUser } },
        });
        if (signUpErr) throw signUpErr;
        if (data.session) {
          onClose();
        } else {
          setInfo('Account created! Check your inbox to confirm your email, then sign in.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setBusy(true);
    const { error: anonErr } = await client.auth.signInAnonymously();
    setBusy(false);
    if (anonErr) setError(anonErr.message);
    else onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="panel modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>
            {isGuestUpgrade ? 'Upgrade Guest Account' : tab === 'SIGNIN' ? 'Sign In' : 'Create Account'}
          </h2>
          <button type="button" className="pill pill-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        {!isGuestUpgrade && (
          <div className="seg" style={{ marginBottom: 16 }}>
            <button
              type="button"
              className={tab === 'SIGNIN' ? 'active' : ''}
              onClick={() => {
                setTab('SIGNIN');
                setError(null);
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={tab === 'SIGNUP' ? 'active' : ''}
              onClick={() => {
                setTab('SIGNUP');
                setError(null);
              }}
            >
              Sign Up
            </button>
          </div>
        )}

        {error && <div className="alert-error">{error}</div>}
        {info && <div className="alert-info">{info}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(tab === 'SIGNUP' || isGuestUpgrade) && (
            <div className="option-group">
              <label>Username</label>
              <input
                className="text-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                minLength={2}
                maxLength={24}
                required={tab === 'SIGNUP'}
                placeholder="e.g. LuckyAce"
              />
            </div>
          )}

          <div className="option-group">
            <label>Email</label>
            <input
              type="email"
              className="text-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@example.com"
            />
          </div>

          <div className="option-group">
            <label>Password</label>
            <input
              type="password"
              className="text-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
              placeholder="Min. 6 characters"
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={busy} style={{ marginTop: 4 }}>
            {busy
              ? 'Please wait…'
              : isGuestUpgrade
                ? 'Save Permanent Account'
                : tab === 'SIGNIN'
                  ? 'Sign In'
                  : 'Create Account'}
          </button>
        </form>

        {!isGuestUpgrade && (
          <>
            <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: '0.8rem', margin: '14px 0' }}>
              — or —
            </div>
            <button
              type="button"
              className="btn"
              style={{ width: '100%' }}
              disabled={busy}
              onClick={handleGuest}
            >
              Continue as Guest
            </button>
          </>
        )}
      </div>
    </div>
  );
}
