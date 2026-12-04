import { mode, guest } from './account-state.js';

const logKey = () => 'estudo-diagnostics:' + (mode() || guest);
function records() {
  try {
    return JSON.parse(sessionStorage.getItem(logKey()) || '[]');
  } catch {
    return [];
  }
}
function draw() {
  const list = document.getElementById('diagnosticList');
  if (list)
    list.textContent =
      records().join('\n') || 'Nenhum erro registrado nesta aba.';
}
export function diagnose(error, { action = false } = {}) {
  const message = String(error?.message || error || 'Falha inesperada').replace(
    /https?:\/\/\S+|[\w.-]+@[\w.-]+|[\w-]{24,}/g,
    '[…]',
  );
  try {
    sessionStorage.setItem(
      logKey(),
      JSON.stringify(
        [
          new Date().toLocaleString('pt-BR') + ' · ' + message.slice(0, 180),
          ...records(),
        ].slice(0, 12),
      ),
    );
  } catch {}
  draw();
  if (action) window.dispatchEvent(new CustomEvent('study-action-error'));
}
export function renderDiagnostics(doc, owner, profile) {
  const existing = doc.getElementById('diagnostics');
  if (
    !owner ||
    owner === guest ||
    profile?.id !== owner ||
    profile.is_admin !== true
  ) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const section = doc.createElement('article'),
    title = doc.createElement('h2'),
    list = doc.createElement('pre'),
    button = doc.createElement('button');
  section.id = 'diagnostics';
  title.textContent = 'Diagnóstico';
  list.id = 'diagnosticList';
  button.id = 'copyDiagnostic';
  button.textContent = 'Copiar diagnóstico';
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(records().join('\n'));
      button.textContent = 'Copiado';
    } catch {
      button.textContent = 'Selecione o texto para copiar';
    }
  };
  section.append(title, list, button);
  doc.getElementById('settings').prepend(section);
  list.textContent =
    records().join('\n') || 'Nenhum erro registrado nesta aba.';
}
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => diagnose(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => diagnose(e.reason));
  window.addEventListener('study-error', (e) => diagnose(e.detail));
}
