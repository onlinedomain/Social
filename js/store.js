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
   * getAllGroups — Tous les groupes utilisés + groupes par défaut.
   * Entrée : aucune. Sortie : tableau de strings triés (utilisés d'abord).
   */
  getAllGroups() {
    const used = new Set();
    this.data.people.forEach(function (p) { p.groups.forEach(function (g) { used.add(g); }); });
    const rest = DEFAULT_GROUPS.filter(function (g) { return !used.has(g); });
    return Array.from(used).sort(function (a, b) { return a.localeCompare(b, "fr"); }).concat(rest);
  }

  /*
   * getGroupColor — Couleur stable d'un groupe.
   * Entrée : group (string). Sortie : couleur hexadécimale.
   */
  getGroupColor(group) {
    if (this.data.group_colors[group]) return this.data.group_colors[group];
    let hash = 0;
    for (let i = 0; i < group.length; i++) hash = (hash * 31 + group.charCodeAt(i)) >>> 0;
    return GROUP_PALETTE[hash % GROUP_PALETTE.length];
  }
}
