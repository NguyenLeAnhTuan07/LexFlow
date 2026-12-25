/**
 * sw.js — cho phép mở LexFlow khi mất mạng (chỉ hoạt động qua http/https).
 * Có mạng: luôn lấy bản mới nhất. Mất mạng: dùng bản đã lưu.
 * Thêm file mới vào web thì thêm vào ASSETS và tăng CACHE.
 */
const CACHE = "lexflow-v1";
const ASSETS = [
  "index.html",
  "manifest.webmanifest",
  "css/styles.css",
  "data/initial_state.js",
  "js/fsrs.js",
  "js/storage.js",
  "js/parsers.js",
  "js/srs.js",
  "js/dictionary.js",
  "js/irregular_verbs.js",
  "js/grammar_data.js",
  "js/pet_sprites.js",
  "js/pet.js",
  "js/app.js",
  "libs/jszip.min.js",
  "libs/fzstd.min.js",
  "libs/sql-asm.js",
  "libs/xlsx.full.min.js",
  "assets/icon.png",
  "assets/icon-192.png",
  "assets/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("lexflow-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // Lưu theo đường dẫn không kèm ?v=... để không tích lũy bản cũ
  const key = req.mode === "navigate" ? new URL("index.html", self.registration.scope).href : url.origin + url.pathname;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
        }
        return res;
      })
      .catch(async () => (await caches.match(key)) || Response.error())
  );
});
