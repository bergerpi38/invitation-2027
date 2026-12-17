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

  var params;
  try { params = await Acces.parametres(racine); }
  catch (e) { afficher("message", "Le site est momentanément indisponible. Réessayez dans un instant."); return; }

  async function ouvrir(cle) {
    await Acces.manifeste(racine, cle, params);          // échoue si la clé n'est pas la bonne
    await Acces.ecrire(cle);                              // mémorisée sur cet appareil
    await navigator.serviceWorker.register("sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
    sessionStorage.setItem("mp-intro", "1");
    location.replace(new URL("app/", racine).href);
  }

  // Les anciens liens « #cle=… » ne donnent plus accès : on retire le fragment de la barre d'adresse.
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);

  // 1. Accès déjà ouvert avec le mot de passe sur cet appareil.
  afficher("attente");
  try {
    var memo = await Acces.lire();
    if (memo) { await ouvrir(memo); return; }
  } catch (e) { await Acces.effacer().catch(function () {}); }
  afficher("formulaire");

  // 2. Mot de passe.
  formulaire.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var bouton = formulaire.querySelector("button[type=submit]");
    bouton.disabled = true;
    erreur.textContent = "";
    try {
      var brute = await Acces.depuisMotDePasse(params, $("mdp").value.trim());
      afficher("attente");
      await ouvrir(await Acces.importer(brute));
    } catch (e) {
      afficher("formulaire", "Mot de passe incorrect.");
    } finally {
      bouton.disabled = false;
    }
  });
})();
