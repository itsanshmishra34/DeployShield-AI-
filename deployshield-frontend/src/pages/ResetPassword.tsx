import {useState} from 'react';
import {provider,updatePassword} from '../lib/identity';
export function ResetPassword() {
  const [message,setMessage]=useState('');
  return <main className="mx-auto max-w-lg p-8"><h1>Reset password</h1><form onSubmit={async event=>{
    event.preventDefault(); const password=String(new FormData(event.currentTarget).get('password'));
    try { await updatePassword(null,password); await provider().auth.signOut(); location.assign('/login'); }
    catch { setMessage('The password could not be updated. Request a fresh recovery link and open it in this browser.'); }
  }}><label>New password <input name="password" type="password" autoComplete="new-password" minLength={8} required /></label><button>Save password</button></form><p role="status">{message}</p></main>;
}
