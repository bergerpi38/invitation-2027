/* Page d'entrée : le mot de passe est obligatoire. Une fois saisi, l'accès est mémorisé sur l'appareil. */
(async function () {
  "use strict";
  var racine = new URL("./", location.href);
  var $ = function (id) { return document.getElementById(id); };
  var formulaire = $("formulaire"), aide = $("aide"), attente = $("attente"), erreur = $("erreur");

  function afficher(mode, message) {
    formulaire.hidden = mode !== "formulaire";
    aide.hidden = mode !== "formulaire";
    attente.hidden = mode !== "attente";
    erreur.textContent = message || "";
    if (mode === "formulaire") $("mdp").focus();
  }

  // Bouton œil : afficher / masquer le mot de passe.
  $("oeil").addEventListener("click", function () {
    var champ = $("mdp"), visible = champ.type === "password";
    champ.type = visible ? "text" : "password";
    this.setAttribute("aria-pressed", String(visible));
    this.setAttribute("aria-label", visible ? "Masquer le mot de passe" : "Afficher le mot de passe");
    champ.focus();
  });

  // Développement (npm run dev) : même page, mot de passe vérifié par le serveur de dev (tools/entree-dev.mjs).
  if (window.ENTREE_DEV) {
    afficher("formulaire");
    formulaire.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var r = await fetch("/__entree", { method: "POST", body: $("mdp").value });
      if (!r.ok) { afficher("formulaire", "Mot de passe incorrect."); return; }
      afficher("attente");
      sessionStorage.setItem("mp-intro", "1");
      location.replace("/");
    });
    return;
  }

  if (!("serviceWorker" in navigator) || !window.isSecureContext || !window.indexedDB || !window.DecompressionStream) {
    afficher("message", "Votre navigateur ne permet pas d’ouvrir ce site (fenêtre de navigation privée ?). " +
      "Ouvrez le lien dans Safari, Chrome ou Firefox, dans une fenêtre normale.");
    return;
  }

  // Le service worker a renvoyé ici (?retour=cause), ou le site vient déjà d'être lancé tout seul :
  // ne pas le relancer automatiquement, sinon la page clignote en boucle.
  var retour = new URLSearchParams(location.search).get("retour");
  var dernier = 0;
  try { dernier = Number(sessionStorage.getItem("mp-ouverture")) || 0; } catch (e) { /* stockage indisponible */ }
  var boucle = retour === "cle" || retour === "reseau" || Date.now() - dernier < 15000;
  var PANNE = "Le site n’a pas pu s’ouvrir. Vérifiez votre connexion puis réessayez, ou ouvrez le lien dans un autre navigateur " +
    "(Safari ou Chrome, hors navigation privée).";

  var params;
  try { params = await Acces.parametres(racine); }
  catch (e) { afficher("message", "Le site est momentanément indisponible. Réessayez dans un instant."); return; }

  async function ouvrir(cle) {
    await Acces.manifeste(racine, cle, params);          // échoue si la clé n'est pas la bonne
    await Acces.ecrire(cle);                              // mémorisée sur cet appareil
    await navigator.serviceWorker.register("sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
    sessionStorage.setItem("mp-intro", "1");
    sessionStorage.setItem("mp-ouverture", String(Date.now()));
    location.replace(new URL("app/", racine).href);
  }

  // Les anciens liens « #cle=… » ne donnent plus accès : on retire le fragment de la barre d'adresse.
  if (location.hash || retour) history.replaceState(null, "", location.pathname);

  // 1. Accès déjà ouvert avec le mot de passe sur cet appareil.
  afficher("attente");
  var message = boucle ? PANNE + (retour ? " [" + retour + "]" : "") : "";
  if (!boucle) {
    try {
      var memo = await Acces.lire();
      if (memo) { await ouvrir(memo); return; }
    } catch (e) {
      // Clé périmée : on l'oublie. Simple panne : on la garde.
      if (e && e.name === "OperationError") await Acces.effacer().catch(function () {});
      else message = PANNE;
    }
  }
  afficher("formulaire", message);

  // 2. Mot de passe.
  formulaire.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var bouton = formulaire.querySelector("button[type=submit]");
    bouton.disabled = true;
    erreur.textContent = "";
    var brute = null;
    try {
      brute = await Acces.depuisMotDePasse(params, $("mdp").value.trim());
      afficher("attente");
      await ouvrir(await Acces.importer(brute));
    } catch (e) {
      afficher("formulaire", !brute && e && e.name === "OperationError" ? "Mot de passe incorrect."
        : PANNE + " [" + ((e && e.name) || "erreur") + "]");
    } finally {
      bouton.disabled = false;
    }
  });
})();
