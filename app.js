/* AI Deck Office — 대시보드 */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ORDER = { needs_approval: 0, working: 2, parked: 3, done: 4 };
const ST_LABEL = { needs_approval: '승인 대기', working: '진행 중', parked: '보류', done: '완료' };
const STATUSES = Object.keys(ORDER);
const MOBILE = () => innerWidth <= 820;
const SHORT = { 'competitor-watch': '경쟁사', 'chrome-plugin': '플러그인' };
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 불가 브라우저 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* 무시 */ } },
};
const DEFAULT_REPO = { owner: 'bruceyoutub-cyber', repo: 'ai-deck-hub' };
const HALL_BG = 'assets/lobbies/hall.webp';

const S = {
  demoData: null, cfg: null, sizes: {}, files: [], memos: [],
  route: { view: 'hall', id: null, sel: null },
  mode: 'demo', store: null, err: null, syncedAt: null, busy: false,
  castKey: null, showDone: false, memoFilter: 'open',
};

/* ---------- 시간 ---------- */
function nowKST() {
  const d = new Date(Date.now() + 9 * 3600e3);
  const p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} KST`;
}
const ago = s => {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(s || ''); if (!m) return s || '';
  const t = Date.UTC(+m[1], m[2] - 1, +m[3], m[4] - 9, +m[5]);
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return '방금'; if (min < 60) return `${min}분 전`; if (min < 1440) return `${Math.round(min / 60)}시간 전`;
  return `${Math.round(min / 1440)}일 전`;
};

const dueMs = s => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(s || ''); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], m[4] - 9, +m[5]) : NaN; };
const ALERT_LABEL = { 0: '정각', 5: '5분 전', 10: '10분 전', 30: '30분 전', 60: '1시간 전', 120: '2시간 전', 180: '3시간 전', 1440: '하루 전' };
const dueLabel = m => { const x = /^\d{4}-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(m.due_at); const al = (m.alerts || []).map(a => ALERT_LABEL[a] || a + '분 전');
  return (x ? `${+x[1]}/${+x[2]} ${x[3]}` : m.due_at) + (al.length ? ` · 알림 ${al.join(', ')}` : ''); };

/* ---------- 데이터 ---------- */
const company = id => S.cfg.companies.find(c => c.id === id);
const mission = id => S.cfg.missions.find(m => m.id === id);
const account = id => S.cfg.accounts.find(a => a.id === id) || { short: id, color: '#666', label: id };
const device = id => S.cfg.devices.find(d => d.id === id);
const myDevice = () => LS.get('deck.device');
const charName = (co, m) => ((company(co) || {}).character_names || {})[m] || (mission(m) || {}).character || m;
const sortTodos = list => list.sort((a, b) => (ORDER[a.t.status] ?? 9) - (ORDER[b.t.status] ?? 9)
  || (b.t.pinned ? 1 : 0) - (a.t.pinned ? 1 : 0)
  || (a.t.status === 'needs_approval' ? String(a.t.updated_at).localeCompare(String(b.t.updated_at)) // 오래 기다린 승인부터
    : String(b.t.updated_at).localeCompare(String(a.t.updated_at))));

function hero(co, mi) {
  const docs = S.files.filter(f => f.company === co && f.mission === mi);
  const todos = sortTodos(docs.flatMap(doc => (doc.todos || []).map(t => ({ t, doc }))));
  const open = todos.filter(x => x.t.status !== 'done');
  const need = open.filter(x => x.t.status === 'needs_approval');
  const memos = openMemos().filter(m => m.company === co && m.mission === mi);
  return { co, mi, docs, todos, open, need, memos, accs: [...new Set(docs.map(d => d.account))] };
}
function counts(filter = () => true) {
  const c = { needs_approval: 0, working: 0, parked: 0, done: 0 };
  S.files.filter(filter).forEach(f => (f.todos || []).forEach(t => { if (t.status in c) c[t.status]++; }));
  return c;
}
const chip = c => { const h = c.colors.main.replace('#', ''), n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  const l = (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  return `--c:${c.colors.main};--a:${c.colors.accent};--t:${l > 0.6 ? '#2a2118' : '#fff'}`; };
function guessMission(text) {
  const t = String(text).toLowerCase(); let best = null, score = 0;
  S.cfg.missions.forEach(m => { const n = (m.keywords || []).filter(k => t.includes(String(k).toLowerCase())).reduce((a, k) => a + k.length, 0); if (n > score) { score = n; best = m.id; } });
  return best;
}
const openMemos = () => S.memos.filter(m => !m.done);

// 임무 캐릭터 그림: 기본 10명은 characters/, 새 임무는 그 회사 대표의 다른 의상(outfits)
function charArt(c, mi) {
  const m = mission(mi) || {};
  if (m.outfit) {
    const k = `${c.art}-${m.outfit}`, o = (S.sizes._outfits || {})[k];
    if (o) return { img: `assets/leaders/outfits/${k}.webp`, size: o };
    mi = m.fallback || 'spare';
  }
  return { img: `assets/characters/${c.art}/${mi}.webp`, size: (S.sizes[c.art] || {})[mi] || [260, 620] };
}

/* ---------- 문장(紋章) ---------- */
function crest(c) {
  const t = c.crest || c.label.slice(0, 3);
  return `<svg viewBox="0 0 46 54"><defs><linearGradient id="g${c.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient></defs>
  <path d="M3 3h40v26c0 12-9 19-20 23C12 48 3 41 3 29z" fill="${c.colors.main}"/><path d="M3 3h40v26c0 12-9 19-20 23C12 48 3 41 3 29z" fill="url(#g${c.id})" stroke="${c.colors.accent}" stroke-width="2.5"/>
  <path d="M23 3v49M3 22h40" stroke="${c.colors.accent}" stroke-opacity=".35" stroke-width="1.4"/>
  <text x="23" y="30" text-anchor="middle" font-family="Cinzel,serif" font-weight="700" font-size="${t.length > 2 ? 12 : 15}" fill="#fff">${esc(t)}</text></svg>`;
}
const GUILD_CREST = `<svg viewBox="0 0 46 54"><path d="M3 3h40v26c0 12-9 19-20 23C12 48 3 41 3 29z" fill="#2a2016" stroke="#e2bf7a" stroke-width="2.5"/><path d="M23 11l3.2 7.4 8 .7-6 5.3 1.8 7.8L23 28l-7 4.2 1.8-7.8-6-5.3 8-.7z" fill="#e2bf7a"/><path d="M14 38h18" stroke="#e2bf7a" stroke-width="2"/></svg>`;

/* ---------- 배경 ---------- */
function setBackground(url) {
  const a = $('#bg'), b = $('#bg2');
  if (a.dataset.url === url || b.dataset.url === url) return;
  b.dataset.url = url;
  const img = new Image();
  img.onload = () => {
    if (b.dataset.url !== url) return;
    b.style.backgroundImage = `url("${url}")`; b.style.opacity = 1;
    setTimeout(() => { a.style.backgroundImage = b.style.backgroundImage; a.dataset.url = url; b.style.opacity = 0; b.dataset.url = ''; }, 720);
  };
  img.src = url;
}

/* ---------- 무대에 세울 캐릭터 목록 ---------- */
function cast() {
  const { view, id } = S.route;
  if (view === 'hall') {
    return S.cfg.companies.map(c => {
      const fl = f => f.company === c.id, n = counts(fl);
      const all = sortTodos(S.files.filter(fl).flatMap(doc => (doc.todos || []).map(t => ({ t, doc })))).filter(x => x.t.status !== 'done');
      const sz = (S.sizes._leaders || {})[c.art] || [280, 610];
      const ms = openMemos().filter(m => m.company === c.id);
      const hh = 1000 * (c.height || 0.75); // 키 = 수익 순 (설정의 height)
      return { key: c.id, co: c.id, img: c.leader, w: Math.round(sz[0] / sz[1] * hh), h: Math.round(hh), label: c.label, short: c.short || c.label, tags: [],
        open: all.length + ms.length, need: n.needs_approval, top: all[0]?.t.title || (ms[0] && '📜 ' + ms[0].text), name: `${c.label} 대표` };
    });
  }
  const list = view === 'co' ? S.cfg.missions.map(m => [id, m.id]) : S.cfg.companies.map(c => [c.id, id]);
  return list.map(([co, mi]) => {
    const h = hero(co, mi), c = company(co), m = mission(mi);
    const art = charArt(c, mi), sz = art.size;
    return { key: `${co}:${mi}`, co, mi, img: art.img, w: sz[0], h: sz[1],
      label: view === 'co' ? m.label : c.label, short: view === 'co' ? (SHORT[mi] || m.label) : c.label,
      tags: h.accs.map(a => account(a)), open: h.open.length + h.memos.length, need: h.need.length,
      top: (h.need[0] || h.open[0])?.t.title || (h.memos[0] && '📜 ' + h.memos[0].text), name: charName(co, mi) };
  });
}

/* ---------- 그리기 ---------- */
function render() {
  const { view, id } = S.route;
  const stage = $('#stage');
  stage.dataset.view = view;
  document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.view === view || (view === 'co' && b.dataset.view === 'hall')));
  $('#back').hidden = view === 'hall' || view === 'all' || view === 'device' || view === 'mission';
  $('#memoCount').textContent = openMemos().length || '';
  $('#connDot').className = S.mode === 'github' ? (S.err ? 'bad' : 'ok') : '';
  const c = view === 'co' ? company(id) : null;
  let n;
  if (c) {
    document.title = `${c.label} · AI Deck Office`;
    setBackground(c.lobby);
    $('#crest').innerHTML = crest(c); $('#title').textContent = c.label;
    $('#sub').textContent = `임무 담당 10명 · 캐릭터를 누르면 할 일이 열립니다`;
    n = counts(f => f.company === id);
  } else {
    document.title = 'AI Deck Office';
    setBackground(HALL_BG);
    $('#crest').innerHTML = GUILD_CREST;
    const m = view === 'mission' && mission(id);
    $('#title').textContent = view === 'hall' ? 'GUILD HALL' : view === 'all' ? 'ALL QUESTS' : view === 'device' ? 'THIS DEVICE' : 'MISSION';
    $('#sub').textContent = view === 'hall' ? '회사 7곳의 대표 · 대표를 누르면 그 회사 로비로 갑니다'
      : view === 'all' ? '모든 회사의 승인 대기를 오래 기다린 순서로'
      : view === 'device' ? (device(myDevice())?.label || '기기를 골라 주세요') + '에서 할 일과 메모'
      : `${m.label} 담당 ${S.cfg.companies.length}명 · 회사별 ${m.label} 보고`;
    n = view === 'mission' ? counts(f => f.mission === id) : view === 'device' ? deviceCounts() : counts();
  }
  $('#tally').innerHTML = `<div class="w">승인 필요 <b>${n.needs_approval}</b></div><div>진행 중 <b>${n.working}</b></div><div class="opt">보류 <b>${n.parked}</b></div><div class="opt">완료 <b>${n.done}</b></div>`;

  // 고르기 줄
  if (view === 'co') {
    $('#houses').innerHTML = S.cfg.companies.map(x => {
      const k = counts(f => f.company === x.id).needs_approval;
      return `<button data-go="co/${x.id}" class="${x.id === id ? 'on' : ''}" style="--c:${x.colors.main};--a:${x.colors.accent}"><i></i>${esc(x.label)}${k ? `<em>${k}</em>` : ''}</button>`;
    }).join('');
  } else if (view === 'mission') {
    $('#houses').innerHTML = S.cfg.missions.map(x => {
      const k = counts(f => f.mission === x.id).needs_approval;
      return `<button data-go="mission/${x.id}" class="${x.id === id ? 'on' : ''} mi">${esc(MOBILE() ? (SHORT[x.id] || x.label) : x.label)}${k ? `<em>${k}</em>` : ''}</button>`;
    }).join('');
  } else $('#houses').innerHTML = '';
  $('#houses').hidden = !(view === 'co' || view === 'mission');
  const on = $('#houses .on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });

  $('#mode').innerHTML = S.mode === 'demo'
    ? '<b>예시 데이터</b> 화면 · 오른쪽 위 ⚙에서 GitHub 연결'
    : S.err ? `<b>연결 문제</b> · ${esc(S.err)}` : `GitHub 연결됨 · ${S.syncedAt ? ago(S.syncedAt) + ' 갱신' : ''}`;

  const stageView = view === 'hall' || view === 'co' || view === 'mission';
  $('#row').hidden = !stageView;
  $('#ledger').classList.toggle('open', !stageView);
  if (stageView) { renderCast(); $('#ledger').innerHTML = ''; } else { $('#row').innerHTML = ''; S.castKey = null; renderLedger(); }
  renderPanel();
}

function renderCast() {
  const row = $('#row'), list = cast();
  const key = S.route.view + ':' + S.route.id;
  if (S.castKey !== key) {
    row.innerHTML = list.map((h, i) => heroHTML(h, i)).join('');
    S.castKey = key;
  } else {
    list.forEach((h, i) => {
      const el = row.children[i]; if (!el) return;
      const tmp = document.createElement('div'); tmp.innerHTML = heroHTML(h, i);
      const fresh = tmp.firstElementChild;
      el.className = fresh.className.replace(' enter', '');
      el.querySelector('.bal')?.remove();
      const bal = fresh.querySelector('.bal'); if (bal) el.insertBefore(bal, el.firstChild);
      el.querySelector('.plate').replaceWith(fresh.querySelector('.plate'));
      el.setAttribute('aria-label', fresh.getAttribute('aria-label'));
    });
  }
  layout();
}

function heroHTML(h, i) {
  const hall = S.route.view === 'hall';
  const cls = ['hero', 'enter', h.open ? '' : 'idle', h.need ? 'need' : '', hall ? 'leader' : '', S.route.sel === h.key ? 'sel' : ''].filter(Boolean).join(' ');
  const bal = h.open ? `<span class="bal${h.need ? ' w' : ''}"><i><span>${h.need ? '승인 ' + h.need : '할 일'}</span><span>${h.need ? '/ ' + h.open + '건' : h.open + '건'}</span></i>${h.top ? `<em>${esc(h.top)}</em>` : ''}</span>`
    : hall ? '<span class="bal calm"><i><span>조용함</span><span>0건</span></i></span>' : '';
  const c = company(h.co);
  return `<button class="${cls}" data-key="${esc(h.key)}" data-w="${h.w}" data-h="${h.h}" style="--d:${(i * 0.07).toFixed(2)}s;--bd:${(3.8 + (i % 4) * 0.35).toFixed(2)}s;--bdl:-${(i * 0.53).toFixed(2)}s;--hc:${c.colors.main};--ha:${c.colors.accent}" aria-label="${esc(h.label)} (${esc(h.name)}) 할 일 ${h.open}건${h.need ? ', 승인 ' + h.need + '건' : ''}">
    ${bal}<span class="fig"><img src="${h.img}" alt="${esc(h.name)}" draggable="false" loading="eager"></span>
    <span class="plate"><b data-full="${esc(h.label)}" data-short="${esc(h.short)}">${esc(h.label)}</b>${h.tags.map(a => `<span style="--c:${a.color}">${esc(a.short)}</span>`).join('')}</span>
  </button>`;
}

function layout() {
  const row = $('#row'), stage = $('#stage');
  if (row.hidden) return;
  const sw = stage.clientWidth, rh = row.clientHeight, mob = MOBILE();
  row.classList.toggle('others', !!S.route.sel);
  const els = [...row.children];
  const panelW = (!mob && S.route.sel) ? 400 : 0, usable = sw - panelW;
  const place = (list, maxFrac, bottom, pad, stagger, refH) => {
    if (!list.length) return;
    const maxH = refH || Math.max(...list.map(e => +e.dataset.h));
    const sumW = list.reduce((s, e) => s + +e.dataset.w, 0);
    let k = rh * maxFrac / maxH;
    const minGap = mob ? -6 : 4;
    k = Math.min(k, (usable - pad * 2 - minGap * (list.length - 1)) / sumW);
    const tot = sumW * k, gap = (usable - pad * 2 - tot) / (list.length - 1 || 1);
    const narrow = (usable - pad * 2) / list.length < 120;
    let x = list.length === 1 ? (usable - tot) / 2 : pad, idx = 0;
    list.forEach(e => {
      const w = +e.dataset.w * k, h = +e.dataset.h * k;
      const b = e.querySelector('.plate b'); b.textContent = narrow ? b.dataset.short : b.dataset.full;
      e.style.left = (x + w / 2) + 'px';
      e.style.bottom = bottom + 'px';
      e.querySelector('img').style.setProperty('--h', h + 'px');
      const bal = e.querySelector('.bal');
      const up = stagger && bal ? ((idx++ % 2) ? (mob ? 30 : 46) : 0) : 0;
      e.style.setProperty('--up', up + 'px');
      if (bal) { // 말풍선이 화면 밖으로 나가지 않게
        const cx = x + w / 2, bw = bal.offsetWidth || 100, edge = 8;
        bal.style.setProperty('--bx', (Math.max(0, edge - (cx - bw / 2)) - Math.max(0, cx + bw / 2 - (usable - edge))) + 'px');
      }
      x += w + gap;
    });
  };
  const n = els.length;
  if (mob) {
    const top = n === 10 ? 5 : Math.ceil(n / 2);
    const refH = S.route.view === 'hall' ? Math.max(...els.map(e => +e.dataset.h)) : undefined; // 키 비율 유지
    const many = n >= 10;
    place(els.slice(0, top), many ? 0.34 : 0.4, rh * (many ? 0.58 : 0.55), 6, many, refH);
    place(els.slice(top), many ? 0.36 : 0.42, rh * 0.04, many ? 6 : 30, many, refH && refH * 0.95);
  } else {
    const big = S.route.view === 'hall' ? 0.9 : 0.86;
    if (n > 10) { // 임무가 많으면 앞뒤 두 줄
      const back = els.filter((_, i) => i % 2 === 1), front = els.filter((_, i) => i % 2 === 0);
      place(back, 0.5, rh * 0.42, 60, false);
      place(front, S.route.sel ? 0.5 : 0.56, rh * 0.02, 30, false);
      back.forEach(e => e.style.zIndex = 1); front.forEach(e => e.style.zIndex = 2);
    } else place(els, S.route.sel ? 0.8 : big, rh * 0.1, n <= 7 ? 70 : 36, n > 7);
  }
  els.forEach(e => e.classList.toggle('sel', e.dataset.key === S.route.sel));
}

/* ---------- 할 일 패널 (캐릭터 선택) ---------- */
function renderPanel() {
  const p = $('#panel');
  const key = S.route.sel;
  const ok = key && (S.route.view === 'co' || S.route.view === 'mission');
  p.classList.toggle('open', !!ok);
  if (!ok) return;
  const [co, mi] = key.split(':');
  const h = hero(co, mi), c = company(co), m = mission(mi);
  if (!c || !m) return;
  p.innerHTML = `<button class="x" data-close>닫기 ✕</button>
    <div class="eye">QUEST LOG</div>
    <h2>${esc(m.label)} <small>· ${esc(charName(co, mi))}</small></h2>
    <div class="who"><span class="co" style="${chip(c)}">${esc(c.label)}</span> 할 일 ${h.open.length}건${h.need.length ? ` · <b style="color:var(--warn)">승인 ${h.need.length}</b>` : ''}
      ${h.accs.map(a => { const x = account(a); return `<span style="--c:${x.color}">${esc(x.short)}</span>`; }).join('') || ' · 담당 AI 없음'}</div>
    <ul class="list">${h.todos.map(({ t, doc }) => todoHTML(t, doc)).join('') || '<li class="empty">맡은 일이 없습니다. 메모를 남기면 담당 AI가 다음에 확인합니다.</li>'}</ul>
    ${memoStrip(co, mi)}
    <div class="acts"><button class="btn" data-memo="${co}:${mi}">메모 남기기</button><button class="btn" data-close>${S.route.view === 'mission' ? '닫기' : '로비로'}</button></div>`;
}
function memoStrip(co, mi) {
  const ms = openMemos().filter(m => m.company === co && m.mission === mi);
  if (!ms.length) return '';
  return `<div class="mstrip"><b>📜 맡은 메모 ${ms.length} · 마무리할 때까지 숫자가 남습니다</b><ul class="list">${ms.map(memoHTML).join('')}</ul></div>`;
}

function todoHTML(t, doc, withCo = false) {
  const cls = { needs_approval: 'w', done: 'd', parked: 'p' }[t.status] || '';
  const key = `${doc._path}#${t.id}`;
  const dec = t.decision ? `<div class="dec ${t.decision.result === 'parked' ? 'pk' : ''}">${{ approved: '✔ 승인함', parked: '⏸ 보류함', done: '🏁 마무리함' }[t.decision.result] || ''} · ${esc(t.decision.at)}${t.decision.note ? ' · ' + esc(t.decision.note) : ''}</div>` : '';
  const btn = [];
  if (t.status === 'needs_approval') btn.push(`<button class="sb go" data-act="approve" data-k="${esc(key)}">승인</button>`);
  if (t.status === 'needs_approval' || t.status === 'working') btn.push(`<button class="sb" data-act="park" data-k="${esc(key)}">보류</button>`);
  if (t.prev_status) btn.push(`<button class="sb" data-act="undo" data-k="${esc(key)}">되돌리기</button>`);
  if (t.status !== 'done') btn.push(`<button class="sb fin" data-act="finish" data-k="${esc(key)}">🏁 마무리</button>`);
  btn.push(`<button class="sb" data-act="memo" data-k="${esc(key)}">메모</button>`);
  if (t.target_url || t.local_path) btn.push(`<button class="sb" data-act="open" data-k="${esc(key)}">작업 창 열기</button>`);
  const acc = account(doc.account), c = company(doc.company), m = mission(doc.mission);
  const where = withCo && c ? `<button class="whereb" data-go="co/${c.id}/${c.id}:${doc.mission}"><span class="co" style="${chip(c)}">${esc(c.label)}</span> ${esc(m ? m.label : doc.mission)}</button>` : '';
  return `<li class="${cls}"><div class="h"><span class="dot"></span><span>${where}<span class="t">${esc(t.title)}</span>
      <span class="meta">${ST_LABEL[t.status] || esc(t.status)} · ${esc(acc.short)}${t.project ? ' · ' + esc(t.project) : ''}${t.device && device(t.device) ? ' · ' + esc(device(t.device).label) : ''} · <span title="${esc(t.updated_at)}">${esc(ago(t.updated_at))}</span></span></span>
      <button class="pin ${t.pinned ? 'on' : ''}" data-act="pin" data-k="${esc(key)}" title="${t.pinned ? '고정 해제' : '위에 고정'}" aria-label="고정">📌</button></div>
    ${t.summary ? `<div class="sum">${esc(t.summary)}</div>` : ''}
    ${t.status === 'needs_approval' && t.approval_needed ? `<div class="ask">${esc(t.approval_needed)}</div>` : ''}
    ${dec}<div class="ta">${btn.join('')}</div></li>`;
}

/* ---------- 장부 화면 (전체 · 이 PC) ---------- */
function allTodos(filter = () => true) {
  return sortTodos(S.files.filter(filter).flatMap(doc => (doc.todos || []).map(t => ({ t, doc }))));
}
function deviceCounts() {
  const d = myDevice(), c = { needs_approval: 0, working: 0, parked: 0, done: 0 };
  S.files.forEach(f => (f.todos || []).forEach(t => { if (t.device === d && t.status in c) c[t.status]++; }));
  return c;
}
function section(title, items, open = true) {
  if (!items.length) return '';
  return `<details class="sec" ${open ? 'open' : ''}><summary>${title} <b>${items.length}</b></summary><ul class="list">${items.map(({ t, doc }) => todoHTML(t, doc, true)).join('')}</ul></details>`;
}
function renderLedger() {
  const L = $('#ledger'), { view } = S.route;
  if (view === 'all') {
    const all = allTodos();
    const by = s => all.filter(x => x.t.status === s);
    const need = by('needs_approval');
    L.innerHTML = `<div class="lhead"><div class="eye">ALL QUESTS</div><h2>전체 업무</h2>
      <p>${need.length ? `승인을 기다리는 일이 <b>${need.length}건</b> 있습니다. 위에서부터 처리하세요.` : '승인을 기다리는 일이 없습니다. 👍'}</p></div>
      ${section('⚑ 승인 대기', need)}${section('진행 중', by('working'))}${section('보류', by('parked'), false)}
      ${section('완료', by('done').slice(0, 30), false)}
      ${all.length ? '' : '<p class="empty">아직 등록된 업무가 없습니다.</p>'}`;
  } else if (view === 'device') {
    const d = myDevice();
    const opts = S.cfg.devices.map(x => `<button data-device="${x.id}" class="${x.id === d ? 'on' : ''}">${esc(x.label)}</button>`).join('');
    const mine = d ? allTodos().filter(x => x.t.device === d) : [];
    const ms = d ? openMemos().filter(m => m.device === d) : [];
    L.innerHTML = `<div class="lhead"><div class="eye">THIS DEVICE</div><h2>이 기기에서 할 일</h2>
      <div class="seg">${opts}</div>
      <p>${d ? `할 일 ${mine.filter(x => x.t.status !== 'done').length}건 · 메모 ${ms.length}건` : '이 기기가 어느 것인지 위에서 골라 주세요. 한 번 고르면 기억합니다.'}</p></div>
      ${d ? `${section('⚑ 승인 대기', mine.filter(x => x.t.status === 'needs_approval'))}${section('진행 중', mine.filter(x => x.t.status === 'working'))}${section('보류', mine.filter(x => x.t.status === 'parked'), false)}
      ${ms.length ? `<details class="sec" open><summary>📜 이 기기에서 남긴 메모 <b>${ms.length}</b></summary><ul class="list">${ms.map(memoHTML).join('')}</ul></details>` : ''}
      ${!mine.length && !ms.length ? '<p class="empty">이 기기에 묶인 할 일이나 메모가 없습니다. AI가 상태를 쓸 때 device 값을 넣으면 여기에 모입니다.</p>' : ''}` : ''}`;
  }
}
function memoHTML(m) {
  const c = company(m.company), mi = mission(m.mission);
  return `<li class="memo ${m.done ? 'd' : ''}"><div class="h"><span class="dot m"></span><span><span class="t">${esc(m.text)}</span>
    <span class="meta">${c ? `<span class="co" style="${chip(c)}">${esc(c.label)}</span> ` : ''}${mi ? esc(mi.label) + ' · ' : ''}${m.device && device(m.device) ? esc(device(m.device).label) + ' · ' : ''}${esc(ago(m.created_at))}</span>
    ${m.due_at ? `<span class="due ${dueMs(m.due_at) < Date.now() && !m.done ? 'late' : ''}">⏰ ${esc(dueLabel(m))}</span>` : ''}</span>
    <button class="sb ${m.done ? '' : 'fin'}" data-memodone="${esc(m.id)}">${m.done ? '되살리기' : '🏁 마무리'}</button></div></li>`;
}

/* ---------- 저장 ---------- */
function mutateTodo(kind, t) {
  const at = nowKST();
  if (kind === 'approve') { if (t.status !== 'needs_approval') return false; t.prev_status = t.status; t.status = 'working'; t.decision = { result: 'approved', at, by: 'owner' }; }
  else if (kind === 'park') { if (t.status === 'parked' || t.status === 'done') return false; t.prev_status = t.status; t.status = 'parked'; t.decision = { result: 'parked', at, by: 'owner' }; }
  else if (kind === 'undo') { if (!t.prev_status) return false; t.status = t.prev_status; delete t.prev_status; delete t.decision; }
  else if (kind === 'finish') { if (t.status === 'done') return false; t.prev_status = t.status; t.status = 'done'; t.decision = { result: 'done', at, by: 'owner' }; }
  else if (kind === 'pin') { t.pinned = !t.pinned; }
  else return false;
  return true;
}
const ACT_MSG = { approve: '승인', park: '보류', undo: '되돌리기', pin: '고정', finish: '마무리' };

async function act(kind, key) {
  const [path, id] = key.split('#');
  const doc = S.files.find(f => f._path === path);
  const t = doc && (doc.todos || []).find(x => x.id === id);
  if (!t) return;
  if (kind === 'memo') return openMemo(doc.company, doc.mission, t);
  if (kind === 'open') {
    if (t.target_url && /^https?:\/\//i.test(t.target_url)) window.open(t.target_url, '_blank', 'noopener');
    else if (t.local_path) { try { await navigator.clipboard.writeText(t.local_path); toast('폴더 경로를 복사했습니다 — 탐색기 주소창에 붙여넣으세요', 2600); } catch { toast(t.local_path, 4000); } }
    return;
  }
  if (S.mode === 'demo') {
    if (!mutateTodo(kind, t)) return toast('이미 상태가 바뀌었습니다');
    toast(doneMsg(kind, t) + ' (예시 화면 · 저장 안 됨)', 2000);
    return render();
  }
  await withBusy(async () => {
    let changed = false;
    await S.store.update(path, d => {
      const x = d && (d.todos || []).find(y => y.id === id);
      if (!x || !mutateTodo(kind, x)) return undefined;
      changed = true; return d;
    }, `deck: ${ACT_MSG[kind]} — ${t.title}`);
    syncFromCache();
    toast(changed ? doneMsg(kind, t) + ' · GitHub에 저장됨' : '그 사이 AI가 상태를 바꿨습니다. 최신 내용을 확인하세요', 2200);
  });
}
const doneMsg = (k, t) => ({ finish: '마무리했습니다 🏁', approve: '승인했습니다', park: '보류했습니다', undo: '되돌렸습니다', pin: t.pinned ? '위에 고정했습니다' : '고정을 풀었습니다' }[k]);

async function withBusy(fn) {
  if (S.busy) return; S.busy = true; document.body.classList.add('busy');
  try { await fn(); } catch (e) { toast('저장 실패: ' + e.message, 3500); }
  finally { S.busy = false; document.body.classList.remove('busy'); render(); }
}

/* ---------- 메모 ---------- */
let memoCtx = null;
function fillSelect(sel, items, val, blank) {
  sel.innerHTML = (blank ? `<option value="">${blank}</option>` : '') + items.map(x => `<option value="${x.id}">${esc(x.label)}</option>`).join('');
  sel.value = val || '';
}
function openMemo(co, mi, t) {
  memoCtx = { t };
  fillSelect($('#memoCo'), S.cfg.companies, co, '회사 없음');
  fillSelect($('#memoMi'), S.cfg.missions, mi, '임무 없음');
  $('#memoTitle').textContent = t ? `메모 · ${t.title}` : '메모 남기기';
  $('#memoText').value = ''; $('#memoGuess').textContent = ''; $('#memoDue').value = ''; $('#memoAlerts').hidden = true;
  $('#memoA1').value = '1440'; $('#memoA2').value = '120'; $('#memoA3').value = '5';
  $('#memoDlg').showModal();
  setTimeout(() => $('#memoText').focus(), 60);
}
// 한 메모에 일이 여러 개면 나눠서 각자 맞는 캐릭터에게
function planMemos() {
  const text = $('#memoText').value.trim(); if (!text) return [];
  const fixed = $('#memoMi').value, prefix = memoCtx?.t ? `[${memoCtx.t.title}] ` : '';
  let head = '', body = text;
  const c = /^([^:：\n]{2,40})[:：]\s*([\s\S]+)$/.exec(text); if (c) { head = c[1].trim(); body = c[2]; }
  const parts = fixed ? [] : body.split(/\n+|[,，;]|\s*(?:그리고|그리고요|또|첫째|둘째|셋째|넷째|다섯째)\s+|\s\d+[.)]\s|·/).map(x => x.trim()).filter(x => x.length >= 3);
  const one = [{ text: prefix + text, mission: fixed || guessMission(text) || 'other' }];
  if (parts.length < 2) return one;
  const list = parts.map(p => ({ text: prefix + (head ? `[${head}] ` : '') + p, mission: guessMission(p) || guessMission(head) || 'other' }));
  return new Set(list.map(x => x.mission)).size > 1 ? list : one;
}
function memoDue() {
  const v = $('#memoDue').value; if (!v) return {};
  const alerts = [$('#memoA1').value, $('#memoA2').value, $('#memoA3').value].filter(x => x !== '').map(Number);
  return { due_at: v.replace('T', ' ').slice(0, 16) + ' KST', alerts: [...new Set(alerts)] };
}
function showPlan() {
  const p = planMemos(), co = $('#memoCo').value;
  $('#memoGuess').textContent = !p.length ? '' : p.length > 1 ? `→ ${p.length}명에게 나눠 배정: ${p.map(x => `${mission(x.mission).label}(${charName(co, x.mission)})`).join(' · ')}`
    : $('#memoMi').value ? '' : `→ 자동 배정: ${mission(p[0].mission).label} (${charName(co, p[0].mission)})`;
}
// 캘린더 파일(.ics): 휴대폰 기본 캘린더가 알림을 확실히 울려 준다
function icsFor(memos) {
  const z = n => String(n).padStart(2, '0');
  const utc = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}T${z(d.getUTCHours())}${z(d.getUTCMinutes())}00Z`; };
  const escI = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const m0 = memos[0], start = dueMs(m0.due_at), co = company(m0.company);
  const summary = (co ? co.label + ' · ' : '') + (memos.length > 1 ? (/^\[([^\]]+)\]/.exec(m0.text)?.[1] || `할 일 ${memos.length}건`) : m0.text.replace(/^\[[^\]]+\]\s*/, ''));
  const desc = memos.map(m => `- ${m.text.replace(/^\[[^\]]+\]\s*/, '')} (${mission(m.mission)?.label || ''})`).join('\n') + '\nAI Deck Office';
  const al = (m0.alerts || []).map(a => `BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:${escI(summary)}\r\nTRIGGER:-PT${a}M\r\nEND:VALARM`).join('\r\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AI Deck Office//KO', 'BEGIN:VEVENT', `UID:${m0.id}@ai-deck`, `DTSTAMP:${utc(Date.now())}`,
    `DTSTART:${utc(start)}`, `DTEND:${utc(start + 3600e3)}`, `SUMMARY:${escI(summary)}`, `DESCRIPTION:${escI(desc)}`, al, 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}
function saveIcs(memos) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([icsFor(memos)], { type: 'text/calendar' }));
  a.download = 'ai-deck-알림.ics'; document.body.appendChild(a); a.click(); a.remove();
}
$('#memoDlg form').addEventListener('submit', async e => {
  if (e.submitter?.value !== 'ok') return;
  const plan = planMemos(); if (!plan.length) return;
  const bad = secretCheck($('#memoText').value); if (bad) return toast(`${bad}처럼 보이는 내용은 저장하지 않습니다`, 3000);
  const created = nowKST(), due = memoDue(), co = $('#memoCo').value || null;
  const memos = plan.map(p => ({ id: created.replace(/\D/g, '').slice(0, 12).replace(/^(\d{8})/, '$1-') + '-' + Math.random().toString(36).slice(2, 6),
    text: p.text, company: co, mission: p.mission, device: myDevice(), created_at: created, done: false, ...due }));
  if (due.due_at && $('#memoCal').checked) saveIcs(memos); // 누른 순간에 바로 (아이폰은 이때만 허용)
  const who = memos.length > 1 ? `${memos.length}명에게 나눠 배정했습니다` : co ? `${company(co).label} ${charName(co, memos[0].mission)}(${mission(memos[0].mission).label}) 담당으로 배정했습니다` : '메모를 남겼습니다';
  if (S.mode === 'demo') { memos.forEach(m => S.memos.unshift(m)); toast(who + ' (예시 화면 · 저장 안 됨)', 2800); return render(); }
  await withBusy(async () => {
    for (const { id, ...m } of memos) await S.store.put(`memos/${id}.json`, m, `deck: 메모 — ${m.text.slice(0, 40)}`);
    syncFromCache(); toast(who + ' · GitHub에 저장됨', 2800);
  });
});
// 화면이 열려 있는 동안의 알림 (확실한 알림은 캘린더가 담당)
function checkAlerts() {
  const fired = LS.get('deck.fired', {}), now = Date.now();
  openMemos().forEach(m => (m.alerts || []).forEach(a => {
    const k = `${m.id}:${a}`, t = dueMs(m.due_at) - a * 60000;
    if (fired[k] || !(now >= t && now - t < 30 * 60000)) return;
    fired[k] = 1; const msg = `⏰ ${ALERT_LABEL[a] || a + '분 전'} · ${m.text}`;
    toast(msg, 8000);
    try { if (window.Notification && Notification.permission === 'granted') new Notification('AI Deck Office', { body: msg }); } catch { /* 무시 */ }
  }));
  LS.set('deck.fired', fired);
}
setInterval(checkAlerts, 30000);
function renderMemoList() {
  const f = S.memoFilter;
  $('#memoFilter').innerHTML = [['open', '남은 메모'], ['done', '완료한 메모'], ['all', '전체']].map(([k, l]) => `<button data-mf="${k}" class="${k === f ? 'on' : ''}">${l}</button>`).join('');
  const list = S.memos.filter(m => f === 'all' || (f === 'done' ? m.done : !m.done)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  $('#memoList').innerHTML = list.map(memoHTML).join('') || '<li class="empty">메모가 없습니다.</li>';
}
async function toggleMemo(id) {
  const m = S.memos.find(x => x.id === id); if (!m) return;
  if (S.mode === 'demo') { m.done = !m.done; renderMemoList(); return render(); }
  await withBusy(async () => {
    await S.store.update(`memos/${id}.json`, d => { if (!d) return undefined; d.done = !d.done; return d; }, `deck: 메모 ${m.done ? '되살림' : '완료'}`);
    syncFromCache(); renderMemoList();
  });
}

/* ---------- AI 결과 붙여넣기 등록 ---------- */
const SECRET = [
  [/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/, 'GitHub 토큰'], [/sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}/, 'API 키'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '개인 키'], [/(password|passwd|비밀번호|패스워드)\s*[:=]\s*\S+/i, '비밀번호'],
  [/\b\d{6}-[1-4]\d{6}\b/, '주민등록번호'], [/\b(?:\d{4}[- ]){3}\d{4}\b/, '카드번호'],
];
const secretCheck = s => (SECRET.find(([rx]) => rx.test(s)) || [])[1];
const TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} KST$/;

function parseRegister(text) {
  const errs = [], docs = [];
  let raw = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/g; let m, blocks = [];
  while ((m = fence.exec(raw))) blocks.push(m[1]);
  if (blocks.length) raw = blocks.length === 1 ? blocks[0] : '[' + blocks.join(',') + ']';
  let data;
  try { data = JSON.parse(raw); } catch (e) { return { errs: ['JSON 문법이 맞지 않습니다: ' + e.message], docs }; }
  const bad = secretCheck(raw); if (bad) errs.push(`${bad}로 보이는 값이 있어 등록하지 않습니다`);
  (Array.isArray(data) ? data : [data]).forEach((d, i) => {
    const w = `#${i + 1}`;
    if (!d || typeof d !== 'object') return errs.push(`${w}: 객체가 아닙니다`);
    if (!company(d.company)) errs.push(`${w}: 회사 id "${d.company}"가 설정에 없습니다`);
    if (!mission(d.mission)) errs.push(`${w}: 임무 id "${d.mission}"가 설정에 없습니다`);
    if (!S.cfg.accounts.some(a => a.id === d.account)) errs.push(`${w}: 계정 id "${d.account}"가 설정에 없습니다`);
    if (!Array.isArray(d.todos)) return errs.push(`${w}: todos 목록이 없습니다`);
    d.todos.forEach((t, j) => {
      const tw = `${w} 할 일 ${j + 1}`;
      if (!t.id || !t.title) errs.push(`${tw}: id와 title이 필요합니다`);
      if (!STATUSES.includes(t.status)) errs.push(`${tw}: status "${t.status}"는 쓸 수 없습니다 (working·needs_approval·parked·done)`);
      if (t.updated_at && !TIME.test(t.updated_at)) errs.push(`${tw}: updated_at 형식은 "YYYY-MM-DD HH:mm KST"`);
      if (!t.updated_at) t.updated_at = nowKST();
      if (t.status === 'needs_approval' && !t.approval_needed) errs.push(`${tw}: 승인 대기인데 무엇을 승인할지(approval_needed)가 없습니다`);
    });
    if (!d.agent_tool) d.agent_tool = account(d.account).tool || '';
    docs.push(d);
  });
  return { errs, docs };
}
function mergeDoc(cur, inc) {
  const base = cur || { company: inc.company, mission: inc.mission, agent_tool: inc.agent_tool, account: inc.account, todos: [] };
  base.agent_tool = inc.agent_tool || base.agent_tool;
  inc.todos.forEach(t => {
    const i = base.todos.findIndex(x => x.id === t.id);
    const keep = i >= 0 ? base.todos[i] : null;
    const next = { approval_needed: null, target_url: null, device: null, local_path: null, pinned: false, ...t };
    // 사장님이 결정한 기록은 AI가 같은 상태로 다시 보낸 경우에만 유지
    if (keep && keep.decision && !t.decision && keep.status === t.status) { next.decision = keep.decision; if (keep.prev_status) next.prev_status = keep.prev_status; }
    if (i >= 0) base.todos[i] = next; else base.todos.push(next);
  });
  return base;
}
let regDocs = [];
function checkRegister() {
  const text = $('#regText').value;
  const out = $('#regOut');
  if (!text.trim()) { out.innerHTML = ''; $('#regGo').disabled = true; return; }
  const { errs, docs } = parseRegister(text);
  regDocs = errs.length ? [] : docs;
  $('#regGo').disabled = !!errs.length || !docs.length;
  out.innerHTML = errs.length ? `<div class="bad">고칠 곳 ${errs.length}건</div><ul>${errs.slice(0, 12).map(e => `<li>${esc(e)}</li>`).join('')}</ul>`
    : `<div class="good">등록 준비 완료</div><ul>${docs.map(d => `<li>${esc(company(d.company).label)} · ${esc(mission(d.mission).label)} · ${esc(account(d.account).short)} — 할 일 ${d.todos.length}건 (승인 대기 ${d.todos.filter(t => t.status === 'needs_approval').length})</li>`).join('')}</ul>`;
}
async function doRegister() {
  const docs = regDocs; if (!docs.length) return;
  const pathOf = d => `status/${d.company}/${d.mission}__${d.account}.json`;
  if (S.mode === 'demo') {
    docs.forEach(d => {
      const p = pathOf(d), i = S.files.findIndex(f => f._path === p);
      const merged = { ...mergeDoc(i >= 0 ? S.files[i] : null, d), _path: p };
      if (i >= 0) S.files[i] = merged; else S.files.push(merged);
    });
    $('#regDlg').close(); toast(`${docs.length}개 등록했습니다 (예시 화면 · 저장 안 됨)`, 2200);
    return go(`co/${docs[0].company}`);
  }
  await withBusy(async () => {
    for (const d of docs) await S.store.update(pathOf(d), cur => mergeDoc(cur, d), `deck: 등록 — ${d.company}/${d.mission} (${d.account})`);
    syncFromCache(); $('#regDlg').close(); toast(`${docs.length}개를 GitHub에 등록했습니다`);
    go(`co/${docs[0].company}`);
  });
}

/* ---------- GitHub 연결 ---------- */
function cfgFromCache(cache) {
  const pick = (n, key) => { const d = cache[`config/${n}.json`]?.data; return d && Array.isArray(d[key]) ? d[key] : S.demoData.config[key]; };
  return { companies: pick('companies', 'companies'), missions: pick('missions', 'missions'), accounts: pick('accounts', 'accounts'), devices: pick('devices', 'devices') };
}
function syncFromCache() {
  const cache = S.store.cache;
  S.cfg = cfgFromCache(cache);
  S.files = Object.entries(cache).filter(([p, v]) => p.startsWith('status/') && v.data && typeof v.data === 'object' && v.data.company && Array.isArray(v.data.todos))
    .map(([p, v]) => ({ ...v.data, _path: p }));
  S.memos = Object.entries(cache).filter(([p, v]) => p.startsWith('memos/') && v.data && v.data.text)
    .map(([p, v]) => ({ ...v.data, id: p.slice(6, -5) }));
}
async function connect(conf, quiet) {
  const store = new GitHubStore(conf);
  const info = await store.check();
  const { errors } = await store.loadAll();
  S.store = store; S.mode = 'github'; S.err = errors.length ? `읽지 못한 파일 ${errors.length}개` : null; S.syncedAt = nowKST();
  syncFromCache();
  if (!quiet) toast(`GitHub 연결됨 · 상태 파일 ${S.files.length}개 · 메모 ${S.memos.length}개`, 2600);
  return info;
}
async function refresh() {
  if (S.mode !== 'github' || S.busy || document.hidden) return;
  try { const { errors } = await S.store.loadAll(); S.err = errors.length ? `읽지 못한 파일 ${errors.length}개` : null; S.syncedAt = nowKST(); syncFromCache(); }
  catch (e) { S.err = e.message; }
  render();
}
function useDemo() {
  S.mode = 'demo'; S.store = null; S.err = null;
  S.cfg = JSON.parse(JSON.stringify(S.demoData.config));
  S.files = JSON.parse(JSON.stringify(S.demoData.status));
  S.memos = JSON.parse(JSON.stringify(S.demoData.memos));
}
function openSettings() {
  const g = LS.get('deck.gh') || {};
  $('#ghOwner').value = g.owner || DEFAULT_REPO.owner;
  $('#ghRepo').value = g.repo || DEFAULT_REPO.repo;
  $('#ghToken').value = g.token ? '••••••••••••' : '';
  $('#ghToken').dataset.saved = g.token ? '1' : '';
  fillSelect($('#myDevice'), S.cfg.devices, myDevice(), '고르지 않음');
  $('#setOut').innerHTML = S.mode === 'github' ? `<div class="good">연결되어 있습니다 · ${esc(g.owner)}/${esc(g.repo)}</div>` : '<div>지금은 예시 데이터 화면입니다.</div>';
  $('#setDlg').showModal();
}
function formConf() {
  const g = LS.get('deck.gh') || {};
  const tok = $('#ghToken').value.trim();
  return { owner: $('#ghOwner').value.trim(), repo: $('#ghRepo').value.trim(), branch: 'main',
    token: $('#ghToken').dataset.saved && /^•+$/.test(tok) ? g.token : tok };
}
async function testConn(save) {
  const conf = formConf(), out = $('#setOut');
  LS.set('deck.device', $('#myDevice').value || null);
  if (!conf.owner || !conf.repo || !conf.token) { out.innerHTML = '<div class="bad">아이디, 저장소 이름, 토큰을 모두 넣어 주세요.</div>'; return; }
  out.innerHTML = '<div>확인하는 중…</div>';
  try {
    if (save) {
      const info = await connect(conf);
      LS.set('deck.gh', conf);
      out.innerHTML = `<div class="good">연결했습니다 · ${esc(info.full)} (${info.private ? '비공개' : '⚠ 공개'} 저장소)</div>`;
      setTimeout(() => $('#setDlg').close(), 900); render();
    } else {
      const s = new GitHubStore(conf); const info = await s.check(); const { files, errors } = await s.loadAll();
      const n = Object.keys(files).filter(p => p.startsWith('status/')).length, m = Object.keys(files).filter(p => p.startsWith('memos/')).length;
      out.innerHTML = `<div class="good">연결 성공 · ${esc(info.full)} (${info.private ? '비공개' : '⚠ 공개'}) · 읽기·쓰기 권한 있음</div><ul><li>상태 파일 ${n}개 · 메모 ${m}개${errors.length ? ` · 읽지 못한 파일 ${errors.length}개` : ''}</li><li>"저장하고 연결"을 누르면 이 기기에 저장됩니다.</li></ul>`;
    }
  } catch (e) { out.innerHTML = `<div class="bad">연결 실패</div><ul><li>${esc(e.message)}</li></ul>`; }
}
$('#ghTest').addEventListener('click', () => testConn(false));
$('#ghSave').addEventListener('click', () => testConn(true));
$('#ghForget').addEventListener('click', () => {
  LS.del('deck.gh'); useDemo(); $('#setDlg').close(); toast('연결을 끊고 이 기기에서 토큰을 지웠습니다', 2400); render();
});
$('#ghToken').addEventListener('input', e => { e.target.dataset.saved = ''; });
$('#myDevice').addEventListener('change', e => { LS.set('deck.device', e.target.value || null); render(); });

let tt;
function toast(msg, ms = 1700) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), ms);
}

/* ---------- 이동 ---------- */
function parseHash() {
  const [view, id, sel] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (view === 'co' && company(id)) return { view, id, sel: sel || null };
  if (view === 'mission' && mission(id)) return { view, id, sel: sel || null };
  if (view === 'all' || view === 'device') return { view, id: null, sel: null };
  if (company(view)) return { view: 'co', id: view, sel: id ? `${view}:${id}` : null }; // 예전 주소(#dnunni/marketing)
  return { view: 'hall', id: null, sel: null };
}
function go(path, replace) {
  location.hash === '#' + path ? apply() : (replace ? history.replaceState(null, '', '#' + path) || apply() : (location.hash = path));
}
function apply() {
  const r = parseHash();
  const switching = r.view !== S.route.view || r.id !== S.route.id;
  if (switching && S.castKey) {
    [...$('#row').children].forEach(e => e.classList.add('leave'));
    S.route = r; setTimeout(render, 200);
  } else { S.route = r; render(); }
}
addEventListener('hashchange', apply);
const select = key => {
  const { view, id } = S.route;
  if (view === 'hall') return go(`co/${key}`);
  go(`${view}/${id}${key && key !== S.route.sel ? '/' + key : ''}`);
};

document.addEventListener('click', e => {
  const t = e.target;
  const a = t.closest('[data-act]'); if (a) return act(a.dataset.act, a.dataset.k);
  const h = t.closest('.hero'); if (h) return select(h.dataset.key);
  const g = t.closest('[data-go]'); if (g) { t.closest('dialog')?.close(); return go(g.dataset.go); }
  const v = t.closest('#views [data-view]'); if (v) {
    const k = v.dataset.view;
    return go(k === 'mission' ? `mission/${S.route.view === 'co' && S.route.sel ? S.route.sel.split(':')[1] : (S.route.view === 'mission' ? S.route.id : S.cfg.missions[0].id)}` : k);
  }
  if (t.closest('[data-close]')) return select(null);
  const mm = t.closest('[data-memo]'); if (mm) { const [co, mi] = mm.dataset.memo.split(':'); return openMemo(co, mi, null); }
  const op = t.closest('[data-open]'); if (op) {
    const k = op.dataset.open;
    if (k === 'memos') { renderMemoList(); $('#memosDlg').showModal(); }
    if (k === 'reg') { $('#regDlg').showModal(); checkRegister(); }
    if (k === 'set') openSettings();
    return;
  }
  if (t.closest('[data-dlg-close]')) return t.closest('dialog').close();
  const qm = t.closest('[data-quickmemo]'); if (qm) { const co = S.route.view === 'co' ? S.route.id : (S.route.sel || '').split(':')[0] || ''; const mi = S.route.view === 'mission' ? S.route.id : ''; openMemo(co, mi, null); if (qm.dataset.quickmemo === 'voice') $('#memoMic').click(); return; }
  if (t.closest('[data-newmemo]')) { $('#memosDlg').close(); const [co, mi] = (S.route.sel || '').split(':'); return openMemo(S.route.view === 'co' ? S.route.id : co, mi, null); }
  const mf = t.closest('[data-mf]'); if (mf) { S.memoFilter = mf.dataset.mf; return renderMemoList(); }
  const md = t.closest('[data-memodone]'); if (md) return toggleMemo(md.dataset.memodone);
  const dv = t.closest('[data-device]'); if (dv) { LS.set('deck.device', dv.dataset.device); return render(); }
  if (t.closest('#back')) return go('hall');
});
$('#regText').addEventListener('input', checkRegister);
$('#memoText').addEventListener('input', showPlan);
$('#memoMi').addEventListener('change', showPlan); $('#memoCo').addEventListener('change', showPlan);
$('#memoDue').addEventListener('change', () => { const on = !!$('#memoDue').value; $('#memoAlerts').hidden = !on;
  if (on && window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); });
let rec = null;
$('#memoMic').addEventListener('click', () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('이 브라우저는 바로 받아쓰기를 못 합니다 — 키보드의 🎤 버튼을 눌러 말하세요', 3200);
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = false; rec.continuous = true;
  const base = $('#memoText').value; let said = '';
  $('#memoMic').classList.add('on');
  rec.onresult = e => { said = [...e.results].map(r => r[0].transcript).join(' '); $('#memoText').value = (base ? base + ' ' : '') + said; $('#memoText').dispatchEvent(new Event('input')); };
  rec.onerror = e => toast('받아쓰기 오류: ' + e.error, 2600);
  rec.onend = () => { rec = null; $('#memoMic').classList.remove('on'); };
  rec.start();
});
$('#regGo').addEventListener('click', doRegister);
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || /input|textarea|select/i.test(document.activeElement.tagName)) return;
  if (e.key === 'Escape' && S.route.sel) select(null);
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') cycle(e.key === 'ArrowRight' ? 1 : -1);
});
function cycle(dir) {
  const { view, id } = S.route;
  const list = view === 'co' ? S.cfg.companies : view === 'mission' ? S.cfg.missions : null;
  if (!list) return;
  const i = list.findIndex(x => x.id === id);
  go(`${view}/${list[(i + dir + list.length) % list.length].id}`);
}
// 폰: 무대를 좌우로 밀면 회사/임무가 바뀐다
let sx = null, sy = null;
$('#row').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
$('#row').addEventListener('touchend', e => {
  if (sx == null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) cycle(dx < 0 ? 1 : -1);
});
let rz, lastMob = MOBILE();
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (MOBILE() !== lastMob) { lastMob = MOBILE(); S.castKey = null; } render(); }, 120); });
setInterval(refresh, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

/* ---------- 시작 ---------- */
(async function start() {
  const [demo, sizes] = await Promise.all([
    fetch('data/demo.json', { cache: 'no-cache' }).then(r => r.json()),
    fetch('data/art-sizes.json', { cache: 'no-cache' }).then(r => r.json()),
  ]);
  S.demoData = demo; S.sizes = sizes;
  useDemo();
  const g = LS.get('deck.gh');
  if (g && g.token) {
    $('#mode').innerHTML = 'GitHub에서 불러오는 중…';
    try { await connect(g, true); }
    catch (e) { useDemo(); S.err = null; setTimeout(() => toast('GitHub 연결 실패 — 예시 화면을 보여 줍니다. ⚙에서 확인하세요: ' + e.message, 4500), 600); }
  }
  [HALL_BG, ...S.cfg.companies.map(c => c.lobby)].forEach(u => { const i = new Image(); i.src = u; });
  apply();
})();
