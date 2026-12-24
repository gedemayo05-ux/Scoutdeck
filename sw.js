// Bump the revision when releasing changed assets. Keep caches scoped to this folder.
const prefix='scoutdeck:'+self.registration.scope+':';
const cacheName=prefix+'2026-12-24-2';
const assets=['index.html','style.css','app.js','core.js','robot.svg']
  .map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(
    assets.map(url=>new Request(url,{cache:'reload'}))
  )));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key!==cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if (req.method!=='GET') return;
  const url=new URL(req.url);
  url.search='';
  const key=url.href===self.registration.scope?assets[0]:url.href;
  if (!assets.includes(key)) return;
  event.respondWith(caches.open(cacheName).then(cache=>cache.match(key)).then(hit=>hit || fetch(req)));
});
