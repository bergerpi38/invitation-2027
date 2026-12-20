/* Service worker : sert le site protégé (dossier virtuel app/) en déchiffrant chaque fichier à la volée. */
importScripts("acces-commun.js");

var RACINE = self.registration.scope;
var APP = RACINE + "app/";
var memo = null; // { nom, man } : manifeste déchiffré en mémoire

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  if (e.request.method === "GET" && e.request.url.indexOf(APP) === 0) e.respondWith(servir(e.request));
});

async function chargerManifeste(cle, rafraichir) {
  if (memo && !rafraichir) return memo.man;
  var params = await Acces.parametres(RACINE);
  if (memo && memo.nom === params.manifeste) return memo.man;
  var man = await Acces.manifeste(RACINE, cle, params);
  memo = { nom: params.manifeste, man: man };
  return man;
}

async function servir(req) {
  var navigation = req.mode === "navigate";
  // La cause est transmise à la page d'entrée, qui l'affiche au lieu de relancer le site en boucle.
  var versEntree = function (cause) { return navigation ? Response.redirect(RACINE + "?retour=" + cause, 302) : new Response("", { status: 403 }); };

  var cle = null;
  try { cle = await Acces.lire(); } catch (e) { /* IndexedDB indisponible */ }
  if (!cle) return versEntree("cle");

  var man;
  try {
    man = await chargerManifeste(cle, navigation);
  } catch (e) {
    // Clé révoquée (le site a été rechiffré avec une nouvelle clé) : on l'oublie et on renvoie vers l'entrée.
    if (e && e.name === "OperationError") {
      memo = null;
      await Acces.effacer().catch(function () {});
      return versEntree("revoque");
    }
    return versEntree("reseau");
  }

  var rel = decodeURIComponent(new URL(req.url).pathname.slice(new URL(APP).pathname.length));
  if (rel === "" || rel.slice(-1) === "/") rel += "index.html";
  var f = man.fichiers[rel];
  if (!f) return new Response("Introuvable", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  var r = await Acces.telecharger(RACINE + f.f);
  if (!r.ok) return new Response("", { status: r.status });
  var donnees = await Acces.dechiffrer(cle, await r.arrayBuffer());
  if (f.z) donnees = await Acces.degz(donnees);
  return new Response(donnees, { headers: { "Content-Type": f.t, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
}
