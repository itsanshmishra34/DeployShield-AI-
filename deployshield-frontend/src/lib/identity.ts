import { createClient, type User as ProviderUser } from '@supabase/supabase-js';

declare global { interface Window { deployShieldConfig?: { url?: string; publishableKey?: string } } }
const url = import.meta.env.VITE_SUPABASE_URL || window.deployShieldConfig?.url;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || window.deployShieldConfig?.publishableKey;
export const identityConfigured = Boolean(url && key);
const storage = {
  getItem: (k: string) => sessionStorage.getItem(k) ?? localStorage.getItem(k),
  setItem(k: string, v: string) {
    const temporary = sessionStorage.getItem('deployshield-session-only') === 'true';
    (temporary ? localStorage : sessionStorage).removeItem(k);
    (temporary ? sessionStorage : localStorage).setItem(k, v);
  },
  removeItem(k: string) { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};
const client = identityConfigured ? createClient(url, key, {auth: {storage, flowType:'pkce'}}) : null;
export function provider() {
  if (!client) throw new Error('Configure Supabase before signing in.');
  return client;
}
function userView(raw: ProviderUser) {
  return {
    uid: raw.id, email: raw.email || '', emailVerified: !!raw.email_confirmed_at && !raw.is_anonymous,
    displayName: String(raw.user_metadata?.full_name || ''), photoURL: String(raw.user_metadata?.avatar_url || ''),
    providerData: (raw.identities || []).map(i => ({providerId: i.provider === 'email' ? 'password' : i.provider})),
    metadata: {creationTime: raw.created_at},
    async reload() { const {data,error}=await provider().auth.getUser(); if(error) throw error; Object.assign(this,userView(data.user)); },
    async getIdToken(_force?: boolean) {
      const {data,error}=await provider().auth.getSession();
      if(error || !data.session || data.session.user.id !== raw.id) throw new Error('Sign in again.');
      return data.session.access_token;
    },
  };
}
export type User = ReturnType<typeof userView>;
const auth = {currentUser: null as User | null};
export const getClientAuth = () => auth;
export const getClientDb = provider;
export function onAuthStateChanged(_auth: typeof auth, notify: (user: User|null)=>void) {
  const {data} = provider().auth.onAuthStateChange((_event,session)=>{
    auth.currentUser = session ? userView(session.user) : null;
    const user = auth.currentUser;
    setTimeout(()=>{ if (auth.currentUser === user) notify(user); },0);
  });
  return () => data.subscription.unsubscribe();
}
export const browserLocalPersistence = 'local', browserSessionPersistence = 'session';
export async function setPersistence(_auth: typeof auth, mode: string) {
  sessionStorage.setItem('deployshield-session-only',String(mode==='session'));
}
export async function register(email:string,password:string,fullName:string) {
  const {error}=await provider().auth.signUp({email,password,options:{data:{full_name:fullName},emailRedirectTo:location.origin+'/login'}});
  if(error) throw error;
}
export async function signInWithEmailAndPassword(_auth: typeof auth,email:string,password:string) {
  const {error}=await provider().auth.signInWithPassword({email,password}); if(error) throw error;
}
export async function googleSignIn() {
  const {error}=await provider().auth.signInWithOAuth({provider:'google', options:{redirectTo:location.origin+'/login'}}); if(error) throw error;
}
export async function sendEmailVerification(user:User) {
  const {error}=await provider().auth.resend({type:'signup',email:user.email, options:{emailRedirectTo:location.origin+'/login'}}); if(error) throw error;
}
export async function sendPasswordResetEmail(_auth:typeof auth,email:string) {
  const {error}=await provider().auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/reset-password'}); if(error) throw error;
}
export async function updateProfile(_user:User,data:{displayName?:string|null;photoURL?:string|null}) {
  const {error}=await provider().auth.updateUser({data:{full_name:data.displayName,avatar_url:data.photoURL}}); if(error) throw error;
}
export async function updatePassword(_user:User|null,password:string) {
  const {error}=await provider().auth.updateUser({password}); if(error) throw error;
}
export async function deleteUser(_user:User) {
  const {error}=await provider().rpc('ds_delete_self'); if(error) throw error;
  await provider().auth.signOut({scope:'local'});
}
export async function signOut(_auth:typeof auth) {
  const {error}=await provider().auth.signOut(); if(error) throw error;
}
export enum OperationType { CREATE='create',UPDATE='update',DELETE='delete',LIST='list',GET='get',WRITE='write' }
export function handleFirestoreError(error:unknown,op:OperationType,path:string):never {
  throw new Error('Workspace '+op+' failed for '+path+': '+(error instanceof Error ? error.message : 'request denied'),{cause:error});
}
