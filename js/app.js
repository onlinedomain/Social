/*
 * app.js — Point d'entrée : relie le stockage, le graphe et l'interface.
 */

(function () {
  const photos = new PhotoStore();
  photos.init().then(start);

  /*
   * start — Lance l'application une fois les photos chargées.
   * Entrée : aucune. Sortie : aucune.
   */
  function start() {
  const store = new Store(photos);
  let ui = null;
  let deferred_install = null;

  const graph = new GraphView(document.getElementById("id-div-graph"), store, {
    onSelect: function (id) { ui.showPerson(id); },
    onSelectLink: function (id) { ui.openLinkEditor(id); },
    onBackgroundTap: function () { ui.hidePanel(); },
    onDoubleTapNode: function (id) { ui.openAddPerson({ linked_to: id }); },
    onLinkModeChange: function () { if (ui) ui.renderLinkMode(); }
  });
  ui = new Ui(store, graph);

  /*
   * renderLegend — Légende des cercles et des types de liens.
   * Entrée : aucune. Sortie : aucune.
   */
  function renderLegend() {
    const legend = document.getElementById("id-div-legend");
    legend.innerHTML = "<details><summary>Légende</summary>" +
      CIRCLES.map(function (c) { return "<div><i style='background:" + c.color + "'></i>" + escapeHtml(c.name) + "</div>"; }).join("") +
      "<hr>" + FEELINGS.map(function (f) {
        return "<div><s style='border-top:3px " + (f.value === 3 ? "dashed" : "solid") + " " + f.color + "'></s>" + escapeHtml(f.name) + "</div>";
      }).join("") + "<hr>" + ["green", "yellow", "red"].map(function (k) {
        return "<div><i class='ring-status' style='border-color:" + CONTACT_STATUS[k].color + "'></i>" + CONTACT_STATUS[k].name + "</div>";
      }).join("") + "</details>";
  }

  /*
   * updateEmptyState — Affiche l'écran d'accueil quand la carte est vide.
   * Entrée : aucune. Sortie : aucune.
   */
  function updateEmptyState() {
    document.getElementById("id-div-empty").hidden = store.data.people.length > 0;
  }

  /*
   * downloadBlob — Télécharge un fichier.
   * Entrée : blob (Blob), filename (string). Sortie : aucune.
   */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /*
   * applyLinksVisibility — Applique l'option « afficher les liaisons » (mémorisée).
   * Entrée : is_visible (boolean). Sortie : aucune.
   */
  function applyLinksVisibility(is_visible) {
    graph.setLinksVisible(is_visible);
    localStorage.setItem("social.show_links", is_visible ? "1" : "0");
    document.getElementById("id-button-toggle-links").textContent = is_visible ? "Masquer les liaisons" : "Afficher les liaisons";
  }

  /*
   * exportBackup — Sauvegarde complète (personnes, liaisons, groupes, paramètres ET photos) dans un fichier JSON.
   * Sur téléphone, passe par le menu de partage (« Enregistrer dans Fichiers »…), sinon téléchargement classique.
   * Entrée : stamp (date AAAA-MM-JJ pour le nom du fichier). Sortie : aucune.
   */
  function exportBackup(stamp) {
    const data = store.exportData();
    const photo_count = data.people.filter(function (p) { return p.photo; }).length + (data.me.photo ? 1 : 0);
    const filename = "social-" + stamp + ".json";
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const summary = data.people.length + " personnes et " + photo_count + " photo" + (photo_count > 1 ? "s" : "");
    const done = function (message) {
      localStorage.setItem("social.last_backup", stamp);
      ui.toast(message + " : " + summary);
    };
    const is_touch = window.matchMedia("(pointer: coarse)").matches;
    let file = null;
    try { file = new File([blob], filename, { type: "application/json" }); } catch (err) { file = null; }
    if (is_touch && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: "Sauvegarde Social" }).then(function () { done("Sauvegarde enregistrée"); })
        .catch(function (err) {
          if (err && err.name === "AbortError") return; // partage annulé par l'utilisateur
          downloadBlob(blob, filename);
          done("Sauvegarde téléchargée");
        });
      return;
    }
    downloadBlob(blob, filename);
    done("Sauvegarde téléchargée");
  }

  /*
   * runMenuAction — Exécute une action du menu « ☰ ».
   * Entrée : action (string). Sortie : aucune.
   */
  function runMenuAction(action) {
    document.getElementById("id-menu-more").hidden = true;
    const stamp = todayIso();
    if (action === "stats") ui.openStats();
    else if (action === "links") {
      applyLinksVisibility(!graph.is_links_visible);
      ui.toast(graph.is_links_visible ? "Liaisons affichées" : "Liaisons masquées");
    }
    else if (action === "fit") graph.fit();
    else if (action === "png") downloadBlob(graph.exportPng(), "social-" + stamp + ".png");
    else if (action === "export") exportBackup(stamp); else if (action === "import") document.getElementById("id-input-import").click();
    else if (action === "settings") ui.openSettings();
    else if (action === "lock") app_lock.openSettings(ui);
    else if (action === "demo") {
      store.replace(createDemoData(), "demo");
      graph.layout(false);
      ui.toast("Exemple chargé", { label: "Annuler", run: function () { store.undo(); } });
    } else if (action === "help") ui.openHelp();
    else if (action === "reset") {
      if (!confirm("Effacer toute ta carte sociale de cet appareil ?")) return;
      store.replace(createEmptyData(store.data.me.name), "reset");
      ui.hidePanel();
      ui.toast("Carte effacée", { label: "Annuler", run: function () { store.undo(); } });
    } else if (action === "install" && deferred_install) {
      deferred_install.prompt();
      deferred_install = null;
      document.getElementById("id-button-install").hidden = true;
    }
  }

  /* --- Réactions aux changements de données --- */
  store.onChange(function (data, reason) {
    const is_relayout = ["demo", "replace", "import", "reset", "undo", "edit-circle", "edit-groups", "add-many"].indexOf(reason) !== -1;
    graph.sync(is_relayout && graph.view !== "network" || ["demo", "import", "add-many"].indexOf(reason) !== -1);
    updateEmptyState();
    if (reason === "undo") ui.refreshPanel();
  });

  /* --- Barre du haut --- */
  document.querySelectorAll("[data-view]").forEach(function (button) {
    button.addEventListener("click", function () {
      document.querySelectorAll("[data-view]").forEach(function (b) { b.classList.toggle("is-active", b === button); });
      graph.setView(button.dataset.view);
      localStorage.setItem("social.view", button.dataset.view);
    });
  });
  document.getElementById("id-button-add-person").onclick = function () { ui.openAddPerson(); };
  document.getElementById("id-button-empty-add").onclick = function () { ui.openAddPerson({ circle: 1 }); };
  document.getElementById("id-button-empty-demo").onclick = function () { runMenuAction("demo"); };
  document.getElementById("id-button-filter").onclick = function () { ui.openFilters(); };
  document.getElementById("id-button-link-cancel").onclick = function () { graph.stopLinkMode(); };
  document.getElementById("id-button-link-validate").onclick = function () {
    const result = graph.stopLinkMode();
    ui.saveLinks(result.source, result.targets);
    if (result.targets.length) ui.toast(result.targets.length > 1 ? result.targets.length + " liaisons enregistrées" : "Liaison enregistrée",
      { label: "Annuler", run: function () { store.undo(); } });
  };
  document.getElementById("id-button-menu").onclick = function (evt) {
    evt.stopPropagation();
    const menu = document.getElementById("id-menu-more");
    menu.hidden = !menu.hidden;
  };
  document.getElementById("id-menu-more").addEventListener("click", function (evt) {
    const button = evt.target.closest("[data-action]");
    if (button) runMenuAction(button.dataset.action);
  });
  document.addEventListener("click", function (evt) {
    const menu = document.getElementById("id-menu-more");
    if (!menu.hidden && !menu.contains(evt.target)) menu.hidden = true;
  });

  const search = document.getElementById("id-input-search");
  search.addEventListener("input", function () { graph.setSearch(search.value); });
  search.addEventListener("keydown", function (evt) {
    if (evt.key === "Enter") {
      const matches = graph.setSearch(search.value);
      if (matches.length) {
        const id = matches[0].id();
        graph.focusNode(id);
        ui.showPerson(id);
      }
    } else if (evt.key === "Escape") {
      search.value = "";
      graph.setSearch("");
      search.blur();
    }
  });

  document.getElementById("id-input-import").addEventListener("change", function (evt) {
    const file = evt.target.files[0];
    if (!file) return;
    file.text().then(function (text) {
      const raw = JSON.parse(text);
      const data = normalizeData(raw);
      store.importPhotos(raw);
      store.replace(data, "import");
      const photo_count = (raw.people || []).filter(function (p) { return p && typeof p.photo === "string"; }).length + (raw.me && raw.me.photo ? 1 : 0);
      ui.toast(data.people.length + " personnes et " + photo_count + " photo" + (photo_count > 1 ? "s" : "") + " importées",
        { label: "Annuler", run: function () { store.undo(); } });
    }).catch(function (err) {
      alert("Import impossible : " + err.message);
    }).finally(function () { evt.target.value = ""; });
  });

  /* --- Raccourcis clavier --- */
  document.addEventListener("keydown", function (evt) {
    const tag = (evt.target.tagName || "").toLowerCase();
    const is_typing = tag === "input" || tag === "textarea" || tag === "select";
    if ((evt.ctrlKey || evt.metaKey) && evt.key.toLowerCase() === "z" && !is_typing) {
      evt.preventDefault();
      if (store.undo()) ui.toast("Annulé");
      return;
    }
    if (is_typing || evt.ctrlKey || evt.metaKey || evt.altKey || document.getElementById("id-dialog-main").open) return;
    if (evt.key === "n" || evt.key === "N") { evt.preventDefault(); ui.openAddPerson(); }
    else if (evt.key === "/") { evt.preventDefault(); search.focus(); }
    else if (evt.key === "f" || evt.key === "F") graph.fit();
    else if (evt.key === "Escape") {
      if (graph.is_link_mode) { graph.stopLinkMode(); return; }
      ui.hidePanel();
      graph.clearFocus();
    }
  });

  /* --- PWA : installation et hors-ligne --- */
  window.addEventListener("beforeinstallprompt", function (evt) {
    evt.preventDefault();
    deferred_install = evt;
    document.getElementById("id-button-install").hidden = false;
  });
  if ("serviceWorker" in navigator) {
    const had_controller = !!navigator.serviceWorker.controller;
    let is_reloading = false;
    // Quand une nouvelle version prend la main, on recharge une fois pour l'afficher tout de suite.
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!had_controller || is_reloading) return;
      is_reloading = true;
      location.reload();
    });
    const register = function () {
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (registration) {
        registration.update();
        // L'app installée reste souvent ouverte en arrière-plan : on vérifie à chaque retour dessus.
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") registration.update();
        });
        showVersion();
      }).catch(function (err) { console.warn("Service worker non enregistré", err); });
    };
    /*
     * showVersion — Affiche la version de l'app (donnée par le service worker) en bas du menu.
     * Entrée : aucune. Sortie : aucune.
     */
    const showVersion = function () {
      navigator.serviceWorker.ready.then(function (registration) {
        if (!registration.active) return;
        const channel = new MessageChannel();
        channel.port1.onmessage = function (evt) {
          document.getElementById("id-p-version").textContent = "Version " + evt.data;
        };
        registration.active.postMessage("version", [channel.port2]);
      });
    };
    // le démarrage attend les photos : la page peut déjà être chargée à ce moment-là
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register);
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

  /* --- Démarrage --- */
  window.social_app = { store: store, graph: graph, ui: ui }; // accès pour le débogage (console)
  renderLegend();
  applyLinksVisibility(localStorage.getItem("social.show_links") !== "0");
  const saved_view = localStorage.getItem("social.view");
  if (saved_view && saved_view !== "circles") {
    document.querySelectorAll("[data-view]").forEach(function (b) { b.classList.toggle("is-active", b.dataset.view === saved_view); });
    graph.view = saved_view;
  }
  const known_ids = new Set([ME_ID].concat(store.data.people.map(function (p) { return p.id; })));
  photos.keepOnly(known_ids);
  graph.sync(true);
  updateEmptyState();
  if (store.data.people.length > 20) {
    const last = localStorage.getItem("social.last_backup");
    if (!last || daysSince(last) > 30) {
      ui.toast("Pense à sauvegarder ta carte", { label: "Sauvegarder", run: function () { runMenuAction("export"); } });
    }
  }
  }
})();
