import { checked, errorMessage } from './account-state.js';
const $ = (id) => document.getElementById(id);
function el(tag, text) {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  return item;
}
const hours = (v) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(
    (v || 0) / 3600000,
  ) + ' h';
export function friendsPage(api, owner) {
  const cacheKey = 'estudo-friends:' + owner;
  let chart,
    generation = 0,
    active = false,
    interval,
    busy = false,
    queued = false,
    channel,
    chosen = null;
  // Cache somente nesta aba, separado por conta. Revalidar antes de exibir online.
  function snapshot() {
    try {
      return JSON.parse(sessionStorage.getItem(cacheKey)) || {};
    } catch {
      return {};
    }
  }
  const save = (data) => sessionStorage.setItem(cacheKey, JSON.stringify(data));
  const status = (text) => {
    $('friendsStatus').textContent = text;
  };
  const rpc = async (name, args) => checked(await api.rpc(name, args));
  function clearDetail() {
    chart?.destroy();
    chart = null;
    $('friendCompare').replaceChildren();
  }
  function button(text, action) {
    const b = el('button', text);
    b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      try {
        await action();
      } catch (e) {
        status(errorMessage(e));
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }
  async function action(id, verb) {
    await rpc('est_friend_action', { target: id, action: verb });
    ++generation;
    chosen = null;
    clearDetail();
    sessionStorage.removeItem(cacheKey);
    $('foundFriend').replaceChildren();
    $('friendRows').replaceChildren();
    await refresh();
  }
  function card(p, actions, token) {
    const row = el('article'),
      img = el('img');
    img.className = 'friendPhoto';
    img.alt = '';
    img.src = './assets/avatar/frog-0-base.svg';
    row.append(
      img,
      el('h3', p.display_name || p.username),
      el('small', '@' + p.username),
    );
    if (p.bio) row.append(el('p', p.bio));
    if (p.avatar_path && navigator.onLine) {
      api.storage
        .from('avatars')
        .download(p.avatar_path)
        .then(({ data, error }) => {
          if (error || !active || token !== generation || !row.isConnected)
            return;
          const url = URL.createObjectURL(data);
          img.onload = img.onerror = () => URL.revokeObjectURL(url);
          img.src = url;
        })
        .catch(() => {});
    }
    for (const [label, verb] of actions)
      row.append(
        button(label, () =>
          verb === 'compare' ? compare(p) : action(p.id, verb),
        ),
      );
    return row;
  }
  function listing(rows, token) {
    const host = $('friendRows');
    host.replaceChildren();
    for (const [label, match, actions] of [
      [
        'Amigos',
        (r) => r.status === 'accepted',
        [
          ['Comparar', 'compare'],
          ['Remover', 'remove'],
          ['Bloquear', 'block'],
        ],
      ],
      [
        'Pedidos recebidos',
        (r) => r.status === 'pending' && r.incoming,
        [
          ['Aceitar', 'accept'],
          ['Recusar', 'decline'],
          ['Bloquear', 'block'],
        ],
      ],
      [
        'Pedidos enviados',
        (r) => r.status === 'pending' && !r.incoming,
        [
          ['Cancelar pedido', 'cancel'],
          ['Bloquear', 'block'],
        ],
      ],
    ]) {
      host.append(el('h3', label));
      const items = rows.filter(match);
      if (!items.length)
        host.append(
          el(
            'p',
            label === 'Amigos'
              ? 'Você ainda não tem amigos aqui.'
              : 'Nenhum pedido.',
          ),
        );
      for (const r of items) host.append(card(r.profile, actions, token));
    }
  }
  async function display(pair, name, token) {
    clearDetail();
    const host = $('friendCompare');
    host.append(el('h3', 'Comparação com ' + name));
    if (!pair) {
      host.append(
        el(
          'p',
          'Comparação indisponível pelas configurações de compartilhamento.',
        ),
      );
      return;
    }
    const { me, friend } = pair;
    const total = (p) => Object.values(p.days).reduce((a, b) => a + b, 0);
    for (const [label, a, b] of [
      ['Hoje', me.today, friend.today],
      ['Semana', me.week, friend.week],
      ['Últimos 30 dias', total(me), total(friend)],
    ])
      host.append(
        el(
          'p',
          label +
            ' · Você ' +
            hours(a) +
            ' · ' +
            name +
            ' ' +
            hours(b) +
            (label === 'Semana'
              ? ' · ' +
                (a === b
                  ? 'Empate'
                  : a > b
                    ? 'Você estudou mais'
                    : name + ' estudou mais')
              : ''),
        ),
      );
    host.append(
      el(
        'p',
        'Dias consecutivos · Você ' +
          me.streak +
          ' · ' +
          name +
          ' ' +
          friend.streak,
      ),
    );
    if (!total(friend))
      host.append(
        el('p', 'Seu amigo ainda não registrou tempo nos últimos 30 dias.'),
      );
    const dates = Array.from({ length: 30 }, (_, i) =>
      new Date(Date.parse(me.end_day + 'T12:00:00Z') - (29 - i) * 86400000)
        .toISOString()
        .slice(0, 10),
    );
    const plot = el('div');
    plot.className = 'comparePlot';
    const canvas = el('canvas');
    canvas.setAttribute(
      'aria-label',
      'Horas estudadas nos últimos trinta dias',
    );
    plot.append(canvas);
    host.append(plot);
    const detail = el('details');
    detail.append(el('summary', 'Quem estudou mais em cada dia'));
    for (const d of dates) {
      const a = me.days[d] || 0,
        b = friend.days[d] || 0;
      detail.append(
        el(
          'p',
          d.split('-').reverse().join('/') +
            ' · ' +
            (a === b ? 'Empate' : a > b ? 'Você' : name) +
            ' · ' +
            hours(a) +
            ' / ' +
            hours(b),
        ),
      );
    }
    host.append(detail);
    if (Array.isArray(friend.subjects)) {
      const subjects = el('details');
      subjects.append(el('summary', 'Tempo por matéria nos últimos 30 dias'));
      for (const [who, rows] of [
        ['Você', me.subjects],
        [name, friend.subjects],
      ])
        for (const r of rows || [])
          subjects.append(el('p', who + ' · ' + r.name + ' · ' + hours(r.ms)));
      host.append(subjects);
    }
    await import('../vendor/chart.umd.js');
    if (token !== generation || !canvas.isConnected) return;
    chart = new globalThis.Chart(canvas, {
      type: 'line',
      data: {
        labels: dates.map((d) => d.slice(8) + '/' + d.slice(5, 7)),
        datasets: [
          [me, 'Você', '#eac89b'],
          [friend, name, '#74aaff'],
        ].map(([p, label, borderColor]) => ({
          label,
          borderColor,
          data: dates.map((d) => (p.days[d] || 0) / 3600000),
          pointRadius: 1,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
          y: { beginAtZero: true, title: { display: true, text: 'Horas' } },
        },
      },
    });
  }
  async function compare(p) {
    chosen = p;
    const token = ++generation;
    clearDetail();
    const data = snapshot();
    const pair = navigator.onLine
      ? await rpc('est_compare', { target: p.id })
      : data.detail?.id === p.id
        ? data.detail.pair
        : null;
    if (token !== generation || !active) return;
    if (navigator.onLine)
      save({ ...data, detail: pair ? { id: p.id, pair } : null });
    await display(pair, p.display_name || p.username, token);
  }
  async function refresh() {
    if (!active) return;
    if (busy) {
      queued = true;
      return;
    }
    busy = true;
    const token = generation;
    try {
      let data = snapshot();
      if (navigator.onLine) {
        const rows = await rpc('est_friends');
        if (token !== generation || !active) return;
        data = { rows, at: Date.now(), detail: null };
        save(data);
        $('foundFriend').replaceChildren();
        status('');
      } else
        status(
          data.at
            ? 'Offline · última consulta em ' +
                new Date(data.at).toLocaleString('pt-BR')
            : 'Offline · sem consulta guardada.',
        );
      listing(data.rows || [], generation);
      if (chosen) {
        const row = data.rows?.find(
          (r) => r.profile.id === chosen.id && r.status === 'accepted',
        );
        if (row) await compare(row.profile);
        else {
          chosen = null;
          clearDetail();
        }
      }
    } catch (e) {
      if (active) {
        $('friendRows').replaceChildren();
        clearDetail();
        status(errorMessage(e));
      }
    } finally {
      busy = false;
      if (queued) {
        queued = false;
        queueMicrotask(refresh);
      }
    }
  }
  $('friendSearch').onsubmit = async (e) => {
    e.preventDefault();
    const token = ++generation,
      host = $('foundFriend');
    host.replaceChildren();
    try {
      const p = await rpc('est_find', { handle: $('friendName').value.trim() });
      if (!active || token !== generation) return;
      if (!p || p.id === owner) {
        host.textContent = 'Nenhum perfil disponível.';
        return;
      }
      host.append(card(p, [['Enviar pedido', 'request']], token));
      if (p.share_level && p.share_level !== 'none') {
        const totals = await rpc('est_totals', { target: p.id });
        if (totals && token === generation && active)
          host.append(el('p', 'Estudo nesta semana · ' + hours(totals.week)));
      }
    } catch (error) {
      status(errorMessage(error));
    }
  };
  addEventListener('online', refresh);
  addEventListener('offline', refresh);
  addEventListener('focus', refresh);
  function invalidate() {
    if (!active) return;
    ++generation;
    clearDetail();
    sessionStorage.removeItem(cacheKey);
    $('friendRows').replaceChildren();
    $('foundFriend').replaceChildren();
    refresh();
  }
  async function subscribe() {
    await api.realtime.setAuth();
    if (!active || channel) return;
    channel = api
      .channel('estudo:' + owner, { config: { private: true } })
      .on('broadcast', { event: 'refresh' }, invalidate)
      .subscribe();
  }
  return (visible) => {
    active = visible;
    ++generation;
    clearInterval(interval);
    clearDetail();
    chosen = null;
    $('foundFriend').replaceChildren();
    $('friendRows').replaceChildren();
    if (channel) {
      api.removeChannel(channel).catch(() => {});
      channel = null;
    }
    if (active) {
      subscribe().catch(() => {});
      refresh();
      interval = setInterval(() => {
        if (!document.hidden) refresh();
      }, 30000);
    }
  };
}
