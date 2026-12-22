/*
 * Service worker de Velora.
 *
 * Privacidad primero: esta app muestra datos financieros privados, así que
 * NUNCA se guardan en caché páginas HTML, respuestas RSC, llamadas a /api,
 * peticiones que no sean GET ni nada de otros orígenes. Solo se cachean
 * recursos estáticos inmutables y versionados (JS/CSS de Next, motor OCR,
 * iconos y fuentes). Sin conexión, las navegaciones muestran /offline.html.
 *
 * Sin dependencias, sin importScripts, sin eval.
 */

/* @classify:start — funciones puras, probadas en src/components/pwa/sw.test.ts */

var CACHE_PREFIX = "controldiario-";
/**
 * Súbela al cambiar algo que no lleva versión en la URL y se sirve desde caché
 * para siempre: los ficheros de /tesseract/ (al actualizar tesseract.js), /icons/ o /brand/.
 * Al activarse, el SW nuevo borra las cachés de la versión anterior.
 */
var CACHE_VERSION = "v2";

/** Cachés y su tamaño máximo (entradas). Las más antiguas se descartan primero. */
var CACHE_LIMITS = {
  static: 300,
  ocr: 24,
};

// La página se descarga al instalar el SW: si la cambias, cambia también este fichero para que
// los dispositivos la renueven. Última revisión: 2026-12-15 (español e inglés).
var OFFLINE_URL = "/offline.html";

/**
 * Decide qué hacer con una petición.
 *   "bypass"   → el SW no interviene (red normal, sin caché).
 *   "navigate" → navegación: solo red; sin conexión, página offline.
 *   "static"   → recurso estático inmutable: caché primero (caché "static").
 *   "ocr"      → motor y datos del OCR: caché primero (caché "ocr").
 *
 * @param {{ url: string, method: string, mode?: string, origin: string, headers?: Record<string, string | null | undefined> }} req
 * @returns {"bypass" | "navigate" | "static" | "ocr"}
 */
function classifyRequest(req) {
  var url;
  try {
    url = new URL(req.url);
  } catch {
    return "bypass";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "bypass";
  if (url.origin !== req.origin) return "bypass";
  if (String(req.method).toUpperCase() !== "GET") return "bypass";

  var path = url.pathname;
  if (path === "/api" || path.indexOf("/api/") === 0) return "bypass";

  var headers = req.headers || {};
  var rsc = headers.rsc || headers.RSC;
  if (rsc === "1" || url.searchParams.has("_rsc")) return "bypass";
  if (headers.range) return "bypass";

  if (req.mode === "navigate") return "navigate";

  if (path.indexOf("/_next/static/") === 0) return "static";
  if (path.indexOf("/tesseract/") === 0) return "ocr";
  if (path.indexOf("/icons/") === 0 || path.indexOf("/brand/") === 0) return "static";
  if (path.indexOf("/fonts/") === 0 && /\.(woff2?|ttf|otf)$/i.test(path)) return "static";

  return "bypass";
}

/**
 * ¿Se puede guardar esta respuesta? Solo respuestas 200 del mismo origen que
 * no sean privadas, no lleven cookies y no se marquen como no almacenables.
 *
 * @param {{ status: number, type?: string, headers: { get(name: string): string | null } }} res
 * @returns {boolean}
 */
function isCacheableResponse(res) {
  if (!res || res.status !== 200) return false;
  if (res.type && res.type !== "basic" && res.type !== "default") return false;
  if (res.headers.get("set-cookie")) return false;
  var cc = (res.headers.get("cache-control") || "").toLowerCase();
  if (/(^|[\s,])(no-store|private)([\s,=]|$)/.test(cc)) return false;
  var vary = (res.headers.get("vary") || "").toLowerCase();
  if (vary.indexOf("cookie") !== -1 || vary.indexOf("authorization") !== -1) return false;
  var type = (res.headers.get("content-type") || "").toLowerCase();
  if (type.indexOf("text/html") === 0 || type.indexOf("text/x-component") === 0) return false;
  return true;
}

/** Nombre versionado de una caché. */
function cacheName(kind) {
  return CACHE_PREFIX + kind + "-" + CACHE_VERSION;
}

/** Cachés que hay que borrar al activar una versión nueva. */
function staleCaches(names) {
  var keep = [cacheName("static"), cacheName("ocr"), cacheName("shell")];
  return names.filter(function (n) {
    return n.indexOf(CACHE_PREFIX) === 0 && keep.indexOf(n) === -1;
  });
}

/** Ficha de la app en Google Play: el único destino de un aviso fuera de esta web. */
var PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.beneficiodiario.controldiario";

/** Dirección que abre un aviso. Lo que no sea de la zona privada (o de Google Play) lleva al inicio. */
function notificationTarget(url, origin) {
  if (url === PLAY_STORE_URL) return url;
  try {
    var target = new URL(String(url), origin);
    if (target.origin === origin && /^\/app(\/|$)/.test(target.pathname)) return target.href;
  } catch {
    // Dirección mal formada: al inicio.
  }
  return origin + "/app";
}

/** Convierte lo recibido en el aviso que se enseña. Siempre hay algo que enseñar: el navegador lo exige. */
function notificationFrom(payload, origin) {
  var data = payload && typeof payload === "object" ? payload : {};
  var options = {
    body: typeof data.body === "string" ? data.body : "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    data: { url: notificationTarget(data.url, origin) },
  };
  if (typeof data.tag === "string" && data.tag) {
    options.tag = data.tag;
    // Sustituye al anterior, pero vuelve a avisar.
    options.renotify = true;
  }
  return { title: typeof data.title === "string" && data.title ? data.title : "Velora", options: options };
}

/* @classify:end */

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(cacheName("shell")).then(function (cache) {
      return cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
    }),
  );
  // No se llama a skipWaiting aquí: la página decide cuándo actualizar (mensaje SKIP_WAITING).
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    (async function () {
      var names = await caches.keys();
      await Promise.all(
        staleCaches(names).map(function (n) {
          return caches.delete(n);
        }),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", function (event) {
  if (event.origin && event.origin !== self.location.origin) return;
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("push", function (event) {
  var payload = null;
  try {
    payload = event.data ? event.data.json() : null;
  } catch {
    // Sin contenido legible: se enseña el aviso genérico.
  }
  var notification = notificationFrom(payload, self.location.origin);
  event.waitUntil(self.registration.showNotification(notification.title, notification.options));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url = notificationTarget(event.notification.data && event.notification.data.url, self.location.origin);
  event.waitUntil(
    (async function () {
      var windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Solo se aprovecha una ventana que ya esté ahí: llevar otra a esa pantalla podría perder algo a medio escribir.
      for (var i = 0; i < windows.length; i++) {
        if (windows[i].url === url) return windows[i].focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});

function headersOf(request) {
  return {
    rsc: request.headers.get("rsc"),
    range: request.headers.get("range"),
  };
}

async function trim(cache, max) {
  var keys = await cache.keys();
  for (var i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function cacheFirst(event, kind) {
  var cache = await caches.open(cacheName(kind));
  var hit = await cache.match(event.request);
  if (hit) return hit;
  var res = await fetch(event.request);
  if (isCacheableResponse(res)) {
    var copy = res.clone();
    event.waitUntil(
      cache.put(event.request, copy).then(function () {
        return trim(cache, CACHE_LIMITS[kind]);
      }),
    );
  }
  return res;
}

// Sin "navigation preload" a propósito: duplicaría peticiones de navegación que el SW no
// atiende (p. ej. /api/auth/callback/*, cuyo código OAuth solo puede usarse una vez).
async function networkOnlyNavigation(event) {
  try {
    return await fetch(event.request);
  } catch {
    var offline = await caches.match(OFFLINE_URL, { cacheName: cacheName("shell") });
    return offline || Response.error();
  }
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  var kind = classifyRequest({
    url: request.url,
    method: request.method,
    mode: request.mode,
    origin: self.location.origin,
    headers: headersOf(request),
  });
  if (kind === "bypass") return;
  if (kind === "navigate") {
    event.respondWith(networkOnlyNavigation(event));
    return;
  }
  event.respondWith(cacheFirst(event, kind));
});
