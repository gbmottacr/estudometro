import {mascotImage,resolveMascot} from './mascots.js';
import { periodMetrics } from './study-block.js';
import { checked, errorMessage, readOwnProfile } from './account-state.js';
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
export function friendsPage(api, owner, currentLive) {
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
        if (dialog.open) $('friendCompare').textContent = errorMessage(e);
        else status(errorMessage(e));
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
  function updateClocks() {
    for (const badge of document.querySelectorAll('[data-live-start]')) {
      const ms = Date.now() - Number(badge.dataset.liveStart);
      if (!navigator.onLine || ms > 43200000) {
        badge.remove();
        continue;
      }
      const sec = Math.max(0, Math.floor(ms / 1000));
      badge.querySelector('time').textContent = [
        Math.floor(sec / 3600),
        Math.floor(sec / 60) % 60,
        sec % 60,
      ]
        .map((n) => String(n).padStart(2, '0'))
        .join(':');
    }
  }
  function liveBadge(p) {
    const start = Date.parse(p.active_session_started_at);
    if (
      !navigator.onLine ||
      !(start >= Date.now() - 43200000) ||
      start > Date.now() + 1000
    )
      return null;
    const badge = el('span', 'Estudando agora');
    badge.className = 'liveBadge';
    badge.dataset.liveStart = start;
    if (p.active_subject_name) {
      const subject = el('span', p.active_subject_name);
      if (/^#[a-f0-9]{6}$/i.test(p.active_subject_color))
        subject.style.borderLeft = '4px solid ' + p.active_subject_color;
      badge.append(subject);
    }
    badge.append(el('time'));
    return badge;
  }
  function card(p, actions, token) {
    const row = el('article'),
      img = el('img');
    img.className = 'friendPhoto';
    img.alt = '';
    img.src = mascotImage(p.session_mascot,p.mascot_stage);
    const identity = el('div'),
      info = el('div'),
      buttons = el('div');
    row.className = 'friendRow';
    identity.className = 'friendIdentity';
    buttons.className = 'friendActions';
    info.append(
      el('h3', p.display_name || p.username),
      el('small', '@' + p.username),
    );
    if (p.bio) info.append(el('p', p.bio));
    const badge = liveBadge(p);
    if (badge) info.append(badge);
    identity.append(img, info);
    row.append(identity, buttons);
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
      buttons.append(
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
  const dialog = $('compareDialog');
  let period = 7;
  $('closeCompare').onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      dialog.close();
  };
  dialog.onclose = () => {
    chosen = null;
    ++generation;
    clearDetail();
  };
  async function display(pair, p, token) {
    clearDetail();
    const host = $('friendCompare'),
      own = { ...readOwnProfile(owner), ...currentLive() },
      people = el('div');
    own.session_mascot=resolveMascot(own,localStorage.getItem('estudometro_mascot:'+owner));
    own.mascot_stage=Number(document.getElementById('sessionAvatar')?.dataset.stage)||0;
    people.className = 'comparePeople';
    for (const [person, fallback] of [
      [own, 'Você'],
      [p, 'Amigo'],
    ]) {
      const box = el('div'),
        img = el('img');
      img.alt = '';
      img.className = 'friendPhoto';
      img.src = mascotImage(person.session_mascot,person.mascot_stage);
      box.append(
        img,
        el('strong', person.display_name || person.username || fallback),
        el('small', person.username ? '@' + person.username : ''),
      );
      const badge = liveBadge(person);
      if (badge) box.append(badge);
      if (person.avatar_path && navigator.onLine)
        api.storage
          .from('avatars')
          .download(person.avatar_path)
          .then(({ data, error }) => {
            if (error || !img.isConnected || token !== generation) return;
            const url = URL.createObjectURL(data);
            img.onload = img.onerror = () => URL.revokeObjectURL(url);
            img.src = url;
          })
          .catch(() => {});
      people.append(box);
    }
    host.append(people);
    updateClocks();
    if (!pair) {
      host.append(
        el(
          'p',
          'Comparação indisponível pelas configurações de privacidade ou sem dados guardados.',
        ),
      );
      return;
    }
    const tabs = el('div'),
      metrics = el('div');
    tabs.className = 'periodTabs';
    metrics.className = 'compareMetrics';
    host.append(tabs, metrics);
    async function drawQuestions(section,days){
      section.append(el('h3','Questões'));
      const message=el('p',navigator.onLine?'Consultando questões…':'Conecte-se para comparar questões.');
      section.append(message);
      if(!navigator.onLine)return;
      try{
        const data=await rpc('get_friend_question_stats',{target:p.id,period_days:days});
        if(!section.isConnected||token!==generation)return;
        if(!data){message.textContent='Comparação indisponível pelas configurações de privacidade.';return}
        message.remove();
        const cols=el('div');cols.className='metricSides';
        for(const [side,label] of [[data.me,'Você'],[data.friend,p.display_name||p.username]]){
          const col=el('div');col.append(el('h4',label),el('strong',side.total+' questões feitas'));
          const rate=(correct,total)=>total?(100*correct/total).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—';
          col.append(el('p','Taxa de acerto: '+rate(side.correct,side.total)));
          if(p.share_level==='subjects'&&Array.isArray(side.subjects)){
            for(const row of side.subjects)col.append(el('p',row.name+' · '+row.total+' feitas · '+rate(row.correct,row.total)));
          }
          cols.append(col);
        }
        section.append(cols);
      }catch{
        if(section.isConnected)message.textContent='Não foi possível consultar as questões neste momento.';
      }
    }
    function draw() {
      metrics.replaceChildren();
      for (const tab of tabs.children)
        tab.setAttribute('aria-pressed', String(Number(tab.value) === period));
      const sides = [
        periodMetrics(pair.me, period),
        periodMetrics(pair.friend, period),
      ];
      for (const [key, label] of [
        ['total', 'Tempo total estudado'],
        ['average', 'Média diária'],
        ['active', 'Dias ativos'],
      ]) {
        const article = el('article');
        article.append(el('h3', label));
        const cols = el('div');
        cols.className = 'metricSides';
        sides.forEach((side, i) => {
          const col = el('div'),
            bar = el('progress');
          bar.max = Math.max(1, ...sides.map((x) => x[key]));
          bar.value = side[key];
          col.classList.toggle('leading', side[key] > sides[1 - i][key]);
          col.append(
            el('small', i ? p.display_name || p.username : 'Você'),
            el(
              'strong',
              key === 'active' ? String(side[key]) : hours(side[key]),
            ),
            bar,
          );
          cols.append(col);
        });
        article.append(cols);
        metrics.append(article);
      }
      if (p.share_level === 'subjects') {
        const cols = el('div');
        cols.className = 'metricSides';
        sides.forEach((side, i) => {
          const col = el('div');
          col.append(el('h4', i ? p.display_name || p.username : 'Você'));
          for (const r of side.subjects) {
            const line = el('p', r.name + ' · ' + hours(r.ms));
            line.className = 'subjectLine';
            if (/^#[0-9a-f]{6}$/i.test(r.color))
              line.style.borderColor = r.color;
            col.append(line);
          }
          if (!side.subjects.length)
            col.append(el('p', 'Sem estudo no período.'));
          cols.append(col);
        });
        metrics.append(el('h3', 'Por matéria'), cols);
      } else
        metrics.append(el('p', 'Este amigo compartilha apenas o tempo total.'));
      const section=el('article');metrics.append(section);void drawQuestions(section,period);
    }
    for (const [days, label] of [
      [1, 'Hoje'],
      [7, '7 dias'],
      [30, '30 dias'],
    ]) {
      const b = button(label, () => {
        period = days;
        draw();
      });
      b.value = days;
      tabs.append(b);
    }
    draw();
    const details = el('details');
    details.append(el('summary', 'Evolução e sequência de estudos'));
    for (const [label, who] of [
      ['Você', pair.me],
      [p.username, pair.friend],
    ])
      details.append(
        el(
          'p',
          label +
            ' · Semana: ' +
            hours(who.week) +
            ' · Sequência: ' +
            who.streak +
            ' dias',
        ),
      );
    details.append(
      el(
        'p',
        'Semana · ' +
          (pair.me.week === pair.friend.week
            ? 'Empate'
            : pair.me.week > pair.friend.week
              ? 'Você estudou mais'
              : p.username + ' estudou mais'),
      ),
    );
    const plot = el('div'),
      canvas = el('canvas');
    plot.className = 'comparePlot';
    plot.append(canvas);
    details.append(plot);
    host.append(details);
    const days = Array.from({ length: 30 }, (_, i) =>
      new Date(Date.parse(pair.me.end_day + 'T12:00:00Z') - (29 - i) * 86400000)
        .toISOString()
        .slice(0, 10),
    );
    details.ontoggle = async () => {
      if (!details.open || chart) return;
      await import('../vendor/chart.umd.js');
      if (!canvas.isConnected || token !== generation || chart) return;
      globalThis.Chart.defaults.color=window.studyTheme.color("text-muted");
      globalThis.Chart.defaults.borderColor=window.studyTheme.color("border");
      chart = new globalThis.Chart(canvas, {
        type: 'line',
        data: {
          labels: days.map((d) => d.slice(5)),
          datasets: [
            [pair.me, 'Você', window.studyTheme.color('accent')],
            [pair.friend, p.username, window.studyTheme.color('chart-alt')],
          ].map(([person, label, borderColor]) => ({
            label,
            borderColor,
            data: days.map((day) => (person.days[day] || 0) / 3600000),
          })),
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
        },
      });
    };
    for (const day of days) {
      const x = pair.me.days[day] || 0,
        y = pair.friend.days[day] || 0;
      details.append(
        el(
          'p',
          day.split('-').reverse().join('/') +
            ' · ' +
            (x === y ? 'Empate' : x > y ? 'Você' : p.username) +
            ' · ' +
            hours(x) +
            ' / ' +
            hours(y),
        ),
      );
    }
  }
  async function compare(p) {
    if (!dialog.open) {
      period = 7;
      dialog.showModal();
    }
    chosen = p;
    const token = ++generation;
    clearDetail();
    $('friendCompare').textContent = 'Consultando comparação…';
    const data = snapshot();
    const pair = navigator.onLine
      ? await rpc('est_compare', { target: p.id })
      : data.detail?.id === p.id
        ? data.detail.pair
        : null;
    if (token !== generation || !active) return;
    if (navigator.onLine)
      save({ ...data, detail: pair ? { id: p.id, pair } : null });
    await display(pair, p, token);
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
          $('friendCompare').textContent =
            'Perfil privado ou comparação indisponível.';
        }
      }
    } catch (e) {
      if (active) {
        if (dialog.open) dialog.close();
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
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') refresh();
      });
  }
  return (visible) => {
    active = visible;
    if (!visible && dialog.open) dialog.close();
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
      interval = setInterval(updateClocks, 1000);
    }
  };
}
