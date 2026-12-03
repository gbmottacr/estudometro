const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export async function configureMotion(db) {
  const select = document.getElementById('motionMode');
  select.value = await db.getSetting('motionMode') ?? 'auto';
  function apply() {
    const automatic = select.value === 'auto';
    const mode = automatic ? (reduced.matches ? 'reduced' : 'full') : select.value;
    if(document.documentElement.dataset.motion!==mode)document.documentElement.dataset.motion=mode;
    document.getElementById('motionStatus').textContent =
      (automatic ? 'Preferência do sistema: ' : 'Modo ativo: ') +
      (mode === 'full' ? 'animações ligadas.' : 'animações reduzidas.');
  }
  select.onchange = async () => {
    apply();
    try { await db.saveSetting('motionMode', select.value); }
    catch { document.getElementById('motionStatus').textContent += ' Falha ao guardar a preferência.'; }
  };
  reduced.addEventListener('change', apply);
  apply();
  return value=>{select.value=value ?? 'auto';apply();};
}

export function renderDigits(timer, value) {
  if (timer.textContent === value) return;
  const digits = [...value];
  if (timer.children.length !== digits.length) {
    timer.replaceChildren(...digits.map(() => document.createElement('span')));
  }
  timer.setAttribute('aria-label', value);
  digits.forEach((digit, index) => {
    const previous = timer.children[index];
    if (previous.textContent === digit) return;
    const next = document.createElement('span');
    next.setAttribute('aria-hidden', 'true');
    if (previous.textContent) next.className = 'changed';
    next.textContent = digit;
    previous.replaceWith(next);
  });
}

export function positionIndicator() {
  const button = document.querySelector('nav [aria-current]');
  const nav = button.parentElement;
  nav.style.setProperty('--indicator-x', button.offsetLeft + 'px');
  nav.style.setProperty('--indicator-y', button.offsetTop + 'px');
  nav.style.setProperty('--indicator-width', button.offsetWidth + 'px');
  nav.style.setProperty('--indicator-height', button.offsetHeight + 'px');
}

export function animateViewport(records) {
  const card = records[0].target;
  const full = card.classList.contains('full');
  if (!records.some(r => r.oldValue?.split(' ').includes('full') !== full)) return;
  const center = card.querySelector('.center');
  const style = getComputedStyle(center);
  const frames = document.documentElement.dataset.motion === 'reduced' ? [{opacity:.35},{opacity:1}] : [
    {opacity: 0.65, transform: full ? 'scale(.94)' : 'scale(1.045)'},
    {opacity: 1, transform: 'scale(1)'}
  ];
  center.animate(frames, {duration: parseFloat(style.getPropertyValue('--motion-enter')), easing: style.getPropertyValue('--motion-ease').trim()});
}
