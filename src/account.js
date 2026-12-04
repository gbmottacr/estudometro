import './diagnostics.js';
import {mascotImage,mascotSelector} from './mascots.js';
import {writePresence} from './presence.js';
import {saveProfile} from './profile-save.js';
import { synchronizer } from './sync.js';
import {
  client,
  mode,
  modeKey,
  ownerKey,
  guest,
  needsSwitch,
  databaseName,
  checked,
  validName,
  errorMessage,
  withDeadline,localSignOut, readOwnProfile,saveOwnProfile,forgetOwnProfile,
  cachedUser,
} from './account-state.js';
import { openStorage } from './storage.js';
import { backupDocument } from './backup.js';
import { setupUpdates } from './pwa-update.js';
import { CACHE_VERSION } from './version.js';
const api = client(),
  $ = (id) => document.getElementById(id),
  profileForm = $('profileForm');
setupUpdates({
  workers: navigator.serviceWorker,
  banner: $('accountUpdate'),
  button: $('applyUpdate'),
  page: document,
  version: CACHE_VERSION,
  reload: () => location.reload(),
  unavailable: () => {},
});
let leaving = false;
let user,
  profile,
  creating = false,
  photoURL;
const tell = (text) => {
  $('status').textContent = text;
};
function screen(name) {
  for (const key of ['gate', 'profile', 'recovery'])
    $(key).hidden = name !== key;
}
function listen(el, event, callback) {
  el.addEventListener(event, async (e) => {
    e.preventDefault();
    if (el.dataset.busy) return;
    el.dataset.busy = '1';
    try {
      await callback(e);
    } catch (error) {
      tell(errorMessage(error));
    } finally {
      delete el.dataset.busy;
    }
  });
}
function ask(title, detail, options, typed = false) {
  const dlg = $('choice');
  if (dlg.open) return Promise.resolve('');
  $('question').textContent = title;
  $('details').textContent = detail;
  $('answer').value = '';
  $('answer').hidden = !typed;
  $('choices').replaceChildren();
  dlg.returnValue = '';
  for (const [value, label] of options) {
    const button = document.createElement('button');
    button.type = 'submit';
    button.value = value;
    button.textContent = label;
    $('choices').append(button);
  }
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue), {
      once: true,
    });
    dlg.showModal();
  });
}
async function snapshot(id) {
  const db = await openStorage(databaseName(id));
  try {
    const doc = backupDocument(await db.snapshot(), Date.now());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(doc)], { type: 'application/json' }),
    );
    a.download =
      'estudometro-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } finally {
    db.close();
  }
}
async function wipe(id) {
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(databaseName(id));
    req.onsuccess = resolve;
    req.onerror = () => reject(req.error);
    req.onblocked = () =>
      tell('Feche as outras abas do Estudômetro para concluir a limpeza.');
  });
  forgetOwnProfile(id);
  localStorage.removeItem('estudo-sync:' + id);
  sessionStorage.removeItem('estudo-friends:' + id);
}
async function enter(id) {
  const old = localStorage.getItem(ownerKey);
  if (needsSwitch(old, id)) {
    const choice = await ask(
      'Outra conta usou este aparelho',
      'Para entrar, limpe os dados locais da conta anterior. Para exportá-los antes, volte e entre com a conta anterior.',
      [
        ['cancel', 'Entrar na conta anterior para exportar backup'],
        ['clear', 'Limpar este aparelho e entrar'],
      ],
    );
    if (choice !== 'clear') {
      await localSignOut(api);
      screen('gate');
      return;
    }
    await wipe(old);
  }
  localStorage.setItem(ownerKey, id);
  localStorage.setItem(modeKey, id);
  location.replace('./index.html');
}
$('signupMode').onclick = () => {
  creating = !creating;
  $('handleField').hidden = !creating;
  $('enter').textContent = creating ? 'Cadastrar' : 'Entrar';
  $('signupMode').textContent = creating ? 'Já tenho conta' : 'Criar conta';
  $('login').elements.password.autocomplete = creating
    ? 'new-password'
    : 'current-password';
  tell('');
};
listen($('login'), 'submit', async () => {
  const { email, password, username } = Object.fromEntries(
    new FormData($('login')),
  );
  if (creating && (!validName(username) || password.length < 10))
    throw Error(
      'Confira o username e use uma senha de pelo menos 10 caracteres.',
    );
  const data = checked(
    creating
      ? await api.auth.signUp({
          email,
          password,
          options: { data: { username } },
        })
      : await api.auth.signInWithPassword({ email, password }),
  );
  if (!data.session) {
    tell('Confira seu e-mail ou entre com a conta existente.');
    return;
  }
  await enter(data.user.id);
});
listen($('reset'), 'click', async () => {
  const email = $('login').elements.email;
  if (!email.reportValidity()) return;
  checked(
    await api.auth.resetPasswordForEmail(email.value, {
      redirectTo: new URL('./account.html?recovery=1', location.href).href,
    }),
  );
  tell('Se o e-mail estiver cadastrado, você receberá o link de recuperação.');
});
listen($('recoverForm'), 'submit', async () => {
  const data = checked(
    await api.auth.updateUser({
      password: $('recoverForm').elements.password.value,
    }),
  );
  await enter(data.user.id);
});
$('guest').onclick = async () => {
  await localSignOut(api);
  localStorage.setItem(modeKey, guest);
  location.replace('./index.html');
};
let pendingPhoto, photoGeneration=0, preparing=false, saving=false, loading=true;
let fallback=mascotImage('frog');
const profileMascots=mascotSelector(value=>{
  fallback=mascotImage(value);
  if(!photoURL&&!profile?.avatar_path)$('photo').src=fallback;
},profileForm,async(id,value)=>{
  const db=await openStorage(databaseName(id));
  try{await db.saveSetting('sessionMascot',value)}finally{db.close()}
});
const status=text=>{$('profileStatus').textContent=text};
function setPhoto(blob){
  if(photoURL)URL.revokeObjectURL(photoURL);
  photoURL=blob?URL.createObjectURL(blob):null;
  $('photo').src=photoURL||fallback;
}
function controls(){
  for(const field of profileForm.elements) field.disabled=loading||saving;
  $('saveProfile').disabled=loading||saving||preparing;
  $('saveProfile').textContent=saving?'Salvando…':'Salvar perfil';
}
function render(row){
  if(mode()!==user||cachedUser()!==user||row.id!==user)throw Error('A conta mudou. Entre novamente.');
  profile=row;
  profileMascots.profile(user,row);
  for(const key of ['username','display_name','bio','profile_visibility','share_level'])
    profileForm.elements[key].value=row[key]??'';
  $('count').textContent=(row.bio||'').length+'/280';
  try {saveOwnProfile(user,row)} catch { /* O perfil já está no servidor. */ }
}
async function load(){
  screen('profile');loading=true;controls();
  try{
    const cached=readOwnProfile(user);
    if(cached)render(cached);
    if(navigator.onLine)render(checked(await api.from('profiles').select('*').eq('id',user).single()));
    else status('Sem conexão. As alterações de perfil precisam de internet.');
    if(profile?.avatar_path && navigator.onLine){
      const token=photoGeneration;
      api.storage.from('avatars').download(profile.avatar_path).then(({data,error})=>{
        if(!error && token===photoGeneration)setPhoto(data);
      }).catch(()=>{});
    }
  }catch(error){status(errorMessage(error))}
  finally{loading=false;controls()}
}
profileForm.elements.bio.oninput=e=>{$('count').textContent=e.target.value.length+'/280'};
profileForm.addEventListener('invalid',e=>status('Confira o campo '+(e.target.labels?.[0]?.textContent.trim()||'indicado')+'.'),true);
profileForm.addEventListener('submit',async e=>{
  e.preventDefault();
  if(saving||preparing||loading)return;
  if(!navigator.onLine){status('Sem conexão. Reconecte para salvar o perfil.');return}
  const data=Object.fromEntries(new FormData(profileForm));
  saving=true;controls();status('Salvando perfil…');
  try{
    const row=await saveProfile(api,user,data,pendingPhoto);
    render(row);pendingPhoto=undefined;status('Perfil salvo.');
  }catch(error){status(errorMessage(error))}
  finally{saving=false;controls()}
});
async function preparePhoto(file) {
  if (!file) return;
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 16 * 1024 * 1024
  )
    throw Error('Selecione uma imagem JPEG, PNG ou WebP de até 16 MB.');
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const side = Math.min(img.width, img.height);
  canvas
    .getContext('2d')
    .drawImage(
      img,
      (img.width - side) / 2,
      (img.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
  img.close();
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.86),
  );
  if (!blob || blob.size > 1048576)
    throw Error('Não foi possível preparar a foto.');
  return blob;
}
$('file').addEventListener('change',async e=>{
  const file=e.target.files[0];if(!file)return;
  e.target.value='';
  const token=++photoGeneration;preparing=true;controls();status('Preparando foto…');
  try{
    const blob=await preparePhoto(file);
    if(token!==photoGeneration)return;
    pendingPhoto=blob;setPhoto(blob);status('Foto pronta. Toque em Salvar perfil.');
  }catch(error){if(token===photoGeneration)status(errorMessage(error))}
  finally{if(token===photoGeneration){preparing=false;controls()}}
});
$('removePhoto').onclick=()=>{
  ++photoGeneration;preparing=false;pendingPhoto=null;
  setPhoto(null);controls();status('A foto será removida ao salvar o perfil.');
};
addEventListener('pageshow', () => {
  if (!leaving && user && (mode() !== user || cachedUser() !== user))
    location.replace('./account.html');
});
addEventListener('storage', () => {
  if (!leaving && user && (mode() !== user || cachedUser() !== user))
    location.replace('./account.html');
});
let logoutAttempt;
function leave(){
  if(!logoutAttempt)logoutAttempt=confirmLogout().finally(()=>{logoutAttempt=null});
  return logoutAttempt;
}
async function confirmLogout() {
  async function hasLocalOnly(){
    const db=await openStorage(databaseName(user));
    try{
      const [pending,rejected,active,snapshot]=await Promise.all([db.replication.pending(),db.replication.rejectedCount(),db.getActive(),db.snapshot()]);
      return Boolean(active||snapshot.question_logs.some(q=>q.is_sample)||pending.length||rejected||['subjects','sessions','exams'].some(name=>snapshot[name].some(row=>row.isExample)));
    }finally{db.close()}
  }
  // Em caso de dúvida, ofereça manter os dados ou exportar antes de sair.
  const localOnly=()=>withDeadline(hasLocalOnly(),1800).catch(()=>true);
  if(navigator.onLine && globalThis.flushAccount && await localOnly()){
    try{await withDeadline(globalThis.flushAccount(),1500)}catch{/* A fila é conferida abaixo. */}
  }
  let choice;
  const cleanExit=!await localOnly();
  if(cleanExit){
    choice=await ask('Sair da conta neste aparelho?','Seus dados já estão salvos na nuvem.',[['cancel','Cancelar'],['clear','Sair']]);
    if(choice!=='clear')return;
    if(await localOnly())return confirmLogout();
  }else{
    do{
      choice=await ask('Encerrar sessão','Há dados somente neste aparelho. Você pode exportar uma cópia antes de sair.',[['cancel','Cancelar'],['backup','Exportar backup'],['keep','Sair e manter dados'],['clear','Sair e apagar dados locais']]);
      if(choice==='backup')await snapshot(user);
    }while(choice==='backup');
    if(!['clear','keep'].includes(choice))return;
  }
  const id=user;
  leaving=true;
  try{
    if(navigator.onLine)await withDeadline(writePresence(api,id,null),650).catch(()=>{});
    await localSignOut(api);
    if(choice==='clear' && (!cleanExit || !await localOnly())){
      try{
        await withDeadline(wipe(id),1500);
        localStorage.removeItem(ownerKey);
      }catch{sessionStorage.setItem('logout-cleanup','1')}
    }
  }finally{
    user=null;profile=null;location.replace('./account.html');
  }
}
listen($('logout'), 'click', leave);
listen($('erase'), 'click', async () => {
  if (
    !profile ||
    (await ask(
      'Excluir a conta e todos os dados?',
      'Essa exclusão é permanente em todos os aparelhos.',
      [
        ['cancel', 'Cancelar'],
        ['next', 'Continuar'],
      ],
    )) !== 'next'
  )
    return;
  if (
    (await ask(
      'Confirme seu username',
      'Digite o username para excluir definitivamente.',
      [
        ['cancel', 'Cancelar'],
        ['delete', 'Excluir definitivamente'],
      ],
      true,
    )) !== 'delete' ||
    $('answer').value !== profile.username
  )
    return;
  checked(await api.rpc('est_prepare_delete', { handle: profile.username }));
  checked(await api.storage.from('avatars').remove([user + '/avatar']));
  checked(await api.rpc('est_delete_account'));
  leaving = true;
  await localSignOut(api);
  await wipe(user);
  localStorage.removeItem(ownerKey);
  location.replace('./account.html');
});
const recovery =
  new URLSearchParams(location.search).has('recovery') ||
  location.hash.includes('type=recovery');
api.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') screen('recovery');
});
try {
  if (recovery) {
    await api.auth.getSession();
    screen('recovery');
  } else if (mode() && mode() !== guest && mode() === cachedUser()) {
    user = mode();
    globalThis.flushAccount = async () => {
      const db = await openStorage(databaseName(user));
      try {
        await synchronizer(api, db, user).sync();
      } finally {
        db.close();
      }
    };
    if (location.search === '?logout') {
      screen('profile');
      await leave();
      if(!leaving)await load();
    } else await load();
  } else {
    screen('gate');
    if(sessionStorage.getItem('logout-cleanup')){
      sessionStorage.removeItem('logout-cleanup');
      tell('Você saiu da conta. A limpeza dos dados deste aparelho não foi confirmada. Feche outras abas do Estudômetro.');
    }
  }
} catch (e) {
  tell(errorMessage(e));
}
