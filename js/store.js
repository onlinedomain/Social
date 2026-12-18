/*
 * store.js — Stockage local (sur l'appareil uniquement) + annulation.
 * Les données ne quittent jamais le navigateur : aucune donnée n'est envoyée à un serveur.
 */

const STORAGE_KEY = "social.data.v1";
const HISTORY_LIMIT = 50;

class Store {
  /*
   * constructor — Charge les données depuis localStorage.
   * Entrée : photos (PhotoStore, photos de profil). Sortie : instance de Store.
   */
  constructor(photos) {
    this.photos = photos;
    this.data = this.load();
    this.history = [];
    this.listeners = [];
  }

  /*
   * load — Lit les données sauvegardées.
   * Entrée : aucune. Sortie : objet data (vide si rien ou illisible).
   */
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalizeData(JSON.parse(raw));
    } catch (err) {
      console.warn("Lecture impossible, carte vide utilisée.", err);
    }
    return createEmptyData();
  }

  /*
   * save — Écrit les données dans localStorage.
   * Entrée : aucune. Sortie : boolean (succès).
   */
  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  /*
   * onChange — Enregistre une fonction appelée après chaque modification.
   * Entrée : callback(data, reason). Sortie : aucune.
   */
  onChange(callback) {
    this.listeners.push(callback);
  }

  /*
   * update — Applique une modification avec sauvegarde et historique.
   * Entrée : reason (string), mutator(data) qui modifie les données. Sortie : aucune.
   */
  update(reason, mutator) {
    this.history.push(JSON.stringify(this.data));
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    mutator(this.data);
    this.save();
    this.emit(reason);
  }

  /*
   * replace — Remplace toutes les données (import, exemple, reset).
   * Entrée : data (objet), reason (string). Sortie : aucune.
   */
  replace(data, reason) {
    this.update(reason || "replace", function (current) {
      Object.keys(current).forEach(function (k) { delete current[k]; });
      Object.assign(current, data);
    });
  }

  /*
   * undo — Annule la dernière modification.
   * Entrée : aucune. Sortie : boolean (true si quelque chose a été annulé).
   */
  undo() {
    const previous = this.history.pop();
    if (!previous) return false;
    this.data = JSON.parse(previous);
    this.save();
    this.emit("undo");
    return true;
  }

  /*
   * emit — Prévient les écouteurs.
   * Entrée : reason (string). Sortie : aucune.
   */
  emit(reason) {
    const data = this.data;
    this.listeners.forEach(function (cb) { cb(data, reason); });
  }

  /* --- Raccourcis de lecture --- */

  /*
   * getSettings — Paramètres courants (délais de contact…).
   * Entrée : aucune. Sortie : objet paramètres.
   */
  getSettings() {
    if (!this.data.settings) this.data.settings = normalizeSettings();
    return this.data.settings;
  }

  /*
   * getStatus — Statut de contact d'une personne.
   * Entrée : person. Sortie : "green" | "yellow" | "red" | "none".
   */
  getStatus(person) {
    return getContactStatus(person, this.getSettings());
  }

  /*
   * setPhoto — Change la photo d'une personne puis rafraîchit l'affichage.
   * Entrée : id, data_url ("" pour retirer). Sortie : aucune.
   */
  setPhoto(id, data_url) {
    this.photos.set(id, data_url);
    this.emit("photo");
  }

  /*
   * exportData — Données complètes pour la sauvegarde JSON (photos incluses).
   * Entrée : aucune. Sortie : objet sérialisable.
   */
  exportData() {
    const copy = JSON.parse(JSON.stringify(this.data));
    const photos = this.photos;
    copy.me.photo = photos.get(ME_ID) || undefined;
    copy.people.forEach(function (p) { const photo = photos.get(p.id); if (photo) p.photo = photo; });
    return copy;
  }

  /*
   * importPhotos — Récupère les photos contenues dans un fichier importé.
   * Entrée : raw (objet importé brut). Sortie : aucune.
   */
  importPhotos(raw) {
    const photos = this.photos;
    if (raw.me && typeof raw.me.photo === "string" && raw.me.photo.indexOf("data:image/") === 0) photos.set(ME_ID, raw.me.photo);
    (raw.people || []).forEach(function (p) {
      if (p && p.id && typeof p.photo === "string" && p.photo.indexOf("data:image/") === 0) photos.set(p.id, p.photo);
    });
  }

  /*
   * getPerson — Trouve une personne (ou « Moi »).
   * Entrée : id. Sortie : objet personne / me, ou undefined.
   */
  getPerson(id) {
    if (id === ME_ID) return this.data.me;
    return this.data.people.find(function (p) { return p.id === id; });
  }

  /*
   * getLinksOf — Liens touchant un nœud.
   * Entrée : id. Sortie : tableau de liens.
   */
  getLinksOf(id) {
    return this.data.links.filter(function (l) { return l.source === id || l.target === id; });
  }

  /*
   * getAllGroups — Noms de tous les groupes, dans l'ordre défini dans les paramètres.
   * Un groupe créé depuis la fiche d'une personne est ajouté automatiquement à la liste.
   * Entrée : aucune. Sortie : tableau de strings.
   */
  getAllGroups() {
    const data = this.data;
    if (!Array.isArray(data.groups)) data.groups = normalizeGroups(null, data.group_colors, data.people);
    const self = this;
    data.people.forEach(function (p) { p.groups.forEach(function (g) { self.ensureGroup(g); }); });
    return data.groups.map(function (g) { return g.name; });
  }

  /*
   * ensureGroup — Ajoute un groupe à la liste s'il n'y est pas (couleur libre de la palette).
   * Entrée : name (string). Sortie : aucune.
   */
  ensureGroup(name) {
    const data = this.data;
    if (!Array.isArray(data.groups)) data.groups = normalizeGroups(null, data.group_colors, data.people);
    if (!name || data.groups.some(function (g) { return g.name === name; })) return;
    const used = new Set(data.groups.map(function (g) { return g.color; }));
    const color = GROUP_PALETTE.find(function (c) { return !used.has(c); }) || this.hashColor(name);
    data.groups.push({ name: name, color: color });
  }

  /*
   * hashColor — Couleur de la palette déduite d'un nom (stable).
   * Entrée : name (string). Sortie : couleur hexadécimale.
   */
  hashColor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    return GROUP_PALETTE[hash % GROUP_PALETTE.length];
  }

  /*
   * getGroupColor — Couleur d'un groupe (définie dans les paramètres).
   * Entrée : group (string). Sortie : couleur hexadécimale.
   */
  getGroupColor(group) {
    const found = Array.isArray(this.data.groups) && this.data.groups.find(function (g) { return g.name === group; });
    return found ? found.color : this.hashColor(group);
  }
}
