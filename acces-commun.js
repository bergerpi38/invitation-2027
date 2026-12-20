/* Fonctions partagées par la page d'entrée et le service worker : clé mémorisée (IndexedDB) et déchiffrement. */
var Acces = (function () {
  "use strict";
  var DB = "mp-acces", ST = "cles";

  function base() {
    return new Promise(function (ok, ko) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(ST); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { ko(r.error); };
    });
  }
  function operation(mode, fn) {
    return base().then(function (db) {
      return new Promise(function (ok, ko) {
        var req = fn(db.transaction(ST, mode).objectStore(ST));
        req.onsuccess = function () { ok(req.result); };
        req.onerror = function () { ko(req.error); };
      });
    });
  }
  var lire = function () { return operation("readonly", function (s) { return s.get("cle"); }); };
  var ecrire = function (cle) { return operation("readwrite", function (s) { return s.put(cle, "cle"); }); };
  var effacer = function () { return operation("readwrite", function (s) { return s.delete("cle"); }); };

  function deB64u(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); });
  }
  // Clé non extractible : elle peut être mémorisée dans IndexedDB mais jamais relue en clair.
  function importer(brute) { return crypto.subtle.importKey("raw", brute, "AES-GCM", false, ["decrypt"]); }
  function dechiffrer(cle, buf) {
    var u = new Uint8Array(buf);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, cle, u.slice(12));
  }
  function degz(buf) {
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  // Connexion instable : trois essais avant d'abandonner.
  async function telecharger(url, options) {
    for (var essai = 0; ; essai++) {
      try {
        var r = await fetch(url, options);
        if (r.status < 500 || essai >= 2) return r;
      } catch (e) { if (essai >= 2) throw e; }
      await new Promise(function (ok) { setTimeout(ok, 500 * (essai + 1)); });
    }
  }
  function parametres(racine) {
    return telecharger(new URL("access.json", racine), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("access.json " + r.status);
      return r.json();
    });
  }
  async function manifeste(racine, cle, params) {
    var r = await telecharger(new URL(params.manifeste, racine), { cache: "no-store" });
    if (!r.ok) throw new Error("manifeste " + r.status);
    var brut = await degz(await dechiffrer(cle, await r.arrayBuffer()));
    return JSON.parse(new TextDecoder().decode(brut));
  }
  async function depuisMotDePasse(params, mdp) {
    var k = params.kdf;
    var base = await crypto.subtle.importKey("raw", new TextEncoder().encode(mdp.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    var kek = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: k.hash, salt: deB64u(k.sel), iterations: k.iterations },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    return new Uint8Array(await dechiffrer(kek, deB64u(params.enveloppe)));
  }

  return { lire: lire, ecrire: ecrire, effacer: effacer, deB64u: deB64u, importer: importer, dechiffrer: dechiffrer,
    degz: degz, telecharger: telecharger, parametres: parametres, manifeste: manifeste, depuisMotDePasse: depuisMotDePasse };
})();
