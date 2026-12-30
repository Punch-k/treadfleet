// Sign-in gate for the hosted app. Demo mode never renders this.
// Owners and office staff must use a second factor (authenticator app); technicians and fleet users may add one.
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { z } from 'zod';
import type { Session } from '@supabase/supabase-js';
import { sb } from '../backend/supabase';
import { isNetworkError } from '../backend/outbox';
import { createCompany, getSyncStatus, myMemberships, onSyncStatus, start, stop, type Membership, acceptInvite } from '../backend/sync';
import { useT } from '../i18n';
import { actions, useStore } from '../store';
import { PROVINCES } from '../domain/tax';

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(12, 'min12').max(128);
const code = z.string().regex(/^\d{6}$/);
const companySchema = z.object({ name: z.string().trim().min(2).max(120), province: z.enum(PROVINCES as [string, ...string[]]), you: z.string().trim().max(80).optional() });

type Phase = 'loading' | 'signin' | 'mfa-enroll' | 'mfa-verify' | 'no-company' | 'ready' | 'recovery';
const NEEDS_MFA: Membership['role'][] = ['owner', 'office'];

function Shell({ children }: { children: ReactNode }) {
  const { tt, lang } = useT();
  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-brand"><span className="auth-logo">TF</span> TreadFleet
          <button className="btn ghost sm auth-lang" type="button" onClick={() => actions.setLang(lang === 'fr' ? 'en' : 'fr')}>{tt('Français', 'English')}</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { tt } = useT();
  const [phase, setPhase] = useState<Phase>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [member, setMember] = useState<Membership | null>(null);
  const [err, setErr] = useState('');

  async function route(s: Session | null) {
    setErr('');
    setSession(s);
    if (!s) { stop(); setPhase('signin'); return; }
    try {
      const invite = new URLSearchParams(location.search).get('invite');
      if (invite && /^[0-9a-f-]{36}$/i.test(invite)) {
        try { await acceptInvite(invite); } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
        history.replaceState(null, '', location.pathname + location.hash);
      }
      const ms = await myMemberships();
      const m = ms[0] ?? null;
      setMember(m);
      try { if (m) localStorage.setItem(`treadfleet-member:${s.user.id}`, JSON.stringify(m)); } catch { /* private mode */ }
      const { data: aal } = await sb().auth.mfa.getAuthenticatorAssuranceLevel();
      const { data: factors } = await sb().auth.mfa.listFactors();
      const verified = (factors?.totp ?? []).some(f => f.status === 'verified');
      if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { setPhase('mfa-verify'); return; }
      if (m && NEEDS_MFA.includes(m.role) && !verified) { setPhase('mfa-enroll'); return; }
      if (!m) { setPhase('no-company'); return; }
      await start(m);
      setPhase('ready');
    } catch (e) {
      // no signal: open with the role and data saved on this phone last time (the server still checks everything on sync)
      const cached = (() => { try { return JSON.parse(localStorage.getItem(`treadfleet-member:${s.user.id}`) ?? 'null') as Membership | null; } catch { return null; } })();
      if (cached && isNetworkError(e)) {
        try { setMember(cached); await start(cached); setPhase('ready'); return; } catch { /* nothing saved on this phone yet */ }
      }
      setErr(e instanceof Error ? e.message : String(e)); setPhase('signin');
    }
  }

  useEffect(() => {
    sb().auth.getSession().then(({ data }) => route(data.session));
    const { data: sub } = sb().auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') { setSession(s); setPhase('recovery'); return; }
      if (ev === 'SIGNED_OUT') route(null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (phase === 'loading') return <Shell><p className="muted">{tt('Loading…', 'Chargement…')}</p></Shell>;
  if (phase === 'signin') return <SignIn onDone={route} err={err} />;
  if (phase === 'recovery') return <NewPassword onDone={() => route(session)} />;
  if (phase === 'mfa-enroll') return <MfaEnroll required={!!member && NEEDS_MFA.includes(member.role)} onDone={() => sb().auth.getSession().then(({ data }) => route(data.session))} />;
  if (phase === 'mfa-verify') return <MfaVerify onDone={() => sb().auth.getSession().then(({ data }) => route(data.session))} />;
  if (phase === 'no-company') return <NoCompany onDone={() => sb().auth.refreshSession().then(({ data }) => route(data.session))} />;
  return <>{children}<SyncBanner /></>;
}

function SignIn({ onDone, err: initialErr }: { onDone: (s: Session | null) => void; err?: string }) {
  const { tt } = useT();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [e, setE] = useState(''); const [p, setP] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState(initialErr ?? '');

  async function submit(ev: FormEvent) {
    ev.preventDefault(); setErr(''); setMsg('');
    const em = email.safeParse(e);
    if (!em.success) { setErr(tt('Enter a valid email address.', 'Entrez une adresse courriel valide.')); return; }
    if (mode !== 'reset') {
      const pw = password.safeParse(p);
      if (!pw.success && mode === 'up') { setErr(tt('Use at least 12 characters for your password.', 'Utilisez au moins 12 caractères pour le mot de passe.')); return; }
    }
    setBusy(true);
    try {
      const redirectTo = location.origin + location.pathname;
      if (mode === 'in') {
        const { data, error } = await sb().auth.signInWithPassword({ email: em.data, password: p });
        if (error) throw error;
        onDone(data.session);
      } else if (mode === 'up') {
        const { data, error } = await sb().auth.signUp({ email: em.data, password: p, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (data.session) onDone(data.session);
        else setMsg(tt('Check your email to confirm your address, then sign in.', 'Vérifiez vos courriels pour confirmer votre adresse, puis connectez-vous.'));
      } else {
        const { error } = await sb().auth.resetPasswordForEmail(em.data, { redirectTo });
        if (error) throw error;
        setMsg(tt('If that address has an account, a reset link is on its way.', 'Si cette adresse a un compte, un lien de réinitialisation est en route.'));
      }
    } catch (x) {
      // same message for unknown email and wrong password, so accounts cannot be discovered
      const m = x instanceof Error ? x.message : String(x);
      setErr(/invalid login/i.test(m) ? tt('Email or password is incorrect.', 'Courriel ou mot de passe incorrect.') : m);
    } finally { setBusy(false); }
  }

  return (
    <Shell>
      <h1 className="auth-h">{mode === 'in' ? tt('Sign in', 'Connexion') : mode === 'up' ? tt('Create your account', 'Créer votre compte') : tt('Reset your password', 'Réinitialiser le mot de passe')}</h1>
      <form onSubmit={submit} className="auth-form" noValidate>
        <label>{tt('Email', 'Courriel')}<input type="email" autoComplete="email" value={e} onChange={x => setE(x.target.value)} required /></label>
        {mode !== 'reset' && <label>{tt('Password', 'Mot de passe')}<input type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={p} onChange={x => setP(x.target.value)} required minLength={mode === 'up' ? 12 : undefined} /></label>}
        {err && <div className="banner bad" role="alert">{err}</div>}
        {msg && <div className="banner good" role="status">{msg}</div>}
        <button className="btn primary xl" disabled={busy}>{busy ? '…' : mode === 'in' ? tt('Sign in', 'Se connecter') : mode === 'up' ? tt('Create account', 'Créer le compte') : tt('Send reset link', 'Envoyer le lien')}</button>
      </form>
      <div className="auth-links">
        {mode !== 'in' && <button className="link-btn" type="button" onClick={() => setMode('in')}>{tt('I have an account', "J'ai un compte")}</button>}
        {mode !== 'up' && <button className="link-btn" type="button" onClick={() => setMode('up')}>{tt('New business? Create an account', 'Nouvelle entreprise? Créez un compte')}</button>}
        {mode !== 'reset' && <button className="link-btn" type="button" onClick={() => setMode('reset')}>{tt('Forgot password', 'Mot de passe oublié')}</button>}
      </div>
      <p className="auth-fine">{tt('Your data is stored in Canada (Supabase, ca-central-1). Technicians and fleet customers join by invitation from the shop owner.', "Vos données sont hébergées au Canada (Supabase, ca-central-1). Les techniciens et clients flotte se joignent sur invitation du propriétaire.")}</p>
    </Shell>
  );
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const { tt } = useT();
  const [p, setP] = useState(''); const [err, setErr] = useState('');
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!password.safeParse(p).success) { setErr(tt('Use at least 12 characters.', 'Utilisez au moins 12 caractères.')); return; }
    const { error } = await sb().auth.updateUser({ password: p });
    if (error) setErr(error.message); else onDone();
  }
  return <Shell><h1 className="auth-h">{tt('Choose a new password', 'Choisissez un nouveau mot de passe')}</h1>
    <form onSubmit={submit} className="auth-form"><label>{tt('New password', 'Nouveau mot de passe')}<input type="password" autoComplete="new-password" value={p} onChange={x => setP(x.target.value)} /></label>
      {err && <div className="banner bad">{err}</div>}<button className="btn primary xl">{tt('Save password', 'Enregistrer')}</button></form></Shell>;
}

function MfaEnroll({ required, onDone }: { required: boolean; onDone: () => void }) {
  const { tt } = useT();
  const [f, setF] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [c, setC] = useState(''); const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      // clear half-finished enrolments so a new QR code can be issued
      const { data: list } = await sb().auth.mfa.listFactors();
      for (const x of list?.all ?? []) if (x.status === 'unverified') await sb().auth.mfa.unenroll({ factorId: x.id });
      const { data, error } = await sb().auth.mfa.enroll({ factorType: 'totp', friendlyName: 'TreadFleet ' + new Date().toISOString().slice(0, 10) });
      if (error) setErr(error.message); else setF({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, []);
  async function verify(ev: FormEvent) {
    ev.preventDefault(); setErr('');
    if (!f || !code.safeParse(c).success) { setErr(tt('Enter the 6-digit code.', 'Entrez le code à 6 chiffres.')); return; }
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId: f.id, code: c });
    if (error) setErr(tt('That code did not match. Try the newest code.', 'Ce code ne correspond pas. Essayez le plus récent.')); else onDone();
  }
  return (
    <Shell>
      <h1 className="auth-h">{tt('Protect your account', 'Protégez votre compte')}</h1>
      <p className="muted">{required ? tt('Owners and office staff see prices, invoices and customer data, so a second step is required. Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy).', 'Les propriétaires et le bureau voient les prix, factures et données clients : une deuxième étape est obligatoire. Balayez ce code avec une application d’authentification.') : tt('Scan this code with an authenticator app.', 'Balayez ce code avec une application d’authentification.')}</p>
      {f ? <img className="auth-qr" src={f.qr} alt={tt('QR code for your authenticator app', 'Code QR pour votre application')} /> : <p className="muted">…</p>}
      {f && <details className="auth-fine"><summary>{tt("Can't scan? Enter this key", 'Impossible de balayer? Entrez cette clé')}</summary><code className="auth-secret">{f.secret}</code></details>}
      <form onSubmit={verify} className="auth-form">
        <label>{tt('6-digit code', 'Code à 6 chiffres')}<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={c} onChange={x => setC(x.target.value.replace(/\D/g, ''))} /></label>
        {err && <div className="banner bad">{err}</div>}
        <button className="btn primary xl">{tt('Turn on', 'Activer')}</button>
      </form>
      <div className="auth-links"><button className="link-btn" type="button" onClick={() => { stop(); void sb().auth.signOut(); }}>{tt('Sign out', 'Se déconnecter')}</button></div>
    </Shell>
  );
}

function MfaVerify({ onDone }: { onDone: () => void }) {
  const { tt } = useT();
  const [c, setC] = useState(''); const [err, setErr] = useState('');
  async function verify(ev: FormEvent) {
    ev.preventDefault(); setErr('');
    if (!code.safeParse(c).success) { setErr(tt('Enter the 6-digit code.', 'Entrez le code à 6 chiffres.')); return; }
    const { data } = await sb().auth.mfa.listFactors();
    const f = data?.totp.find(x => x.status === 'verified');
    if (!f) { setErr('No authenticator found'); return; }
    const { error } = await sb().auth.mfa.challengeAndVerify({ factorId: f.id, code: c });
    if (error) setErr(tt('That code did not match.', 'Ce code ne correspond pas.')); else onDone();
  }
  return <Shell><h1 className="auth-h">{tt('Enter your code', 'Entrez votre code')}</h1>
    <p className="muted">{tt('Open your authenticator app and enter the 6-digit TreadFleet code.', 'Ouvrez votre application et entrez le code TreadFleet à 6 chiffres.')}</p>
    <form onSubmit={verify} className="auth-form"><label>{tt('6-digit code', 'Code à 6 chiffres')}<input inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} value={c} onChange={x => setC(x.target.value.replace(/\D/g, ''))} /></label>
      {err && <div className="banner bad">{err}</div>}<button className="btn primary xl">{tt('Continue', 'Continuer')}</button></form>
    <div className="auth-links"><button className="link-btn" type="button" onClick={() => { stop(); void sb().auth.signOut(); }}>{tt('Sign out', 'Se déconnecter')}</button></div></Shell>;
}

function NoCompany({ onDone }: { onDone: () => void }) {
  const { tt } = useT();
  const [name, setName] = useState(''); const [prov, setProv] = useState('ON'); const [you, setYou] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(ev: FormEvent) {
    ev.preventDefault(); setErr('');
    const v = companySchema.safeParse({ name, province: prov, you: you || undefined });
    if (!v.success) { setErr(tt('Enter your business name (2 to 120 characters).', 'Entrez le nom de votre entreprise (2 à 120 caractères).')); return; }
    setBusy(true);
    try { await createCompany(v.data.name, v.data.province, v.data.you); onDone(); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); }
  }
  return (
    <Shell>
      <h1 className="auth-h">{tt('Set up your business', 'Configurez votre entreprise')}</h1>
      <p className="muted">{tt('Working for a shop already on TreadFleet? Ask the owner to invite this email instead.', 'Vous travaillez pour un atelier déjà sur TreadFleet? Demandez au propriétaire d’inviter ce courriel.')}</p>
      <form onSubmit={submit} className="auth-form">
        <label>{tt('Business name', "Nom de l'entreprise")}<input value={name} onChange={x => setName(x.target.value)} maxLength={120} /></label>
        <label>{tt('Province', 'Province')}<select value={prov} onChange={x => setProv(x.target.value)}>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select></label>
        <label>{tt('Your name (optional)', 'Votre nom (facultatif)')}<input value={you} onChange={x => setYou(x.target.value)} maxLength={80} /></label>
        {err && <div className="banner bad">{err}</div>}
        <button className="btn primary xl" disabled={busy}>{tt('Create business', "Créer l'entreprise")}</button>
      </form>
      <div className="auth-links"><button className="link-btn" type="button" onClick={() => { stop(); void sb().auth.signOut(); }}>{tt('Sign out', 'Se déconnecter')}</button></div>
    </Shell>
  );
}

function SyncBanner() {
  const { tt } = useT();
  const s = useSyncExternalStore(onSyncStatus, getSyncStatus);
  useStore(x => x.lang);
  if (s.state !== 'error' && s.state !== 'offline') return null;
  if (s.state === 'offline') return <div className="sync-banner banner warn" role="status">{tt('No signal. Your changes are saved on this phone and will send automatically when you are back online.', 'Pas de réseau. Vos modifications sont gardées sur ce téléphone et seront envoyées automatiquement au retour du réseau.')}</div>;
  return <div className="sync-banner banner bad" role="alert">{tt('Not saved: ', 'Non enregistré : ') + (s.message ?? '')}</div>;
}

