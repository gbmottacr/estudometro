import {
  guest,
  mode,
  cachedUser,
  checked,
  readOwnProfile,
  saveOwnProfile,
} from './account-state.js';
import {resolveMascot,mascotImage} from './mascots.js';
import { diagnose, renderDiagnostics } from './diagnostics.js';

export function setupProfileHeader(owner, api, onProfile) {
  const header = document.getElementById('topProfile'),
    name = document.getElementById('topName'),
    handle = document.getElementById('topHandle'),
    photo = document.getElementById('topPhoto');

  const current = () =>
    mode() === owner && owner !== guest && cachedUser() === owner;
  function render() {
    const row = current() ? readOwnProfile(owner) : null;
    onProfile(current()?owner:null,row);
    renderDiagnostics(document, current() ? owner : null, row);
    name.textContent = current()
      ? 'Olá, ' + (row?.display_name || row?.username || 'estudante')
      : 'Entrar / criar conta';
    handle.textContent = row?.username ? '@' + row.username : '';
    header.setAttribute(
      'aria-label',
      current() ? 'Abrir meu perfil' : 'Entrar / criar conta',
    );
    photo.src =
      (row?.avatar_path && localStorage.getItem('miniatura:' + owner)) ||
      mascotImage(resolveMascot(row,localStorage.getItem('estudometro_mascot:'+owner)));
  }
  render();
  if (owner === guest) return async () => {};
  window.addEventListener('storage', (e) => {
    if (!e.key || ['perfil:' + owner, 'miniatura:' + owner,'estudometro_mascot:'+owner].includes(e.key))
      render();
  });
  window.addEventListener('pageshow', render);
  window.addEventListener('mascot-choice',render);
  return async function syncProfile() {
    if (!current()) return;
    let row;
    try{row = checked(
      await api.from('profiles').select('*').eq('id', owner).single(),
    );}catch(error){
      if(current()){const previous=readOwnProfile(owner);if(previous)saveOwnProfile(owner,{...previous,can_use_gon:false,unlocked_avatars:[]});render()}
      throw error;
    }
    if (!current()) return;
    saveOwnProfile(owner, row);
    if (!row.avatar_path) localStorage.removeItem('miniatura:' + owner);
    render();
    if (row.avatar_path) refreshPhoto(row).catch(diagnose);
  };
  async function refreshPhoto(row) {
    const { data, error } = await api.storage
      .from('avatars')
      .download(row.avatar_path);
    if (error || !data || !current()) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (!current() || readOwnProfile(owner)?.avatar_path !== row.avatar_path)
        return;
      try {
        localStorage.setItem('miniatura:' + owner, reader.result);
      } catch {}
      photo.src = reader.result;
    };
    reader.readAsDataURL(data);
  }
}
