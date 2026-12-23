// Offline cache. ponytail: SHELL is maintained by hand; tests/pwa.test.js fails when it drifts. Bump CACHE on every release.
const CACHE = 'si-v7';
const SHELL = [
  './',
  'index.html',
  'style.css',
  'manifest.json',
  'icons/icon.svg',
  'src/config.js',
  'src/main.js',
  'src/storage.js',
  'src/logic/ai.js',
  'src/logic/play.js',
  'src/logic/follow.js',
  'src/logic/campaign.js',
  'src/logic/game.js',
  'src/logic/goals.js',
  'src/logic/waves.js',
  'src/logic/hex.js',
  'src/logic/level.js',
  'src/logic/map.js',
  'src/logic/merge.js',
  'src/logic/movement.js',
  'src/logic/tackle.js',
  'src/logic/rng.js',
  'src/logic/transport.js',
  'src/logic/vision.js',
  'src/render/anim.js',
  'src/render/camera.js',
  'src/render/renderer.js',
  'src/render/sprites.js',
  'src/render/terrain.js',
  'src/ui/editor-view.js',
  'src/ui/game-view.js',
  'src/ui/input.js',
  'src/ui/next-queue.js',
  'units/canoe1.svg',
  'units/canoe2.svg',
  'units/canoe4.svg',
  'units/canoe8.svg',
  'units/climber.svg',
  'units/golfer.svg',
  'units/hockey.svg',
  'units/jogger.svg',
  'units/lifeguard.svg',
  'units/physio.svg',
  'units/karate.svg',
  'units/rugby.svg',
  'units/shotput.svg',
  'units/soccer.svg',
  'units/swimmer.svg',
  'units/tabletennis.svg',
  'units/tennis.svg',
  'units/torchbearer.svg',
  'facilities/boathouse.svg',
  'facilities/dojo.svg',
  'facilities/golf.svg',
  'facilities/hockey.svg',
  'facilities/house.svg',
  'facilities/outdoor.svg',
  'facilities/park.svg',
  'facilities/physio.svg',
  'facilities/pool.svg',
  'facilities/rugby.svg',
  'facilities/soccer.svg',
  'facilities/stadium.svg',
  'facilities/tabletennis.svg',
  'facilities/tennis.svg',
  'facilities/tower.svg',
  'maps/index.json',
  'levels/index.json',
];

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  // bundled maps listed in maps/index.json
  const index = await (await cache.match('maps/index.json')).json();
  await cache.addAll(index.map(m => 'maps/' + m.file));
  const levels = await (await cache.match('levels/index.json')).json();
  await cache.addAll(levels.map(l => 'levels/' + l.file));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
