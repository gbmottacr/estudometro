import { checked, validName } from './account-state.js';

export async function saveProfile(api, owner, values, photo) {
  if (!validName(values.username)) throw Error('Username inválido.');
  const changes = {...values};
  const path = owner + '/avatar';
  if (photo instanceof Blob) {
    checked(await api.storage.from('avatars').upload(path, photo, {
      upsert: true, contentType: 'image/jpeg', cacheControl: '0'
    }));
    changes.avatar_path = path;
  } else if (photo === null) {
    checked(await api.storage.from('avatars').remove([path]));
    changes.avatar_path = null;
  }
  return checked(await api.from('profiles').update(changes).eq('id', owner).select().single());
}
