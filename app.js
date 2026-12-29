/* Aplicația Pontaj — interfață. Calculele vin exclusiv din calc.js și nu pot fi modificate de utilizator;
   se pot modifica doar zilele din calendar (și tura, de la o dată aleasă). */
(() => {
  'use strict';
  const C = window.Calc;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
    del: k => { try { localStorage.removeItem(k); } catch {} },
  };
  const nf = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });
  const fmt = n => nf.format(Math.round(n * 10) / 10);
  const fmtDate = s => s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4);
  const monthTitle = mk => C.MONTHS[+mk.slice(5, 7) - 1] + ' ' + mk.slice(0, 4);
  const todayStr = () => { const d = new Date(); return C.ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
  const ICON = {
    prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    menu: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/></svg>',
  };

  const S = { user: null, month: null, view: store.get('pontaj.view') === 'c' ? 'c' : 'v', offline: false };
  let sheetEl = null, ed = null;

  // ---------- date locale: aplicația funcționează complet pe telefon, fără internet ----------
  const DB_KEY = 'pontaj.data';
  const Local = {
    load() { try { return JSON.parse(localStorage.getItem(DB_KEY)); } catch { return null; } },
    save(d) {
      try { localStorage.setItem(DB_KEY, JSON.stringify(d)); }
      catch { throw { message: 'Nu s-au putut salva datele pe telefon (spațiu plin sau mod privat).' }; }
    },
  };
  const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  async function hashPw(pw, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
    if (window.crypto && crypto.subtle) {
      const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 150000, hash: 'SHA-256' }, key, 256);
      return { salt, hash: hex(bits) };
    }
    let h = 2166136261; for (const ch of salt + pw) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }   // rezervă, dacă browserul nu are crypto.subtle
    return { salt, hash: 'f' + h.toString(16) };
  }
  const checkPw = async (pw, rec) => (await hashPw(pw, rec.salt)).hash === rec.hash;

  // Modificările din calendar se salvează pe dispozitiv; nu se trimit nicăieri.
  async function api(path, method, body) {
    const d = Local.load(); if (!d) throw { message: 'Nu există date salvate.' };
    const u = d.user;
    if (path === '/days') {
      const set = body.set || {}, del = body.del || [];
      for (const [k, e] of Object.entries(set)) if (!C.isDate(k) || !C.validEntry(e)) throw { message: 'Date invalide.' };
      for (const k of del) if (!C.isDate(k)) throw { message: 'Dată invalidă.' };
      for (const [k, e] of Object.entries(set)) u.entries[k] = e.h === undefined ? { t: e.t } : { t: e.t, h: e.h };
      for (const k of del) delete u.entries[k];
      Local.save(d); return { entries: u.entries };
    }
    if (path === '/tura') {
      const tura = +body.tura; if (![1, 2, 3, 4].includes(tura) || !C.isDate(body.from)) throw { message: 'Date invalide.' };
      const keep = u.history.filter(h => h.from < body.from);
      if (!keep.length) keep.push({ from: u.history[0].from, tura });
      else if (keep[keep.length - 1].tura !== tura) keep.push({ from: body.from, tura });
      u.history = keep; Local.save(d); return { history: u.history };
    }
    throw { message: 'Negăsit.' };
  }
  function toast(msg, bad) {
    const t = $('#toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : '');
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 2400);
  }
  function setUser(u) { S.user = u; const d = Local.load(); if (d) { d.user = u; Local.save(d); } }

  // Statistică de utilizare (Google Analytics): doar numele evenimentului, fără email, nume sau date de pontaj.
 function trackLogged() {
  try {
    if (typeof window.gtag === 'function' && S.user) {
      window.gtag('event', 'utilizator_logat', {
        'nume_utilizator': S.user.name
      });
    }
  } catch {}
}

  // ---------- pornire ----------
  async function boot() {
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // să nu fie șterse datele de browser
    const d = Local.load();
    if (d && d.user && store.get('pontaj.session') === '1') { S.user = d.user; initMonth(); renderMain(); trackLogged(); return; }
    renderAuth();
  }
  function initMonth() {
    const t = todayStr().slice(0, 7), st = S.user.startMonth;
    S.month = t < st ? st : t;
  }

  // ---------- cont (se creează o singură dată, pe acest dispozitiv) ----------
  function renderAuth(err = '') {
    closeSheet();
    const reg = !Local.load();
    const now = todayStr().slice(0, 7), def = now < '2027-01' ? '2027-01' : now;
    const years = []; for (let y = +now.slice(0, 4); y <= +now.slice(0, 4) + 3; y++) years.push(y);
    $('#app').innerHTML = `
    <div class="auth">
      <div class="brand"><img src="icon-192.png" alt=""><div><h1>Pontaj</h1><p>Ture 12/24 și 12/48</p></div></div>
      <form id="authform" novalidate>
        ${reg ? `<div><label class="lab" for="f-name">Nume și prenume</label><input class="inp" id="f-name" autocomplete="name" required></div>` : ''}
        <div><label class="lab" for="f-email">Adresa de email</label><input class="inp" id="f-email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" required></div>
        <div><label class="lab" for="f-pass">Parola${reg ? ' (minim 8 caractere)' : ''}</label><input class="inp" id="f-pass" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required></div>
        ${reg ? `
        <div><span class="lab">Tura ta</span><div class="turas" id="f-tura">${[1, 2, 3, 4].map(t => `<button type="button" data-t="${t}" aria-pressed="${t === 1}">${t}</button>`).join('')}</div></div>
        <div class="two"><div><label class="lab" for="f-mm">Prima lună de evidență</label>
          <select class="inp" id="f-mm">${C.MONTHS.map((m, i) => `<option value="${i + 1}" ${+def.slice(5) === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        <div><label class="lab" for="f-yy">An</label><select class="inp" id="f-yy">${years.map(y => `<option ${y === +def.slice(0, 4) ? 'selected' : ''}>${y}</option>`).join('')}</select></div></div>
        <div><label class="lab" for="f-open">Ore reportate la început (opțional)</label><input class="inp" id="f-open" type="number" inputmode="decimal" step="0.5" value="0"></div>` : ''}
        <div class="err" id="auth-err" role="alert">${esc(err)}</div>
        <button class="btn pri" type="submit" id="auth-go">${reg ? 'Creează contul' : 'Intră în cont'}</button>
        <p class="note">${reg ? 'Creezi contul o singură dată. Datele de pontaj rămân doar pe acest dispozitiv. Aplicația funcționează fără internet; când are conexiune, trimite doar statistici de utilizare (Google Analytics), fără datele tale.' : 'Datele sunt salvate pe acest dispozitiv.'}</p>
        ${reg ? '<button type="button" class="btn" id="restore-first" style="flex:none;font-size:14px">Am o copie de rezervă — o restaurez</button>' : '<button type="button" class="btn" id="forgot" style="flex:none;font-size:13px">Am uitat parola</button>'}
      </form>
    </div>`;
    const sel = { tura: 1 };
    if (!reg) $('#forgot').onclick = () => {
      if (confirm('Ștergi TOATE datele de pe acest dispozitiv și începi de la zero? Fără o copie de rezervă, ele nu mai pot fi recuperate.')) { store.del(DB_KEY); store.del('pontaj.session'); renderAuth(); }
    };
    if (reg) $('#restore-first').onclick = () => restore(true);
    if (reg) $('#f-tura').onclick = e => {
      const b = e.target.closest('[data-t]'); if (!b) return; sel.tura = +b.dataset.t;
      document.querySelectorAll('#f-tura button').forEach(x => x.setAttribute('aria-pressed', x === b));
    };
    $('#authform').onsubmit = async e => {
      e.preventDefault();
      const v = id => ($('#' + id) ? $('#' + id).value : '');
      const email = v('f-email').trim().toLowerCase(), password = v('f-pass'), errEl = $('#auth-err'), btn = $('#auth-go');
      if (!email || !password) { errEl.textContent = 'Completează emailul și parola.'; return; }
      btn.disabled = true; errEl.textContent = '';
      try {
        if (reg) {
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw { message: 'Adresă de email invalidă.' };
          if (password.length < 8) throw { message: 'Parola trebuie să aibă minim 8 caractere.' };
          const name = v('f-name').trim(); if (!name) throw { message: 'Completează numele și prenumele.' };
          const startMonth = v('f-yy') + '-' + C.pad(+v('f-mm'));
          Local.save({ pass: await hashPw(password), user: { email, name, startMonth, opening: +v('f-open') || 0,
            history: [{ from: startMonth + '-01', tura: sel.tura }], entries: {} } });
        } else {
          const d = Local.load();
          if (!d || d.user.email !== email || !(await checkPw(password, d.pass))) throw { message: 'Email sau parolă incorecte.' };
        }
        store.set('pontaj.session', '1'); S.user = Local.load().user; initMonth(); renderMain(); trackLogged();
      } catch (er) { errEl.textContent = er.message; btn.disabled = false; }
    };
  }

  // ---------- ecran principal ----------
  function renderMain() {
    if (!S.user) return;
    const y = scrollY, u = S.user, mk = S.month;
    const cur = C.currentTura(u.history), td = todayStr();
    const dates = C.monthDates(mk), startDow = C.dow(dates[0]), weeks = Math.ceil((startDow + dates.length) / 7);
    const info = Object.fromEntries(dates.map(d => [d, C.dayInfo(u, d)]));
    const mc = C.monthCalcChained(u, mk), tl = C.tallies(u, mk);
    const used = new Set(Object.values(info).map(i => i.code).filter(Boolean));
    const hasPrev = Object.values(info).some(i => i.prev);
    const nManual = dates.filter(d => C.liveEntry(u, d)).length;

    // celule
    let cells = '';
    const vertical = S.view === 'v';
    if (vertical) for (let r = 0; r < 7; r++) cells += `<div class="dl ${r > 4 ? 'we' : ''}" style="grid-row:${r + 1};grid-column:1">${C.DAYS_SHORT[r]}</div>`;
    else for (let r = 0; r < 7; r++) cells += `<div class="dl ${r > 4 ? 'we' : ''}">${C.DAYS_SHORT[r]}</div>`;
    for (let w = 0; w < weeks; w++) for (let r = 0; r < 7; r++) {
      const idx = w * 7 + r - startDow, pos = vertical ? `style="grid-row:${r + 1};grid-column:${w + 2}"` : '';
      if (idx < 0 || idx >= dates.length) { cells += `<div class="cell void" ${pos}></div>`; continue; }
      const i = info[dates[idx]], cls = ['cell'];
      if (i.off) cls.push('off'); if (i.holiday) cls.push('hol'); if (i.date === td) cls.push('today');
      if (i.code) cls.push('has', 't-' + i.code); if (i.prev) cls.push('prev'); if (i.manual) cls.push('manual');
      const shift = i.code === 'Z' || i.code === 'N';
      if (i.extra && !i.code) cls.push('has', 't-N', 'spill');
      const freeH = !i.code && i.hours > 0;
      if (freeH && !i.extra) cls.push('has', 't-LH');
      const hrsTxt = (i.hours > 0 ? fmt(i.hours) : '') + (i.extra ? (i.hours > 0 ? ' ' : '') + '+' + fmt(i.extra) : '');
      const label = [C.DAYS_LONG[i.dow] + ' ' + i.day + ' ' + C.MONTHS[+mk.slice(5) - 1], i.holiday, i.code ? C.BY_CODE[i.code].label : 'liber',
        i.hours > 0 ? fmt(i.hours) + ' ore' + (freeH ? ' în zi liberă' : '') : '', i.extra ? '+' + fmt(i.extra) + ' ore din noaptea precedentă' : '', i.prev ? 'din tura ' + i.tura : ''].filter(Boolean).join(', ');
      cells += `<button class="${cls.join(' ')}" ${pos} data-date="${i.date}" aria-label="${esc(label)}">
        <span class="dn">${i.day}</span>${i.prev ? `<span class="tag">T${i.tura}</span>` : ''}
        <span class="cd">${i.code ? i.code : (i.extra ? 'N↳' : (freeH ? 'L' : ''))}</span><span class="ch">${hrsTxt}</span></button>`;
    }
    const sw = c => `<span><i class="sw t-${c}">${c}</i>${C.BY_CODE[c].label.replace(/ \(.*\)/, '')}</span>`;
    const legend = ['Z', 'N', ...C.TYPES.filter(t => t.kind !== 'shift').map(t => t.code).filter(c => used.has(c))].map(sw).join('') +
      (hasPrev ? '<span><i class="sw prev">T</i>Din tura anterioară</span>' : '') + '<span><i class="sw" style="background:var(--off)"></i>Sâm./Dum./sărbătoare</span>';

    const supCls = mc.sup > 0 ? 'pos' : mc.sup < 0 ? 'neg' : '';
    const sdslBad = mc.sdsl > mc.sdslLimit + 1e-9;
    const tallyRows = C.TALLY_CODES.filter(c => ['CO', 'COS', 'CM'].includes(c) || tl.total[c] > 0 || tl.year[c] > 0).map(c =>
      `<tr><td><i class="sw t-${c}">${c}</i>${esc(C.BY_CODE[c].label)}</td><td class="${tl.month[c] ? '' : 'z'}">${tl.month[c]}</td><td class="${tl.year[c] ? '' : 'z'}">${tl.year[c]}</td><td>${C.YEARLY_RESET.includes(c) ? '<span class="z">—</span>' : '<b>' + tl.total[c] + '</b>'}</td></tr>`).join('');

    $('#app').innerHTML = `
    <div class="page">
      <header class="top">
        <button class="ib" id="prev" aria-label="Luna anterioară" ${mk <= u.startMonth ? 'disabled' : ''}>${ICON.prev}</button>
        <h1>${monthTitle(mk)}<small>${esc(u.name)}</small></h1>
        <button class="ib" id="next" aria-label="Luna următoare" ${mk >= C.addMonths(u.startMonth, 60) ? 'disabled' : ''}>${ICON.next}</button>
        <button class="ib" id="menu" aria-label="Meniu">${ICON.menu}</button>
      </header>
      <div class="subbar">
        <button class="chip" id="tura">Tura <b>${cur}</b> · schimbă</button>
        <div class="seg" role="group" aria-label="Aspect calendar">
          <button data-view="v" aria-pressed="${vertical}">Vertical</button><button data-view="c" aria-pressed="${!vertical}">Clasic</button>
        </div>
      </div>
      <div class="cal ${vertical ? 'v' : 'c'}" id="cal" style="--w:${weeks}">${cells}</div>
      <div class="legend">${legend}</div>
      <button class="btn rst" id="reset-month" ${nManual && !S.offline ? '' : 'disabled'}>↺ Revenire la programul inițial · ${monthTitle(mk)}${nManual ? ' (' + nManual + ' ' + (nManual === 1 ? 'zi modificată' : 'zile modificate') + ')' : ''}</button>

      <h2>Rezumat lună</h2>
      <div class="stats">
        <div class="stat"><div class="l">Normă lunară</div><div class="v">${fmt(mc.norm)}<small>h</small></div>
          <div class="s">${mc.workdays} zile lucrătoare${mc.leaveWork ? ' − ' + mc.leaveWork + ' zile concediu/absență' : ''}</div></div>
        <div class="stat"><div class="l">Ore efectuate</div><div class="v">${fmt(mc.done)}<small>h</small></div>
          <div class="s">${mc.recuperare ? 'inclusiv ' + fmt(mc.recuperare) + ' h recuperare' : 'tură + recuperări'}</div></div>
        <div class="stat"><div class="l">Ore suplimentare</div><div class="v ${supCls}">${mc.sup > 0 ? '+' : ''}${fmt(mc.sup)}<small>h</small></div>
          <div class="s">${mc.sup < 0 ? 'sub normă' : 'efectuate − normă'}</div></div>
        <div class="stat"><div class="l">Reportate din luna anterioară</div><div class="v">${fmt(mc.reportate)}<small>h</small></div>
          <div class="s">${mc.recuperare ? 'rămase după recuperare: ' + fmt(mc.rem) + ' h' : 'preluate automat'}</div></div>
        <div class="stat hi wide"><div class="l">Ore de reportat în luna următoare</div><div class="v">${fmt(mc.carry)}<small>h</small></div>
          <div class="s">Se adaugă automat la ${monthTitle(C.addMonths(mk, 1))}</div></div>
        <div class="stat wide"><div class="l">Ore SDSL (sâmbătă, duminică, sărbători)</div><div class="v ${sdslBad ? 'warnc' : ''}">${fmt(mc.sdsl)}<small>h din max. ${fmt(mc.sdslLimit)} h (40% din normă)</small></div>
          ${sdslBad ? '<div class="s warnc">Limita de 40% este depășită.</div>' : ''}</div>
      </div>
      <p class="foot">Zilele viitoare din program sunt incluse în calcul ca planificate.</p>

      <h2>Evidență concedii și absențe (zile)</h2>
      <table class="tally"><thead><tr><th>Tip</th><th>Luna</th><th>${mk.slice(0, 4)}</th><th>Total</th></tr></thead><tbody>${tallyRows}</tbody></table>
      <p class="foot">„${mk.slice(0, 4)}” = cumulat de la 1 ianuarie; <b>CO și COS încep de la zero în fiecare an</b>. „Total” = cumulat de la începutul evidenței (${monthTitle(u.startMonth)}), pentru celelalte tipuri.</p>
    </div>`;
    scrollTo(0, y);
    const cal = $('#cal'); let sx = 0, sy = 0;
    cal.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    cal.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 40) go(dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  function go(n) {
    const m = C.addMonths(S.month, n);
    if (m < S.user.startMonth || m > C.addMonths(S.user.startMonth, 60)) return;
    S.month = m; renderMain(); scrollTo(0, 0);
  }

  document.addEventListener('click', e => {
    if (!S.user || !$('.page')) return;
    const t = e.target;
    if (t.closest('#prev')) return go(-1);
    if (t.closest('#next')) return go(1);
    if (t.closest('#menu')) return openMenu();
    if (t.closest('#tura')) return openTura();
    if (t.closest('#reset-month')) return resetMonth();
    const v = t.closest('[data-view]');
    if (v) { S.view = v.dataset.view; store.set('pontaj.view', S.view); return renderMain(); }
    const c = t.closest('.cell[data-date]');
    if (c) return openDay(c.dataset.date);
  });

  // ---------- foi (sheet) ----------
  function openSheet(html, onClick, onInput) {
    closeSheet(true);
    const root = $('#sheet-root');
    root.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    sheetEl = $('.sheet', root);
    requestAnimationFrame(() => { $('.scrim', root).classList.add('on'); sheetEl.classList.add('on'); });
    $('.scrim', root).onclick = () => closeSheet();
    sheetEl.onclick = e => onClick && onClick(e);
    sheetEl.oninput = e => onInput && onInput(e);
    document.body.style.overflow = 'hidden';
  }
  function closeSheet(keep) {
    const root = $('#sheet-root'); if (!root.firstChild) return;
    root.innerHTML = ''; sheetEl = null;
    if (!keep) { ed = null; document.body.style.overflow = ''; }
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

  // ---------- editare zi / perioadă ----------
  function openDay(date) {
    const di = C.dayInfo(S.user, date);
    ed = { date, di, type: di.code || 'L', hours: di.code === 'Z' || di.code === 'N' || !di.code ? di.hours : C.defaultHours('Z', date), to: date };
    openSheet('', dayClick, dayInput); drawDay();
  }
  function drawDay() {
    const { date, di, type } = ed, shift = type === 'Z' || type === 'N', hasHours = shift || type === 'L', leaveLike = !shift && type !== 'L';
    const dates = leaveLike ? C.rangeDates(date, ed.to, type) : [date];
    const total = leaveLike ? C.diffDays(ed.to, date) + 1 : 1, skipped = leaveLike ? total - dates.length : 0;
    const blocked = leaveLike && dates.length === 0;
    const canSave = !blocked && !S.offline;
    sheetEl.innerHTML = `<div class="grab"></div>
      <h3>${C.DAYS_LONG[di.dow]}, ${di.day} ${C.MONTHS[+date.slice(5, 7) - 1]} ${date.slice(0, 4)}</h3>
      <div class="sub">${di.holiday ? `<span class="badge hol">${esc(di.holiday)}</span> ` : ''}${di.prev ? `<span class="badge">Din tura ${di.tura}</span> ` : ''}${di.tura && !di.prev ? 'Tura ' + di.tura : ''}${di.manual ? ' · modificat manual' : ''}</div>
      <div class="types" role="group" aria-label="Tip zi">
        ${[['Z'], ['N'], ['L']].map(([c]) => tyBtn(c)).join('')}
        ${C.TYPES.filter(t => t.kind !== 'shift').map(t => tyBtn(t.code)).join('')}
      </div>
      ${hasHours ? `<div class="field"><label for="hrs">${shift ? 'Număr de ore' : 'Ore lucrate în zi liberă'}</label>
        <div class="step"><button type="button" data-step="-1" aria-label="Scade o oră">−</button><input id="hrs" type="number" inputmode="decimal" min="0" max="24" step="0.5" value="${ed.hours}"><span class="u">ore</span><button type="button" data-step="1" aria-label="Crește o oră">+</button></div>
        <p class="note">${type === 'L' ? 'Adaugă orele lucrate într-o zi liberă (0 = fără ore). Se adună la orele efectuate; în weekend sau sărbători intră și la SDSL.' : type === 'N' && C.defaultHours('N', date) !== C.DEFAULT_HOURS ? `Noapte la sfârșit de lună: se calculează inițial cu ${C.NIGHT_EDGE_HOURS} h (20:00–24:00); diferența de ${fmt(Math.max(0, C.DEFAULT_HOURS - ed.hours))} h trece automat pe 1 ${C.MONTHS[(+date.slice(5, 7)) % 12]}. Poți modifica orele.` : `Completat automat cu ${C.defaultHours(type, date)} ore (${type === 'Z' ? '08–20' : '20–08'}); îl poți modifica.`}</p></div>` : ''}
      ${di.extra ? `<p class="note">Include +${fmt(di.extra)} h din tura de noapte de la sfârșitul lunii precedente (adăugate automat).</p>` : ''}
      ${leaveLike ? `<div class="field"><label for="to">Până la data (perioadă, opțional)</label><input class="inp" id="to" type="date" value="${ed.to}" min="${date}">
        <p class="note ${blocked ? 'err' : ''}">${blocked ? 'Ziua aleasă este sâmbătă, duminică sau sărbătoare legală — concediul paternal nu se adaugă în aceste zile.' :
          `Se completează ${dates.length} ${dates.length === 1 ? 'zi' : 'zile'}${skipped ? ` (${skipped} sărite: sâmbete, duminici, sărbători legale — regulă pentru concediul paternal)` : ''}.`}</p></div>` : ''}
      ${type === 'L' && di.auto && !(ed.hours > 0) ? '<p class="note">Ziua devine liberă (se elimină tura planificată).</p>' : ''}
      <div class="row">
        ${di.manual ? '<button class="btn dng" data-act="reset">Resetează</button>' : ''}
        <button class="btn" data-act="close">Anulează</button>
        <button class="btn pri" data-act="save" ${canSave ? '' : 'disabled'}>Salvează</button>
      </div>`;
  }
  function tyBtn(code) {
    const lab = code === 'L' ? 'Liber (poți adăuga ore)' : C.BY_CODE[code].label;
    return `<button class="ty ${code === 'L' ? '' : 't-' + code}" data-type="${code}" aria-pressed="${ed.type === code}"><b>${code === 'L' ? '—' : code}</b>${esc(lab)}</button>`;
  }
  function dayInput(e) {
    if (!ed) return;
    if (e.target.id === 'hrs') { const v = parseFloat(e.target.value.replace(',', '.')); ed.hours = isFinite(v) ? Math.min(24, Math.max(0, v)) : ed.hours; }
    if (e.target.id === 'to') { ed.to = e.target.value && e.target.value >= ed.date ? e.target.value : ed.date; drawDayKeepFocus('to'); }
  }
  function drawDayKeepFocus(id) { drawDay(); const el = $('#' + id); if (el) el.focus(); }
  async function dayClick(e) {
    if (!ed) return;
    const ty = e.target.closest('[data-type]'), st = e.target.closest('[data-step]'), act = e.target.closest('[data-act]');
    if (ty) { const was = ed.type; ed.type = ty.dataset.type; if (ed.type === 'Z' || ed.type === 'N') { if (was !== ed.type || was === 'L') ed.hours = C.defaultHours(ed.type, ed.date); }
      else if (ed.type === 'L') ed.hours = di.explicitOff || !di.code ? di.hours : 0; ed.to = ed.date; return drawDay(); }
    if (st) { ed.hours = Math.min(24, Math.max(0, (+ed.hours || 0) + +st.dataset.step)); return drawDay(); }
    if (!act) return;
    if (act.dataset.act === 'close') return closeSheet();
    const { date, di, type } = ed, set = {}, del = [];
    if (act.dataset.act === 'reset') del.push(date);
    else if (type === 'Z' || type === 'N') {
      if (type === di.auto && ed.hours === C.defaultHours(type, date)) del.push(date); else set[date] = { t: type, h: ed.hours };
    } else if (type === 'L') { if (ed.hours > 0) set[date] = { t: 'L', h: ed.hours }; else if (di.auto) set[date] = { t: 'L' }; else del.push(date); }
    else for (const d of C.rangeDates(date, ed.to, type)) set[d] = { t: type };
    act.disabled = true;
    try {
      const r = await api('/days', 'POST', { set, del });
      S.user.entries = r.entries; setUser(S.user); closeSheet(); renderMain(); toast('Salvat');
    } catch (er) { act.disabled = false; toast(er.message, true); }
  }

  // ---------- revenire la programul inițial (doar luna afișată) ----------
  async function resetMonth() {
    const mk = S.month, del = C.monthDates(mk).filter(d => (S.user.entries || {})[d]);
    if (!del.length) return;
    if (!confirm('Revii la programul inițial pentru ' + monthTitle(mk) + '? Se șterg cele ' + del.length + ' modificări manuale din această lună (ore, concedii, zile libere). Celelalte luni nu se schimbă.')) return;
    try {
      const r = await api('/days', 'POST', { set: {}, del });
      S.user.entries = r.entries; setUser(S.user); renderMain(); toast('Luna a revenit la programul inițial');
    } catch (er) { toast(er.message, true); }
  }

  // ---------- schimbare tură ----------
  function openTura() {
    const u = S.user, first = u.history[0].from, td = todayStr();
    ed = { tura: C.currentTura(u.history), from: td < first ? first : td };
    openSheet('', turaClick, e => { if (e.target.id === 'tfrom') { ed.from = e.target.value || ed.from; } });
    drawTura();
  }
  function drawTura() {
    const u = S.user, h = u.history;
    sheetEl.innerHTML = `<div class="grab"></div><h3>Schimbă tura</h3>
      <div class="sub">Alege noua tură și data de la care este valabilă. Zilele dinainte rămân din tura anterioară și apar cu altă culoare în calendar.</div>
      <div class="turas" role="group" aria-label="Tura">${[1, 2, 3, 4].map(t => `<button data-t="${t}" aria-pressed="${ed.tura === t}">${t}</button>`).join('')}</div>
      <div class="field"><label for="tfrom">Valabilă de la</label><input class="inp" id="tfrom" type="date" value="${ed.from}" min="${h[0].from}"></div>
      <p class="note">Programul se completează automat cu ${C.DEFAULT_HOURS} ore pe tură (zi / noapte); orele pot fi modificate zi cu zi.</p>
      <div class="field"><span class="lab">Istoric</span><ul class="hist">${h.map(x => `<li>Tura ${x.tura} — din ${fmtDate(x.from)}</li>`).join('')}</ul></div>
      <div class="row"><button class="btn" data-act="close">Anulează</button><button class="btn pri" data-act="save" ${S.offline ? 'disabled' : ''}>Salvează</button></div>`;
  }
  async function turaClick(e) {
    if (!ed) return;
    const t = e.target.closest('[data-t]'), act = e.target.closest('[data-act]');
    if (t) { ed.tura = +t.dataset.t; return drawTura(); }
    if (!act) return;
    if (act.dataset.act === 'close') return closeSheet();
    if (!C.isDate(ed.from)) return toast('Alege o dată validă.', true);
    act.disabled = true;
    try {
      const r = await api('/tura', 'POST', { tura: ed.tura, from: ed.from });
      S.user.history = r.history; setUser(S.user); closeSheet(); renderMain(); toast('Tura a fost schimbată');
    } catch (er) { act.disabled = false; toast(er.message, true); }
  }

  // ---------- copie de rezervă: alegi tu unde se salvează și de unde se restaurează ----------
  const backupName = () => 'pontaj-copie-' + todayStr() + '.json';
  async function backup() {
    const d = Local.load(); if (!d) return;
    const json = JSON.stringify(d), name = backupName();
    try {
      if (window.showSaveFilePicker) {       // laptop (Chrome/Edge): alegi folderul și numele fișierului
        const h = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'Copie Pontaj', accept: { 'application/json': ['.json'] } }] });
        const w = await h.createWritable(); await w.write(json); await w.close(); return toast('Copia de rezervă a fost salvată');
      }
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {       // telefon: meniul „Salvează în Fișiere / Drive / Trimite”
        await navigator.share({ files: [file], title: 'Copie de rezervă Pontaj' }); return toast('Copia de rezervă a fost trimisă');
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }                  // anulat de utilizator
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));   // rezervă: descărcare obișnuită
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000); toast('Copia de rezervă a fost descărcată');
  }
  // Restaurare: se alege fișierul din orice loc al dispozitivului (Fișiere, Drive, card SD…). Înlocuiește datele de pe dispozitiv.
  function restore(first) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json,text/plain';
    inp.onchange = async () => {
      try {
        const d = JSON.parse(await inp.files[0].text());
        if (!d.pass || !C.validDoc(d.user)) throw 0;
        if (!confirm(first ? 'Restaurezi datele din copie pe acest dispozitiv? Te vei autentifica cu emailul și parola din contul copiat.'
                           : 'Înlocuiești TOATE datele de pe acest dispozitiv cu cele din copie?')) return;
        Local.save({ pass: d.pass, user: d.user });
        if (first) { store.del('pontaj.session'); renderAuth(); return toast('Copie restaurată — autentifică-te'); }
        S.user = d.user; closeSheet(); initMonth(); renderMain(); toast('Datele au fost restaurate');
      } catch (e) { toast((e && e.message) || 'Fișier de copie invalid.', true); }
    };
    inp.click();
  }

  // ---------- meniu ----------
  function openMenu() {
    const u = S.user;
    openSheet(`<h3>${esc(u.name)}</h3><div class="sub">${esc(u.email)}</div>
      <button class="menuitem" data-m="tura">Schimbă tura <span>›</span></button>
      <button class="menuitem" data-m="today">Mergi la luna curentă <span>›</span></button>
      <button class="menuitem" data-m="backup">Salvează o copie de rezervă… <span>›</span></button>
      <button class="menuitem" data-m="restore">Restaurează dintr-o copie… <span>›</span></button>
      <button class="menuitem" data-m="out" style="color:var(--danger)">Ieșire din cont <span>›</span></button>
      <div class="row"><button class="btn" data-m="close">Închide</button></div>
      <p class="note">Datele sunt doar pe acest dispozitiv. Pentru alt telefon sau laptop: salvează o copie aici, apoi restaureaz-o pe celălalt dispozitiv. Fă copii periodic.</p>
      <p class="note">Calculele (normă, ore efectuate, suplimentare, reportări, evidențe) sunt automate și nu pot fi modificate; se modifică doar zilele din calendar.</p>`,
    async e => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'close') return closeSheet();
      if (b.dataset.m === 'tura') return openTura();
      if (b.dataset.m === 'backup') return backup();
      if (b.dataset.m === 'restore') return restore();
      if (b.dataset.m === 'today') { closeSheet(); initMonth(); renderMain(); return; }
      if (b.dataset.m === 'out') {
        if (!confirm('Ieși din cont? Datele rămân salvate; te autentifici din nou cu parola.')) return;
        store.del('pontaj.session'); S.user = null; S.month = null; renderAuth();
      }
    });
  }

  boot();
})();
