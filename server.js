#!/usr/bin/env node
/* Server Pontaj — fără dependențe externe (Node 18+).
   Conturi email + parolă, sesiune permanentă (autentificare o singură dată), API pentru zilele din calendar.
   Calculele NU sunt expuse spre modificare: serverul stochează doar zilele introduse și istoricul turei. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const C = require('./public/calc.js');

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const INVITE_CODE = process.env.INVITE_CODE || '';          // opțional: cod cerut la crearea contului
const SESSION_DAYS = 365;
const PUBLIC = path.join(__dirname, 'public');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- stocare (fișier JSON, scriere atomică) ----------
let db = { users: {}, sessions: {} };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
db.users = db.users || {}; db.sessions = db.sessions || {};
function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(tmp, DB_FILE);
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hashPass = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  ({ salt, hash: crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex') });
const checkPass = (pw, rec) => {
  const a = Buffer.from(hashPass(pw, rec.salt).hash, 'hex'), b = Buffer.from(rec.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const findByEmail = email => Object.values(db.users).find(u => u.email === email);

// ---------- CLI: resetare parolă (nu există e-mail de recuperare) ----------
if (process.argv[2] === 'reset-password') {
  const [email, pw] = [String(process.argv[3] || '').trim().toLowerCase(), process.argv[4] || ''];
  const u = findByEmail(email);
  if (!u) { console.error('Cont inexistent:', email); process.exit(1); }
  if (pw.length < 8) { console.error('Parola trebuie să aibă minim 8 caractere.'); process.exit(1); }
  u.pass = hashPass(pw);
  for (const [k, s] of Object.entries(db.sessions)) if (s.uid === u.id) delete db.sessions[k];
  save(); console.log('Parola a fost schimbată pentru', email); process.exit(0);
}

// ---------- utilitare HTTP ----------
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; manifest-src 'self'; frame-ancestors 'none'",
};
function send(res, code, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { ...SEC_HEADERS, ...CORS, ...(isObj ? { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } : {}), ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
const fail = (res, code, msg) => send(res, code, { error: msg });
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 2 * 1024 * 1024) { reject(Object.assign(new Error('Cerere prea mare'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('JSON invalid'), { status: 400 })); } });
    req.on('error', reject);
  });
}
const attempts = new Map(); // limitare încercări de autentificare
function limited(key) {
  const now = Date.now(), a = (attempts.get(key) || []).filter(t => now - t < 15 * 60 * 1000);
  attempts.set(key, a); return a.length >= 10;
}
const noteAttempt = key => attempts.set(key, [...(attempts.get(key) || []), Date.now()]);
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (!v.some(t => now - t < 15 * 60 * 1000)) attempts.delete(k); }, 10 * 60 * 1000).unref();
setInterval(() => { const now = Date.now(); let ch = false; for (const [k, s] of Object.entries(db.sessions)) if (s.exp < now) { delete db.sessions[k]; ch = true; } if (ch) save(); }, 60 * 60 * 1000).unref();

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
// Copia de date a utilizatorului (fără parolă). Serverul stochează doar zilele introduse și setările; calculele se fac în aplicație.
function sanitizeDoc(d, email) {
  if (!C.validDoc(d)) throw Object.assign(new Error('Date invalide.'), { status: 400 });
  const entries = {};
  for (const [k, e] of Object.entries(d.entries)) {
    const o = {}; if (e.x) o.x = true; else { o.t = e.t; if (e.h !== undefined) o.h = e.h; } if (e.u !== undefined) o.u = e.u; entries[k] = o;
  }
  return { name: clean(d.name, 80) || 'Utilizator', email, startMonth: d.startMonth, opening: Math.max(-5000, Math.min(5000, d.opening)),
    history: d.history.map(h => ({ from: h.from, tura: h.tura })).sort((a, b) => (a.from < b.from ? -1 : 1)), entries, metaTs: Number.isFinite(d.metaTs) ? d.metaTs : 0 };
}
function newSession(uid) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.sessions[sha(token)] = { uid, exp: Date.now() + SESSION_DAYS * 864e5 };
  return token;
}
function authed(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const s = db.sessions[sha(m[1])];
  if (!s || s.exp < Date.now()) return null;
  return db.users[s.uid] || null;
}

// ---------- API ----------
async function api(req, res, url) {
  // în spatele unui proxy (Render, Railway…) setează TRUST_PROXY=1 ca limitarea să folosească IP-ul real
  const ip = (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
  const route = req.method + ' ' + url.pathname;

  if (route === 'GET /api/config') return send(res, 200, { pontaj: true, inviteRequired: !!INVITE_CODE });

  if (route === 'POST /api/register') {
    if (limited('reg:' + ip)) return fail(res, 429, 'Prea multe încercări. Reîncearcă mai târziu.');
    noteAttempt('reg:' + ip);
    const b = await readBody(req);
    const email = clean(b.email, 120).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(res, 400, 'Adresă de email invalidă.');
    if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 200) return fail(res, 400, 'Parola trebuie să aibă minim 8 caractere.');
    if (INVITE_CODE && b.invite !== INVITE_CODE) return fail(res, 403, 'Cod de invitație incorect.');
    if (findByEmail(email)) return fail(res, 409, 'Există deja un cont cu acest email.');
    const doc = sanitizeDoc(b.doc, email);
    const id = crypto.randomUUID();
    db.users[id] = { id, email, pass: hashPass(b.password), doc, created: Date.now() };
    const token = newSession(id); save();
    return send(res, 201, { token, doc });
  }

  if (route === 'POST /api/login') {
    const b = await readBody(req);
    const email = clean(b.email, 120).toLowerCase();
    const key = 'login:' + ip + ':' + email;
    if (limited(key)) return fail(res, 429, 'Prea multe încercări. Reîncearcă peste 15 minute.');
    const u = findByEmail(email);
    if (!u || typeof b.password !== 'string' || !checkPass(b.password, u.pass)) { noteAttempt(key); return fail(res, 401, 'Email sau parolă incorecte.'); }
    const token = newSession(u.id); save();
    return send(res, 200, { token, doc: u.doc });
  }

  const user = authed(req);
  if (!user) return fail(res, 401, 'Neautentificat.');

  if (route === 'GET /api/me') return send(res, 200, { doc: user.doc });

  if (route === 'POST /api/logout') {
    delete db.sessions[sha((req.headers.authorization || '').slice(7))]; save();
    return send(res, 200, { ok: true });
  }

  // Sincronizare: primește copia dispozitivului, o îmbină cu cea de pe server (ultima modificare pe zi câștigă) și returnează rezultatul.
  if (route === 'POST /api/sync') {
    const b = await readBody(req);
    user.doc = sanitizeDoc(C.mergeDocs(user.doc, sanitizeDoc(b.doc, user.email)), user.email);
    save();
    return send(res, 200, { doc: user.doc });
  }

  return fail(res, 404, 'Negăsit.');
}

// ---------- fișiere statice ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname); if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) return fail(res, 403, 'Interzis.');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Negăsit', { 'Content-Type': 'text/plain; charset=utf-8' });
    const ext = path.extname(file);
    send(res, 200, data, { 'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || p === '/sw.js' ? 'no-cache' : 'public, max-age=3600' });
  });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') return send(res, 204, '');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Metodă nepermisă.');
    return serveStatic(req, res, url);
  } catch (e) {
    if (e.status) return fail(res, e.status, e.message);
    console.error(e); return fail(res, 500, 'Eroare internă.');
  }
}).listen(PORT, () => console.log('Pontaj pornit pe portul ' + PORT));
