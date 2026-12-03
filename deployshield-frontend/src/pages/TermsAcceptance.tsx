import { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from '../lib/documents';
import { getClientDb } from '../lib/identity';
import { useAuthWorkspace } from '../context/AuthWorkspaceContext';

export function TermsAcceptance() {
  const {firebaseUser, refreshUserProfile, logout} = useAuthWorkspace();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function accept() {
    if (!firebaseUser || !checked || busy) return;
    setBusy(true);
    try {
      await updateDoc(doc(getClientDb(), 'users', firebaseUser.uid), {
        termsVersion: '2026-12-03', termsAcceptedAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      await refreshUserProfile();
    } catch { setError('Could not save your acceptance. Check the connection and try again.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-xl space-y-6 p-10"><h1 className="font-display text-4xl">Workspace terms</h1>
    <p>Use isolated test data in ShieldMart. Read the <a className="underline" href="/privacy" target="_blank" rel="noreferrer">privacy notice</a>.</p>
    <label className="block"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)} /> I accept the <a className="underline" href="/terms" target="_blank" rel="noreferrer">Terms and Conditions</a> dated 3 December 2026.</label>
    <button disabled={!checked || busy} onClick={accept} className="rounded bg-[#354D36] p-3 text-white disabled:opacity-50">Continue</button>
    <button onClick={()=>void logout()} className="ml-4 underline">Sign out</button>{error && <p role="alert">{error}</p>}</main>;
}
