import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
export const authKey = 'estudometro-auth';
export const modeKey = 'estudometro-workspace';
export const ownerKey = 'estudometro-owner';
export const guest = 'guest';
export const mode = () => localStorage.getItem(modeKey);
export const databaseName = (id) =>
  id === guest ? 'estudometro' : 'estudometro-account-' + id;
export const needsSwitch = (owner, next) => !!owner && owner !== next;
export const cachedUser = () => {
  try {
    return JSON.parse(localStorage.getItem(authKey))?.user?.id;
  } catch {
    return null;
  }
};
export function readOwnProfile(id,storage=localStorage){
  if(!id||id===guest)return null;
  try{const row=JSON.parse(storage.getItem('perfil:'+id));return row?.id===id?row:null}catch{return null}
}
export function saveOwnProfile(id,row,storage=localStorage){
  if(id && id!==guest && row?.id===id){
    storage.removeItem('estudometro_is_admin:'+id);
    storage.setItem('estudometro_can_use_gon:'+id,String(row.can_use_gon===true));
    storage.setItem('perfil:'+id,JSON.stringify({...row,is_admin:row.is_admin===true}));
  }
}
export function forgetOwnProfile(id,storage=localStorage){
  if(!id)return;
  storage.removeItem('estudometro_can_use_gon:'+id);
  storage.removeItem('estudometro_is_admin:'+id);
  storage.removeItem('perfil:'+id);storage.removeItem('miniatura:'+id);
}
export const validName = (value) =>
  /^[\p{L}\p{N}_.-]{3,24}$/u.test(value) &&
  !/\p{Default_Ignorable_Code_Point}/u.test(value) &&
  ![
    'admin',
    'administrator',
    'administrador',
    'suporte',
    'support',
    'estudometro',
    'estudômetro',
    'root',
    'system',
    'sistema',
    'moderador',
    'auth',
    'api',
  ].includes(value.toLowerCase());
export const client = () =>
  globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { storageKey: authKey },
  });
export function errorMessage(error) {
  const message = String(error?.message || '');
  if (/username_normalized|duplicate key/i.test(message))
    return 'Username indisponível.';
  if (!navigator.onLine || /fetch|network/i.test(message))
    return 'Sem conexão. Tente novamente quando estiver online.';
  if (/registered|already exists/i.test(message))
    return 'E-mail já cadastrado.';
  if (/credentials/i.test(message)) return 'Confira o e-mail e a senha.';
  if (
    /database error saving|duplicate key|username indisponível/i.test(message)
  )
    return 'Username inválido ou já utilizado.';
  if (/password.*least|weak.password/i.test(message))
    return 'Use uma senha de pelo menos 10 caracteres.';
  if (/rate.limit|too many/i.test(message))
    return 'Muitas tentativas. Aguarde antes de tentar novamente.';
  if (/[áãçêíó]/i.test(message)) return message.slice(0, 200);
  return 'Não foi possível concluir a operação. Confira os dados e tente novamente.';
}
export function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}
// Safari pode manter chamadas de rede ou locks pendentes enquanto a aba está suspensa.
export async function withDeadline(task,ms){
  let timer;
  try{
    return await Promise.race([task,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Tempo de espera esgotado.')),ms);
    })]);
  }finally{clearTimeout(timer)}
}
export async function localSignOut(api,timeout=1800) {
  const previous=mode();
  // Revoga a sessão deste aparelho quando possível. O logout local funciona offline.
  try {
    if (navigator.onLine) await withDeadline(api.auth.signOut({ scope: 'local' }),timeout);
  } catch {
    /* Remoção local mesmo com rede instável. */
  } finally {
    // A limpeza das notificações é independente da remoção das credenciais.
    void (async()=>{
      const registration=await navigator.serviceWorker?.getRegistration();
      for(const n of await registration?.getNotifications?.({tag:'estudometro-sessao'})||[])n.close();
    })().catch(()=>{});
    localStorage.removeItem(modeKey);
    localStorage.removeItem(authKey);
    localStorage.removeItem(authKey+'-user');
    localStorage.removeItem(authKey+'-code-verifier');
    sessionStorage.removeItem('estudo-friends:' + previous);
    forgetOwnProfile(previous);
    sessionStorage.removeItem('estudo-diagnostics:'+previous);
    sessionStorage.removeItem('estudo-diagnostics');
    try{Promise.resolve(api.auth.stopAutoRefresh()).catch(()=>{})}catch{}
  }
}
