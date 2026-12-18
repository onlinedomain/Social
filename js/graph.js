/*
 * graph.js — Affichage du graphe (Cytoscape.js) et des trois vues :
 *  - circles : cercles de Dunbar concentriques autour de toi, groupes en secteurs ;
 *  - network : disposition par forces (les amis communs se rapprochent) ;
 *  - groups  : personnes regroupées dans des bulles par groupe principal.
 */

const NODE_SIZES = { 0: 64, 1: 46, 2: 40, 3: 34, 4: 28, 5: 22 };
const RING_GAP = 150;       // distance minimale entre deux cercles (px)
const NODE_SPACING = 46;    // espace occupé par une personne sur un cercle (px)
const NO_GROUP = "Sans groupe";

class GraphView {
  /*
   * constructor — Crée le graphe dans un conteneur.
   * Entrée : container (HTMLElement), store (Store), handlers ({ onSelect, onLinkPair, onBackgroundTap, onDoubleTapNode }).
   * Sortie : instance de GraphView.
   */
  constructor(container, store, handlers) {
    this.store = store;
    this.handlers = handlers;
    this.view = "circles";
    this.is_link_mode = false;
    this.link_source = null;
    this.hidden_groups = new Set();
    this.search_text = "";
    this.cy = cytoscape({
      container: container,
      wheelSensitivity: 0.25,
      minZoom: 0.05,
      maxZoom: 3,
      boxSelectionEnabled: false,
      style: this.buildStyle()
    });
    this.bindEvents();
  }

  /*
   * buildStyle — Feuille de style Cytoscape.
   * Entrée : aucune. Sortie : tableau de règles de style.
   */
  buildStyle() {
    return [
      { selector: "node", style: {
        "label": "data(label)", "color": "#e9ecf5", "font-size": 12, "font-weight": 600,
        "text-valign": "bottom", "text-margin-y": 5, "text-outline-color": "#0f1222", "text-outline-width": 3,
        "background-color": "data(color)", "width": "data(size)", "height": "data(size)",
        "border-width": 3, "border-color": "data(border)", "transition-property": "opacity", "transition-duration": "0.2s",
        "min-zoomed-font-size": 7, "z-index": 10
      } },
      { selector: "node.me", style: {
        "background-color": "#ffffff", "border-color": "#7c5cff", "border-width": 5, "color": "#0f1222",
        "text-valign": "center", "text-margin-y": 0, "text-outline-width": 0, "font-size": 14, "font-weight": 800
      } },
      { selector: "node.overdue", style: { "border-style": "double", "border-width": 6, "border-color": "#ff4d6d" } },
      { selector: "node.ring", style: {
        "background-opacity": 0.04, "background-color": "data(color)", "border-width": 2, "border-style": "dashed",
        "border-color": "data(color)", "border-opacity": 0.45, "label": "data(label)", "text-valign": "top",
        "text-margin-y": 22, "color": "data(color)", "font-size": 16, "font-weight": 700, "events": "no",
        "z-index": 0, "text-outline-width": 0, "min-zoomed-font-size": 0
      } },
      { selector: "node.group-box", style: {
        "background-color": "data(color)", "background-opacity": 0.08, "border-color": "data(color)", "border-width": 2,
        "border-opacity": 0.6, "shape": "round-rectangle", "label": "data(label)", "text-valign": "top", "text-margin-y": -6,
        "color": "data(color)", "font-size": 18, "font-weight": 800, "padding": 24, "text-outline-width": 0
      } },
      { selector: "edge", style: {
        "width": "data(width)", "line-color": "data(color)", "line-style": "data(style)", "curve-style": "bezier",
        "opacity": 0.55, "transition-property": "opacity", "transition-duration": "0.2s"
      } },
      { selector: "edge.from-me", style: { "opacity": 0.18 } },
      { selector: ".faded", style: { "opacity": 0.08 } },
      { selector: "edge.highlight", style: { "opacity": 1, "z-index": 9 } },
      { selector: "node:selected", style: { "border-color": "#ffffff", "border-width": 5, "overlay-opacity": 0 } },
      { selector: "node.link-source", style: { "border-color": "#7c5cff", "border-width": 8 } },
      { selector: "node.match", style: { "border-color": "#ffffff", "border-width": 6 } },
      { selector: ".hidden", style: { "display": "none" } }
    ];
  }

  /*
   * bindEvents — Gère les clics / taps sur le graphe.
   * Entrée : aucune. Sortie : aucune.
   */
  bindEvents() {
    const self = this;
    this.cy.on("tap", "node", function (evt) {
      const node = evt.target;
      if (node.hasClass("ring") || node.hasClass("group-box")) return;
      if (self.is_link_mode) {
        self.handleLinkTap(node.id());
        return;
      }
      self.focusNode(node.id());
      self.handlers.onSelect(node.id());
    });
    this.cy.on("dbltap", "node", function (evt) {
      if (!evt.target.hasClass("ring") && !evt.target.hasClass("group-box")) self.handlers.onDoubleTapNode(evt.target.id());
    });
    this.cy.on("tap", function (evt) {
      if (evt.target === self.cy) {
        self.clearFocus();
        self.handlers.onBackgroundTap();
      }
    });
    this.cy.on("tap", "edge", function (evt) {
      if (!self.is_link_mode) self.handlers.onSelectLink(evt.target.id());
    });
  }

  /*
   * handleLinkTap — Mode « Relier » : 1er tap = source, 2e tap = cible.
   * Entrée : id (string). Sortie : aucune.
   */
  handleLinkTap(id) {
    if (!this.link_source) {
      this.link_source = id;
      this.cy.getElementById(id).addClass("link-source");
      return;
    }
    if (this.link_source === id) {
      this.cy.getElementById(id).removeClass("link-source");
      this.link_source = null;
      return;
    }
    const source = this.link_source;
    this.cy.getElementById(source).removeClass("link-source");
    this.link_source = null;
    this.handlers.onLinkPair(source, id);
  }

  /*
   * setLinkMode — Active / désactive le mode « Relier ».
   * Entrée : is_on (boolean). Sortie : aucune.
   */
  setLinkMode(is_on) {
    this.is_link_mode = is_on;
    if (this.link_source) this.cy.getElementById(this.link_source).removeClass("link-source");
    this.link_source = null;
  }

  /*
   * nodeData — Calcule les données d'affichage d'une personne.
   * Entrée : person. Sortie : objet data Cytoscape.
   */
  nodeData(person) {
    const circle = getCircle(person.circle);
    const group = person.groups[0];
    return {
      id: person.id,
      label: person.name,
      color: circle.color,
      border: group ? this.store.getGroupColor(group) : "#2b3050",
      size: NODE_SIZES[person.circle],
      circle: person.circle,
      group: group || NO_GROUP
    };
  }

  /*
   * edgeData — Calcule les données d'affichage d'un lien.
   * Entrée : link. Sortie : objet data Cytoscape.
   */
  edgeData(link) {
    const type = getLinkType(link.type);
    return {
      id: link.id, source: link.source, target: link.target,
      color: type.color, style: type.style, width: 1 + link.strength * 1.4
    };
  }

  /*
   * sync — Met le graphe en phase avec les données (ajouts, suppressions, mises à jour).
   * Entrée : is_relayout (boolean, relancer la disposition). Sortie : aucune.
   */
  sync(is_relayout) {
    const cy = this.cy;
    const data = this.store.data;
    const self = this;
    const wanted = new Set([ME_ID]);
    const added = [];

    cy.batch(function () {
      // « Moi »
      let me = cy.getElementById(ME_ID);
      if (me.empty()) me = cy.add({ group: "nodes", data: { id: ME_ID }, classes: "me", position: { x: 0, y: 0 } });
      me.data({ label: data.me.name || "Moi", color: "#ffffff", border: "#7c5cff", size: NODE_SIZES[0], circle: 0, group: "" });

      data.people.forEach(function (p) {
        wanted.add(p.id);
        let node = cy.getElementById(p.id);
        if (node.empty()) {
          node = cy.add({ group: "nodes", data: self.nodeData(p), position: self.guessPosition(p) });
          added.push(node);
        } else {
          node.data(self.nodeData(p));
        }
        node.toggleClass("overdue", isOverdue(p));
      });

      data.links.forEach(function (l) {
        wanted.add(l.id);
        let edge = cy.getElementById(l.id);
        if (edge.empty()) edge = cy.add({ group: "edges", data: self.edgeData(l) });
        else edge.data(self.edgeData(l));
        edge.toggleClass("from-me", l.source === ME_ID || l.target === ME_ID);
      });

      cy.elements().not(".ring, .group-box").forEach(function (el) {
        if (!wanted.has(el.id())) el.remove();
      });
    });

    this.applyFilters();
    if (is_relayout || added.length) this.layout(!is_relayout);
  }

  /*
   * guessPosition — Position initiale d'une nouvelle personne (près de ses liens ou sur son cercle).
   * Entrée : person. Sortie : { x, y }.
   */
  guessPosition(person) {
    const angle = Math.random() * Math.PI * 2;
    const radius = RING_GAP * person.circle;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  }

  /*
   * setView — Change de vue et relance la disposition.
   * Entrée : view ("circles" | "network" | "groups"). Sortie : aucune.
   */
  setView(view) {
    this.view = view;
    this.layout(false);
  }

  /*
   * layout — Dispose les nœuds selon la vue courante.
   * Entrée : is_gentle (boolean : true = ne pas tout recentrer). Sortie : aucune.
   */
  layout(is_gentle) {
    this.clearDecorations();
    if (this.view === "circles") this.layoutCircles(is_gentle);
    else if (this.view === "groups") this.layoutGroups(is_gentle);
    else this.layoutNetwork(is_gentle);
  }

  /*
   * clearDecorations — Retire cercles et bulles de groupes.
   * Entrée : aucune. Sortie : aucune.
   */
  clearDecorations() {
    const cy = this.cy;
    cy.batch(function () {
      cy.nodes().forEach(function (n) { if (n.isChild()) n.move({ parent: null }); });
      cy.nodes(".ring, .group-box").remove();
    });
  }

  /*
   * orderedGroups — Groupes principaux triés par taille (pour les secteurs).
   * Entrée : nodes (collection visible). Sortie : tableau [{ name, count }].
   */
  orderedGroups(nodes) {
    const counts = {};
    nodes.forEach(function (n) { counts[n.data("group")] = (counts[n.data("group")] || 0) + 1; });
    return Object.keys(counts).map(function (k) { return { name: k, count: counts[k] }; })
      .sort(function (a, b) {
        if (a.name === NO_GROUP) return 1;
        if (b.name === NO_GROUP) return -1;
        return b.count - a.count || a.name.localeCompare(b.name, "fr");
      });
  }

  /*
   * layoutCircles — Cercles de Dunbar : 1 anneau par cercle, chaque groupe occupe un secteur angulaire
   * identique sur tous les anneaux (la famille est toujours « du même côté »).
   * Entrée : is_gentle (boolean). Sortie : aucune.
   */
  layoutCircles(is_gentle) {
    const cy = this.cy;
    const people = cy.nodes().not(".me, .ring, .group-box");
    const groups = this.orderedGroups(people);
    const total = Math.max(1, people.length);

    // Secteur angulaire de chaque groupe, proportionnel à sa taille (minimum garanti).
    const min_share = 0.04;
    const raw = groups.map(function (g) { return Math.max(min_share, g.count / total); });
    const sum = raw.reduce(function (a, b) { return a + b; }, 0) || 1;
    const sectors = {};
    let start = -Math.PI / 2;
    groups.forEach(function (g, i) {
      const span = (raw[i] / sum) * Math.PI * 2;
      sectors[g.name] = { start: start, span: span };
      start += span;
    });

    // Rayon de chaque anneau : assez grand pour que le secteur le plus chargé ne se chevauche pas.
    const radii = {};
    let previous = 0;
    CIRCLES.forEach(function (c) {
      let needed = previous + RING_GAP;
      groups.forEach(function (g) {
        const count = people.filter(function (n) { return n.data("circle") === c.id && n.data("group") === g.name; }).length;
        if (count) needed = Math.max(needed, (count * NODE_SPACING) / sectors[g.name].span);
      });
      radii[c.id] = needed;
      previous = needed;
    });

    const positions = {};
    positions[ME_ID] = { x: 0, y: 0 };
    CIRCLES.forEach(function (c) {
      groups.forEach(function (g) {
        const members = people.filter(function (n) { return n.data("circle") === c.id && n.data("group") === g.name; })
          .sort(function (a, b) { return a.data("label").localeCompare(b.data("label"), "fr"); });
        const sector = sectors[g.name];
        members.forEach(function (n, i) {
          const angle = sector.start + sector.span * ((i + 0.5) / members.length);
          positions[n.id()] = { x: Math.cos(angle) * radii[c.id], y: Math.sin(angle) * radii[c.id] };
        });
      });
    });

    cy.batch(function () {
      CIRCLES.forEach(function (c) {
        const ring = cy.add({ group: "nodes", data: { id: "ring_" + c.id, label: c.name, color: c.color, size: radii[c.id] * 2 },
          classes: "ring", position: { x: 0, y: 0 } });
        ring.style({ width: radii[c.id] * 2, height: radii[c.id] * 2 });
        ring.lock();
      });
    });
    cy.nodes(".ring").forEach(function (r) { r.style("z-index", 0); });

    cy.layout({
      name: "preset", positions: function (n) { return positions[n.id()] || n.position(); },
      animate: true, animationDuration: 500, fit: !is_gentle, padding: 60
    }).run();
  }

  /*
   * layoutNetwork — Disposition par forces : les personnes très liées se regroupent.
   * Entrée : is_gentle (boolean). Sortie : aucune.
   */
  layoutNetwork(is_gentle) {
    const count = this.cy.nodes().length;
    this.cy.layout({
      name: "cose", animate: count < 400, animationDuration: 700, randomize: !is_gentle && count < 3,
      fit: !is_gentle, padding: 60, nodeRepulsion: function () { return 9000; },
      idealEdgeLength: function (e) { return e.hasClass("from-me") ? 160 : 90; },
      edgeElasticity: function (e) { return e.hasClass("from-me") ? 60 : 120; },
      gravity: 0.6, numIter: 1500, nodeDimensionsIncludeLabels: true
    }).run();
  }

  /*
   * layoutGroups — Bulles par groupe principal.
   * Entrée : is_gentle (boolean). Sortie : aucune.
   */
  layoutGroups(is_gentle) {
    const cy = this.cy;
    const store = this.store;
    const people = cy.nodes().not(".me, .ring, .group-box");
    const groups = this.orderedGroups(people);
    cy.batch(function () {
      groups.forEach(function (g) {
        const id = "group_" + g.name;
        cy.add({ group: "nodes", data: { id: id, label: g.name + " (" + g.count + ")",
          color: g.name === NO_GROUP ? "#868e96" : store.getGroupColor(g.name) }, classes: "group-box" });
      });
      people.forEach(function (n) { n.move({ parent: "group_" + n.data("group") }); });
    });
    // `move` recrée les nœuds : on réapplique les classes et filtres.
    this.sync(false);

    // Chaque groupe = un bloc en grille ; les blocs sont disposés en cercle autour de toi (sans chevauchement).
    const cell = 70;
    const blocks = groups.map(function (g) {
      const members = cy.nodes().filter(function (n) { return n.data("group") === g.name && !n.hasClass("group-box") && !n.hasClass("me"); })
        .sort(function (a, b) { return a.data("circle") - b.data("circle") || a.data("label").localeCompare(b.data("label"), "fr"); });
      const cols = Math.ceil(Math.sqrt(members.length));
      const rows = Math.ceil(members.length / cols);
      return { members: members, cols: cols, rows: rows, size: Math.max(cols, rows) * cell + 90 };
    });
    const perimeter = blocks.reduce(function (sum, b) { return sum + b.size; }, 0);
    const largest = blocks.reduce(function (m, b) { return Math.max(m, b.size); }, 0);
    const radius = Math.max(largest + 60, perimeter / (2 * Math.PI) * 1.15);
    const positions = {};
    positions[ME_ID] = { x: 0, y: 0 };
    let angle = -Math.PI / 2;
    blocks.forEach(function (b) {
      const span = (b.size / perimeter) * Math.PI * 2;
      const mid = angle + span / 2;
      const cx = blocks.length === 1 ? 0 : Math.cos(mid) * radius;
      const cy_ = blocks.length === 1 ? radius : Math.sin(mid) * radius;
      b.members.forEach(function (n, i) {
        const col = i % b.cols;
        const row = Math.floor(i / b.cols);
        positions[n.id()] = { x: cx + (col - (b.cols - 1) / 2) * cell, y: cy_ + (row - (b.rows - 1) / 2) * cell };
      });
      angle += span;
    });
    cy.layout({
      name: "preset", positions: function (n) { return positions[n.id()] || n.position(); },
      animate: people.length < 600, animationDuration: 500, fit: !is_gentle, padding: 60
    }).run();
  }

  /*
   * focusNode — Met en avant une personne et ses relations directes.
   * Entrée : id. Sortie : aucune.
   */
  focusNode(id) {
    const node = this.cy.getElementById(id);
    if (node.empty()) return;
    const hood = node.closedNeighborhood();
    this.cy.elements().not(".ring, .group-box").addClass("faded").removeClass("highlight");
    hood.removeClass("faded");
    hood.edges().addClass("highlight");
    this.cy.$(":selected").unselect();
    node.select();
  }

  /*
   * clearFocus — Retire la mise en avant.
   * Entrée : aucune. Sortie : aucune.
   */
  clearFocus() {
    this.cy.elements().removeClass("faded highlight");
    this.cy.$(":selected").unselect();
    this.applySearch();
  }

  /*
   * centerOn — Centre la caméra sur une personne.
   * Entrée : id. Sortie : aucune.
   */
  centerOn(id) {
    const node = this.cy.getElementById(id);
    if (node.empty()) return;
    this.cy.animate({ center: { eles: node }, zoom: Math.max(this.cy.zoom(), 1.1) }, { duration: 400 });
  }

  /*
   * setSearch — Surligne les personnes dont le nom / groupe / notes contient le texte.
   * Entrée : text (string). Sortie : collection des correspondances.
   */
  setSearch(text) {
    this.search_text = (text || "").trim().toLowerCase();
    return this.applySearch();
  }

  /*
   * applySearch — Applique la recherche courante.
   * Entrée : aucune. Sortie : collection des correspondances.
   */
  applySearch() {
    const cy = this.cy;
    const store = this.store;
    const query = this.search_text;
    cy.nodes().removeClass("match");
    if (!query) {
      cy.elements().removeClass("faded");
      return cy.collection();
    }
    const matches = cy.nodes().not(".ring, .group-box").filter(function (n) {
      const p = store.getPerson(n.id());
      if (!p) return false;
      const haystack = [p.name, (p.groups || []).join(" "), p.notes, p.met].join(" ").toLowerCase();
      return haystack.indexOf(query) !== -1;
    });
    cy.elements().not(".ring, .group-box").addClass("faded");
    matches.removeClass("faded").addClass("match");
    return matches;
  }

  /*
   * setHiddenGroups — Masque les personnes dont aucun groupe n'est visible.
   * Entrée : hidden (Set de noms de groupes). Sortie : aucune.
   */
  setHiddenGroups(hidden) {
    this.hidden_groups = hidden;
    this.applyFilters();
  }

  /*
   * applyFilters — Applique le filtre de groupes.
   * Entrée : aucune. Sortie : aucune.
   */
  applyFilters() {
    const hidden = this.hidden_groups;
    const store = this.store;
    this.cy.nodes().not(".me, .ring, .group-box").forEach(function (n) {
      const p = store.getPerson(n.id());
      const groups = p && p.groups.length ? p.groups : [NO_GROUP];
      const is_visible = groups.some(function (g) { return !hidden.has(g); });
      n.toggleClass("hidden", !is_visible);
    });
  }

  /*
   * fit — Recadre sur tout le graphe.
   * Entrée : aucune. Sortie : aucune.
   */
  fit() {
    this.cy.animate({ fit: { eles: this.cy.elements(":visible"), padding: 40 } }, { duration: 400 });
  }

  /*
   * exportPng — Image PNG du graphe.
   * Entrée : aucune. Sortie : Blob.
   */
  exportPng() {
    return this.cy.png({ output: "blob", bg: "#0f1222", full: true, scale: 2, maxWidth: 8000, maxHeight: 8000 });
  }
}
