/* =====================================================================
   FATEH POS — app.js
   Offline dulu: semua rekod disimpan dalam peranti, kemudian dihantar
   ke Supabase bila ada internet (outbox). Data terkini ditarik semula
   setiap minit.
   ===================================================================== */
'use strict';
{
const CFG = window.FATEH_CONFIG || {};
if (CFG.url) CFG.url = String(CFG.url).trim().replace(/\/(rest|auth)\/v1\/?$/, '').replace(/\/+$/, ''); // terima URL walaupun tersalah salin
const DEMO = !CFG.url || !CFG.anonKey;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? 0 : n; };
const r2 = n => Math.round((+n || 0) * 100) / 100;
const rm = n => (n < 0 ? '−' : '') + 'RM' + Math.abs(r2(n)).toFixed(2);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nowISO = () => new Date().toISOString();
const dk = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const today = () => dk(Date.now());
const hm = t => new Date(t).toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' });
const dshort = t => new Date(t).toLocaleDateString('ms-MY', { day: 'numeric', month: 'short' });
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const fmtQ = n => (Math.round(n * 100) / 100).toString();

/* ---------- storan tempatan ---------- */
const LSK = { sess:'f_sess', me:'f_me', dev:'f_dev', menu:'f_menu', items:'f_items', bal:'f_bal', orders:'f_orders', buys:'f_buys',
  moves:'f_moves', logs:'f_logs', staff:'f_staff', settings:'f_set', outbox:'f_out', failed:'f_fail', last:'f_last', demoUsers:'f_demo', shops:'f_shops', shop:'f_shop' };
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Storan phone penuh'); return false; } };
const S = {};
for (const [k, v] of Object.entries(LSK)) S[k] = lsGet(v, null);
const DEF = { menu: [], items: [], bal: {}, orders: [], buys: [], moves: [], logs: [], staff: [], settings: {}, outbox: [], failed: [], last: {}, shops: [] };
for (const k in DEF) if (S[k] == null) S[k] = DEF[k];
/* ---------- kedai: semua data disimpan penuh (RAW), skrin nampak kedai semasa sahaja ---------- */
const SCOPED = ['menu', 'items', 'orders', 'buys', 'moves', 'logs'];
const SHOPT = ['orders', 'purchases', 'stock_moves', 'menu_items', 'stock_items', 'activity_log'];
const RAW = {}; SCOPED.forEach(k => RAW[k] = S[k]);
const shopOf = x => x.shop_id || 'k1'; // data lama sebelum ada kedai = kedai pertama
if (S.shop === null || S.shop === undefined) S.shop = 'k1';
S.outbox.forEach(o => { if (SHOPT.includes(o.t) && !o.row.shop_id) o.row.shop_id = 'k1'; });
// yang pernah ditolak server: cuba semula setiap kali app dibuka (maks 20 kali)
if (S.failed.length) { S.failed.forEach(o => { o.n = (o.n || 0) + 1; if (o.n <= 20 && !S.outbox.some(x => x.row.id === o.row.id && x.t === o.t)) S.outbox.push(o); }); S.failed = []; lsSet(LSK.failed, []); lsSet(LSK.outbox, S.outbox); }
function scope() { SCOPED.forEach(k => S[k] = S.shop ? RAW[k].filter(x => shopOf(x) === S.shop) : []); }
let ALLMODE = false;
function withAll(fn) { // jalankan kiraan atas semua kedai yang boleh dilihat
  const bak = {}; ['orders', 'buys', 'moves', 'logs'].forEach(k => { bak[k] = S[k]; S[k] = RAW[k]; }); ALLMODE = true;
  try { return fn(); } finally { Object.assign(S, bak); ALLMODE = false; }
}
const save = (...ks) => ks.forEach(k => {
  if (SCOPED.includes(k)) {
    if (S.shop) S[k].forEach(x => { if (!x.shop_id) x.shop_id = S.shop; });
    const mine = new Set(S[k]); RAW[k] = RAW[k].filter(x => shopOf(x) !== S.shop && !mine.has(x)).concat(S[k]); lsSet(LSK[k], RAW[k]);
  } else if (k === 'shop') lsSet(LSK.shop, S.shop); else lsSet(LSK[k], S[k]);
});
const saveRaw = (...ks) => ks.forEach(k => lsSet(LSK[k], RAW[k]));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

/* ---------- data awal (mod demo / sebelum sync pertama) ---------- */
const SEED_ITEMS = [
  { id:'ayam', name:'Ayam (siap potong)', unit:'ketul', low_level:20, manual:false, is_chicken:true, sort:1 },
  { id:'lutut', name:'Lutut ayam', unit:'keping', low_level:10, manual:false, is_chicken:false, sort:2 },
  { id:'kaki', name:'Kaki ayam', unit:'ketul', low_level:10, manual:false, is_chicken:false, sort:3 },
  { id:'chop', name:'Chicken chop', unit:'keping', low_level:5, manual:false, is_chicken:false, sort:4 },
  { id:'tepung', name:'Tepung bancuh', unit:'pek', low_level:2, manual:true, is_chicken:false, sort:5 },
  { id:'minyak', name:'Minyak masak', unit:'botol', low_level:1, manual:true, is_chicken:false, sort:6 }];
const SEED_MENU = [
  ['m1','main','Set Ayam Crispy','2 ketul ayam + Garlic Sos + Kentang',8,'ayam',2],
  ['m2','main','Lutut Ayam Crispy','Lutut Ayam + Garlic Sos + Sos Cili',5.9,'lutut',1],
  ['m3','main','Set Kaki Ayam Crispy','Kaki ayam + Garlic Sos + Sos Cili + Salad',10,'kaki',1],
  ['m4','main','Set Nasi + Chicken Chop Crispy','Chicken chop + Nasi + Garlic Sos + Sos Cili + Salad',11.9,'chop',1],
  ['m5','main','Set Chicken Chop Crispy','Chicken Chop + Garlic Sos + Sos Cili + Kentang + Salad',11.9,'chop',1],
  ['a1','addon','Garlic Sos','',1,null,0],['a2','addon','Sos Cili','',.5,null,0],['a3','addon','Kentang','',2.5,null,0],
  ['a4','addon','Salad','',1.5,null,0],['a5','addon','Nasi','',2,null,0],['a6','addon','Ayam (1 ketul)','',3.5,'ayam',1]
].map(([id,type,name,descr,price,stock_item,stock_qty],i) => ({ id,type,name,descr,price,stock_item,stock_qty,sort:i,deleted:false,updated_at:'2026-01-01T00:00:00Z' }));
const ALLP = ['order','edit','batal','beli','stok','wastage','kira','ring_own','ring_all','menu','qr'];
if (DEMO) {
  if (!S.items.length) { S.items = SEED_ITEMS; save('items'); }
  if (!S.menu.length) { S.menu = SEED_MENU; save('menu'); }
  if (!S.demoUsers) { S.demoUsers = [
    { id:'demo-admin', staff_code:'ADMIN', name:'Admin', role:'super', perms:{}, active:true, pin:'123456' },
    { id:'demo-fcs02', staff_code:'FCS02', name:'Aina', role:'staff', perms:{ order:true, edit:true, stok:true, wastage:true, ring_own:true }, active:true, pin:'111111', shop_id:'k1' }]; save('demoUsers'); }
  S.demoUsers.forEach(u => { if (u.staff_code === 'ADMIN' && u.role === 'admin') u.role = 'super'; if (u.role === 'staff' && !u.shop_id) u.shop_id = 'k1'; });
  if (S.me && S.me.staff_code === 'ADMIN' && S.me.role === 'admin') S.me.role = 'super';
  if (!S.shops.length) { S.shops = [{ id:'k1', name:'Fateh Crispy Station', owner_id:'demo-admin', sort:1, deleted:false }]; save('shops'); }
  S.staff = S.demoUsers;
}
scope();

/* ---------- util UI ---------- */
function toast(m) { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 2600); }
function openMd(id) { $(id).classList.add('on'); }
function closeMd(id) { $(id).classList.remove('on'); }
function ask(msg, okTxt, opts = {}) {
  return new Promise(res => {
    $('askTxt').textContent = msg; $('askOk').textContent = okTxt || 'Ya';
    const inp = $('askIn'); inp.style.display = opts.input ? 'block' : 'none'; inp.value = opts.value || ''; inp.placeholder = opts.placeholder || '';
    inp.inputMode = opts.numeric ? 'decimal' : 'text';
    openMd('mdAsk'); if (opts.input) setTimeout(() => inp.focus(), 60);
    $('askOk').onclick = () => { const v = inp.value.trim(); if (opts.input && opts.required && !v) { toast(opts.required); return; } closeMd('mdAsk'); res(opts.input ? v : true); };
    $('askNo').onclick = () => { closeMd('mdAsk'); res(opts.input ? null : false); };
  });
}
const IC = {
  jual:'<path d="M3 4h2l2.4 11h11L21 7H6.2"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/>',
  order:'<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3"/><circle cx="4.5" cy="12" r="1.3"/><circle cx="4.5" cy="18" r="1.3"/>',
  pantau:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  lagi:'<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  beli:'<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  stok:'<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
  waste:'<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  ring:'<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  menu:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  staff:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.7 2.5 3 5.2"/>',
  log:'<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>',
  dev:'<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18h2"/>',
  out:'<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', back:'<path d="M15 5l-7 7 7 7"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  pie:'<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>', up:'<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>', clock:'<circle cx="12" cy="12" r="7"/><path d="M12 8v4l3 2"/>', bang:'<path d="M12 7v6M12 17h.01"/>',
  login:'<path d="M15 4h4v16h-4M10 8l4 4-4 4M14 12H4"/>', shop:'<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M5 13v7h14v-7"/><path d="M10 20v-4h4v4"/>', sync:'<path d="M20 11a8 8 0 0 0-14.9-3M4 5v3h3M4 13a8 8 0 0 0 14.9 3M20 19v-3h-3"/>'
};
const ic = (k, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24">${IC[k]}</svg>`;

/* ---------- kebenaran ---------- */
const isSuper = () => !!S.me && S.me.role === 'super';
const isAdmin = () => !!S.me && (S.me.role === 'admin' || S.me.role === 'super');
const liveShops = () => S.shops.filter(s => !s.deleted);
const myShops = () => !S.me ? [] : isSuper() ? liveShops() : S.me.role === 'admin' ? liveShops().filter(s => s.owner_id === S.me.id || s.id === S.me.shop_id) : liveShops().filter(s => s.id === S.me.shop_id);
const shopName = id => (S.shops.find(s => s.id === id) || {}).name || (id === 'k1' ? (CFG.shopName || 'Fateh Crispy Station') : 'Kedai');
const ownerOf = id => (S.shops.find(s => s.id === id) || {}).owner_id;
const roleName = r => r === 'super' ? 'Super Admin' : r === 'admin' ? 'Admin' : 'Staff';
function fixShop() {
  if (S.me) {
    if (S.me.role === 'staff') S.shop = S.me.shop_id || 'k1';
    else { const L = myShops(); if (!L.some(s => s.id === S.shop)) S.shop = L.length ? L[0].id : (S.shops.length || DEMO ? null : S.shop); }
  }
  save('shop'); scope();
}
const can = k => isAdmin() || !!(S.me && S.me.perms && S.me.perms[k]);
const canRing = () => can('ring_all') || can('ring_own');
const hasLagi = () => isAdmin() || ['beli','stok','wastage','ring_own','ring_all','menu'].some(can);

/* =====================================================================
   SAMBUNGAN SUPABASE (REST terus, tanpa library)
   ===================================================================== */
async function api(path, opt = {}, retry = true) {
  const r = await fetch(CFG.url + path, { ...opt, headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + (S.sess ? S.sess.access_token : CFG.anonKey), 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  if (r.status === 401 && retry && S.sess) { if (await refresh()) return api(path, opt, false); }
  return r;
}
async function refresh() {
  try {
    const r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CFG.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: S.sess.refresh_token }) });
    if (!r.ok) { if (r.status === 400 || r.status === 401) { S.sess.dead = true; save('sess'); setSync(); } return false; }
    const j = await r.json(); S.sess = { access_token: j.access_token, refresh_token: j.refresh_token, exp: Date.now() / 1000 + j.expires_in, uid: j.user.id }; save('sess'); return true;
  } catch (e) { return false; }
}
async function ensureToken() { if (S.sess && S.sess.exp - 90 < Date.now() / 1000) await refresh(); }

function queue(t, row, mode = 'upsert') { if (SHOPT.includes(t) && !row.shop_id && S.shop) row.shop_id = S.shop; if (DEMO) return; S.outbox.push({ q: uid(), t, row, mode }); save('outbox'); setSync(); flushSoon(); }
let flushing = false, flushT = null;
function flushSoon() { clearTimeout(flushT); flushT = setTimeout(flush, 400); }
async function flush() {
  if (DEMO || flushing || !navigator.onLine || !S.sess || S.sess.dead) return;
  flushing = true; setSync();
  let changed = false;
  try {
    await ensureToken();
    while (S.outbox.length) {
      const it = S.outbox[0];
      const pref = (it.mode === 'insert' ? 'resolution=ignore-duplicates' : 'resolution=merge-duplicates') + ',return=minimal';
      const r = await api('/rest/v1/' + it.t, { method: 'POST', headers: { Prefer: pref }, body: JSON.stringify(it.row) });
      if (r.status >= 500 || r.status === 401) break;
      if (!r.ok) { const tx = await r.text(); let m = tx; try { m = JSON.parse(tx).message || tx; } catch (e) {} toast('Belum disimpan di server (akan cuba lagi): ' + m.slice(0, 80)); console.warn('outbox gagal', it, tx); if (it.t !== 'activity_log') { S.failed.push(it); lsSet(LSK.failed, S.failed); } }
      S.outbox.shift(); save('outbox'); changed = true;
    }
  } catch (e) { /* tiada internet */ }
  flushing = false; setSync();
  if (changed && !S.outbox.length) pull();
}
function mergeRows(list, rows, key = 'updated_at') {
  const pend = new Set(S.outbox.map(o => o.row.id));
  const map = new Map(list.map(x => [x.id, x]));
  for (const r of rows) { if (pend.has(r.id)) continue; const e = map.get(r.id); if (!e || !e[key] || !r[key] || r[key] >= e[key]) map.set(r.id, r); }
  return [...map.values()];
}
let pulling = false;
async function pull(full) {
  if (DEMO || pulling || !navigator.onLine || !S.sess || S.sess.dead) return;
  if (S.outbox.length && !flushing) { flush(); return; }
  pulling = true; setSync();
  try {
    await ensureToken();
    const get = async p => { const r = await api('/rest/v1/' + p); if (!r.ok) throw new Error(await r.text()); return r.json(); };
    const me = await get('profiles?id=eq.' + S.sess.uid + '&select=*');
    if (!me[0] || !me[0].active) { toast('Akaun anda tidak aktif. Hubungi admin.'); await logout(true); return; }
    S.me = me[0]; save('me');
    try { S.shops = await get('shops?select=*&order=sort.asc,created_at.asc'); save('shops'); } catch (e) { console.warn('shops', e); }
    RAW.menu = await get('menu_items?select=*&order=sort.asc'); RAW.items = await get('stock_items?select=*&order=sort.asc');
    const bal = await get('stock_balance?select=*'); S.bal = {}; bal.forEach(b => S.bal[b.item_id] = { qty: num(b.qty), cost: num(b.avg_cost) });
    const st = await get('settings?select=*'); S.settings = {}; st.forEach(x => S.settings[x.key] = x.value);
    const since = (k, d) => (!full && S.last[k]) ? S.last[k] : daysAgo(d);
    const o = await get(`orders?select=*&srv_at=gt.${encodeURIComponent(since('o2', 62))}&order=srv_at.asc&limit=5000`); // cop masa server: order lambat sync tak terlepas
    const firstO = !S.last.o2; RAW.orders = mergeRows(RAW.orders, o); if (o.length) S.last.o2 = o[o.length - 1].srv_at;
    const resend = (t, list, got, mode) => { const ids = new Set(got.map(x => x.id)); const cut = daysAgo(62); let n = 0; list.filter(x => x.staff_id === S.me.id && !ids.has(x.id) && (x.created_at || '') >= cut && !S.outbox.some(q => q.row.id === x.id)).forEach(x => { S.outbox.push({ q: uid(), t, row: x, mode }); n++; }); if (n) { save('outbox'); console.warn('hantar semula', t, n); } return n; };
    let sent = 0; if (firstO) sent += resend('orders', RAW.orders, o, 'upsert');
    if (can('beli') || can('ring_all')) { const b = await get(`purchases?select=*&srv_at=gt.${encodeURIComponent(since('b2', 62))}&order=srv_at.asc&limit=5000`); const firstB = !S.last.b2; RAW.buys = mergeRows(RAW.buys, b); if (b.length) S.last.b2 = b[b.length - 1].srv_at; if (firstB) sent += resend('purchases', RAW.buys, b, 'upsert'); }
    const mv = await get(`stock_moves?select=*&srv_at=gt.${encodeURIComponent(since('m2', 62))}&order=srv_at.asc&limit=10000`);
    const firstM = !S.last.m2; RAW.moves = mergeRows(RAW.moves, mv, 'created_at'); if (mv.length) S.last.m2 = mv[mv.length - 1].srv_at; if (firstM) sent += resend('stock_moves', RAW.moves, mv, 'insert');
    if (sent) { toast(sent + ' rekod lama dihantar semula ke server'); flushSoon(); }
    if (isAdmin()) {
      const lg = await get(`activity_log?select=*&srv_at=gt.${encodeURIComponent(since('l2', 31))}&order=srv_at.asc&limit=5000`);
      RAW.logs = mergeRows(RAW.logs, lg, 'created_at'); if (lg.length) S.last.l2 = lg[lg.length - 1].srv_at;
      S.staff = await get('profiles?select=*&order=staff_code.asc');
    }
    // buang data lama (> 62 hari) supaya phone tak penuh
    const cut = daysAgo(62); RAW.orders = RAW.orders.filter(x => x.created_at >= cut); RAW.buys = RAW.buys.filter(x => x.created_at >= cut);
    RAW.moves = RAW.moves.filter(x => x.created_at >= cut); RAW.logs = RAW.logs.filter(x => x.created_at >= daysAgo(31));
    S.last.at = nowISO();
    saveRaw(...SCOPED); save('bal', 'settings', 'staff', 'last'); fixShop();
    rerender();
  } catch (e) { console.warn('pull', e); }
  pulling = false; setSync();
}
function setSync() {
  const el = document.querySelectorAll('.syncInfo'); if (!el.length) return;
  let c, t;
  if (DEMO) { c = '#F5C518'; t = 'Mod demo'; }
  else if (S.sess && S.sess.dead) { c = '#E5382B'; t = 'Log masuk semula'; }
  else if (!navigator.onLine) { c = '#F5C518'; t = 'Offline' + (S.outbox.length ? ' · ' + S.outbox.length + ' menunggu' : ''); }
  else if (S.outbox.length || flushing || pulling) { c = '#F5C518'; t = 'Sync…' + (S.outbox.length ? ' ' + S.outbox.length : ''); }
  else { c = '#2FBF71'; t = 'Sync ' + (S.last.at ? hm(S.last.at) : ''); }
  el.forEach(e => e.innerHTML = `<span class="sync" style="background:${c}"></span>${esc(t)}`);
}

/* ---------- log aktiviti ---------- */
function logAct(action, detail) {
  if (!S.me) return;
  const row = { id: uid(), created_at: nowISO(), staff_id: S.me.id, staff_name: S.me.name, staff_code: S.me.staff_code, device: S.dev || '', action, detail };
  S.logs.push(row); save('logs'); queue('activity_log', row, 'insert');
}

/* ---------- stok ---------- */
function addMove(item_id, qty, reason, ref_id, note, cost = 0) {
  if (!item_id || !qty) return;
  const row = { id: uid(), created_at: nowISO(), staff_id: S.me.id, staff_name: S.me.name, item_id, qty: r2(qty), cost: r2(cost), reason, ref_id: ref_id || null, note: note || null };
  S.moves.push(row); save('moves'); queue('stock_moves', row, 'insert');
  if (DEMO) { const b = S.bal[item_id] || { qty: 0, cost: 0, inQ: 0, inC: 0 }; b.qty = r2(b.qty + row.qty); if (reason === 'belian' && qty > 0) { b.inQ = (b.inQ || 0) + qty; b.inC = (b.inC || 0) + cost; b.cost = b.inC / b.inQ; } S.bal[item_id] = b; save('bal'); }
}
function stockQty(id) {
  const b = S.bal[id] ? S.bal[id].qty : 0;
  if (DEMO) return b;
  const pend = S.outbox.filter(o => o.t === 'stock_moves' && o.row.item_id === id).reduce((a, o) => a + num(o.row.qty), 0);
  return r2(b + pend);
}
const avgCost = id => (S.bal[id] && S.bal[id].cost) || 0;
const itemById = id => S.items.find(i => i.id === id);
const activeItems = () => S.items.filter(i => !i.deleted).sort((a, b) => a.sort - b.sort);
function lineMoves(lines, sign) { // pergerakan stok untuk barisan order
  const acc = {};
  for (const l of lines || []) {
    const m = S.menu.find(x => x.id === l.id); const si = l.stock_item ?? (m && m.stock_item); const sq = l.stock_qty ?? (m && m.stock_qty) ?? 0;
    if (si && sq) acc[si] = (acc[si] || 0) + sign * sq * l.qty;
    for (const a of l.addons || []) { const am = S.menu.find(x => x.id === a.id); const asi = a.stock_item ?? (am && am.stock_item); const asq = a.stock_qty ?? (am && am.stock_qty) ?? 0; if (asi && asq) acc[asi] = (acc[asi] || 0) + sign * asq * a.qty; }
  }
  return acc;
}
function applyLineMoves(lines, sign, reason, ref) { const acc = lineMoves(lines, sign); for (const k in acc) if (acc[k] && itemById(k) && !itemById(k).manual) addMove(k, acc[k], reason, ref); }

/* =====================================================================
   NAVIGASI
   ===================================================================== */
let cur = 'jual', curArg = null;
const LIGHT = ['bayar', 'ring'];
function go(s, arg) {
  cur = s; curArg = arg ?? null;
  document.body.dataset.th = LIGHT.includes(s) ? 'light' : '';
  document.querySelector('meta[name=theme-color]').content = LIGHT.includes(s) ? '#FAF7F2' : '#97322D';
  scrollTo(0, 0); rerender();
}
function rerender() {
  if (!S.me) { renderLogin(); $('nav').className = 'off'; $('cartbar').classList.remove('on'); return; }
  if (!S.dev) { $('nav').className = 'off'; $('cartbar').classList.remove('on'); renderDevice(true); return; }
  const R = { jual: renderJual, bayar: renderBayar, order: renderOrders, lagi: renderLagi, beli: renderBeli, stok: renderStok, waste: renderWaste,
    ring: renderRing, menu: renderMenu, pantau: renderPantau, log: renderLog, staff: renderStaff, staffForm: renderStaffForm, peranti: renderDevice, kedai: renderKedai, kedaiForm: renderKedaiForm };
  (R[cur] || renderJual)();
  renderNav(); updateCartBar(); setSync();
}
function renderNav() {
  const items = [['jual', 'Jual', 'jual']];
  if (can('order')) items.push(['order', 'Order', 'order']);
  if (isAdmin()) items.push(['pantau', 'Pantau', 'pantau']);
  if (hasLagi()) items.push(['lagi', 'Menu Penuh', 'lagi']); else items.push(['peranti', 'Akaun', 'dev']);
  const groupOf = { bayar: 'jual', menu: 'lagi', beli: 'lagi', stok: 'lagi', waste: 'lagi', ring: 'lagi', staff: 'lagi', staffForm: 'lagi', kedai: 'lagi', kedaiForm: 'lagi', peranti: hasLagi() ? 'lagi' : 'peranti', log: 'pantau' };
  const act = groupOf[cur] || cur;
  $('nav').className = ''; $('nav').innerHTML = items.map(([k, l, i]) => `<button class="nv ${act === k ? 'on' : ''}" data-go="${k}">${ic(i)}${l}</button>`).join('');
}
const shopPill = () => (liveShops().length > 1 || myShops().length > 1 || (isAdmin() && !isSuper())) && S.me ? (isAdmin() ? `<button class="pill dn" data-go="kedai" style="padding:6px 12px;font-size:12px;font-weight:700;color:var(--acc);margin:4px 0 2px;align-self:flex-start">${ic('shop', 'i')} ${esc(S.shop ? shopName(S.shop) : 'Belum ada kedai')} ▾</button>` : `<div class="mut" style="font-size:12px;font-weight:700">${esc(shopName(S.shop))}</div>`) : '';
const header = (title, sub, right = '') => `<div class="row sb" style="align-items:flex-end"><div class="f1" style="display:flex;flex-direction:column;align-items:flex-start;min-width:0"><img src="${document.body.dataset.th === 'light' ? 'logored.png' : 'logo.png'}" class="logo-s" alt="Fateh Crispy Station">${shopPill()}<h1>${title}</h1>${sub ? `<div class="mut">${sub}</div>` : ''}</div>${right}</div>`;
const backHead = (title, to, sub = '') => `<div class="row"><button class="ib up" aria-label="Kembali" data-go="${to}">${ic('back')}</button><div class="f1"><h1>${title}</h1>${sub ? `<div class="mut">${sub}</div>` : ''}</div></div>`;

/* =====================================================================
   LOG MASUK
   ===================================================================== */
let pinBuf = '';
function renderLogin() {
  document.body.dataset.th = '';
  const last = lsGet('f_lastcode', '');
  $('view').innerHTML = `
  <img src="logo.png" alt="Fateh Crispy Station" style="width:210px;height:auto;align-self:center;margin-top:10px;filter:drop-shadow(3px 4px 4px rgba(48,10,8,.55))">
  <div style="text-align:center"><h1>Log Masuk</h1><div class="mut">Masukkan ID staff dan PIN${DEMO ? ' · <b>Mod demo</b>: ADMIN / 123456 atau FCS02 / 111111' : ''}</div></div>
  <label class="f">ID Staff<input class="in" id="lgCode" value="${esc(last)}" autocapitalize="characters" autocomplete="username" style="text-align:center;font-size:20px;font-weight:700;letter-spacing:2px;color:var(--acc)" placeholder="cth: FCS02"></label>
  <div class="f" style="align-items:center">PIN<div class="pin" id="pinDots">${'<span></span>'.repeat(6)}</div></div>
  <div class="keys">${[1,2,3,4,5,6,7,8,9].map(n => `<button data-k="${n}">${n}</button>`).join('')}<span></span><button data-k="0">0</button><button data-k="del" aria-label="Padam" style="color:var(--acc)">⌫</button></div>
  <div class="mut" style="text-align:center">Lupa PIN? Minta admin reset.</div>`;
  pinBuf = ''; drawPin();
}
function drawPin() { document.querySelectorAll('#pinDots span').forEach((s, i) => s.classList.toggle('on', i < pinBuf.length)); }
async function doLogin() {
  const code = $('lgCode').value.trim().toUpperCase(); const pin = pinBuf;
  if (!code) { toast('Isi ID staff'); pinBuf = ''; drawPin(); return; }
  try {
    if (DEMO) {
      const u = S.demoUsers.find(x => x.staff_code === code && x.pin === pin && x.active);
      if (!u) throw new Error('ID atau PIN salah');
      S.me = { ...u }; delete S.me.pin; S.sess = { demo: true };
    } else {
      if (!navigator.onLine) throw new Error('Perlu internet untuk log masuk');
      const r = await fetch(CFG.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: CFG.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: code.toLowerCase() + '@' + CFG.emailDomain, password: pin }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(/banned/i.test(j.error_description || j.msg || '') ? 'Akaun tidak aktif' : 'ID atau PIN salah');
      S.sess = { access_token: j.access_token, refresh_token: j.refresh_token, exp: Date.now() / 1000 + j.expires_in, uid: j.user.id };
      const pr = await api('/rest/v1/profiles?id=eq.' + j.user.id + '&select=*'); const p = (await pr.json())[0];
      if (!p) throw new Error('Profil staff belum dicipta. Hubungi admin.');
      if (!p.active) throw new Error('Akaun tidak aktif');
      if (S.me && S.me.id !== p.id) { ['orders', 'buys', 'moves', 'logs'].forEach(k => RAW[k] = []); S.last = {}; saveRaw('orders', 'buys', 'moves', 'logs'); save('last'); }
      S.me = p;
    }
    fixShop();
    lsSet('f_lastcode', code); save('sess', 'me'); logAct('log masuk', S.dev || 'peranti baru');
    cur = 'jual'; rerender(); toast('Selamat datang, ' + S.me.name); pull(true);
  } catch (e) { toast(e.message || 'Gagal log masuk'); pinBuf = ''; drawPin(); }
}
async function logout(silent) {
  if (!silent) { if (!(await ask('Log keluar dari app?', 'Log keluar'))) return; logAct('log keluar', S.dev); }
  await flush();
  if (!silent && S.outbox.length && !(await ask(`Ada ${S.outbox.length} rekod belum sampai ke server (tiada internet). Kalau log keluar sekarang, rekod ini mungkin hilang. Sambung internet dulu, atau log keluar juga?`, 'Log keluar juga'))) return;
  S.outbox = []; save('outbox');
  S.me = null; S.sess = null; save('me', 'sess'); cart = newCart(); rerender();
}

/* =====================================================================
   PERANTI & SYNC
   ===================================================================== */
function guessDev() { const u = navigator.userAgent; return (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : 'Peranti'; }
function renderDevice(first) {
  document.body.dataset.th = '';
  $('view').innerHTML = (first ? `<div style="text-align:center;margin-top:20px"><img src="logo.png" alt="" style="width:160px"><h1 style="margin-top:8px">Nama peranti ini</h1><div class="mut">Contoh: iPhone Kaunter 1. Nama ni direkod dalam setiap order.</div></div>`
    : backHead('Akaun &amp; Peranti', hasLagi() ? 'lagi' : 'jual')) + `
  <div class="card"><label class="f">Nama peranti<input class="in" id="devIn" value="${esc(S.dev || guessDev() + ' 1')}" autocomplete="off"></label><button class="btn pb" data-act="saveDev">Simpan</button></div>
  ${first ? '' : `<div class="card"><div class="row sb"><div><div style="font-weight:700">${esc(S.me.name)} · ${esc(S.me.staff_code)}</div><div class="mut">${roleName(S.me.role)}${S.shop ? ' · ' + esc(shopName(S.shop)) : ''}</div></div><div class="mut syncInfo"></div></div>
    <div class="mut">${DEMO ? 'Mod demo: data cuma dalam phone ini. Isi config.js untuk sambung ke Supabase.' : `Rekod menunggu sync: <b>${S.outbox.length}</b>${S.last.at ? ' · Sync terakhir ' + dshort(S.last.at) + ' ' + hm(S.last.at) : ''}`}</div>
    ${DEMO ? '' : '<button class="btn2" data-act="syncNow">' + ic('sync') + 'Sync sekarang</button>'}</div>
  <button class="btn2 red" data-act="logout">${ic('out')}Log keluar</button>`}`;
}

/* =====================================================================
   JUAL
   ===================================================================== */
const newCart = () => ({ lines: [], editId: null, type: 'Walk-in', name: '', phone: '', cod: '', pay: 'Tunai', paid: '' });
let cart = newCart(), aoTarget = null;
const mainItems = () => S.menu.filter(m => m.type === 'main' && !m.deleted).sort((a, b) => a.sort - b.sort);
const addonItems = () => S.menu.filter(m => m.type === 'addon' && !m.deleted).sort((a, b) => a.sort - b.sort);
const lineTot = l => l.price * l.qty + (l.addons || []).reduce((a, x) => a + x.price * x.qty, 0);
const foodTot = c => r2(c.lines.reduce((a, l) => a + lineTot(l), 0));
const cartQty = () => cart.lines.reduce((a, l) => a + l.qty, 0);
function renderJual() {
  if (!S.shop) { $('view').innerHTML = header('Selamat datang', esc(S.me.name) + ' · ' + roleName(S.me.role)) + `<div class="card" style="text-align:center"><div style="font-size:15px;font-weight:700">Anda belum ada kedai</div><div class="mut">Setup kedai pertama anda. Menu Fateh akan disalin, dan anda boleh ubah kemudian.</div><button class="btn pb" data-act="newShop">+ Setup Kedai Baru</button></div>`; return; }
  $('view').innerHTML = `
  <div class="row sb"><img src="logo.png" class="logo" alt="Fateh Crispy Station">
    <div class="row" style="flex-shrink:1;min-width:0"><button class="pill dn" data-go="peranti" style="max-width:170px;min-width:0"><div class="mut ell" style="font-size:11px">${liveShops().length > 1 || myShops().length > 1 ? esc(shopName(S.shop)) + ' · ' : ''}${esc(S.me.staff_code)} · ${esc(S.dev)}</div><div class="ell" style="font-size:14px;font-weight:700">${esc(S.me.name)}</div><div class="mut syncInfo ell" style="font-size:10.5px"></div></button>
    ${can('menu') ? `<button class="ib up" aria-label="Tambah menu" data-go="menu">${ic('plus')}</button>` : ''}</div></div>
  <div class="grid" id="grid">${mainItems().map(m => { const l = cart.lines.find(x => x.id === m.id); return `<button class="it up" data-add="${esc(m.id)}"><span class="n">${esc(m.name)}</span>${m.descr ? `<span class="d">${esc(m.descr)}</span>` : ''}<span class="p">${rm(m.price)}</span>${l ? `<span class="bdg">x${l.qty}</span>` : ''}</button>`; }).join('')}
  <button class="it dn" data-act="addon" style="align-items:center;justify-content:center;text-align:center;color:var(--acc)"><span class="plus">+</span><span style="font-size:15px;font-weight:700">Add-on</span><span class="d">Sos, kentang, nasi tambahan</span></button></div>
  ${mainItems().length ? '' : '<div class="empty">Menu belum ada. Tekan Sync atau minta admin tambah menu.</div>'}`;
}
function updateCartBar() {
  const on = cart.lines.length && cur === 'jual';
  $('cartbar').classList.toggle('on', !!on); if (!on) return;
  const ao = cart.lines.some(l => (l.addons || []).length);
  $('cartTxt').textContent = cartQty() + ' item' + (ao ? ' + add-on' : '') + (cart.editId ? ' · edit order' : '');
  $('cartTot').textContent = rm(foodTot(cart));
}
function addItem(id) {
  const m = S.menu.find(x => x.id === id); let l = cart.lines.find(x => x.id === id);
  if (l) l.qty++; else cart.lines.push(l = { lid: uid(), id, name: m.name, price: m.price, qty: 1, stock_item: m.stock_item, stock_qty: m.stock_qty, addons: [] });
  aoTarget = l.lid; if (navigator.vibrate) navigator.vibrate(12); renderJual(); updateCartBar();
}
function openAddon() {
  if (!cart.lines.length) return toast('Pilih menu dulu, kemudian tekan Add-on');
  if (!addonItems().length) return toast('Belum ada add-on');
  if (!cart.lines.find(l => l.lid === aoTarget)) aoTarget = cart.lines[cart.lines.length - 1].lid;
  renderAddon(); openMd('mdAddon');
}
function renderAddon() {
  const l = cart.lines.find(x => x.lid === aoTarget);
  const ao = (l.addons || []).reduce((s, x) => s + x.price * x.qty, 0);
  $('mdAddonBody').innerHTML = `<div class="grab"></div>
  <div class="row sb"><div><h1 style="font-size:21px">Add-on</h1><div class="mut">Pilih menu yang nak ditambah</div></div><button class="ib up" aria-label="Tutup" data-act="aoClose">${ic('x')}</button></div>
  <div class="chips">${cart.lines.map(x => `<button class="${x.lid === aoTarget ? 'on' : ''}" data-ao="${x.lid}">${esc(x.name)}${x.qty > 1 ? ' x' + x.qty : ''}</button>`).join('')}</div>
  ${addonItems().map(a => { const q = ((l.addons || []).find(x => x.id === a.id) || {}).qty || 0; return `<div class="up row sb" style="border-radius:18px;padding:10px 12px 10px 16px"><div><div style="font-weight:700">${esc(a.name)}</div><div class="acc" style="font-size:12px;font-weight:600">${rm(a.price)}</div></div><div class="qty"><button aria-label="Kurang" data-aoq="${a.id}|-1">−</button><b class="${q ? 'acc' : ''}">${q}</b><button aria-label="Tambah" data-aoq="${a.id}|1">+</button></div></div>`; }).join('')}
  <button class="btn pb" data-act="aoClose">${ao ? 'Siap · + ' + rm(ao) : 'Siap'}</button>`;
}
function aoQty(id, d) {
  const l = cart.lines.find(x => x.lid === aoTarget); const a = S.menu.find(x => x.id === id);
  l.addons = l.addons || []; let x = l.addons.find(y => y.id === id);
  if (!x) { if (d < 0) return; l.addons.push(x = { id, name: a.name, price: a.price, qty: 0, stock_item: a.stock_item, stock_qty: a.stock_qty }); }
  x.qty = Math.max(0, x.qty + d); l.addons = l.addons.filter(y => y.qty > 0); renderAddon();
}

/* =====================================================================
   BAYAR
   ===================================================================== */
function renderBayar() {
  const ed = !!cart.editId; const canLines = !ed || can('edit');
  const req = cart.type !== 'Walk-in'; const f = foodTot(cart), c = cart.type === 'COD' ? num(cart.cod) : 0, t = r2(f + c);
  const qr = qrGet() && qrGet().img;
  $('view').innerHTML = `
  ${backHead(ed ? 'Edit Order' : 'Bayar', ed ? 'order' : 'jual')}
  <div class="card"><div style="font-size:13px;font-weight:700">Maklumat pelanggan</div>
    <div class="seg">${['COD', 'Pickup Sendiri', 'Walk-in'].map(v => `<button class="${cart.type === v ? 'on' : ''}" data-type="${v}" ${canLines ? '' : 'disabled'}>${v}</button>`).join('')}</div>
    <label class="f">Nama pelanggan ${req ? '*' : '(pilihan)'}<input class="in" id="cName" value="${esc(cart.name)}" placeholder="cth: Kak Ani" autocomplete="off" ${canLines ? '' : 'disabled'}></label>
    <label class="f">No. telefon ${req ? '*' : '(pilihan)'}<input class="in" id="cPhone" value="${esc(cart.phone)}" placeholder="cth: 012-345 6789" inputmode="tel" autocomplete="off" ${canLines ? '' : 'disabled'}></label></div>
  <div class="list">${cart.lines.length ? cart.lines.map(l => `<div class="li"><div class="f1"><div style="font-weight:600">${esc(l.name)}</div>${(l.addons || []).length ? `<div class="mut" style="font-size:11px">+ ${l.addons.map(a => esc(a.name) + ' x' + a.qty).join(', ')}</div>` : ''}<div class="acc" style="font-size:13px;font-weight:700">${rm(lineTot(l))}</div></div>${canLines ? `<div class="qty"><button aria-label="Kurang" data-lq="${l.lid}|-1">−</button><b>${l.qty}</b><button aria-label="Tambah" data-lq="${l.lid}|1">+</button></div>` : `<b>x${l.qty}</b>`}</div>`).join('') + (canLines ? `<div class="li"><button class="btn2" style="flex:none;padding:9px 14px;font-size:13px;color:var(--acc)" data-go="jual">+ Tambah menu / add-on</button></div>` : '') : '<div class="empty">Tiada item.</div>'}</div>
  ${cart.type === 'COD' ? `<div class="card" style="flex-direction:row;align-items:center;justify-content:space-between"><div><div style="font-weight:700">Caj COD</div><div class="mut" style="font-size:11px">Ikut kawasan · direkod berasingan</div></div><input class="in" id="codIn" value="${esc(cart.cod)}" inputmode="decimal" placeholder="0.00" style="width:110px;text-align:right;color:var(--acc);font-weight:700" ${canLines ? '' : 'disabled'}></div>` : ''}
  ${ed ? '' : `<div class="seg">${[['Tunai', 'Tunai'], ['QR', 'DuitNow QR']].map(([v, l]) => `<button class="${cart.pay === v ? 'on' : ''}" data-pay="${v}">${l}</button>`).join('')}</div>`}
  ${!ed && cart.pay === 'Tunai' ? `<div class="card"><div class="row sb"><div><div style="font-size:13px;font-weight:600;color:var(--mut)">Duit diterima (RM)</div><div class="mut" style="font-size:11px">Taip jumlah yang pelanggan bagi</div></div><input class="in" id="paidIn" value="${esc(cart.paid)}" inputmode="decimal" placeholder="0.00" style="width:140px;text-align:right;font-size:22px;font-weight:800;color:var(--acc)"></div>
    <div class="hl row sb"><div style="font-size:13px;font-weight:700">Baki kepada<br>pelanggan</div><div id="baki" style="font-size:30px;font-weight:800">RM0.00</div></div></div>` : ''}
  ${!ed && cart.pay === 'QR' ? `<div class="card" style="flex-direction:row;align-items:center;gap:14px"><div class="qrimg">${qr ? `<img src="${esc(qr)}" alt="QR DuitNow">` : 'Belum ada QR'}</div><div style="display:flex;flex-direction:column;gap:8px"><div style="font-size:14px;font-weight:700;line-height:1.3">Tunjuk skrin ini kepada pelanggan untuk scan</div><div class="mut" style="font-size:11px">${qr ? 'QR sama untuk semua peranti.' : (can('qr') ? 'Muat naik QR kedai sekali sahaja.' : 'Minta admin muat naik QR.')}</div>${can('qr') ? `<button class="btn2" style="flex:none;padding:9px 12px;font-size:12px;color:var(--acc);align-self:flex-start" data-act="qrPick">${ic('up')}${qr ? 'Tukar QR' : 'Muat naik QR'}</button><input type="file" id="qrFile" accept="image/*" style="display:none">` : ''}</div></div>` : ''}
  <div class="row sb" style="align-items:baseline"><span class="mut" style="font-size:14px" id="totLbl"></span><span style="font-size:28px;font-weight:800" class="acc" id="bTot">${rm(t)}</span></div>
  ${canLines || !ed ? `<button class="btn pb" data-act="saveOrder">${ed ? 'Kemas kini Order' : (cart.pay === 'QR' ? 'Dah Terima Bayaran · Simpan' : 'Selesai &amp; Simpan Order')}</button>` : ''}
  ${ed && can('batal') ? '<button class="btn2 red" data-act="cancelOrder">Batal Order Ini</button>' : ''}
  <button class="btn2" data-act="clearCart">${ed ? 'Tutup tanpa simpan' : 'Kosongkan Pesanan'}</button>`;
  calcPay();
}
function syncForm() { const g = id => $(id) ? $(id).value : null; if (g('cName') !== null) cart.name = g('cName').trim(); if (g('cPhone') !== null) cart.phone = g('cPhone').trim(); if (g('codIn') !== null) cart.cod = g('codIn'); if (g('paidIn') !== null) cart.paid = g('paidIn'); }
function calcPay() {
  syncForm(); const f = foodTot(cart), c = cart.type === 'COD' ? num(cart.cod) : 0, t = r2(f + c);
  if ($('bTot')) $('bTot').textContent = rm(t); if ($('totLbl')) $('totLbl').textContent = c ? `Jumlah (${rm(f)} + COD ${rm(c)})` : 'Jumlah';
  if ($('baki')) { const p = num(cart.paid); const b = r2(p - t); $('baki').textContent = p ? rm(b) : 'RM0.00'; $('baki').style.opacity = p && b < 0 ? '.6' : '1'; $('baki').previousElementSibling.innerHTML = p && b < 0 ? 'Duit tak<br>cukup' : 'Baki kepada<br>pelanggan'; }
}
async function saveOrder() {
  syncForm();
  if (!cart.lines.length) return toast('Tiada item dalam pesanan');
  if (cart.type !== 'Walk-in' && (!cart.name || !cart.phone)) return toast('Isi nama & no. telefon pelanggan');
  const f = foodTot(cart), c = cart.type === 'COD' ? r2(num(cart.cod)) : 0, t = r2(f + c);
  if (!cart.editId && cart.pay === 'Tunai' && cart.paid && num(cart.paid) < t) return toast('Duit diterima tak cukup');
  const now = nowISO(); const lines = cart.lines.map(l => ({ id: l.id, name: l.name, price: l.price, qty: l.qty, stock_item: l.stock_item || null, stock_qty: l.stock_qty || 0, addons: (l.addons || []).map(a => ({ id: a.id, name: a.name, price: a.price, qty: a.qty, stock_item: a.stock_item || null, stock_qty: a.stock_qty || 0 })) }));
  let o;
  if (cart.editId) {
    o = S.orders.find(x => x.id === cart.editId); const before = rm(o.food + o.cod);
    applyLineMoves(o.lines, +1, 'edit', o.id); applyLineMoves(lines, -1, 'edit', o.id);
    Object.assign(o, { type: cart.type, cust_name: cart.name, phone: cart.phone, lines, food: f, cod: c, updated_at: now, edited_by: S.me.name });
    logAct('edit order', `${o.cust_name || 'Walk-in'} · ${before} → ${rm(t)}`);
  } else {
    o = { id: (S.me.staff_code || 'X') + '-' + uid(), created_at: now, updated_at: now, staff_id: S.me.id, staff_name: S.me.name, staff_code: S.me.staff_code, device: S.dev,
      type: cart.type, cust_name: cart.name, phone: cart.phone, lines, food: f, cod: c, pay: cart.pay, paid: cart.pay === 'Tunai' ? (num(cart.paid) || t) : t, status: 'baru', cancel_reason: null, edited_by: null };
    S.orders.push(o); applyLineMoves(lines, -1, 'jual', o.id);
    logAct('order baru', `${o.cust_name || 'Walk-in'} · ${rm(t)} · ${o.pay}`);
  }
  save('orders'); queue('orders', o);
  const was = !!cart.editId, ch = !was && cart.pay === 'Tunai' && num(cart.paid) > t ? r2(num(cart.paid) - t) : 0;
  cart = newCart(); toast(was ? 'Order dikemas kini' : 'Order disimpan' + (ch ? ' · Baki ' + rm(ch) : '')); go(was ? 'order' : 'jual');
}
async function clearCart() { if (cart.editId) { cart = newCart(); go('order'); return; } if (cart.lines.length && !(await ask('Kosongkan pesanan ini?', 'Kosongkan'))) return; cart = newCart(); go('jual'); }
async function cancelOrder() {
  const o = S.orders.find(x => x.id === cart.editId); if (!o) return;
  const why = await ask(`Batalkan order ${o.cust_name || 'Walk-in'} (${rm(o.food + o.cod)})? Tulis sebab:`, 'Batalkan', { input: true, required: 'Sebab wajib diisi', placeholder: 'cth: pelanggan tak jadi' });
  if (!why) return;
  o.status = 'batal'; o.cancel_reason = why; o.updated_at = nowISO(); o.edited_by = S.me.name; applyLineMoves(o.lines, +1, 'batal', o.id);
  save('orders'); queue('orders', o); logAct('batal order', `${o.cust_name || 'Walk-in'} · ${rm(o.food + o.cod)} · sebab: ${why}`);
  cart = newCart(); toast('Order dibatalkan'); go('order');
}
const qrGet = () => S.settings['qr:' + S.shop] || (S.shop === 'k1' ? S.settings.qr : null);
function uploadQR(inp) {
  const f = inp.files[0]; if (!f) return; const rd = new FileReader();
  rd.onload = () => { const img = new Image(); img.onload = () => { const s = Math.min(1, 600 / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = img.width * s; cv.height = img.height * s; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
    const v = { img: cv.toDataURL('image/jpeg', .85) }; S.settings['qr:' + S.shop] = v; save('settings'); queue('settings', { key: 'qr:' + S.shop, value: v, shop_id: S.shop, updated_at: nowISO() }); logAct('tukar QR', 'QR DuitNow dikemas kini'); toast('QR disimpan'); renderBayar(); }; img.src = rd.result; };
  rd.readAsDataURL(f); inp.value = '';
}

/* =====================================================================
   SENARAI ORDER
   ===================================================================== */
let ordF = 'all', ordDay = 'today';
const ST = { baru: { c: 'var(--red)', t: '#fff', l: 'BARU', i: 'bang' }, proses: { c: 'var(--yel)', t: '#6B1F1B', l: 'PROSES', i: 'clock' }, siap: { c: 'var(--grn)', t: '#fff', l: 'SIAP', i: 'ok' } };
function renderOrders() {
  const td = today(); const base = S.orders.filter(o => o.status !== 'batal' && (ordDay === 'all' || dk(o.created_at) === td) && (can('order') || o.staff_id === S.me.id));
  const cnt = s => base.filter(o => o.status === s).length;
  const L = base.filter(o => ordF === 'all' || o.status === ordF).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 200);
  $('view').innerHTML = header('Senarai Order', '', `<div class="seg" style="padding:3px;flex-shrink:0"><button class="${ordDay === 'today' ? 'on' : ''}" data-od="today" style="padding:8px 10px">Hari ini</button><button class="${ordDay === 'all' ? 'on' : ''}" data-od="all" style="padding:8px 10px">Semua</button></div>`) + `
  <div class="chips">${[['all', 'Semua', base.length, ''], ['baru', 'Baru', cnt('baru'), 'var(--red)'], ['proses', 'Proses', cnt('proses'), 'var(--yel)'], ['siap', 'Siap', cnt('siap'), 'var(--grn)']].map(([v, l, n, c]) => `<button class="${ordF === v ? 'on' : ''}" data-of="${v}" style="font-size:12px;padding:10px 4px;display:flex;align-items:center;justify-content:center;gap:5px">${c ? `<span class="dot" style="width:9px;height:9px;background:${c}"></span>` : ''}${l} ${n}</button>`).join('')}</div>
  <div style="display:flex;flex-direction:column;gap:12px">${L.length ? L.map(o => { const s = ST[o.status] || ST.baru; return `<div class="ord ${o.status === 'siap' ? 'done' : ''}">
    <button class="st" style="background:${s.c};color:${s.t}" aria-label="Status ${s.l}, tekan untuk tukar" data-cyc="${esc(o.id)}"><svg viewBox="0 0 24 24">${IC[s.i]}</svg></button>
    <div class="f1"><div style="font-size:15px;font-weight:700" class="ell">${esc(o.cust_name || 'Walk-in')}</div><div class="mut ell" style="font-size:11px">${o.phone ? esc(o.phone) + ' · ' : ''}${esc(o.type || '')} · ${esc(o.staff_name || '')}</div><div class="mut ell" style="font-size:11px">${(o.lines || []).map(l => esc(l.name) + ' x' + l.qty).join(', ')}</div></div>
    <div style="text-align:right;flex-shrink:0"><div class="mut" style="font-size:11px">${ordDay === 'all' ? dshort(o.created_at) + ' ' : ''}${hm(o.created_at)}</div><div class="acc" style="font-size:14px;font-weight:800">${rm(o.food + o.cod)}</div><div style="font-size:10px;font-weight:700">${s.l}</div></div>
    ${can('edit') || can('batal') ? `<button class="ib up" style="width:36px;height:36px;border-radius:12px" aria-label="Edit order" data-edit="${esc(o.id)}"><svg class="i" viewBox="0 0 24 24" style="width:17px;height:17px">${IC.menu}</svg></button>` : ''}</div>`; }).join('') : `<div class="empty">Tiada order${ordF !== 'all' ? ' dalam kategori ini' : ''}.</div>`}</div>
  <div class="mut" style="text-align:center;font-size:11px">Tekan bulatan untuk tukar status: Merah → Kuning → Hijau${can('edit') || can('batal') ? ' · Pensil untuk edit' : ''}</div>`;
}
function cycle(id) {
  const o = S.orders.find(x => x.id === id); if (!o) return;
  o.status = { baru: 'proses', proses: 'siap', siap: 'baru' }[o.status] || 'baru'; o.updated_at = nowISO();
  save('orders'); queue('orders', o); logAct('status order', `${o.cust_name || 'Walk-in'} → ${ST[o.status].l}`);
  if (navigator.vibrate) navigator.vibrate(15); renderOrders();
}
function editOrder(id) {
  const o = S.orders.find(x => x.id === id);
  cart = { lines: o.lines.map(l => ({ ...l, lid: uid(), addons: (l.addons || []).map(a => ({ ...a })) })), editId: o.id, type: o.type || 'Walk-in', name: o.cust_name || '', phone: o.phone || '', cod: o.cod ? String(o.cod) : '', pay: o.pay, paid: '' };
  go('bayar');
}

/* =====================================================================
   LAGI
   ===================================================================== */
function renderLagi() {
  const b = [];
  if (can('beli')) b.push(['beli', 'Beli Bahan', 'beli']); if (can('stok') || can('kira') || can('wastage')) b.push(['stok', 'Stok Bahan', 'stok']);
  if (can('wastage')) b.push(['waste', 'Wastage', 'waste']); if (canRing()) b.push(['ring', 'Ringkasan', 'ring']);
  if (can('menu')) b.push(['menu', 'Menu &amp; Harga', 'menu']); if (isAdmin()) { b.push(['kedai', isSuper() ? 'Semua Kedai' : 'Kedai Saya', 'shop']); b.push(['staff', isSuper() ? 'Urus Admin &amp; Staff' : 'Urus Staff', 'staff']); b.push(['log', 'Aktiviti Staff', 'log']); }
  b.push(['peranti', 'Akaun &amp; Peranti', 'dev']);
  $('view').innerHTML = header('Menu Penuh', esc(S.me.name) + ' · ' + roleName(S.me.role)) + `<div class="lagi">${b.map(([k, l, i]) => `<button data-go="${k}">${ic(i)}${l}</button>`).join('')}</div>`;
}

/* =====================================================================
   BELI BAHAN
   ===================================================================== */
let bItem = 'ayam', bPot = 16;
function renderBeli() {
  const items = activeItems(); if (bItem !== 'lain' && !itemById(bItem)) bItem = items[0] ? items[0].id : 'lain';
  const it = itemById(bItem); const chick = it && it.is_chicken;
  const L = S.buys.filter(b => !b.deleted).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30);
  $('view').innerHTML = header('Beli Bahan', 'Simpan belian terus tambah stok', stokTabs('beli')) + `
  <div class="card">
    <label class="f">Bahan<select class="in" id="bItem">${items.map(i => `<option value="${esc(i.id)}" ${i.id === bItem ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}<option value="lain" ${bItem === 'lain' ? 'selected' : ''}>Lain-lain (tiada stok)</option></select></label>
    ${bItem === 'lain' ? `<label class="f">Nama barang<input class="in" id="bName" placeholder="cth: Gas memasak" autocomplete="off"></label>` : ''}
    ${chick ? `<div class="row" style="align-items:flex-end"><label class="f f1">Bilangan ekor<input class="in" id="bEkor" inputmode="numeric" placeholder="3"></label>
      <div class="f" style="flex:1.4">Potongan seekor<div class="chips" style="flex-wrap:nowrap">${[12, 16].map(p => `<button class="${bPot === p ? 'on' : ''}" data-pot="${p}">${p}</button>`).join('')}<input class="in" id="bPotX" inputmode="numeric" placeholder="lain" value="${[12, 16].includes(bPot) ? '' : bPot}" style="width:64px;padding:10px 8px;text-align:center"></div></div></div>`
      : bItem !== 'lain' ? `<label class="f">Kuantiti (${esc(it.unit)})<input class="in" id="bQty" inputmode="decimal" placeholder="cth: 10"></label>` : ''}
    <div class="row"><label class="f f1">Harga (RM)<input class="in" id="bPrice" inputmode="decimal" placeholder="0.00"></label><label class="f f1">Dibeli di<input class="in" id="bShop" placeholder="cth: Pasar" autocomplete="off"></label></div>
    <label class="f">Tarikh<input type="date" class="in" id="bDate" value="${today()}"></label>
    ${bItem !== 'lain' ? '<div class="dn row sb" style="border-radius:14px;padding:9px 12px;font-size:12px"><span class="mut">Masuk stok</span><b class="acc" id="bSum">–</b></div>' : ''}
    <button class="btn pb" data-act="saveBuy">Simpan Belian</button></div>
  <div style="font-size:14px;font-weight:700">Belian terkini</div>
  <div class="list">${L.length ? L.map(b => `<div class="li"><div class="f1"><div style="font-weight:600" class="ell">${esc(b.name)}</div><div class="mut" style="font-size:11px">${b.ekor ? `${fmtQ(b.ekor)} ekor × ${fmtQ(b.potong)} = ${fmtQ(b.qty)} ${esc(b.unit)}` : b.item_id ? fmtQ(b.qty) + ' ' + esc(b.unit) : 'Tiada stok'} · ${dshort(b.date)} · ${esc(b.staff_name || '')}</div></div><b class="acc">${rm(b.price)}</b>${isAdmin() ? `<button class="x" aria-label="Padam" data-delbuy="${esc(b.id)}">×</button>` : ''}</div>`).join('') : '<div class="empty">Belum ada rekod belian.</div>'}</div>`;
  buySum();
}
function stokTabs(on) {
  const t = []; if (can('beli')) t.push(['beli', 'Belian']); if (can('stok') || can('kira') || can('wastage')) t.push(['stok', 'Stok']); if (can('wastage')) t.push(['waste', 'Wastage']);
  return t.length > 1 ? `<div class="seg" style="padding:3px;flex-shrink:0">${t.map(([k, l]) => `<button class="${on === k ? 'on' : ''}" data-go="${k}" style="padding:8px 9px;font-size:12px">${l}</button>`).join('')}</div>` : '';
}
function buyQty() { const it = itemById(bItem); if (!it) return 0; if (it.is_chicken) { const px = num($('bPotX') && $('bPotX').value); return num($('bEkor') && $('bEkor').value) * (px || bPot); } return num($('bQty') && $('bQty').value); }
function buySum() { if (!$('bSum')) return; const it = itemById(bItem); const q = buyQty(), p = num($('bPrice').value); $('bSum').textContent = q ? `+${fmtQ(q)} ${it.unit}${p ? ' · ' + rm(p / q) + '/' + it.unit : ''}` : '–'; }
async function saveBuy() {
  const it = itemById(bItem); const price = r2(num($('bPrice').value)); const name = bItem === 'lain' ? ($('bName').value || '').trim() : it.name;
  if (!name) return toast('Isi nama barang'); if (!price) return toast('Isi harga');
  const q = bItem === 'lain' ? 0 : r2(buyQty()); if (bItem !== 'lain' && !q) return toast(it.is_chicken ? 'Isi bilangan ekor' : 'Isi kuantiti');
  const pot = it && it.is_chicken ? (num($('bPotX').value) || bPot) : null;
  const row = { id: uid(), created_at: nowISO(), updated_at: nowISO(), date: $('bDate').value || today(), staff_id: S.me.id, staff_name: S.me.name, item_id: bItem === 'lain' ? null : bItem, name, qty: q, unit: it ? it.unit : null,
    ekor: pot ? num($('bEkor').value) : null, potong: pot, price, shop: ($('bShop').value || '').trim(), deleted: false };
  S.buys.push(row); save('buys'); queue('purchases', row);
  if (row.item_id) addMove(row.item_id, q, 'belian', row.id, null, price);
  logAct('belian', `${name}${q ? ' · ' + fmtQ(q) + ' ' + row.unit : ''} · ${rm(price)}`);
  toast('Belian disimpan'); renderBeli();
}
async function delBuy(id) {
  const b = S.buys.find(x => x.id === id); if (!b || !(await ask(`Padam belian ${b.name} (${rm(b.price)})? Stok yang masuk akan ditolak semula.`, 'Padam'))) return;
  b.deleted = true; b.updated_at = nowISO(); save('buys'); queue('purchases', b);
  if (b.item_id && b.qty) addMove(b.item_id, -b.qty, 'padam', b.id, 'padam belian', -b.price);
  logAct('padam belian', `${b.name} · ${rm(b.price)}`); renderBeli();
}

/* =====================================================================
   STOK, KIRA STOK, WASTAGE
   ===================================================================== */
function stockDot(it) { const q = stockQty(it.id); return q <= it.low_level ? 'var(--red)' : q <= it.low_level * 1.5 ? 'var(--yel)' : 'var(--grn)'; }
function renderStok() {
  const items = activeItems(); const ch = items.find(i => i.is_chicken); const rest = items.filter(i => i !== ch);
  const deduct = id => S.menu.filter(m => !m.deleted && m.stock_item === id).map(m => `${m.name} −${fmtQ(m.stock_qty)}`).join(', ');
  $('view').innerHTML = header('Stok Bahan', '', stokTabs('stok')) + `
  ${ch ? `<div class="hl" style="display:flex;flex-direction:column;gap:8px"><div class="row sb" style="align-items:flex-start"><div><div style="font-size:13px;font-weight:700">${esc(ch.name)}</div><div style="font-size:30px;font-weight:800;line-height:1.15">${fmtQ(stockQty(ch.id))} ${esc(ch.unit)}</div></div><div style="text-align:right;font-size:11px;font-weight:600;line-height:1.5">Kos purata<br><span style="font-size:15px;font-weight:800">${rm(avgCost(ch.id))}/${esc(ch.unit)}</span></div></div>
    <div style="font-size:11px;line-height:1.45;border-top:1px solid currentColor;padding-top:8px;opacity:.85">Tolak bila jual: ${esc(deduct(ch.id)) || '—'}${stockQty(ch.id) <= ch.low_level ? ' · <b>Hampir habis!</b>' : ''}</div></div>` : ''}
  <div class="list">${rest.map(i => `<div class="li"><div class="row f1"><span class="dot" style="background:${stockDot(i)}"></span><div class="f1"><div style="font-weight:600">${esc(i.name)}</div><div class="mut ell" style="font-size:11px">${i.manual ? 'Kira manual' : esc(deduct(i.id) || 'Tiada menu ditolak')}${stockQty(i.id) <= i.low_level ? ' · <b class="warn">Hampir habis</b>' : ''}</div></div></div><b class="acc" style="white-space:nowrap">${fmtQ(stockQty(i.id))} ${esc(i.unit)}</b></div>`).join('') || '<div class="empty">Tiada bahan.</div>'}</div>
  <div class="row">${can('wastage') ? '<button class="btn pb" style="flex:1.3;font-size:14px;padding:14px" data-go="waste">Rekod Wastage</button>' : ''}${can('kira') ? '<button class="btn2" data-act="kira">Kira Stok</button>' : ''}</div>
  ${isAdmin() ? '<button class="btn2" data-act="newItem">+ Bahan baru</button>' : ''}`;
}
function kiraForm() {
  const items = activeItems();
  $('mdFormBody').innerHTML = `<h1 style="font-size:20px">Kira Stok</h1><div class="mut">Isi baki sebenar ikut kiraan fizikal. App rekod beza sebagai pelarasan.</div>
  <label class="f">Bahan<select class="in" id="kItem">${items.map(i => `<option value="${esc(i.id)}">${esc(i.name)} (sekarang ${fmtQ(stockQty(i.id))} ${esc(i.unit)})</option>`).join('')}</select></label>
  <label class="f">Baki sebenar<input class="in" id="kQty" inputmode="decimal" placeholder="0"></label>
  <div class="row"><button class="btn2" data-close="mdForm">Batal</button><button class="btn pb" style="flex:1;padding:13px;font-size:14px" data-act="saveKira">Simpan</button></div>`;
  openMd('mdForm');
}
function saveKira() {
  const id = $('kItem').value, v = $('kQty').value; if (v === '') return toast('Isi baki sebenar');
  const diff = r2(num(v) - stockQty(id)); const it = itemById(id);
  if (diff) addMove(id, diff, 'kira', null, `kiraan fizikal ${fmtQ(num(v))}`);
  logAct('kira stok', `${it.name}: ${fmtQ(num(v))} ${it.unit} (beza ${diff > 0 ? '+' : ''}${fmtQ(diff)})`);
  closeMd('mdForm'); toast('Stok dikemas kini'); renderStok();
}
function newItemForm() {
  $('mdFormBody').innerHTML = `<h1 style="font-size:20px">Bahan baru</h1>
  <label class="f">Nama bahan<input class="in" id="niName" placeholder="cth: Wings ayam" autocomplete="off"></label>
  <div class="row"><label class="f f1">Unit<input class="in" id="niUnit" placeholder="cth: keping"></label><label class="f f1">Hampir habis bila ≤<input class="in" id="niLow" inputmode="decimal" placeholder="5"></label></div>
  <div class="row sb"><span style="font-weight:600">Kira manual (tak ditolak bila jual)</span><button class="sw" id="niMan" data-sw="1" aria-label="Kira manual"><i></i></button></div>
  <div class="row"><button class="btn2" data-close="mdForm">Batal</button><button class="btn pb" style="flex:1;padding:13px;font-size:14px" data-act="saveItem">Simpan</button></div>`;
  openMd('mdForm');
}
function saveItem() {
  const name = $('niName').value.trim(), unit = $('niUnit').value.trim() || 'unit'; if (!name) return toast('Isi nama bahan');
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) + '-' + uid().slice(-4);
  const row = { id, name, unit, low_level: num($('niLow').value), manual: $('niMan').classList.contains('on'), is_chicken: false, sort: S.items.length + 1, deleted: false, updated_at: nowISO() };
  S.items.push(row); save('items'); queue('stock_items', row); logAct('bahan baru', name); closeMd('mdForm'); renderStok();
}
let wItem = null, wWhy = 'Hangus';
const WHY = ['Hangus', 'Jatuh', 'Rosak / basi', 'Tak habis jual', 'Lain-lain'];
function renderWaste() {
  const items = activeItems(); if (!wItem || !itemById(wItem)) wItem = items[0] && items[0].id;
  const it = itemById(wItem); const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
  const W = S.moves.filter(m => m.reason === 'wastage').sort((a, b) => b.created_at.localeCompare(a.created_at));
  const monthCost = W.filter(m => new Date(m.created_at) >= m0).reduce((a, m) => a + Math.abs(m.qty) * avgCost(m.item_id), 0);
  $('view').innerHTML = header('Wastage', 'Untuk rekod sahaja, tak ditolak dari profit', stokTabs('waste')) + `
  <div class="card"><label class="f">Bahan<select class="in" id="wItem">${items.map(i => `<option value="${esc(i.id)}" ${i.id === wItem ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
    <div class="row" style="align-items:flex-end"><label class="f f1">Kuantiti dibuang (${esc(it ? it.unit : '')})<input class="in" id="wQty" inputmode="decimal" placeholder="0"></label><div class="dn f1" style="border-radius:14px;padding:10px 12px;font-size:12px;color:var(--mut)">Anggaran rugi<br><b class="acc" id="wCost">RM0.00</b></div></div>
    <div class="f">Sebab<div class="chips">${WHY.map(w => `<button class="${w === wWhy ? 'on' : ''}" data-why="${w}" style="flex:none">${w}</button>`).join('')}</div></div>
    <label class="f">Nota (pilihan)<input class="in" id="wNote" autocomplete="off"></label>
    <button class="btn pb" data-act="saveWaste">Simpan Wastage</button></div>
  <div class="row sb" style="align-items:baseline"><span style="font-size:14px;font-weight:700">Rekod terkini</span><span class="mut">Bulan ini <b class="acc">${rm(monthCost)}</b></span></div>
  <div class="list">${W.slice(0, 30).map(m => { const i = itemById(m.item_id) || { name: m.item_id, unit: '' }; return `<div class="li"><div class="f1"><div style="font-weight:600">${esc(i.name)}</div><div class="mut" style="font-size:11px">${fmtQ(Math.abs(m.qty))} ${esc(i.unit)} · ${esc(m.note || '')} · ${esc(m.staff_name || '')} · ${dshort(m.created_at)} ${hm(m.created_at)}</div></div><b class="acc" style="white-space:nowrap">${rm(-Math.abs(m.qty) * avgCost(m.item_id))}</b></div>`; }).join('') || '<div class="empty">Tiada wastage direkod.</div>'}</div>`;
}
function saveWaste() {
  const q = r2(num($('wQty').value)); if (!q) return toast('Isi kuantiti'); const it = itemById(wItem);
  const note = wWhy + ($('wNote').value.trim() ? ' — ' + $('wNote').value.trim() : '');
  addMove(wItem, -q, 'wastage', null, note); logAct('wastage', `${it.name} ${fmtQ(q)} ${it.unit} · ${note}`);
  toast('Wastage direkod'); renderWaste();
}

/* =====================================================================
   RINGKASAN
   ===================================================================== */
let period = 'd', ringAll = false;
const canAllShops = () => myShops().length > 1;
const ringStats = () => ringAll && canAllShops() ? withAll(stats) : stats();
const PER = [['d', 'Hari ini'], ['y', 'Semalam'], ['w', '7 hari'], ['m', 'Bulan ini'], ['lm', 'Bulan lepas']];
function perRange() {
  const s = new Date(); s.setHours(0, 0, 0, 0); const e = new Date(s); e.setDate(e.getDate() + 1);
  if (period === 'y') { s.setDate(s.getDate() - 1); e.setDate(e.getDate() - 1); }
  else if (period === 'w') s.setDate(s.getDate() - 6);
  else if (period === 'm') s.setDate(1);
  else if (period === 'lm') { s.setDate(1); s.setMonth(s.getMonth() - 1); e.setTime(new Date(s.getFullYear(), s.getMonth() + 1, 1).getTime()); }
  return [s, e];
}
function inPer(t) { const [s, e] = perRange(); const d = new Date(t); return d >= s && d < e; }
const perName = () => (PER.find(p => p[0] === period) || PER[0])[1];
function stats() {
  const all = can('ring_all');
  const mine = o => all || o.staff_id === S.me.id;
  const ALL = S.orders.filter(o => inPer(o.created_at) && mine(o));
  const O = ALL.filter(o => o.status !== 'batal'), X = ALL.filter(o => o.status === 'batal');
  const B = all ? S.buys.filter(b => !b.deleted && inPer(b.date + 'T12:00:00')) : [];
  const W = all ? S.moves.filter(m => m.reason === 'wastage' && inPer(m.created_at)) : [];
  const tot = o => num(o.food) + num(o.cod);
  const jual = r2(O.reduce((a, o) => a + num(o.food), 0)), cod = r2(O.reduce((a, o) => a + num(o.cod), 0)), beli = r2(B.reduce((a, b) => a + num(b.price), 0));
  const waste = r2(W.reduce((a, m) => a + Math.abs(m.qty) * avgCost(m.item_id), 0));
  // bayaran, jenis order, staff
  const pay = { Tunai: { n: 0, v: 0 }, QR: { n: 0, v: 0 } };
  const type = { 'COD': { n: 0, v: 0 }, 'Pickup Sendiri': { n: 0, v: 0 }, 'Walk-in': { n: 0, v: 0 } };
  const staff = {};
  O.forEach(o => {
    const k = o.pay === 'QR' ? 'QR' : 'Tunai'; pay[k].n++; pay[k].v = r2(pay[k].v + tot(o));
    const t = type[o.type] ? o.type : 'Walk-in'; type[t].n++; type[t].v = r2(type[t].v + num(o.food));
    const s = staff[o.staff_id] || (staff[o.staff_id] = { name: o.staff_name || '-', n: 0, jual: 0, Tunai: 0, QR: 0, batal: 0 });
    s.n++; s.jual = r2(s.jual + num(o.food)); s[k] = r2(s[k] + tot(o));
  });
  X.forEach(o => { const s = staff[o.staff_id] || (staff[o.staff_id] = { name: o.staff_name || '-', n: 0, jual: 0, Tunai: 0, QR: 0, batal: 0 }); s.batal++; });
  // item & add-on
  const items = {}, addons = {};
  O.forEach(o => (o.lines || []).forEach(l => {
    const a = items[l.name] || (items[l.name] = { q: 0, v: 0 }); a.q += l.qty; a.v = r2(a.v + l.price * l.qty);
    (l.addons || []).forEach(x => { const b = addons[x.name] || (addons[x.name] = { q: 0, v: 0 }); b.q += x.qty; b.v = r2(b.v + x.price * x.qty); });
  }));
  // ikut jam & ikut hari
  const hours = {}; O.forEach(o => { const h = new Date(o.created_at).getHours(); hours[h] = r2((hours[h] || 0) + num(o.food)); });
  const days = {}; O.forEach(o => { const d = dk(o.created_at); days[d] = days[d] || { n: 0, v: 0 }; days[d].n++; days[d].v = r2(days[d].v + num(o.food)); });
  // belian ikut bahan, wastage ikut sebab
  const buyBy = {}; B.forEach(b => { const a = buyBy[b.name] || (buyBy[b.name] = { v: 0, q: 0, unit: b.unit || '' }); a.v = r2(a.v + num(b.price)); a.q = r2(a.q + num(b.qty)); });
  const wasteBy = {}; W.forEach(m => { const why = (m.note || 'Lain-lain').split(' — ')[0]; wasteBy[why] = r2((wasteBy[why] || 0) + Math.abs(m.qty) * avgCost(m.item_id)); });
  const shops = {}; if (ALLMODE) { O.forEach(o => { const k = shopOf(o); const a = shops[k] || (shops[k] = { n: 0, jual: 0, beli: 0 }); a.n++; a.jual = r2(a.jual + num(o.food)); }); B.forEach(b => { const k = shopOf(b); const a = shops[k] || (shops[k] = { n: 0, jual: 0, beli: 0 }); a.beli = r2(a.beli + num(b.price)); }); }
  return { shops, all, O, X, B, W, jual, cod, beli, profit: r2(jual - beli), waste, pay, type, staff, items, addons, hours, days, buyBy, wasteBy,
    batalV: r2(X.reduce((a, o) => a + tot(o), 0)), avg: O.length ? r2(jual / O.length) : 0, margin: jual ? Math.round((jual - beli) / jual * 100) : 0 };
}
const bar = (label, val, max, right) => `<div style="display:flex;flex-direction:column;gap:4px;padding:7px 0"><div class="row sb" style="font-size:13px"><span class="ell">${label}</span><b class="acc" style="white-space:nowrap">${right}</b></div><div style="height:8px;border-radius:5px;box-shadow:var(--dn);overflow:hidden"><div style="height:100%;width:${max ? Math.max(3, Math.round(val / max * 100)) : 0}%;background:var(--pbg);border-radius:5px"></div></div></div>`;
const sect = t => `<div style="font-size:14px;font-weight:700;margin-top:4px">${t}</div>`;
function renderRing() {
  const s = ringStats(); const sAll = ringAll && canAllShops(); const tileS = (l, v, sub) => `<div class="tile"><div class="mut">${l}</div><b>${v}</b>${sub ? `<div class="mut" style="font-size:11px">${sub}</div>` : ''}</div>`;
  const items = Object.entries(s.items).sort((a, b) => b[1].q - a[1].q), addons = Object.entries(s.addons).sort((a, b) => b[1].q - a[1].q);
  const maxI = Math.max(0, ...items.map(x => x[1].q)), hrs = Object.entries(s.hours).sort((a, b) => a[0] - b[0]), maxH = Math.max(0, ...hrs.map(x => x[1]));
  const days = Object.entries(s.days).sort((a, b) => a[0].localeCompare(b[0])), maxD = Math.max(0, ...days.map(x => x[1].v));
  const staff = Object.values(s.staff).sort((a, b) => b.jual - a.jual);
  $('view').innerHTML = header('Ringkasan', (sAll ? 'Semua kedai' : esc(shopName(S.shop))) + ' · ' + (s.all ? 'Semua staff' : 'Jualan saya sahaja') + ' · ' + perName()) + `
  ${canAllShops() ? `<div class="seg"><button class="${sAll ? '' : 'on'}" data-rall="0">Kedai ini</button><button class="${sAll ? 'on' : ''}" data-rall="1">Semua kedai (${myShops().length})</button></div>` : ''}
  <div class="chips">${PER.map(([v, l]) => `<button class="${period === v ? 'on' : ''}" data-per="${v}" style="flex:none;font-size:12px;padding:9px 11px">${l}</button>`).join('')}</div>

  <div class="tiles">${tileS('Jualan', rm(s.jual), `${s.O.length} order · purata ${rm(s.avg)}`)}
    ${s.all ? tileS('Belian bahan', rm(s.beli), `${s.B.length} rekod`) : tileS('Order dibatal', s.X.length, rm(s.batalV))}</div>
  ${s.all ? `<div class="hl row sb"><div><div style="font-size:13px;font-weight:700">${s.profit < 0 ? 'Rugi' : 'Profit'} · margin ${s.margin}%</div><div style="font-size:30px;font-weight:800;line-height:1.2">${rm(Math.abs(s.profit))}</div><div style="font-size:11px;opacity:.85">Jualan − belian bahan</div></div><button aria-label="Lihat carta" data-act="chart" style="width:52px;height:52px;border-radius:16px;background:var(--ptx);color:var(--pbg);display:flex;align-items:center;justify-content:center">${ic('pie')}</button></div>` : ''}

  ${sAll && s.all ? `${sect('Ikut kedai')}<div class="list"><div class="li mut" style="font-size:11px;font-weight:700"><span class="f1">Kedai</span><span style="width:76px;text-align:right">Jualan</span><span style="width:76px;text-align:right">Profit</span></div>${myShops().map(k => { const v = s.shops[k.id] || { n: 0, jual: 0, beli: 0 }; return `<div class="li"><div class="f1"><div class="ell" style="font-weight:600">${esc(k.name)}</div><div class="mut" style="font-size:11px">${v.n} order · belian ${rm(v.beli)}</div></div><b class="acc" style="width:76px;text-align:right;font-size:13px;white-space:nowrap">${rm(v.jual)}</b><b style="width:76px;text-align:right;font-size:13px;white-space:nowrap">${rm(v.jual - v.beli)}</b></div>`; }).join('')}</div>` : ''}

  ${sect('Bayaran diterima')}
  <div class="tiles">${tileS('Tunai', rm(s.pay.Tunai.v), `${s.pay.Tunai.n} order`)}${tileS('DuitNow QR', rm(s.pay.QR.v), `${s.pay.QR.n} order`)}</div>
  <div class="mut" style="font-size:11px;margin-top:-6px">Termasuk caj COD. Jumlah Tunai = duit yang patut ada dalam laci.</div>

  ${sect('Jenis order')}
  <div class="list">${Object.entries(s.type).map(([k, v]) => `<div class="li"><span>${k}</span><span class="mut">${v.n} order</span><b class="acc">${rm(v.v)}</b></div>`).join('')}
    <div class="li"><span>Caj COD dikutip</span><span class="mut">berasingan</span><b class="acc">${rm(s.cod)}</b></div></div>

  ${s.all ? `${sect('Ikut staff')}<div class="list"><div class="li mut" style="font-size:11px;font-weight:700"><span class="f1">Staff</span><span style="width:70px;text-align:right">Tunai</span><span style="width:70px;text-align:right">QR</span><span style="width:40px;text-align:right">Batal</span></div>${staff.length ? staff.map(x => `<div class="li"><div class="f1"><div class="ell" style="font-weight:600">${esc(x.name)}</div><div class="mut" style="font-size:11px">${x.n} order · ${rm(x.jual)}</div></div><b class="acc" style="width:70px;text-align:right;font-size:13px;white-space:nowrap">${rm(x.Tunai)}</b><b style="width:70px;text-align:right;font-size:13px;white-space:nowrap">${rm(x.QR)}</b><span style="width:40px;text-align:right" class="${x.batal ? 'warn' : 'mut'}">${x.batal}</span></div>`).join('') : '<div class="empty">Tiada jualan.</div>'}</div>` : ''}

  ${sect('Order dibatal')}
  <div class="list">${s.X.length ? s.X.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10).map(o => `<div class="li"><div class="f1"><div class="ell">${esc(o.cust_name || 'Walk-in')} · ${rm(num(o.food) + num(o.cod))}</div><div class="mut" style="font-size:11px">${esc(o.cancel_reason || '-')} · ${esc(o.edited_by || o.staff_name || '')} · ${dshort(o.created_at)} ${hm(o.created_at)}</div></div></div>`).join('') : '<div class="empty">Tiada order dibatal.</div>'}</div>

  ${sect('Menu terlaris')}
  <div class="list" style="padding:6px 16px">${items.length ? items.map(([n, v]) => bar(esc(n), v.q, maxI, `${v.q} · ${rm(v.v)}`)).join('') : '<div class="empty">Belum ada jualan.</div>'}</div>
  ${addons.length ? `${sect('Add-on')}<div class="list">${addons.map(([n, v]) => `<div class="li"><span class="ell">${esc(n)}</span><span class="mut">${v.q} unit</span><b class="acc">${rm(v.v)}</b></div>`).join('')}</div>` : ''}

  ${hrs.length ? `${sect('Waktu paling sibuk')}<div class="list" style="padding:6px 16px">${hrs.map(([h, v]) => bar(`${String(h).padStart(2, '0')}:00 – ${String(+h + 1).padStart(2, '0')}:00`, v, maxH, rm(v))).join('')}</div>` : ''}
  ${days.length > 1 ? `${sect('Jualan harian')}<div class="list" style="padding:6px 16px">${days.map(([d, v]) => bar(new Date(d + 'T12:00:00').toLocaleDateString('ms-MY', { weekday: 'short', day: 'numeric', month: 'short' }), v.v, maxD, `${rm(v.v)} · ${v.n} order`)).join('')}</div>` : ''}

  ${s.all ? `${sect('Belian bahan')}<div class="list">${Object.keys(s.buyBy).length ? Object.entries(s.buyBy).sort((a, b) => b[1].v - a[1].v).map(([n, v]) => `<div class="li"><span class="ell">${esc(n)}</span><span class="mut">${v.q ? fmtQ(v.q) + ' ' + esc(v.unit) : ''}</span><b class="acc">${rm(v.v)}</b></div>`).join('') : '<div class="empty">Tiada belian.</div>'}</div>
  ${sect('Wastage (anggaran kos)')}<div class="list">${Object.keys(s.wasteBy).length ? Object.entries(s.wasteBy).map(([n, v]) => `<div class="li"><span>${esc(n)}</span><b class="acc">${rm(v)}</b></div>`).join('') + `<div class="li"><b>Jumlah</b><b class="acc">${rm(s.waste)}</b></div>` : '<div class="empty">Tiada wastage.</div>'}</div><div class="mut" style="font-size:11px;margin-top:-6px">Rekod sahaja, tak ditolak dari profit.</div>` : ''}

  ${(can('stok') || isAdmin()) && activeItems().some(i => stockQty(i.id) <= i.low_level) ? `${sect('Stok hampir habis')}<div class="list">${activeItems().filter(i => stockQty(i.id) <= i.low_level).map(i => `<div class="li"><span>${esc(i.name)}</span><b class="warn">${fmtQ(stockQty(i.id))} ${esc(i.unit)}</b></div>`).join('')}</div>` : ''}

  <button class="btn2" data-act="copyRep">${ic('up')}Salin laporan (untuk WhatsApp)</button>`;
}
function reportText() {
  const s = ringStats(); const L = []; const sAll = ringAll && canAllShops();
  L.push(`*Laporan ${sAll ? 'Semua Kedai Fateh' : shopName(S.shop)}*`, `${perName()} · ${s.all ? 'Semua staff' : S.me.name}`, '');
  if (sAll && s.all) { L.push('*Ikut kedai*'); myShops().forEach(k => { const v = s.shops[k.id] || { n: 0, jual: 0, beli: 0 }; L.push(`${k.name}: ${rm(v.jual)} (${v.n} order) · profit ${rm(v.jual - v.beli)}`); }); L.push(''); }
  L.push(`Jualan: ${rm(s.jual)} (${s.O.length} order, purata ${rm(s.avg)})`);
  if (s.all) { L.push(`Belian bahan: ${rm(s.beli)}`, `${s.profit < 0 ? 'Rugi' : 'Profit'}: ${rm(Math.abs(s.profit))} (margin ${s.margin}%)`); }
  L.push('', '*Bayaran*', `Tunai: ${rm(s.pay.Tunai.v)} (${s.pay.Tunai.n})`, `QR: ${rm(s.pay.QR.v)} (${s.pay.QR.n})`, `Caj COD: ${rm(s.cod)}`);
  L.push('', '*Jenis order*'); Object.entries(s.type).forEach(([k, v]) => L.push(`${k}: ${v.n} · ${rm(v.v)}`));
  if (s.all) { L.push('', '*Ikut staff*'); Object.values(s.staff).forEach(x => L.push(`${x.name}: ${rm(x.jual)} · Tunai ${rm(x.Tunai)} · QR ${rm(x.QR)} · batal ${x.batal}`)); }
  L.push('', `Order dibatal: ${s.X.length} (${rm(s.batalV)})`);
  L.push('', '*Menu terlaris*'); Object.entries(s.items).sort((a, b) => b[1].q - a[1].q).slice(0, 8).forEach(([n, v]) => L.push(`${n}: ${v.q}`));
  if (s.all) L.push('', `Wastage (anggaran): ${rm(s.waste)}`);
  return L.join('\n');
}
async function copyRep() {
  const t = reportText();
  try { await navigator.clipboard.writeText(t); toast('Laporan disalin. Tampal di WhatsApp.'); return; } catch (e) {}
  const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('Laporan disalin. Tampal di WhatsApp.'); } catch (e) { toast('Tak dapat salin'); } ta.remove();
}
function openChart() {
  const s = ringStats(); let pb, pp, note;
  if (s.jual > 0 && s.profit >= 0) { pb = Math.round(s.beli / s.jual * 100); pp = 100 - pb; note = 'Setiap RM jualan dipecahkan kepada'; }
  else { pb = 100; pp = 0; note = s.jual ? 'Belian melebihi jualan (rugi ' + rm(-s.profit) + ')' : 'Belum ada jualan dalam tempoh ini'; }
  $('mdChartBody').innerHTML = `<div class="row sb"><div><h1 style="font-size:20px">Carta Ringkasan</h1><div class="mut">${perName()}</div></div><button class="ib up" aria-label="Tutup" data-close="mdChart">${ic('x')}</button></div>
  <div class="dn" style="border-radius:26px;padding:22px 0;display:flex;justify-content:center"><div class="donut" style="background:${s.jual || s.beli ? `conic-gradient(#3CC47C 0 ${pp}%,#F0875E ${pp}% 100%)` : 'var(--line)'}"><div><span class="mut" style="font-size:11px">Jumlah jual</span><b class="acc" style="font-size:16px">${rm(s.jual)}</b></div></div></div>
  <div class="mut" style="text-align:center">${note}</div>
  <div class="tiles" style="gap:10px"><div class="tile" style="padding:10px 12px;display:flex;gap:9px"><span class="sq" style="background:#F0875E;margin-top:4px"></span><div><div class="mut">Beli bahan · ${pb}%</div><b style="font-size:14px">${rm(s.beli)}</b></div></div>
  <div class="tile" style="padding:10px 12px;display:flex;gap:9px"><span class="sq" style="background:#3CC47C;margin-top:4px"></span><div><div class="mut">${s.profit < 0 ? 'Rugi' : 'Profit'} · ${pp}%</div><b style="font-size:14px">${rm(Math.abs(s.profit))}</b></div></div></div>
  <div class="dn row sb" style="border-radius:16px;padding:12px 14px"><div class="row"><span class="sq" style="background:#8DB6F5"></span><div><div style="font-size:13px;font-weight:700">Caj COD</div><div class="mut" style="font-size:11px">Berasingan, tak masuk profit</div></div></div><b class="acc">${rm(s.cod)}</b></div>`;
  openMd('mdChart');
}

/* =====================================================================
   MENU & HARGA
   ===================================================================== */
let mType = 'main', mEdit = null;
function renderMenu() {
  const m = mEdit ? S.menu.find(x => x.id === mEdit) : null;
  const row = x => `<div class="li"><div class="f1"><div style="font-weight:600" class="ell">${esc(x.name)}</div><div class="mut ell" style="font-size:11px">${x.stock_item && itemById(x.stock_item) ? 'Tolak ' + fmtQ(x.stock_qty) + ' ' + esc(itemById(x.stock_item).unit) + ' ' + esc(itemById(x.stock_item).name) : 'Tiada tolak stok'}</div></div><b class="acc">${rm(x.price)}</b><button class="x" aria-label="Edit" data-medit="${esc(x.id)}">✎</button><button class="x" aria-label="Padam" data-mdel="${esc(x.id)}">×</button></div>`;
  $('view').innerHTML = backHead(m ? 'Edit Menu' : 'Tambah Menu', 'jual', 'Menu baru terus keluar di skrin Jual') + `
  <div class="seg">${[['main', 'Menu utama'], ['addon', 'Add-on']].map(([v, l]) => `<button class="${mType === v ? 'on' : ''}" data-mt="${v}">${l}</button>`).join('')}</div>
  <div class="card"><label class="f">Nama<input class="in" id="mName" value="${esc(m ? m.name : '')}" placeholder="cth: Set Wings Crispy" autocomplete="off"></label>
    ${mType === 'main' ? `<label class="f">Isi set (pilihan)<input class="in" id="mDesc" value="${esc(m ? m.descr : '')}" placeholder="cth: Garlic Sos + Kentang" autocomplete="off"></label>` : ''}
    <label class="f">Harga (RM)<input class="in" id="mPrice" value="${m ? m.price : ''}" inputmode="decimal" placeholder="0.00" style="color:var(--acc);font-weight:700;font-size:18px"></label>
    <div class="row"><label class="f f1">Tolak stok<select class="in" id="mStock"><option value="">Tiada</option>${activeItems().map(i => `<option value="${esc(i.id)}" ${m && m.stock_item === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label><label class="f" style="width:90px">Kuantiti<input class="in" id="mSQ" value="${m ? m.stock_qty || '' : ''}" inputmode="decimal" placeholder="1"></label></div></div>
  <button class="btn pb" data-act="saveMenu">${m ? 'Kemas kini' : 'Simpan Menu'}</button>
  ${m ? '<button class="btn2" data-act="menuReset">Batal edit</button>' : ''}
  <div style="font-size:14px;font-weight:700">Menu utama</div><div class="list">${mainItems().map(row).join('') || '<div class="empty">Tiada</div>'}</div>
  <div style="font-size:14px;font-weight:700">Add-on</div><div class="list">${addonItems().map(row).join('') || '<div class="empty">Tiada</div>'}</div>`;
}
function saveMenu() {
  const name = $('mName').value.trim(), price = r2(num($('mPrice').value)); if (!name || !price) return toast('Isi nama & harga');
  const si = $('mStock').value || null; const sq = si ? (num($('mSQ').value) || 1) : 0;
  let m = mEdit && S.menu.find(x => x.id === mEdit);
  const data = { type: mType, name, descr: mType === 'main' && $('mDesc') ? $('mDesc').value.trim() : '', price, stock_item: si, stock_qty: sq, updated_at: nowISO() };
  if (m) Object.assign(m, data); else { m = { id: 'm-' + uid(), sort: S.menu.length + 1, deleted: false, ...data }; S.menu.push(m); }
  save('menu'); queue('menu_items', m); logAct(mEdit ? 'edit menu' : 'menu baru', `${name} · ${rm(price)}`); toast(mEdit ? 'Menu dikemas kini' : 'Menu ditambah'); mEdit = null; renderMenu();
}
async function delMenu(id) {
  const m = S.menu.find(x => x.id === id); if (!(await ask(`Padam "${m.name}"? Order lama tak terjejas.`, 'Padam'))) return;
  m.deleted = true; m.updated_at = nowISO(); save('menu'); queue('menu_items', m); logAct('padam menu', m.name); renderMenu();
}

/* =====================================================================
   ADMIN: PANTAU, AKTIVITI, STAFF
   ===================================================================== */
const staffAll = () => S.staff.length ? S.staff : (S.me ? [S.me] : []);
const staffList = () => ALLMODE ? staffAll().filter(p => p.role === 'staff' || S.orders.some(o => o.staff_id === p.id)) : staffAll().filter(p => p.shop_id === S.shop || p.id === ownerOf(S.shop) || (p.id === S.me.id && S.me.role !== 'staff'));
let pantAll = false;
function renderPantau() { if (pantAll && canAllShops()) return withAll(renderPantau1); renderPantau1(); }
function renderPantau1() {
  const td = today(); const O = S.orders.filter(o => dk(o.created_at) === td);
  const ok = O.filter(o => o.status !== 'batal'); const jual = ok.reduce((a, o) => a + num(o.food), 0);
  const L = S.logs.filter(l => dk(l.created_at) === td);
  const alerts = [];
  O.filter(o => o.status === 'batal').forEach(o => alerts.push(['var(--red)', `<b>${esc(o.edited_by || o.staff_name)}</b> batalkan order ${esc(o.cust_name || 'Walk-in')} · ${rm(o.food + o.cod)} · ${esc(o.cancel_reason || '')}`]));
  L.filter(l => l.action === 'edit order').forEach(l => alerts.push(['#C98A00', `<b>${esc(l.staff_name)}</b> edit order · ${esc(l.detail)}`]));
  S.moves.filter(m => m.reason === 'wastage' && dk(m.created_at) === td).forEach(m => { const i = itemById(m.item_id) || { name: m.item_id, unit: '' }; alerts.push(['#C98A00', `<b>${esc(m.staff_name)}</b> wastage ${esc(i.name)} ${fmtQ(Math.abs(m.qty))} ${esc(i.unit)} · ${esc(m.note || '')}`]); });
  activeItems().filter(i => stockQty(i.id) <= i.low_level).forEach(i => alerts.push(['var(--red)', `Stok <b>${esc(i.name)}</b> hampir habis: ${fmtQ(stockQty(i.id))} ${esc(i.unit)}`]));
  const st = staffList().map(p => { const mine = O.filter(o => o.staff_id === p.id); const okm = mine.filter(o => o.status !== 'batal'); const lastLog = S.logs.filter(l => l.staff_id === p.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const w = S.moves.filter(m => m.reason === 'wastage' && m.staff_id === p.id && dk(m.created_at) === td).length;
    const tn = okm.filter(o => o.pay !== 'QR').reduce((a, o) => a + num(o.food) + num(o.cod), 0), qr = okm.filter(o => o.pay === 'QR').reduce((a, o) => a + num(o.food) + num(o.cod), 0);
    return { p, n: okm.length, v: okm.reduce((a, o) => a + num(o.food), 0), b: mine.filter(o => o.status === 'batal').length, w, last: lastLog, tn, qr }; });
  const on = st.filter(x => x.last && dk(x.last.created_at) === td).length;
  $('view').innerHTML = header('Pantau Staff', '<span class="syncInfo"></span>', `<div class="seg" style="padding:3px"><button class="on" style="padding:8px 10px">Ringkas</button><button data-go="log" style="padding:8px 10px">Aktiviti</button></div>`) + `
  ${canAllShops() ? `<div class="seg"><button class="${ALLMODE ? '' : 'on'}" data-pall="0">Kedai ini</button><button class="${ALLMODE ? 'on' : ''}" data-pall="1">Semua kedai (${myShops().length})</button></div>` : ''}
  ${ALLMODE ? `<div class="list">${myShops().map(k => { const ko = ok.filter(o => shopOf(o) === k.id); return `<div class="li"><div class="f1"><div class="ell" style="font-weight:600">${esc(k.name)}</div><div class="mut" style="font-size:11px">${ko.length} order hari ini · Tunai ${rm(ko.filter(o => o.pay !== 'QR').reduce((a, o) => a + num(o.food) + num(o.cod), 0))} · QR ${rm(ko.filter(o => o.pay === 'QR').reduce((a, o) => a + num(o.food) + num(o.cod), 0))}</div></div><b class="acc">${rm(ko.reduce((a, o) => a + num(o.food), 0))}</b></div>`; }).join('')}</div>` : ''}
  <div class="tiles"><div class="tile"><div class="mut">Jualan hari ini</div><b>${rm(jual)}</b><div class="mut" style="font-size:11px">${ok.length} order · Tunai ${rm(ok.filter(o => o.pay !== 'QR').reduce((a, o) => a + num(o.food) + num(o.cod), 0))} · QR ${rm(ok.filter(o => o.pay === 'QR').reduce((a, o) => a + num(o.food) + num(o.cod), 0))}</div></div><div class="tile"><div class="mut">Staff aktif hari ini</div><b>${on} / ${staffList().filter(x => x.active).length}</b></div></div>
  <div class="hl" style="display:flex;flex-direction:column;gap:7px;padding:12px 14px"><div style="font-size:13px;font-weight:800">Perlu semak (${alerts.length})</div>${alerts.length ? alerts.slice(0, 8).map(([c, t]) => `<div style="font-size:12px;display:flex;gap:8px;align-items:flex-start"><span class="dot" style="width:9px;height:9px;background:${c};margin-top:4px"></span><span>${t}</span></div>`).join('') : '<div style="font-size:12px">Semua baik hari ini.</div>'}</div>
  <div class="row sb" style="align-items:baseline"><span style="font-size:14px;font-weight:700">Prestasi staff hari ini</span><button class="acc" style="background:none;font-weight:700;font-size:12px" data-go="staff">Urus staff</button></div>
  <div style="display:flex;flex-direction:column;gap:11px">${st.map(x => `<div class="up" style="border-radius:20px;padding:12px 14px;display:flex;align-items:center;gap:12px">
    <div style="width:42px;height:42px;border-radius:50%;background:var(--pbg);color:var(--ptx);font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0">${esc((x.p.name || '?')[0].toUpperCase())}</div>
    <div class="f1"><div style="font-size:14px;font-weight:700">${esc(x.p.name)} <span class="mut" style="font-weight:500">${esc(x.p.staff_code)}</span></div>${ALLMODE && x.p.shop_id ? `<div class="mut" style="font-size:11px">${esc(shopName(x.p.shop_id))}</div>` : ''}<div style="font-size:11px" class="${x.last && dk(x.last.created_at) === td ? '' : 'mut'}">${x.last ? (dk(x.last.created_at) === td ? '● Aktif · ' : '○ ') + 'terakhir ' + (dk(x.last.created_at) === td ? hm(x.last.created_at) : dshort(x.last.created_at)) + (x.last.device ? ' · ' + esc(x.last.device) : '') : '○ Tiada aktiviti'}</div><div class="mut" style="font-size:11px">${x.n} order · ${x.b} batal · ${x.w} wastage</div><div style="font-size:11px;font-weight:600">Tunai ${rm(x.tn)} · QR ${rm(x.qr)}</div></div>
    <b class="acc">${rm(x.v)}</b></div>`).join('')}</div>`;
}
let lgStaff = 'all', lgDays = 'today', lgType = 'all';
const LT = { all: 'Semua', batal: 'Batal', edit: 'Edit', wastage: 'Wastage', belian: 'Belian' };
function evStyle(a) { if (/batal|padam/.test(a)) return ['var(--red)', 'x']; if (/edit|wastage|kira|tukar/.test(a)) return ['#C98A00', /wastage/.test(a) ? 'waste' : 'menu']; if (/belian|bahan/.test(a)) return ['#5B7DB8', 'beli']; if (/log/.test(a)) return ['#7a4a46', 'login']; if (/staff/.test(a)) return ['#7a4a46', 'staff']; return ['var(--grn)', 'ok']; }
function renderLog() {
  const cut = lgDays === 'today' ? daysAgo(0) : daysAgo(6);
  const L = S.logs.filter(l => l.created_at >= cut && (lgStaff === 'all' || l.staff_id === lgStaff) && (lgType === 'all' || l.action.includes(lgType))).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 300);
  $('view').innerHTML = header('Aktiviti Staff', '<span class="syncInfo"></span>', `<div class="seg" style="padding:3px"><button data-go="pantau" style="padding:8px 10px">Ringkas</button><button class="on" style="padding:8px 10px">Aktiviti</button></div>`) + `
  <div class="row"><select class="in f1" id="lgStaff" style="font-size:14px;padding:9px 12px"><option value="all">Semua staff</option>${staffList().map(p => `<option value="${esc(p.id)}" ${lgStaff === p.id ? 'selected' : ''}>${esc(p.name)} (${esc(p.staff_code)})</option>`).join('')}</select>
    <select class="in f1" id="lgDays" style="font-size:14px;padding:9px 12px"><option value="today">Hari ini</option><option value="7" ${lgDays === '7' ? 'selected' : ''}>7 hari</option></select></div>
  <div class="chips">${Object.entries(LT).map(([k, l]) => `<button class="${lgType === k ? 'on' : ''}" data-lt="${k}" style="flex:none;font-size:12px;padding:8px 11px">${l}</button>`).join('')}</div>
  <div class="list">${L.length ? L.map(l => { const [c, i] = evStyle(l.action); return `<div class="ev"><span class="evi" style="background:${c}"><svg viewBox="0 0 24 24">${IC[i]}</svg></span><div class="f1"><div style="font-size:13px"><b>${esc(l.staff_name)}</b> ${esc(l.action)}</div><div class="mut" style="font-size:11px">${esc(l.detail || '')}${l.device ? ' · ' + esc(l.device) : ''}</div></div><span class="mut" style="font-size:11px;flex-shrink:0">${lgDays === 'today' ? '' : dshort(l.created_at) + ' '}${hm(l.created_at)}</span></div>`; }).join('') : '<div class="empty">Tiada aktiviti.</div>'}</div>
  ${DEMO ? '' : '<div class="mut" style="text-align:center;font-size:11px">Aktiviti dari peranti lain muncul selepas peranti itu sync.</div>'}`;
}
const pCard = p => `<button class="up" data-sedit="${esc(p.id)}" style="border-radius:20px;padding:12px 14px;display:flex;align-items:center;gap:12px;text-align:left;color:var(--tx);${p.active ? '' : 'opacity:.55'}">
    <div style="width:42px;height:42px;border-radius:50%;background:var(--pbg);color:var(--ptx);font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0">${esc((p.name || '?')[0].toUpperCase())}</div>
    <div class="f1"><div style="font-weight:700">${esc(p.name)} <span class="mut" style="font-weight:500">${esc(p.staff_code)}</span></div><div class="mut" style="font-size:11px">${p.role === 'super' ? 'Super Admin · semua kedai' : p.role === 'admin' ? 'Admin · ' + (liveShops().filter(s => s.owner_id === p.id || s.id === p.shop_id).map(s => esc(s.name)).join(', ') || 'belum ada kedai') : (Object.keys(p.perms || {}).filter(k => p.perms[k]).length + ' akses dibuka')}${p.active ? '' : ' · Tidak aktif'}</div></div><svg class="i" viewBox="0 0 24 24" style="width:17px;color:var(--acc)">${IC.menu}</svg></button>`;
function renderStaff() {
  const admins = staffAll().filter(p => p.role !== 'staff');
  const stf = staffAll().filter(p => p.role === 'staff' && p.shop_id === S.shop);
  const coA = staffAll().filter(p => p.role === 'admin' && p.shop_id === S.shop && p.id !== S.me.id);
  $('view').innerHTML = backHead(isSuper() ? 'Urus Admin &amp; Staff' : 'Urus Staff', 'lagi', 'Tambah akaun dan tetapkan akses') + `
  ${isSuper() ? `<div class="grpT">ADMIN</div><button class="btn2" data-act="newAdmin">+ Admin Baru</button><div style="display:flex;flex-direction:column;gap:11px">${admins.map(pCard).join('')}</div>
  <div class="mut" style="font-size:11px;margin-top:-4px">Admin boleh setup kedai sendiri dan tambah staff kedai dia. Admin cuma nampak kedai dia.</div>` : ''}
  ${S.shop ? `<div class="grpT">STAFF · ${esc(shopName(S.shop))}</div>
  <button class="btn pb" data-act="newStaff">+ Tambah Staff</button>
  <div style="display:flex;flex-direction:column;gap:11px">${stf.map(pCard).join('') || '<div class="empty">Belum ada staff di kedai ini.</div>'}</div>
  ${!isSuper() && coA.length ? `<div class="mut" style="font-size:12px">Admin bersama kedai ini: ${coA.map(p => esc(p.name)).join(', ')}</div>` : ''}
  ${myShops().length > 1 ? '<div class="mut" style="font-size:11px;text-align:center">Tukar kedai di atas (Menu Penuh → Kedai) untuk lihat staff kedai lain.</div>' : ''}` : '<div class="card" style="text-align:center"><div class="mut">Setup kedai dulu sebelum tambah staff.</div><button class="btn pb" data-act="newShop">+ Setup Kedai Baru</button></div>'}
  ${DEMO ? '<div class="mut" style="text-align:center;font-size:11px">Mod demo: akaun disimpan dalam phone ini sahaja.</div>' : ''}`;
}
const PERMS = [
  ['JUALAN', [['jual', 'Jual &amp; Bayar', 'Sentiasa dibuka untuk semua staff', true], ['order', 'Senarai Order', 'Tengok order semua kaunter &amp; tukar status'], ['edit', 'Edit order', 'Ubah item, harga, pelanggan'], ['batal', 'Batal order', 'Wajib tulis sebab']]],
  ['BAHAN', [['beli', 'Beli Bahan', 'Rekod belian, stok bertambah'], ['stok', 'Lihat Stok', 'Baki bahan sahaja, tak boleh ubah'], ['wastage', 'Rekod Wastage', 'Bahan rosak, hangus, jatuh'], ['kira', 'Kira Stok', 'Betulkan baki stok']]],
  ['LAPORAN', [['ring_own', 'Ringkasan jualan sendiri', 'Jualan &amp; order staff ini sahaja'], ['ring_all', 'Ringkasan semua &amp; Profit', 'Jualan semua staff, belian, profit']]],
  ['TETAPAN', [['menu', 'Ubah menu &amp; harga', 'Tambah, edit, padam menu'], ['qr', 'Tukar QR DuitNow', 'Muat naik QR bayaran']]]];
let sf = null;
function nextCode(role) {
  let pre = 'FCS'; if (role === 'admin') pre = 'ADM'; else if (S.me.role === 'admin') pre = 'F' + (String(S.me.staff_code).replace(/\D/g, '') || '9');
  const n = staffAll().filter(p => String(p.staff_code).startsWith(pre)).map(p => parseInt(String(p.staff_code).slice(pre.length), 10) || 0);
  return pre + String(Math.max(1, ...n) + 1).padStart(2, '0');
}
const randPin = () => String(Math.floor(100000 + Math.random() * 900000));
function openStaffForm(id, role = 'staff') {
  const p = id ? staffAll().find(x => x.id === id) : null;
  sf = p ? { id: p.id, name: p.name, code: p.staff_code, role: p.role, perms: { ...(p.perms || {}) }, active: p.active, pin: '', shop: p.shop_id || (p.role === 'staff' ? S.shop : '') }
    : { id: null, name: '', code: nextCode(role), role, perms: { order: true, edit: true, stok: true, wastage: true, ring_own: true }, active: true, pin: randPin(), shop: role === 'admin' ? '' : S.shop };
  go('staffForm');
}
function renderStaffForm() {
  if (!sf) return go('staff'); const ed = !!sf.id; const adm = sf.role !== 'staff'; const self = sf.id === S.me.id;
  const T = adm ? (ed ? 'Edit ' + roleName(sf.role) : 'Admin Baru') : (ed ? 'Edit Staff' : 'Tambah Staff');
  $('view').innerHTML = backHead(T, 'staff', adm ? 'Admin boleh setup kedai sendiri &amp; tambah staff' : 'Pilih apa yang staff ini boleh guna') + `
  <div class="card"><label class="f">Nama ${adm ? 'admin' : 'staff'}<input class="in" id="sfName" value="${esc(sf.name)}" placeholder="${adm ? 'cth: Ustaz Ali (Fateh Jitra)' : 'cth: Aina'}" autocomplete="off"></label>
    ${sf.role === 'admin' && isSuper() ? `<label class="f">Admin untuk kedai<select class="in" id="sfAShop"><option value="">Tiada, dia setup kedai sendiri</option>${liveShops().map(k => `<option value="${esc(k.id)}" ${k.id === sf.shop ? 'selected' : ''}>Admin bersama: ${esc(k.name)}</option>`).join('')}</select></label>` : ''}
    ${!adm && myShops().length > 1 ? `<label class="f">Kedai<select class="in" id="sfShop">${myShops().map(k => `<option value="${esc(k.id)}" ${k.id === sf.shop ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>` : ''}
    <div class="row"><label class="f f1">ID ${adm ? 'admin' : 'staff'}<input class="in" id="sfCode" value="${esc(sf.code)}" ${ed ? 'disabled' : ''} autocapitalize="characters" style="color:var(--acc);font-weight:700;letter-spacing:1px"></label>
    ${ed ? `<div class="f f1">PIN<button class="btn2" data-act="resetPin" style="padding:11px">Reset PIN</button></div>` : `<label class="f f1">PIN (6 digit)<input class="in" id="sfPin" value="${esc(sf.pin)}" inputmode="numeric" maxlength="6" style="letter-spacing:2px"></label>`}</div>
    ${ed && !self ? `<div class="row sb"><span style="font-weight:600">Akaun aktif</span><button class="sw ${sf.active ? 'on' : ''}" data-sfa="1" aria-label="Akaun aktif"><i></i></button></div>` : ''}</div>
  ${adm ? `<div class="empty">${sf.role === 'super' ? 'Super Admin: nampak dan urus semua kedai.' : 'Admin: akses penuh untuk kedai milik dia sahaja. Boleh <b>+ Setup Kedai Baru</b>, tambah staff, tukar menu &amp; QR. Tak nampak kedai lain.'}</div>` : PERMS.map(([g, rows]) => `<div class="grpT">${g}</div><div class="list">${rows.map(([k, n, d, lock]) => `<div class="li"><div><div style="font-weight:600">${n}</div><div class="mut" style="font-size:11px">${d}</div></div><button class="sw ${lock || sf.perms[k] ? 'on' : ''} ${lock ? 'lock' : ''}" ${lock ? 'disabled' : `data-perm="${k}"`} aria-label="${n}" role="switch" aria-checked="${!!(lock || sf.perms[k])}"><i></i></button></div>`).join('')}</div>`).join('')}
  <button class="btn pb" data-act="saveStaff">Simpan ${adm ? roleName(sf.role) : 'Staff'}</button>`;
}
async function staffApi(body) {
  if (DEMO) return { ok: true };
  if (!navigator.onLine) throw new Error('Perlu internet untuk urus staff');
  await ensureToken();
  const r = await fetch(CFG.url + '/functions/v1/staff-admin', { method: 'POST', headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + S.sess.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, domain: CFG.emailDomain }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || 'Gagal (' + r.status + ')'); return j;
}
async function saveStaff() {
  sf.name = $('sfName').value.trim(); if (!sf.name) return toast('Isi nama'); if ($('sfShop')) sf.shop = $('sfShop').value; if ($('sfAShop')) sf.shop = $('sfAShop').value;
  const perms = {}; ALLP.forEach(k => { if (sf.perms[k]) perms[k] = true; });
  try {
    if (sf.id) {
      await staffApi({ action: 'update', id: sf.id, name: sf.name, perms, active: sf.active, ...(sf.role === 'staff' || (sf.role === 'admin' && isSuper()) ? { shop_id: sf.shop || null } : {}) });
      const p = staffAll().find(x => x.id === sf.id); Object.assign(p, { name: sf.name, perms, active: sf.active }, sf.role === 'staff' || (sf.role === 'admin' && isSuper()) ? { shop_id: sf.shop || null } : {});
      if (p.id === S.me.id) { S.me.name = sf.name; save('me'); }
      logAct('kemas kini ' + (sf.role === 'staff' ? 'staff' : 'admin'), `${sf.name} (${sf.code})${sf.active ? '' : ' · nyahaktif'}`);
    } else {
      sf.code = $('sfCode').value.trim().toUpperCase(); sf.pin = $('sfPin').value.trim();
      if (!/^[A-Z0-9]{3,12}$/.test(sf.code)) return toast('ID staff: 3–12 huruf/nombor'); if (!/^\d{6}$/.test(sf.pin)) return toast('PIN mesti 6 digit');
      if (staffAll().some(x => x.staff_code === sf.code)) return toast('ID sudah wujud');
      const isA = sf.role === 'admin';
      const j = await staffApi({ action: 'create', staff_code: sf.code, pin: sf.pin, name: sf.name, role: sf.role, perms: isA ? {} : perms, shop_id: sf.shop || null });
      const p = { id: j.id || 'demo-' + uid(), staff_code: sf.code, name: sf.name, role: sf.role, perms: isA ? {} : perms, active: true, shop_id: sf.shop || null }; if (DEMO) p.pin = sf.pin;
      if (!S.staff.length && S.me) S.staff.push(S.me);
      S.staff.push(p); logAct(isA ? 'tambah admin' : 'tambah staff', `${sf.name} (${sf.code})${isA ? '' : ' · ' + shopName(sf.shop)}`);
      await ask(`${isA ? 'Admin' : 'Staff'} dicipta.\nID: ${sf.code}\nPIN: ${sf.pin}\n${isA ? (sf.shop ? 'Admin bersama kedai: ' + shopName(sf.shop) : 'Admin ni boleh log masuk dan tekan "+ Setup Kedai Baru".') : 'Kedai: ' + shopName(sf.shop)}\nBeritahu dan simpan PIN dengan selamat.`, 'OK');
    }
    if (DEMO) { S.demoUsers = S.staff; save('demoUsers'); } save('staff'); sf = null; go('staff');
  } catch (e) { toast(e.message); }
}
async function resetPin() {
  const pin = await ask(`PIN baru untuk ${sf.name} (6 digit):`, 'Tukar PIN', { input: true, value: randPin(), numeric: true, required: 'Isi PIN' });
  if (!pin) return; if (!/^\d{6}$/.test(pin)) return toast('PIN mesti 6 digit');
  try { await staffApi({ action: 'reset_pin', id: sf.id, pin }); if (DEMO) { const u = S.demoUsers.find(x => x.id === sf.id); if (u) u.pin = pin; save('demoUsers'); } logAct('reset PIN', `${sf.name} (${sf.code})`); toast('PIN ditukar'); } catch (e) { toast(e.message); }
}

/* =====================================================================
   KEDAI (Super Admin: semua · Admin: kedai milik dia)
   ===================================================================== */
function renderKedai() {
  const L = myShops();
  $('view').innerHTML = backHead(isSuper() ? 'Semua Kedai' : 'Kedai Saya', 'lagi', 'Tekan kedai untuk guna kedai itu') + `
  <button class="btn pb" data-act="newShop">+ Setup Kedai Baru</button>
  <div style="display:flex;flex-direction:column;gap:11px">${L.length ? L.map(k => { const ow = staffAll().find(p => p.id === k.owner_id); const n = staffAll().filter(p => p.role === 'staff' && p.shop_id === k.id).length; const on = k.id === S.shop;
    return `<div class="up" style="border-radius:20px;padding:12px 14px;display:flex;align-items:center;gap:12px;${on ? 'outline:2px solid var(--acc)' : ''}">
    <button data-shop="${esc(k.id)}" style="flex:1;display:flex;align-items:center;gap:12px;text-align:left;background:none;color:var(--tx);min-width:0"><div style="width:42px;height:42px;border-radius:14px;background:var(--pbg);color:var(--ptx);display:flex;align-items:center;justify-content:center;flex-shrink:0">${ic('shop')}</div>
    <div class="f1" style="min-width:0"><div style="font-weight:700" class="ell">${esc(k.name)}</div><div class="mut ell" style="font-size:11px">${isSuper() ? 'Admin: ' + esc(ow ? ow.name : '-') + ' · ' : ''}${n} staff${on ? ' · <b class="acc">sedang guna</b>' : ''}</div></div></button>
    ${isSuper() || k.owner_id === S.me.id ? `<button class="x" aria-label="Tukar nama" data-shren="${esc(k.id)}">✎</button>` : ''}</div>`; }).join('') : '<div class="empty">Belum ada kedai. Tekan + Setup Kedai Baru.</div>'}</div>
  <div class="mut" style="font-size:11px;text-align:center">Setiap kedai ada menu, stok, QR, staff dan laporan sendiri.</div>`;
}
let kf = null;
function renderKedaiForm() {
  if (!kf) kf = { name: '', src: S.shop || (liveShops()[0] || {}).id || 'asal' };
  const src = [...liveShops().map(k => [k.id, 'Salin menu ' + k.name]), ['asal', 'Menu asal Fateh (harga asal)']];
  $('view').innerHTML = backHead('Setup Kedai Baru', 'kedai', 'Menu disalin, boleh ubah kemudian') + `
  <div class="card"><label class="f">Nama kedai / cawangan<input class="in" id="kfName" value="${esc(kf.name)}" placeholder="cth: Fateh Crispy Station Jitra" autocomplete="off"></label>
    <label class="f">Menu &amp; bahan stok<select class="in" id="kfSrc">${src.map(([v, l]) => `<option value="${esc(v)}" ${v === kf.src ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <div class="mut" style="font-size:12px">Yang disalin: semua menu, add-on, harga dan senarai bahan stok. Stok bermula 0. Order, laporan, staff dan QR kedai ini berasingan.</div></div>
  <div class="list"><div class="li"><span>Pemilik kedai</span><b>${esc(S.me.name)}</b></div><div class="li"><span>Lepas setup</span><span class="mut" style="text-align:right">Muat naik QR di skrin Bayar,<br>tambah staff di Urus Staff</span></div></div>
  <button class="btn pb" data-act="saveShop">Setup Kedai</button>`;
}
function saveShop() {
  const name = $('kfName').value.trim(); if (!name) return toast('Isi nama kedai');
  if (liveShops().some(k => k.name.toLowerCase() === name.toLowerCase())) return toast('Nama kedai sudah wujud');
  const src = $('kfSrc').value, now = nowISO(), id = 'k' + uid();
  const sh = { id, name, owner_id: S.me.id, sort: S.shops.length + 1, deleted: false, created_at: now, updated_at: now };
  S.shops.push(sh); save('shops'); queue('shops', sh);
  const srcItems = src === 'asal' ? SEED_ITEMS : RAW.items.filter(x => shopOf(x) === src && !x.deleted);
  const srcMenu = src === 'asal' ? SEED_MENU : RAW.menu.filter(x => shopOf(x) === src && !x.deleted);
  S.shop = id; save('shop'); scope();
  const map = {};
  srcItems.forEach((it, i) => { const n = { id: 'i-' + uid() + i, name: it.name, unit: it.unit, low_level: it.low_level, manual: !!it.manual, is_chicken: !!it.is_chicken, sort: it.sort ?? i, deleted: false, shop_id: id, updated_at: now }; map[it.id] = n.id; S.items.push(n); queue('stock_items', n); });
  srcMenu.forEach((m, i) => { const n = { id: 'm-' + uid() + i, type: m.type, name: m.name, descr: m.descr || '', price: m.price, stock_item: m.stock_item ? (map[m.stock_item] || null) : null, stock_qty: m.stock_item && map[m.stock_item] ? m.stock_qty : 0, sort: m.sort ?? i, deleted: false, shop_id: id, updated_at: now }; S.menu.push(n); queue('menu_items', n); });
  save('items', 'menu'); logAct('kedai baru', `${name} · ${srcMenu.length} menu disalin`);
  kf = null; cart = newCart(); toast('Kedai "' + name + '" siap. Sekarang guna kedai ini.'); go('kedai');
}
async function renameShop(id) {
  const k = S.shops.find(x => x.id === id); if (!k) return;
  const v = await ask('Nama baru kedai:', 'Simpan', { input: true, value: k.name, required: 'Isi nama' }); if (!v || v === k.name) return;
  const old = k.name; k.name = v; k.updated_at = nowISO(); save('shops'); queue('shops', k); logAct('tukar nama kedai', `${old} → ${v}`); renderKedai();
}
function useShop(id) {
  if (id === S.shop) return go('jual'); S.shop = id; save('shop'); scope(); cart = newCart();
  logAct('tukar kedai', shopName(id)); toast('Sekarang: ' + shopName(id)); go('jual');
}

/* =====================================================================
   PENGENDALI KLIK & INPUT (satu tempat)
   ===================================================================== */
const ACT = {
  addon: openAddon, aoClose: () => { closeMd('mdAddon'); renderJual(); updateCartBar(); }, saveOrder, clearCart, cancelOrder,
  qrPick: () => $('qrFile').click(), saveBuy, kira: kiraForm, saveKira, newItem: newItemForm, saveItem, saveWaste, chart: openChart,
  copyRep, saveMenu, menuReset: () => { mEdit = null; renderMenu(); }, newStaff: () => openStaffForm(null), newAdmin: () => openStaffForm(null, 'admin'), newShop: () => { kf = null; go('kedaiForm'); }, saveShop, saveStaff, resetPin, logout: () => logout(false),
  syncNow: async () => { await flush(); await pull(true); toast('Sync selesai'); renderDevice(); },
  saveDev: () => { const v = $('devIn').value.trim(); if (!v) return toast('Isi nama peranti'); const was = S.dev; S.dev = v; save('dev'); if (was !== v && S.me) logAct('nama peranti', v); toast('Disimpan'); cur = 'jual'; rerender(); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-go]'); if (!b || b.disabled) return; const d = b.dataset;
  if (d.go) { if (d.go === 'jual' && cur === 'bayar' && cart.editId && b.classList.contains('nv')) cart = newCart(); if (d.go === 'menu') { mEdit = null; } return go(d.go); }
  if (d.act && ACT[d.act]) return ACT[d.act]();
  if (d.close) return closeMd(d.close);
  if (d.k) { if (d.k === 'del') pinBuf = pinBuf.slice(0, -1); else if (pinBuf.length < 6) pinBuf += d.k; drawPin(); if (pinBuf.length === 6) doLogin(); return; }
  if (d.add) return addItem(d.add);
  if (d.ao) { aoTarget = d.ao; return renderAddon(); }
  if (d.aoq) { const [id, n] = d.aoq.split('|'); return aoQty(id, +n); }
  if (d.lq) { const [lid, n] = d.lq.split('|'); syncForm(); const l = cart.lines.find(x => x.lid === lid); l.qty += +n; if (l.qty <= 0) cart.lines = cart.lines.filter(x => x !== l); return renderBayar(); }
  if (d.type) { syncForm(); cart.type = d.type; return renderBayar(); }
  if (d.pay) { syncForm(); cart.pay = d.pay; return renderBayar(); }
  if (d.cyc) return cycle(d.cyc);
  if (d.edit) return editOrder(d.edit);
  if (d.od) { ordDay = d.od; return renderOrders(); }
  if (d.of) { ordF = d.of; return renderOrders(); }
  if (d.pot) { bPot = +d.pot; if ($('bPotX')) $('bPotX').value = ''; document.querySelectorAll('[data-pot]').forEach(x => x.classList.toggle('on', x === b)); return buySum(); }
  if (d.delbuy) return delBuy(d.delbuy);
  if (d.why) { wWhy = d.why; document.querySelectorAll('[data-why]').forEach(x => x.classList.toggle('on', x === b)); return; }
  if (d.per) { period = d.per; return renderRing(); }
  if (d.mt) { mType = d.mt; return renderMenu(); }
  if (d.medit) { mEdit = d.medit; mType = S.menu.find(x => x.id === mEdit).type; scrollTo(0, 0); return renderMenu(); }
  if (d.mdel) return delMenu(d.mdel);
  if (d.lt) { lgType = d.lt; return renderLog(); }
  if (d.sedit) return openStaffForm(d.sedit);
  if (d.shop) return useShop(d.shop);
  if (d.shren) return renameShop(d.shren);
  if (d.rall) { ringAll = d.rall === '1'; return renderRing(); }
  if (d.pall) { pantAll = d.pall === '1'; return renderPantau(); }
  if (d.role) { sf.name = $('sfName').value; sf.role = d.role; return renderStaffForm(); }
  if (d.perm) { sf.perms[d.perm] = !sf.perms[d.perm]; b.classList.toggle('on', sf.perms[d.perm]); b.setAttribute('aria-checked', sf.perms[d.perm]); return; }
  if (d.sfa) { sf.active = !sf.active; b.classList.toggle('on', sf.active); return; }
  if (d.sw) { b.classList.toggle('on'); return; }
});
$('cartGo').onclick = () => { if (!cart.lines.length) return toast('Pilih menu dulu'); go('bayar'); };
document.addEventListener('input', e => {
  const id = e.target.id;
  if (['cName', 'cPhone', 'codIn', 'paidIn'].includes(id)) calcPay();
  if (['bEkor', 'bQty', 'bPrice', 'bPotX'].includes(id)) { if (id === 'bPotX' && e.target.value) document.querySelectorAll('[data-pot]').forEach(x => x.classList.remove('on')); buySum(); }
  if (id === 'wQty') $('wCost').textContent = rm(num(e.target.value) * avgCost(wItem));
});
document.addEventListener('change', e => {
  const id = e.target.id;
  if (id === 'bItem') { bItem = e.target.value; renderBeli(); }
  if (id === 'wItem') { wItem = e.target.value; renderWaste(); }
  if (id === 'qrFile') uploadQR(e.target);
  if (id === 'lgStaff') { lgStaff = e.target.value; renderLog(); }
  if (id === 'lgDays') { lgDays = e.target.value; renderLog(); }
  if (id === 'kfSrc' && kf) kf.src = e.target.value;
  if (id === 'kfName' && kf) kf.name = e.target.value;
});
document.addEventListener('keydown', e => { if (e.target.id === 'lgCode' && e.key === 'Enter') e.target.blur(); });
['mdAddon', 'mdChart', 'mdForm'].forEach(id => $(id).addEventListener('click', e => { if (e.target.id === id) { closeMd(id); if (id === 'mdAddon') { renderJual(); updateCartBar(); } } }));

/* ---------- mula ---------- */
addEventListener('online', () => { setSync(); flush(); pull(); });
addEventListener('offline', setSync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { flush(); pull(); } });
setInterval(() => { flush(); pull(); }, 60000);
if ('serviceWorker' in navigator && location.protocol === 'https:') { const hadSW = !!navigator.serviceWorker.controller, t0 = Date.now(); navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {}); navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW && !window.__swr && Date.now() - t0 < 20000) { window.__swr = 1; location.reload(); } }); } // versi baru: muat semula sekali sejurus app dibuka
rerender();
if (S.me && !DEMO) { flush(); pull(); }
window.__fateh = { S, RAW, go, stats, stockQty, useShop }; // untuk ujian
}
