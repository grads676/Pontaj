/* Logica de calcul a pontajului — partajată între aplicație (browser) și server (validare).
   Reproduce formulele din fișierul Excel "Planificare": normă, ore efectuate, ore suplimentare,
   ore reportate, SDSL și evidența concediilor. Utilizatorul NU poate modifica aceste calcule;
   poate modifica doar zilele din calendar (intrările). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MONTHS = ['ianuarie','februarie','martie','aprilie','mai','iunie','iulie','august','septembrie','octombrie','noiembrie','decembrie'];
  const DAYS_LONG = ['Luni','Marți','Miercuri','Joi','Vineri','Sâmbătă','Duminică'];
  const DAYS_SHORT = ['Lu','Ma','Mi','Jo','Vi','Sâ','Du'];

  // Tipuri de zi. kind: shift = tură (cu ore), leave = absență care scade norma, other = doar evidență
  const TYPES = [
    { code: 'Z',   label: 'Tură de zi (08–20)',      kind: 'shift' },
    { code: 'N',   label: 'Tură de noapte (20–08)',  kind: 'shift' },
    { code: 'CO',  label: 'Concediu de odihnă',       kind: 'leave' },
    { code: 'COS', label: 'Concediu suplimentar',     kind: 'leave' },
    { code: 'CM',  label: 'Concediu medical',         kind: 'leave' },
    { code: 'CP',  label: 'Curs profesional',         kind: 'leave' },
    { code: 'MIS', label: 'Misiune',                  kind: 'leave' },
    { code: 'DEL', label: 'Delegat',                  kind: 'leave' },
    { code: 'CPT', label: 'Concediu Paternal',        kind: 'leave' },
    { code: 'IP',  label: 'Învoire plătită',          kind: 'leave' },
    { code: 'LS',  label: 'Liber Sport',              kind: 'other' },
    { code: 'NP',  label: 'Neplanificat',             kind: 'other' },
    { code: 'R',   label: 'Recuperare (din ore reportate)', kind: 'other' },
  ];
  const BY_CODE = Object.fromEntries(TYPES.map(t => [t.code, t]));
  const LEAVE_CODES = TYPES.filter(t => t.kind === 'leave').map(t => t.code);
  const ALL_CODES = TYPES.map(t => t.code).concat(['L']); // L = zi liberă setată explicit
  const TALLY_CODES = ['CO','COS','CM','CP','MIS','DEL','CPT','IP','LS','NP'];
  const YEARLY_RESET = ['CO', 'COS'];   // zilele de CO și COS nu se adună de pe un an pe altul
  const DEFAULT_HOURS = 12;
  const NIGHT_EDGE_HOURS = 4;   // noapte 20–08 începută în ultima zi a lunii: 20:00–24:00 = 4 h în luna curentă, restul trece în luna următoare
  const SHIFT_HOURS_MAX = 24;
  const ANCHOR = '2027-01-01';
  // decalajul ciclului de 4 zile (0=zi, 1=noapte, 2,3=liber) pentru fiecare tură, ancorat pe 01.01.2027:
  // tura 3 noapte 01 | tura 4 zi 01, noapte 02 | tura 1 zi 02, noapte 03 | tura 2 zi 03, noapte 04
  const TURA_OFFSET = { 1: 3, 2: 2, 3: 1, 4: 0 };

  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
  const parse = s => ({ y: +s.slice(0, 4), m: +s.slice(5, 7), d: +s.slice(8, 10) });
  const toUTC = s => { const p = parse(s); return Date.UTC(p.y, p.m - 1, p.d); };
  const fromUTC = t => { const x = new Date(t); return ymd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()); };
  const addDays = (s, n) => fromUTC(toUTC(s) + n * 86400000);
  const diffDays = (a, b) => Math.round((toUTC(a) - toUTC(b)) / 86400000);
  const dow = s => (new Date(toUTC(s)).getUTCDay() + 6) % 7; // 0 = luni … 6 = duminică
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromUTC(toUTC(s)) === s;
  const isMonth = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  const monthOf = s => s.slice(0, 7);
  const addMonths = (mk, n) => { const y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1 + n; return ymd(y + Math.floor(m / 12), ((m % 12) + 12) % 12 + 1, 1).slice(0, 7); };
  const monthsBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));

  // Paștele ortodox (algoritmul Meeus, calendar iulian + 13 zile pentru 1900–2099)
  function easter(y) {
    const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
    const s = d + e + 114, m = Math.floor(s / 31), day = (s % 31) + 1;
    return addDays(ymd(y, m, day), 13);
  }
  const holCache = {};
  function holidays(y) {
    if (holCache[y]) return holCache[y];
    const e = easter(y), h = {};
    h[ymd(y, 1, 1)] = 'Anul Nou'; h[ymd(y, 1, 2)] = 'A doua zi de Anul Nou';
    h[ymd(y, 1, 6)] = 'Botezul Domnului'; h[ymd(y, 1, 7)] = 'Sf. Ioan Botezătorul';
    h[ymd(y, 1, 24)] = 'Ziua Unirii Principatelor Române';
    h[addDays(e, -2)] = 'Vinerea Mare'; h[e] = 'Paștele ortodox'; h[addDays(e, 1)] = 'A doua zi de Paște';
    h[ymd(y, 5, 1)] = 'Ziua Muncii'; h[ymd(y, 6, 1)] = 'Ziua Copilului';
    h[addDays(e, 49)] = 'Rusaliile'; h[addDays(e, 50)] = 'A doua zi de Rusalii';
    h[ymd(y, 8, 15)] = 'Adormirea Maicii Domnului'; h[ymd(y, 11, 30)] = 'Sf. Andrei';
    h[ymd(y, 12, 1)] = 'Ziua Națională a României';
    h[ymd(y, 12, 25)] = 'Crăciunul'; h[ymd(y, 12, 26)] = 'A doua zi de Crăciun';
    return (holCache[y] = h);
  }
  const holidayName = s => holidays(+s.slice(0, 4))[s] || null;
  const isWeekend = s => dow(s) >= 5;
  const isOff = s => isWeekend(s) || !!holidayName(s);       // sâmbătă, duminică sau sărbătoare legală
  const isWorkday = s => !isOff(s);

  // ---- Tură ----
  function phase(tura, date) {
    const p = (((diffDays(date, ANCHOR) + TURA_OFFSET[tura]) % 4) + 4) % 4;
    return p === 0 ? 'Z' : p === 1 ? 'N' : null;
  }
  function turaAt(history, date) {
    let t = null;
    for (const h of history || []) if (h.from <= date) t = h.tura; else break;
    return t;
  }
  const currentTura = history => (history && history.length ? history[history.length - 1].tura : null);

  const lastDayOfMonth = s => +s.slice(8, 10) === daysInMonth(+s.slice(0, 4), +s.slice(5, 7));
  const defaultHours = (code, date) => (code === 'N' && date && lastDayOfMonth(date) ? NIGHT_EDGE_HOURS : DEFAULT_HOURS);
  // ---- Zi ----
  // user = { history:[{from,tura}], entries:{ 'YYYY-MM-DD': {t,h?} }, startMonth, opening }
  const liveEntry = (user, date) => { const e = (user.entries || {})[date]; return e && !e.x ? e : null; };
  function baseInfo(user, date) {
    const e = liveEntry(user, date);
    const tura = turaAt(user.history, date);
    const auto = tura ? phase(tura, date) : null;
    let code = null, hours = 0, manual = false;
    if (e) { manual = true; code = e.t === 'L' ? null : e.t; }
    else if (auto) code = auto;
    if (code === 'Z' || code === 'N') hours = e && typeof e.h === 'number' ? e.h : defaultHours(code, date);
    else if (e && e.t === 'L' && typeof e.h === 'number') hours = e.h;      // ore adăugate într-o zi liberă
    const cur = currentTura(user.history);
    const prev = (code === 'Z' || code === 'N') && tura && cur && tura !== cur; // provine din tura anterioară
    return { date, day: +date.slice(8, 10), dow: dow(date), holiday: holidayName(date), off: isOff(date),
             code, hours, manual, auto, tura, prev, explicitOff: !!e && e.t === 'L' };
  }

  // Diferența (12 − ore trecute) unei nopți de la sfârșitul lunii se adaugă automat pe 1 a lunii următoare.
  function dayInfo(user, date) {
    const di = baseInfo(user, date); di.extra = 0;
    if (di.day === 1) { const p = baseInfo(user, addDays(date, -1)); if (p.code === 'N') di.extra = Math.max(0, DEFAULT_HOURS - p.hours); }
    return di;
  }

  // ---- Lună ----
  function monthDates(mk) {
    const y = +mk.slice(0, 4), m = +mk.slice(5, 7), n = daysInMonth(y, m), out = [];
    for (let d = 1; d <= n; d++) out.push(ymd(y, m, d));
    return out;
  }
  function monthCalc(user, mk, reportate) {
    const dates = monthDates(mk);
    let workdays = 0, leaveWork = 0, shiftHours = 0, r = 0, sdsl = 0;
    for (const s of dates) {
      const off = isOff(s);
      if (!off) workdays++;
      const di = dayInfo(user, s);
      if (di.extra) { shiftHours += di.extra; if (off) sdsl += di.extra; }
      if (di.hours > 0) { shiftHours += di.hours; if (off) sdsl += di.hours; }
      if (di.code === 'R') r++;
      else if (LEAVE_CODES.includes(di.code) && !off) leaveWork++;
    }
    const norm = (workdays - leaveWork) * 8;
    const done = shiftHours + r * 12;
    const sup = done - norm;
    const rem = reportate - r * 12;
    const carry = sup > 0 ? sup + rem : rem;
    return { month: mk, workdays, leaveWork, normBase: workdays * 8, norm, done, sup, reportate, recuperare: r * 12,
             rem, carry, sdsl, sdslLimit: workdays * 8 * 0.4 };
  }
  // Reportarea automată: "ore de reportat" dintr-o lună devin "ore reportate" în luna următoare.
  function monthCalcChained(user, mk) {
    const start = user.startMonth;
    if (!start || mk < start) return monthCalc(user, mk, 0);
    let rep = +user.opening || 0, res = null;
    for (let m = start; m <= mk; m = addMonths(m, 1)) { res = monthCalc(user, m, rep); rep = res.carry; }
    return res;
  }
  // Evidența separată a concediilor: pe lună, pe an și de la începutul evidenței.
  function tallies(user, mk) {
    const y = mk.slice(0, 4), start = user.startMonth || '0000-00';
    const mk0 = mk;
    const z = () => Object.fromEntries(TALLY_CODES.map(c => [c, 0]));
    const out = { month: z(), year: z(), total: z() };
    for (const [date, e] of Object.entries(user.entries || {})) {
      if (e.x || !TALLY_CODES.includes(e.t)) continue;
      const m = monthOf(date);
      if (m < start || m > mk0) continue;
      out.total[e.t]++;
      if (m.slice(0, 4) === y) out.year[e.t]++;
      if (m === mk0) out.month[e.t]++;
    }
    return out;
  }

  // Perioadă: zilele afectate. Doar concediul parental (CPT) sare peste sâmbătă, duminică și sărbători legale.
  function rangeDates(from, to, code) {
    const skip = code === 'CPT';
    const out = [];
    if (!isDate(from) || !isDate(to) || to < from) return out;
    for (let s = from, i = 0; s <= to && i < 400; s = addDays(s, 1), i++) if (!(skip && isOff(s))) out.push(s);
    return out;
  }
  function validEntry(e) {
    if (!e || typeof e !== 'object') return false;
    if (e.u !== undefined && !(typeof e.u === 'number' && isFinite(e.u))) return false;
    if (e.x === true) return e.t === undefined && e.h === undefined;      // zi ștearsă (piatră de mormânt), păstrată pentru sincronizare
    if (!ALL_CODES.includes(e.t)) return false;
    if (e.h !== undefined && !(typeof e.h === 'number' && isFinite(e.h) && e.h >= 0 && e.h <= SHIFT_HOURS_MAX)) return false;
    if (e.h !== undefined && e.t !== 'Z' && e.t !== 'N' && e.t !== 'L') return false;
    return true;
  }

  // Îmbinarea a două copii ale datelor (telefon ↔ server ↔ alt dispozitiv): pe fiecare zi câștigă cea mai recentă modificare;
  // setările (tura, luna de start, ore reportate) vin din copia cu cel mai recent metaTs. Rezultatul e același indiferent de ordine.
  const META = ['name', 'email', 'startMonth', 'opening', 'history', 'metaTs'];
  function mergeDocs(a, b) {
    const pickMeta = (a.metaTs || 0) !== (b.metaTs || 0) ? ((b.metaTs || 0) > (a.metaTs || 0) ? b : a)
      : (JSON.stringify(META.map(k => a[k])) <= JSON.stringify(META.map(k => b[k])) ? a : b);
    const out = {}; for (const k of META) if (pickMeta[k] !== undefined) out[k] = pickMeta[k];
    out.entries = {};
    for (const k of new Set([...Object.keys(a.entries || {}), ...Object.keys(b.entries || {})])) {
      const x = (a.entries || {})[k], y = (b.entries || {})[k];
      out.entries[k] = !x ? y : !y ? x : (y.u || 0) !== (x.u || 0) ? ((y.u || 0) > (x.u || 0) ? y : x) : (JSON.stringify(x) <= JSON.stringify(y) ? x : y);
    }
    return out;
  }
  function validDoc(d) {
    return !!d && typeof d === 'object' && typeof d.name === 'string' && isMonth(d.startMonth) && typeof d.opening === 'number' && isFinite(d.opening) &&
      Array.isArray(d.history) && d.history.length > 0 && d.history.every(h => h && isDate(h.from) && [1, 2, 3, 4].includes(h.tura)) &&
      !!d.entries && typeof d.entries === 'object' && Object.keys(d.entries).length <= 8000 && Object.entries(d.entries).every(([k, e]) => isDate(k) && validEntry(e));
  }

  return { mergeDocs, validDoc, liveEntry, YEARLY_RESET, MONTHS, DAYS_LONG, DAYS_SHORT, TYPES, BY_CODE, LEAVE_CODES, ALL_CODES, TALLY_CODES, DEFAULT_HOURS, NIGHT_EDGE_HOURS, defaultHours, SHIFT_HOURS_MAX,
           pad, ymd, parse, addDays, diffDays, dow, daysInMonth, isDate, isMonth, monthOf, addMonths, monthsBetween,
           easter, holidays, holidayName, isOff, isWorkday, phase, turaAt, currentTura, dayInfo, monthDates,
           monthCalc, monthCalcChained, tallies, rangeDates, validEntry };
});
