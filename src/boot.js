import './diagnostics.js';
import { mode, guest, cachedUser, modeKey, authKey, forgetOwnProfile } from './account-state.js';
const current = mode();
function allowed() {
  return (
    current &&
    current === mode() &&
    (current === guest || current === cachedUser())
  );
}
function leaveWorkspace(){
  if(current && current!==guest)forgetOwnProfile(current);
  location.replace('./account.html');
}
if (!allowed()) leaveWorkspace();
else {
  addEventListener('storage', (e) => {
    if ([modeKey, authKey, null].includes(e.key) && !allowed())
      leaveWorkspace();
  });
  addEventListener('pageshow', () => {
    if (!allowed()) leaveWorkspace();
  });
  document.body.hidden = false;
  await import('./app.js');
}
