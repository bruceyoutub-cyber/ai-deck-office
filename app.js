/* AI Deck Office — 회사 로비 화면 (3단계: 예시 데이터) */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ORDER = { needs_approval: 0, working: 2, parked: 3, done: 4 };
const ST_LABEL = { needs_approval: '승인 대기', working: '진행 중', parked: '보류', done: '완료' };
const MOBILE = () => innerWidth <= 820;
const SHORT = { 'competitor-watch': '경쟁사', 'chrome-plugin': '플러그인' };

const S = {
  cfg: null, sizes: {}, files: [], memos: [],
  co: null, sel: null, demo: true,
  shown: null, // 지금 화면에 그려진 회사
};

/* ---------- 시간 ---------- */
function nowKST() {
  const d = new Date(Date.now() + 9 * 3600e3);
  const p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} KST`;
}

/* ---------- 데이터 모으기 ---------- */
const company = id => S.cfg.companies.find(c => c.id === id);
const account = id => S.cfg.accounts.find(a => a.id === id) || { short: id, color: '#666' };

function heroes(co) {
  return S.cfg.missions.map(m => {
    const docs = S.files.filter(f => f.company === co && f.mission === m.id);
    const todos = docs.flatMap(doc => (doc.todos || []).map(t => ({ t, doc })))
      .sort((a, b) => (ORDER[a.t.status] ?? 9) - (ORDER[b.t.status] ?? 9)
        || (b.t.pinned ? 1 : 0) - (a.t.pinned ? 1 : 0)
        || String(b.t.updated_at).localeCompare(String(a.t.updated_at)));
    const open = todos.filter(x => x.t.status !== 'done');
    const need = open.filter(x => x.t.status === 'needs_approval');
    const accs = [...new Set(docs.map(d => d.account))];
    return { m, docs, todos, open, need, accs };
  });
}
function counts(co) {
  const all = S.files.filter(f => !co || f.company === co).flatMap(f => f.todos || []);
  const c = { needs_approval: 0, working: 0, parked: 0, done: 0 };
  all.forEach(t => { if (t.status in c) c[t.status]++; });
  return c;
}

/* ---------- 문장(紋章) ---------- */
function crest(c, size = '') {
  const t = c.crest || c.label.slice(0, 3);
  return `<svg viewBox="0 0 46 54" ${size}><defs><linearGradient id="g${c.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.colors.main}"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient></defs>
  <path d="M3 3h40v26c0 12-9 19-20 23C12 48 3 41 3 29z" fill="${c.colors.main}"/><path d="M3 3h40v26c0 12-9 19-20 23C12 48 3 41 3 29z" fill="url(#g${c.id})" stroke="${c.colors.accent}" stroke-width="2.5"/>
  <path d="M23 3v49M3 22h40" stroke="${c.colors.accent}" stroke-opacity=".4" stroke-width="1.4"/>
  <text x="23" y="30" text-anchor="middle" font-family="Cinzel,serif" font-weight="700" font-size="${t.length > 2 ? 12 : 15}" fill="#fff">${esc(t)}</text></svg>`;
}

/* ---------- 그리기 ---------- */
function setBackground(url) {
  const a = $('#bg'), b = $('#bg2');
  if (a.dataset.url === url) return;
  const img = new Image();
  img.onload = () => {
    b.style.backgroundImage = `url("${url}")`;
    b.style.opacity = 1;
    setTimeout(() => { a.style.backgroundImage = b.style.backgroundImage; a.dataset.url = url; b.style.opacity = 0; }, 720);
  };
  img.src = url;
}

function render() {
  const c = company(S.co);
  document.title = `${c.label} · AI Deck Office`;
  document.documentElement.style.setProperty('--house', c.colors.main);
  setBackground(c.lobby);
  $('#crest').innerHTML = crest(c);
  $('#title').textContent = c.label;
  $('#sub').textContent = `${c.color_name} · 임무 담당 10명 · 캐릭터를 누르면 할 일이 열립니다`;
  const n = counts(S.co);
  $('#tally').innerHTML = `<div class="w">승인 필요 <b>${n.needs_approval}</b></div><div>진행 중 <b>${n.working}</b></div><div>보류 <b>${n.parked}</b></div><div>완료 <b>${n.done}</b></div>`;
  $('#houses').innerHTML = S.cfg.companies.map(x => {
    const k = counts(x.id).needs_approval;
    return `<button data-co="${x.id}" class="${x.id === S.co ? 'on' : ''}" style="--c:${x.colors.main};--a:${x.colors.accent}"><i></i>${esc(x.label)}${k ? `<em>${k}</em>` : ''}</button>`;
  }).join('');
  $('#mode').innerHTML = S.demo ? '<b>예시 데이터</b> 화면입니다 · GitHub 연결 전' : 'GitHub 연결됨';

  const row = $('#row');
  const changed = S.shown !== S.co;
  const H = heroes(S.co);
  if (changed) {
    row.innerHTML = H.map((h, i) => heroHTML(c, h, i)).join('');
    S.shown = S.co;
  } else {
    // 같은 회사면 말풍선·상태만 갈아 끼워서 움직임이 끊기지 않게 한다
    H.forEach((h, i) => {
      const el = row.children[i];
      const tmp = document.createElement('div');
      tmp.innerHTML = heroHTML(c, h, i);
      const fresh = tmp.firstElementChild;
      el.className = fresh.className.replace(' enter', '');
      el.querySelector('.bal')?.remove();
      const bal = fresh.querySelector('.bal');
      if (bal) el.insertBefore(bal, el.firstChild);
      el.querySelector('.plate').replaceWith(fresh.querySelector('.plate'));
    });
  }
  layout();
  renderPanel();
}

function heroHTML(c, h, i) {
  const { m, open, need, accs } = h;
  const sz = (S.sizes[c.art] || {})[m.id] || [260, 620];
  const top = (need[0] || open[0])?.t;
  const name = (c.character_names || {})[m.id] || m.character;
  const cls = ['hero', 'enter', open.length ? '' : 'idle', need.length ? 'need' : '', S.sel === m.id ? 'sel' : ''].filter(Boolean).join(' ');
  return `<button class="${cls}" data-m="${m.id}" data-w="${sz[0]}" data-h="${sz[1]}" style="--d:${(i * 0.07).toFixed(2)}s;--bd:${(3.8 + (i % 4) * 0.35).toFixed(2)}s;--bdl:-${(i * 0.53).toFixed(2)}s" aria-label="${esc(m.label)} (${esc(name)}) 할 일 ${open.length}건">
    ${open.length ? `<span class="bal${need.length ? ' w' : ''}"><i><span>${need.length ? '승인 ' + need.length : '할 일'}</span><span>${open.length}</span></i><em>${esc(top.title)}</em></span>` : ''}
    <span class="fig"><img src="assets/characters/${c.art}/${m.id}.webp" alt="${esc(name)}" draggable="false"></span>
    <span class="plate"><b data-full="${esc(m.label)}" data-short="${esc(SHORT[m.id] || m.label)}">${esc(m.label)}</b>${accs.map(a => { const x = account(a); return `<span style="--c:${x.color}">${esc(x.short)}</span>`; }).join('')}</span>
  </button>`;
}

function layout() {
  const row = $('#row'), stage = $('#stage');
  const sw = stage.clientWidth, rh = row.clientHeight, mob = MOBILE();
  row.classList.toggle('others', !!S.sel);
  const els = [...row.children];
  const panelW = (!mob && S.sel) ? 400 : 0, usable = sw - panelW;
  const place = (list, maxFrac, bottom, pad, stagger) => {
    const maxH = Math.max(...list.map(e => +e.dataset.h));
    const sumW = list.reduce((s, e) => s + +e.dataset.w, 0);
    let k = rh * maxFrac / maxH;
    const minGap = mob ? -6 : 4;
    k = Math.min(k, (usable - pad * 2 - minGap * (list.length - 1)) / sumW);
    const tot = sumW * k, gap = (usable - pad * 2 - tot) / (list.length - 1 || 1);
    let x = pad, idx = 0;
    const narrow = (usable - pad * 2) / list.length < 120; // 이름표가 겹칠 만큼 좁으면 짧은 이름
    list.forEach(e => {
      const w = +e.dataset.w * k, h = +e.dataset.h * k;
      const b = e.querySelector('.plate b');
      b.textContent = narrow ? b.dataset.short : b.dataset.full;
      e.style.left = (x + w / 2) + 'px';
      e.style.bottom = bottom + 'px';
      e.querySelector('img').style.setProperty('--h', h + 'px');
      const bal = e.querySelector('.bal');
      const up = stagger && bal ? ((idx++ % 2) ? 46 : 0) : 0;
      e.style.setProperty('--up', up + 'px');
      if (bal) { // 말풍선이 화면 밖으로 나가지 않게 안쪽으로 민다
        const cx = x + w / 2, bw = bal.offsetWidth || 100, edge = 8;
        const bx = Math.max(0, edge - (cx - bw / 2)) - Math.max(0, cx + bw / 2 - (usable - edge));
        bal.style.setProperty('--bx', bx + 'px');
      }
      x += w + gap;
    });
  };
  if (mob) {
    place(els.slice(0, 5), 0.36, rh * 0.57, 8, false);
    place(els.slice(5), 0.38, rh * 0.05, 8, false);
  } else {
    place(els, S.sel ? 0.8 : 0.86, rh * 0.1, 36, true);
  }
  els.forEach(e => e.classList.toggle('sel', e.dataset.m === S.sel));
}

/* ---------- 할 일 패널 ---------- */
function renderPanel() {
  const p = $('#panel');
  const h = S.sel && heroes(S.co).find(x => x.m.id === S.sel);
  p.classList.toggle('open', !!h);
  if (!h) return;
  const c = company(S.co);
  const name = (c.character_names || {})[h.m.id] || h.m.character;
  p.innerHTML = `<button class="x" data-close>닫기 ✕</button>
    <div class="eye">QUEST LOG</div>
    <h2>${esc(h.m.label)} <small style="font-size:13px;color:var(--dim);font-weight:500">· ${esc(name)}</small></h2>
    <div class="who">${esc(c.label)} · 할 일 ${h.open.length}건${h.need.length ? ` · <b style="color:var(--warn)">승인 ${h.need.length}</b>` : ''}
      ${h.accs.map(a => { const x = account(a); return `<span style="--c:${x.color}">${esc(x.short)}</span>`; }).join('') || ' · 담당 AI 없음'}</div>
    <ul class="list">${h.todos.map(({ t, doc }) => todoHTML(t, doc)).join('') || '<li class="empty">맡은 일이 없습니다. 메모를 남기면 담당 AI가 다음에 확인합니다.</li>'}</ul>
    <div class="acts"><button class="btn" data-memo>메모 남기기</button><button class="btn" data-close>로비로</button></div>`;
}

function todoHTML(t, doc) {
  const cls = { needs_approval: 'w', done: 'd', parked: 'p' }[t.status] || '';
  const key = `${doc._path}#${t.id}`;
  const dec = t.decision ? `<div class="dec ${t.decision.result === 'parked' ? 'pk' : ''}">${t.decision.result === 'approved' ? '✔ 승인함' : '⏸ 보류함'} · ${esc(t.decision.at)}${t.decision.note ? ' · ' + esc(t.decision.note) : ''}</div>` : '';
  const btn = [];
  if (t.status === 'needs_approval') btn.push(`<button class="sb go" data-act="approve" data-k="${esc(key)}">승인</button>`);
  if (t.status === 'needs_approval' || t.status === 'working') btn.push(`<button class="sb" data-act="park" data-k="${esc(key)}">보류</button>`);
  if (t.prev_status) btn.push(`<button class="sb" data-act="undo" data-k="${esc(key)}">되돌리기</button>`);
  btn.push(`<button class="sb" data-act="memo" data-k="${esc(key)}">메모</button>`);
  if (t.target_url || t.local_path) btn.push(`<button class="sb" data-act="open" data-k="${esc(key)}">작업 창 열기</button>`);
  const acc = account(doc.account);
  return `<li class="${cls}"><div class="h"><span class="dot"></span><span><span class="t">${esc(t.title)}</span>
      <span class="meta">${ST_LABEL[t.status] || t.status} · ${esc(acc.short)}${t.project ? ' · ' + esc(t.project) : ''} · ${esc(t.updated_at)}</span></span>
      <button class="pin ${t.pinned ? 'on' : ''}" data-act="pin" data-k="${esc(key)}" title="${t.pinned ? '고정 해제' : '위에 고정'}">📌</button></div>
    ${t.summary ? `<div class="meta" style="color:var(--ink);opacity:.85">${esc(t.summary)}</div>` : ''}
    ${t.status === 'needs_approval' && t.approval_needed ? `<div class="ask">${esc(t.approval_needed)}</div>` : ''}
    ${dec}<div class="ta">${btn.join('')}</div></li>`;
}

/* ---------- 버튼 동작 ---------- */
function find(key) {
  const [path, id] = key.split('#');
  const doc = S.files.find(f => f._path === path);
  return { doc, t: doc && doc.todos.find(x => x.id === id) };
}

async function act(kind, key) {
  const { doc, t } = find(key);
  if (!t) return;
  const at = nowKST();
  if (kind === 'approve') {
    t.prev_status = t.status; t.status = 'working'; t.decision = { result: 'approved', at, by: 'owner' };
    toast(`승인했습니다 — ${t.title}`);
  } else if (kind === 'park') {
    t.prev_status = t.status; t.status = 'parked'; t.decision = { result: 'parked', at, by: 'owner' };
    toast(`보류했습니다 — ${t.title}`);
  } else if (kind === 'undo') {
    t.status = t.prev_status; delete t.prev_status; delete t.decision;
    toast('되돌렸습니다');
  } else if (kind === 'pin') {
    t.pinned = !t.pinned; toast(t.pinned ? '위에 고정했습니다' : '고정을 풀었습니다');
  } else if (kind === 'memo') {
    return openMemo(doc.mission, t);
  } else if (kind === 'open') {
    if (t.target_url) window.open(t.target_url, '_blank', 'noopener');
    else if (t.local_path) { try { await navigator.clipboard.writeText(t.local_path); toast('폴더 경로를 복사했습니다'); } catch { toast(t.local_path); } }
    return;
  }
  await save(doc);
  render();
}

async function save(doc) {
  if (S.demo) setTimeout(() => toast('예시 화면이라 GitHub에는 저장되지 않습니다', 1800), 1400);
  // 4단계에서 GitHub 저장 연결
}

let memoFor = null;
function openMemo(mission, t) {
  memoFor = { mission, t };
  const c = company(S.co), m = S.cfg.missions.find(x => x.id === mission);
  $('#memoTitle').textContent = `${c.label} · ${m.label}${t ? ' · ' + t.title : ''}`;
  $('#memoText').value = '';
  $('#memoDlg').showModal();
  setTimeout(() => $('#memoText').focus(), 50);
}
$('#memoDlg').addEventListener('close', () => {
  const text = $('#memoText').value.trim();
  if ($('#memoDlg').returnValue !== 'ok' || !text || !memoFor) return;
  const memo = { text: memoFor.t ? `[${memoFor.t.title}] ${text}` : text, company: S.co, mission: memoFor.mission,
    device: localStorage.getItem('deck.device') || null, created_at: nowKST(), done: false };
  S.memos.unshift({ id: memo.created_at.replace(/\D/g, '').slice(0, 12) + '-' + Math.random().toString(36).slice(2, 6), ...memo });
  toast('메모를 남겼습니다' + (S.demo ? ' (예시 화면이라 저장되지 않음)' : ''), 2200);
});

let tt;
function toast(msg, ms = 1600) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), ms);
}

/* ---------- 이동 ---------- */
function go(co, sel = null) {
  if (co !== S.co) {
    [...$('#row').children].forEach(e => e.classList.add('leave'));
    S.co = co; S.sel = sel;
    setTimeout(render, S.shown ? 220 : 0);
  } else { S.sel = sel; render(); }
  history.replaceState(null, '', `#${co}${sel ? '/' + sel : ''}`);
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (a) { act(a.dataset.act, a.dataset.k); return; }
  const h = e.target.closest('.hero');
  if (h) { go(S.co, S.sel === h.dataset.m ? null : h.dataset.m); return; }
  const co = e.target.closest('[data-co]');
  if (co) { go(co.dataset.co); return; }
  if (e.target.closest('[data-close]')) { go(S.co, null); return; }
  if (e.target.closest('[data-memo]')) { openMemo(S.sel, null); return; }
  if (e.target.closest('#back')) { toast('길드 홀(전체 회사 화면)은 다음 단계에서 열립니다'); return; }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.sel && !$('#memoDlg').open) go(S.co, null);
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !$('#memoDlg').open && !/input|textarea/i.test(document.activeElement.tagName)) {
    const ids = S.cfg.companies.map(c => c.id), i = ids.indexOf(S.co);
    go(ids[(i + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length]);
  }
});
// 폰: 로비를 좌우로 밀면 회사가 바뀐다
let sx = null, sy = null;
$('#row').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
$('#row').addEventListener('touchend', e => {
  if (sx == null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    const ids = S.cfg.companies.map(c => c.id), i = ids.indexOf(S.co);
    go(ids[(i + (dx < 0 ? 1 : ids.length - 1)) % ids.length]);
  }
});
addEventListener('hashchange', () => {
  const [co, sel] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (company(co) && (co !== S.co || (sel || null) !== S.sel)) go(co, sel || null);
});
let rz;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { const was = MOBILE(); S.shown = was === S._mob ? S.shown : null; S._mob = was; render(); }, 120); });

/* ---------- 시작 ---------- */
(async function start() {
  const [demo, sizes] = await Promise.all([
    fetch('data/demo.json').then(r => r.json()),
    fetch('data/art-sizes.json').then(r => r.json()),
  ]);
  S.cfg = demo.config; S.files = demo.status; S.memos = demo.memos; S.sizes = sizes; S._mob = MOBILE();
  // 각 회사 로비 배경을 미리 받아 둔다 (회사 바꿀 때 바로 뜨게)
  S.cfg.companies.forEach(c => { const i = new Image(); i.src = c.lobby; });
  const [co, sel] = decodeURIComponent(location.hash.slice(1)).split('/');
  go(company(co) ? co : S.cfg.companies[0].id, sel || null);
})();
