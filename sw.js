/* 网页版的离线缓存（12-07）：首尔地铁里断网刷新也能打开首页、上次排好的行程和今天屏。
   由 tools/导出网页.sh 拷到 site/sw.js，并把下面两个 __版本__ 换成 index.html 和 map/ 的指纹：页面或地图一变，旧缓存自动换掉。
   页面：网络优先，3 秒没回应先给缓存（地铁里信号弱，不让人干等）。
   map/（瓦片、字体、图标、街区照片）和 MapLibre 脚本：缓存优先，看过的范围断网也能看。
   deck/（街区数据）：先给缓存、后台再拉新的存起来，断网秒开，联网后下次打开就是新数据（页面本身另有 localStorage 兜底）。 */
const PAGE = 'sd-page-4963405ba9', MAP = 'sd-map-74b3c7180b', DECK = 'sd-deck', KEEP = [PAGE, MAP, DECK];
const SCOPE = self.registration.scope;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(PAGE).then(c => c.addAll([SCOPE, 'manifest.json', 'icon-192.png'])));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function page(req) {   // 分享链接带 ?s=...，缓存都存在同一个首页地址下
  const c = await caches.open(PAGE);
  const net = fetch(req).then(r => { if (r.ok) c.put(SCOPE, r.clone()); return r });
  net.catch(() => {});
  try { return await Promise.race([net, new Promise((_, no) => setTimeout(no, 3000))]) }
  catch (_) { return (await c.match(SCOPE)) || net }
}
async function cacheFirst(req, name) {
  const c = await caches.open(name), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') c.put(req, r.clone());
  return r;
}
async function staleThenFresh(req) {
  const c = await caches.open(DECK), hit = await c.match(req);
  const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r });
  if (hit) { net.catch(() => {}); return hit }
  return net;
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate' && req.url.startsWith(SCOPE)) return e.respondWith(page(req));
  if (u.href.startsWith(SCOPE + 'map/') || u.href.startsWith('https://unpkg.com/maplibre-gl@')) return e.respondWith(cacheFirst(req, MAP));
  if (u.href.startsWith(SCOPE + 'deck/')) return e.respondWith(staleThenFresh(req));
  if (u.href.startsWith(SCOPE) && /\/(manifest\.json|icon-\d+\.png)$/.test(u.pathname)) return e.respondWith(cacheFirst(req, PAGE));
});
