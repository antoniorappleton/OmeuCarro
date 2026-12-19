// ===============================
// SERVICE WORKER – L100
// ===============================

// Aumenta a versão sempre que fizeres deploy
const STATIC_CACHE = "l100-static-v44";
const RUNTIME_CACHE = "l100-runtime-v44";
const TILES_CACHE = "l100-tiles-v40";
const OFFLINE_EXTERNAL_ASSETS = new Set([
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.4/jspdf.plugin.autotable.min.js",
]);

// Lista dos ficheiros essenciais para funcionar offline (APP SHELL)
const APP_SHELL = [
  "./",
  "./index.html",
  "./pages/dashboard.html",
  "./pages/abastecer.html",
  "./pages/estatisticas.html",
  "./pages/veiculos.html",
  "./pages/veiculo.html",
  "./pages/mapa.html",
  "./pages/auth.html",
  "./pages/perfil.html",
  "./pages/viagem-ao-vivo.html",
  "./pages/alertas.html",
  "./css/style.css",
  "./css/home.css",
  "./css/responsive.css",
  "./css/cards.css",
  "./css/dashboard.css",
  "./css/mapa.css",
  "./css/trip-live.css",
  "./css/trip-summary.css",
  "./css/trip-report.css",
  "./css/trip-calculator.css",
  "./css/abastecimentos.css",
  "./css/ui.css",
  "./js/core/firebase-config.js",
  "./js/core/auth.js",
  "./js/core/firestore.js",
  "./js/core/theme.js",
  "./js/utils/notifications.js",
  "./js/modules/estatisticas.js",
  "./js/modules/veiculos.js",
  "./js/modules/veiculo.js",
  "./js/modules/mapa.js",
  "./js/modules/tripCalculator.js",
  "./js/modules/tripLive.js",
  "./js/modules/abastecer.js",
  "./js/modules/perfil.js",
  "./js/modules/analytics.js",
  "./js/modules/tripReport.js",
  "./js/utils/utils.js",
  "./js/utils/tripMetrics.js",
  "./js/utils/tripReportData.js",
  "./js/utils/service-worker-register.js",
  "./js/domain/prazos.js",
  "./js/domain/debitos.js",
  "./js/data/frota.js",
  "./js/ui/ui.js",
  "./js/ui/nav.js",
  "./js/pages/inicio.js",
  "./js/pages/alertas.js",
  "./js/pages/veiculo-separadores.js",
  "./js/pages/veiculo-debitos.js",
  "./assets/img/logo-icon192.png",
  "./assets/img/logo-icon512.png",
  ...OFFLINE_EXTERNAL_ASSETS,
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
];

// ===============================
// MESSAGE HANDLER - Force Update
// ===============================
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    console.log("[SW] Skip Waiting...");
    self.skipWaiting();
  }
});

// ===============================
// INSTALL – Pré-cache do App Shell
// ===============================
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      const results = await Promise.allSettled(
        APP_SHELL.map((url) => cache.add(url)),
      );
      const failed = results
        .map((r, i) => (r.status === "rejected" ? APP_SHELL[i] : null))
        .filter(Boolean);
      if (failed.length) console.warn("[SW] Falharam no cache:", failed);
    })(),
  );
  // Don't auto-skip waiting here - let the client decide or waiting phase happen
  // self.skipWaiting();
});

// ===============================
// ACTIVATE – Limpa caches antigas
// ===============================
self.addEventListener("activate", (event) => {
  console.log("[SW] Activate v44");

  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names.map((key) => {
          if (
            key !== STATIC_CACHE &&
            key !== RUNTIME_CACHE &&
            key !== TILES_CACHE
          ) {
            console.log("[SW] A eliminar cache antiga:", key);
            return caches.delete(key);
          }
        }),
      ),
    ),
  );

  self.clients.claim();
});

// ================================================================
// FETCH HANDLER – Estrategias por tipo de conteúdo
// ================================================================
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // -------------------------------------
  // TILES DO MAPA (OpenStreetMap) - CACHE FIRST
  // Permite ver areas do mapa ja visitadas mesmo offline.
  // -------------------------------------
  if (url.hostname.endsWith("tile.openstreetmap.org")) {
    event.respondWith(
      caches.open(TILES_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        try {
          const response = await fetch(request);
          if (response.ok) cache.put(request, response.clone());
          return response;
        } catch {
          return cached;
        }
      }),
    );
    return;
  }

  if (OFFLINE_EXTERNAL_ASSETS.has(request.url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => null);
        return (
          cached ||
          (await network) ||
          new Response("Offline: PDF library is not cached.", { status: 503 })
        );
      }),
    );
    return;
  }

  // Apenas tratar pedidos deste domínio
  if (url.origin !== location.origin) return;

  // -------------------------------------
  // HTML → NETWORK FIRST (para garantir que recebes atualizações)
  // -------------------------------------
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Guardar a versão mais recente no runtime cache
          return caches.open(RUNTIME_CACHE).then((cache) => {
            cache.put(request, response.clone());
            return response;
          });
        })
        .catch(async () => {
          // Offline → tenta cache
          const cached = await caches.match(request);
          if (cached) return cached;

          // Página offline (Splash Screen)
          return caches.match("./index.html");
        }),
    );
    return;
  }

  // -------------------------------------
  // CSS / JS → STALE WHILE REVALIDATE
  // -------------------------------------
  if (request.destination === "style" || request.destination === "script") {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            cache.put(request, response.clone());
            return response;
          })
          .catch(() => null);

        return cached || network;
      }),
    );
    return;
  }

  // -------------------------------------
  // IMAGENS → CACHE FIRST
  // -------------------------------------
  if (request.destination === "image") {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        try {
          const response = await fetch(request);
          cache.put(request, response.clone());
          return response;
        } catch {
          return caches.match("./assets/img/logo-icon192.png");
        }
      }),
    );
    return;
  }

  event.respondWith(fetch(request).catch(() => caches.match(request)));
});

// -------------------------------------
// FIREBASE MESSAGING (FCM) INTEGRATION
// -------------------------------------
importScripts(
  "https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js",
);
importScripts(
  "https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js",
);

firebase.initializeApp({
  apiKey: "AIzaSyAiKOykeoazkqCXMhy-mpX2Ho8liuUas-E",
  authDomain: "omeucarro-d3889.firebaseapp.com",
  projectId: "omeucarro-d3889",
  storageBucket: "omeucarro-d3889.appspot.com",
  messagingSenderId: "387296122464",
  appId: "1:387296122464:web:1c3c3c390dc26050f99505",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log("[SW-Messaging] Background message received:", payload);

  // Tentar obter dados do payload.data (Robustez)
  const dataOptions = payload.data || {};
  const notificationTitle =
    payload.notification?.title || dataOptions.title || "L100";
  const notificationBody = payload.notification?.body || dataOptions.body || "";

  // Extrair opções do payload ou usar padrões
  const notificationOptions = {
    body: notificationBody,
    icon:
      payload.notification?.icon ||
      dataOptions.icon ||
      "/assets/img/logo-icon192.png",
    badge:
      payload.notification?.badge ||
      dataOptions.badge ||
      "/assets/img/logo-icon192.png",
    tag: payload.notification?.tag || dataOptions.tag || "l100-alert",
    vibrate: [200, 100, 200],
    requireInteraction: true,
    data: dataOptions, // Passar todos os dados para o click handler
  };

  // Se o payload já traz "notification", o browser mostra automaticamente.
  // Só mostramos manualmente se não vier "notification" (Robustez para data-only)
  if (!payload.notification) {
    self.registration.showNotification(notificationTitle, notificationOptions);
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || "/pages/dashboard.html";
  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(urlToOpen) && "focus" in client)
            return client.focus();
        }
        if (clients.openWindow) return clients.openWindow(urlToOpen);
      }),
  );
});
