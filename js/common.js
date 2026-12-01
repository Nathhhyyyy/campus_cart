const $ = (s, r = document) => r.querySelector(s);
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e[k] = v;
  }
  kids.flat().forEach(c => e.append(c instanceof Node ? c : document.createTextNode(c ?? '')));
  return e;
}
const money = n => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n);
let toastTimer;
function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---------- Data storage ----------
// All shared data lives in data.json on the server (see server.js).
// Every write is: fetch the latest data -> apply the change -> save with the version we read.
// If another device saved in between, the server answers "conflict" and we re-read and retry,
// so changes from different devices are never lost or overwritten.
const DB = {
  data: null,
  url: '/api/data',

  async load() {
    try {
      const res = await fetch(this.url, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      this.data = this.normalize(await res.json());
      return true;
    } catch (e) {
      console.error('Failed to load data:', e);
      return false; // keep whatever we had; never replace it with an empty database
    }
  },

  normalize(rec) {
    const d = (rec && typeof rec === 'object' && !Array.isArray(rec)) ? rec : {};
    for (const k of ['users', 'businesses', 'products', 'admins']) if (!Array.isArray(d[k])) d[k] = [];
    if (typeof d._v !== 'number') d._v = 0;
    if (!d.map) d.map = this.getDefaultMap();
    return d;
  },

  // Returns true when saved, 'conflict' when someone else saved first.
  async save() {
    const res = await fetch(this.url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.data)
    });
    if (res.status === 409) return 'conflict';
    if (res.status === 413) throw new Error('Too much data — try a smaller photo or delete some products.');
    if (!res.ok) throw new Error('Could not save (error ' + res.status + '). Please try again.');
    this.data._v = (await res.json()).v;
    return true;
  },

  // Safe write: reload latest, let fn change it, save. Retries if another device saved at the same moment.
  async update(fn) {
    for (let i = 0; i < 6; i++) {
      if (!(await this.load())) throw new Error("Can't reach the server. Check your connection and try again.");
      const result = fn(this.data);
      if ((await this.save()) === true) return result;
    }
    throw new Error('Many people are saving at once. Please try again.');
  },

  // Calls onChange() whenever another device changes the data (checks every 10 seconds).
  watch(onChange) {
    setInterval(async () => {
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        const { v } = await res.json();
        if (this.data && v !== this.data._v && await this.load()) onChange();
      } catch { /* offline: try again next tick */ }
    }, window.CAMPUS_POLL_MS || 10000);
  },

  getUsers() { return this.data?.users || []; },
  getBusinesses() { return this.data?.businesses || []; },
  getProducts() { return this.data?.products || []; },
  getAdmins() { return this.data?.admins || []; },
  getMapData() { return this.data?.map || this.getDefaultMap(); },

  getDefaultMap() {
    return {
      width: 600,
      height: 720,
      buildings: [
        ['Admin', 50, 50, 100, 80],
        ['Library', 200, 50, 120, 100],
        ['Engineering', 350, 50, 150, 120],
        ['Gymnasium', 50, 200, 100, 100],
        ['Quadrangle', 200, 200, 200, 200],
        ['Canteen', 450, 200, 100, 80]
      ],
      nodes: {
        'main': [300, 680, 'Main Gate'],
        'side': [50, 350, 'Side Gate'],
        'back': [550, 350, 'Back Gate'],
        'center': [300, 300, 'Center'],
        'quad_nw': [200, 200, 'Quad NW'],
        'quad_ne': [400, 200, 'Quad NE'],
        'quad_sw': [200, 400, 'Quad SW'],
        'quad_se': [400, 400, 'Quad SE'],
        'admin_front': [100, 130, 'Admin Front'],
        'lib_front': [260, 150, 'Library Front'],
        'eng_front': [425, 170, 'Engineering Front'],
        'gym_front': [100, 300, 'Gym Front'],
        'canteen_front': [500, 280, 'Canteen Front']
      },
      paths: [
        ['main', 'center'], ['side', 'center'], ['back', 'center'],
        ['center', 'quad_nw'], ['center', 'quad_ne'], ['center', 'quad_sw'], ['center', 'quad_se'],
        ['quad_nw', 'quad_ne'], ['quad_ne', 'quad_se'], ['quad_se', 'quad_sw'], ['quad_sw', 'quad_nw'],
        ['admin_front', 'quad_nw'], ['lib_front', 'quad_nw'], ['eng_front', 'quad_ne'],
        ['gym_front', 'quad_sw'], ['canteen_front', 'quad_se']
      ],
      gates: ['main', 'side', 'back']
    };
  }
};

// ---------- Sessions ----------
// Seller and admin sessions are separate so logging into one never logs you out of the other.
const SESSION_KEYS = { seller: 'campusmart_user', admin: 'campusmart_admin' };
function getUser(role = 'seller') {
  try { return JSON.parse(localStorage.getItem(SESSION_KEYS[role]) || 'null'); } catch { return null; }
}
function setUser(user, role = 'seller') {
  try { localStorage.setItem(SESSION_KEYS[role], JSON.stringify(user)); } catch (e) { console.error(e); }
}
function clearUser(role = 'seller') {
  try { localStorage.removeItem(SESSION_KEYS[role]); } catch (e) { console.error(e); }
}

function generateId() {
  return (crypto.randomUUID && crypto.randomUUID()) || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
const normEmail = s => (s || '').trim().toLowerCase();

// ---------- Passwords ----------
// New accounts use salted SHA-256. Old accounts (created with the previous
// 32-bit hash) still log in and are upgraded automatically on first login.
function legacyHash(password) {
  let hash = 0;
  for (let i = 0; i < password.length; i++) { hash = ((hash << 5) - hash) + password.charCodeAt(i); hash = hash & hash; }
  return hash.toString(16);
}
async function sha256(text) {
  if (!(window.crypto && crypto.subtle)) throw new Error('This page needs https:// (or localhost) to handle passwords.');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}
async function makePasswordFields(password) {
  const salt = generateId();
  return { salt, password: await sha256(salt + password) };
}
async function passwordMatches(user, password) {
  if (user.salt) return user.password === await sha256(user.salt + password);
  return user.password === legacyHash(password);
}
// Call after a successful login; upgrades an old-style hash in place.
async function upgradePasswordIfNeeded(user, password) {
  if (user.salt) return;
  try {
    const fields = await makePasswordFields(password);
    await DB.update(d => { const u = d.users.find(x => x.id === user.id); if (u) Object.assign(u, fields); });
  } catch (e) { console.warn('Password upgrade skipped:', e.message); }
}

// ---------- Opening hours (Asia/Manila) ----------
function manilaNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date());
  const get = t => parts.find(p => p.type === t).value;
  return {
    day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
    minutes: (parseInt(get('hour'), 10) % 24) * 60 + parseInt(get('minute'), 10)
  };
}
function isOpenNow(b) {
  if (!b.open_time || !b.close_time || !Array.isArray(b.days)) return false;
  const { day, minutes } = manilaNow();
  const toMin = t => { const [hh, mm] = t.split(':').map(Number); return hh * 60 + mm; };
  const open = toMin(b.open_time), close = toMin(b.close_time);
  if (open <= close) return b.days.includes(day) && minutes >= open && minutes < close;
  // Overnight hours (e.g. 18:00–02:00): after midnight belongs to the previous day's opening
  return (b.days.includes(day) && minutes >= open) || (b.days.includes((day + 6) % 7) && minutes < close);
}

// ---------- Images ----------
// Shrinks photos before storing them: the whole database is one small JSON file.
function compressImage(file, max = 400, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}
