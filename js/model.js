/*
 * model.js — Le modèle de données de Social.
 *
 * Modèle : cercles de Dunbar (proximité émotionnelle) + graphe typé (qui connaît qui).
 *  - Chaque personne appartient à UN cercle (1 = intime … 5 = réseau).
 *  - Chaque personne peut avoir plusieurs groupes (Famille, Travail, Études…).
 *  - Les liens relient deux personnes (ou toi et une personne) avec un type et une force.
 */

/* Cercles de Dunbar : taille théorique, fréquence de contact conseillée (jours).
   Palette douce et apaisante (pas de rouge) : du doré chaleureux au centre vers des bleus / lavande. */
const CIRCLES = [
  { id: 1, name: "Intime",        limit: 5, color: "#f6c87a", hint: "Les personnes vers qui tu te tournes en cas de crise." },
  { id: 2, name: "Proches",       limit: 15, color: "#86d9c4", hint: "Les amis très proches, la famille proche." },
  { id: 3, name: "Amis",          limit: 50, color: "#86c3ee", hint: "Tu les inviterais à une grande fête." },
  { id: 4, name: "Connaissances", limit: 150, color: "#a9afef", hint: "Tu sais qui ils sont et ce qui vous lie." },
  { id: 5, name: "Réseau",        limit: 500, color: "#c9bfe3", hint: "Les visages et noms que tu reconnais." }
];

/* Ressenti d'une liaison : échelle à 5 crans, du vert (s'apprécient) au rouge (se détestent). */
const FEELINGS = [
  { value: 1, name: "S'adorent",      color: "#3fbf7f" },
  { value: 2, name: "S'apprécient",   color: "#9ccc65" },
  { value: 3, name: "Se connaissent", color: "#e6cf5c" },
  { value: 4, name: "Tendu",          color: "#f0974f" },
  { value: 5, name: "Se détestent",   color: "#e5534b" }
];

/* Nature (facultative) d'une liaison. */
const LINK_NATURES = [
  { id: "",        name: "Non précisée" },
  { id: "family",  name: "Famille" },
  { id: "partner", name: "Couple" },
  { id: "friend",  name: "Amitié" },
  { id: "work",    name: "Travail" },
  { id: "study",   name: "Études" }
];

/* Groupes proposés par défaut (l'utilisateur peut en créer d'autres librement). */
const DEFAULT_GROUPS = ["Famille", "Amis", "Travail", "Études", "Sport", "Voisins", "En ligne"];

/* Palette pour colorer automatiquement les groupes (tons doux, sans rouge). */
const GROUP_PALETTE = ["#f6c87a", "#86d9c4", "#86c3ee", "#a9afef", "#d7b8f0", "#9fd9a0", "#f3b58f", "#7fd3e0", "#e3c6a0", "#b6c8f5"];

/* Couleurs du statut de contact (anneau autour de la photo). */
const CONTACT_STATUS = {
  green:  { name: "À jour",          color: "#3fbf7f" },
  yellow: { name: "Bientôt",         color: "#e6cf5c" },
  red:    { name: "À recontacter",   color: "#e5534b" },
  none:   { name: "Pas de suivi",    color: "#5b6a92" }
};

/*
 * Paramètres par défaut (tous modifiables dans « Paramètres ») :
 *  - contact[cercle] = { green: jours, red: jours } : vert jusqu'à `green` jours après le dernier contact,
 *    rouge à partir de `red` jours, jaune entre les deux. green = 0 et red = 0 : pas de suivi pour ce cercle.
 *  - no_date : couleur des personnes suivies sans date de contact ("red", "yellow" ou "none").
 *  - show_ring : afficher l'anneau de couleur sur la carte.
 */
const DEFAULT_SETTINGS = {
  contact: {
    1: { green: 7,   red: 14 },
    2: { green: 30,  red: 60 },
    3: { green: 90,  red: 180 },
    4: { green: 365, red: 730 },
    5: { green: 0,   red: 0 }
  },
  no_date: "none",
  show_ring: true
};

/*
 * normalizeSettings — Complète / corrige des paramètres (valeurs par défaut si absentes).
 * Entrée : raw (objet quelconque). Sortie : objet paramètres propre.
 */
function normalizeSettings(raw) {
  raw = raw || {};
  const settings = { contact: {}, no_date: ["red", "yellow", "none"].indexOf(raw.no_date) !== -1 ? raw.no_date : DEFAULT_SETTINGS.no_date,
    show_ring: raw.show_ring !== false };
  CIRCLES.forEach(function (c) {
    const given = (raw.contact || {})[c.id] || {};
    const fallback = DEFAULT_SETTINGS.contact[c.id];
    const green = Math.max(0, Math.round(Number(given.green !== undefined ? given.green : fallback.green)) || 0);
    let red = Math.max(0, Math.round(Number(given.red !== undefined ? given.red : fallback.red)) || 0);
    if (green && red < green) red = green;
    settings.contact[c.id] = { green: green, red: red };
  });
  return settings;
}

/*
 * getContactStatus — Statut de contact d'une personne selon la date du dernier contact et les paramètres.
 * Entrée : person, settings. Sortie : "green" | "yellow" | "red" | "none".
 */
function getContactStatus(person, settings) {
  const rule = settings.contact[person.circle];
  if (!rule || (!rule.green && !rule.red)) return "none";
  const days = daysSince(person.last_contact);
  if (days === null) return settings.no_date;
  if (days <= rule.green) return "green";
  if (days < rule.red) return "yellow";
  return "red";
}

/*
 * normalizeGroups — Liste ordonnée des groupes avec leur couleur.
 * Entrée : raw_groups (tableau [{ name, color }] ou absent), old_colors (ancien format { nom: couleur }),
 *          people (personnes, pour ajouter les groupes utilisés mais absents de la liste).
 * Sortie : tableau [{ name, color }] sans doublons.
 */
function normalizeGroups(raw_groups, old_colors, people) {
  const list = [];
  const seen = new Set();
  const is_color = function (c) { return typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c); };
  const add = function (name, color) {
    name = String(name || "").trim().slice(0, 30);
    if (!name || seen.has(name)) return;
    seen.add(name);
    list.push({ name: name, color: is_color(color) ? color.toLowerCase() : GROUP_PALETTE[list.length % GROUP_PALETTE.length] });
  };
  if (Array.isArray(raw_groups)) {
    raw_groups.forEach(function (g) { if (g) add(g.name, g.color); });
  } else {
    DEFAULT_GROUPS.forEach(function (name) { add(name, (old_colors || {})[name]); });
  }
  (people || []).forEach(function (p) { (p.groups || []).forEach(function (g) { add(g, (old_colors || {})[g]); }); });
  return list;
}

const ME_ID = "me";
const SCHEMA_VERSION = 2;

/*
 * createId — Génère un identifiant unique court.
 * Entrée : aucune. Sortie : string (ex. "p_lq3k9x2a").
 */
function createId(prefix) {
  return (prefix || "p") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/*
 * createEmptyData — Crée une carte sociale vide (seulement « Moi »).
 * Entrée : name (string, optionnel). Sortie : objet { version, me, people, links, groups }.
 */
function createEmptyData(name) {
  return {
    version: SCHEMA_VERSION,
    me: { id: ME_ID, name: name || "Moi" },
    people: [],
    links: [],
    group_colors: {},
    groups: normalizeGroups(),
    settings: normalizeSettings()
  };
}

/*
 * createPerson — Construit une personne avec les champs par défaut.
 * Entrée : fields (objet partiel). Sortie : objet personne complet.
 */
function createPerson(fields) {
  const now = new Date().toISOString().slice(0, 10);
  return Object.assign({
    id: createId("p"),
    name: "",
    circle: 3,
    groups: [],
    met: "",          // comment / où vous vous êtes rencontrés
    notes: "",
    birthday: "",     // AAAA-MM-JJ ou MM-JJ
    last_contact: "", // AAAA-MM-JJ
    phone: "",
    email: "",
    created: now
  }, fields || {});
}

/*
 * createLink — Construit une liaison entre deux nœuds.
 * Entrée : source (id), target (id), feeling (1-5), nature (id de LINK_NATURES, optionnel).
 * Sortie : objet liaison.
 */
function createLink(source, target, feeling, nature) {
  return { id: createId("l"), source: source, target: target, feeling: Number(feeling) || 3, nature: nature || "", note: "" };
}

/*
 * getCircle — Retourne la définition d'un cercle.
 * Entrée : id (1-5). Sortie : objet cercle.
 */
function getCircle(id) {
  return CIRCLES.find(function (c) { return c.id === Number(id); }) || CIRCLES[2];
}

/*
 * getFeeling — Retourne la définition d'un cran de ressenti.
 * Entrée : value (1-5). Sortie : objet { value, name, color }.
 */
function getFeeling(value) {
  return FEELINGS[Math.min(5, Math.max(1, Number(value) || 3)) - 1];
}

/*
 * getNature — Retourne la définition d'une nature de liaison.
 * Entrée : id (string). Sortie : objet { id, name }.
 */
function getNature(id) {
  return LINK_NATURES.find(function (n) { return n.id === id; }) || LINK_NATURES[0];
}

/*
 * migrateLink — Convertit une liaison de l'ancien format (type + force) vers le ressenti 1-5.
 * Entrée : l (objet liaison quelconque). Sortie : objet liaison au format actuel.
 */
function migrateLink(l) {
  let feeling = Number(l.feeling);
  if (!feeling) {
    if (l.type === "conflict") feeling = 5;
    else if (l.type === "know") feeling = 3;
    else feeling = Number(l.strength) >= 3 ? 1 : 2;
  }
  const nature = l.nature !== undefined ? l.nature : (getNature(l.type).id || "");
  return { id: l.id || createId("l"), source: l.source, target: l.target, feeling: Math.min(5, Math.max(1, feeling)), nature: nature, note: l.note || "" };
}

/*
 * daysSince — Nombre de jours depuis une date ISO.
 * Entrée : iso (string AAAA-MM-JJ). Sortie : number ou null si vide.
 */
function daysSince(iso) {
  if (!iso) return null;
  const then = new Date(iso + "T00:00:00");
  if (isNaN(then)) return null;
  return Math.floor((Date.now() - then.getTime()) / 86400000);
}

/*
 * isOverdue — Indique si on devrait recontacter la personne (statut jaune ou rouge).
 * Entrée : person, settings. Sortie : boolean.
 */
function isOverdue(person, settings) {
  const status = getContactStatus(person, settings);
  return status === "red" || status === "yellow";
}

/*
 * daysToBirthday — Jours avant le prochain anniversaire.
 * Entrée : birthday (AAAA-MM-JJ ou MM-JJ). Sortie : number (0 = aujourd'hui) ou null.
 */
function daysToBirthday(birthday) {
  if (!birthday) return null;
  const parts = birthday.split("-");
  const month = Number(parts[parts.length - 2]);
  const day = Number(parts[parts.length - 1]);
  if (!month || !day) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let next = new Date(today.getFullYear(), month - 1, day);
  if (next < today) next = new Date(today.getFullYear() + 1, month - 1, day);
  return Math.round((next - today) / 86400000);
}

/*
 * normalizeData — Valide et complète des données importées.
 * Entrée : raw (objet quelconque). Sortie : objet data propre (lève une erreur si invalide).
 */
function normalizeData(raw) {
  if (!raw || !Array.isArray(raw.people)) throw new Error("Fichier invalide : liste « people » manquante.");
  const data = createEmptyData(raw.me && raw.me.name);
  data.group_colors = raw.group_colors || {};
  data.settings = normalizeSettings(raw.settings);
  const known_ids = new Set([ME_ID]);
  raw.people.forEach(function (p) {
    if (!p || !p.name) return;
    const person = createPerson(p);
    delete person.photo; // les photos sont stockées à part (IndexedDB)
    person.circle = Math.min(5, Math.max(1, Number(person.circle) || 3));
    person.groups = Array.isArray(person.groups) ? person.groups.filter(Boolean) : [];
    if (known_ids.has(person.id)) person.id = createId("p");
    known_ids.add(person.id);
    data.people.push(person);
  });
  data.groups = normalizeGroups(raw.groups, raw.group_colors, data.people);
  (raw.links || []).forEach(function (l) {
    if (!l || !known_ids.has(l.source) || !known_ids.has(l.target) || l.source === l.target) return;
    data.links.push(migrateLink(l));
  });
  return data;
}

/*
 * createDemoData — Jeu d'exemple pour découvrir l'app.
 * Entrée : aucune. Sortie : objet data.
 */
function createDemoData() {
  const data = createEmptyData("Moi");
  const add = function (name, circle, groups, extra) {
    const p = createPerson(Object.assign({ name: name, circle: circle, groups: groups }, extra || {}));
    data.people.push(p);
    return p.id;
  };
  const link = function (a, b, feeling, nature) { data.links.push(createLink(a, b, feeling, nature)); };
  const iso = function (days_ago) { return new Date(Date.now() - days_ago * 86400000).toISOString().slice(0, 10); };

  const maman = add("Maman", 1, ["Famille"], { last_contact: iso(3) });
  const papa = add("Papa", 1, ["Famille"], { last_contact: iso(12) });
  const lea = add("Léa", 1, ["Amis"], { last_contact: iso(2), met: "Lycée", birthday: "03-14" });
  const hugo = add("Hugo", 2, ["Famille"], { last_contact: iso(40), notes: "Mon frère" });
  const sam = add("Sam", 2, ["Amis", "Sport"], { last_contact: iso(10) });
  const ines = add("Inès", 2, ["Études", "Amis"], { last_contact: iso(50) });
  const tom = add("Tom", 3, ["Études"], { last_contact: iso(60) });
  const chloe = add("Chloé", 3, ["Travail"], { last_contact: iso(20) });
  const yanis = add("Yanis", 3, ["Sport"], { last_contact: iso(120) });
  const nora = add("Nora", 3, ["Amis"], { last_contact: iso(30) });
  const marc = add("Marc", 4, ["Travail"], { notes: "Manager" });
  const julie = add("Julie", 4, ["Travail"]);
  const paul = add("Paul", 4, ["Voisins"]);
  const emma = add("Emma", 4, ["Études"]);
  const zoe = add("Zoé", 5, ["En ligne"]);
  const alex = add("Alex", 5, ["Sport"]);

  link(ME_ID, maman, 1, "family"); link(ME_ID, papa, 2, "family"); link(ME_ID, hugo, 2, "family");
  link(maman, papa, 1, "partner"); link(maman, hugo, 1, "family"); link(papa, hugo, 4, "family");
  link(ME_ID, lea, 1, "friend"); link(lea, nora, 2, "friend"); link(lea, sam, 3);
  link(ME_ID, sam, 1, "friend"); link(sam, yanis, 2, "friend"); link(sam, alex, 3); link(yanis, alex, 3);
  link(ME_ID, ines, 2, "study"); link(ines, tom, 2, "study"); link(tom, emma, 3, "study"); link(ines, emma, 4);
  link(ME_ID, chloe, 2, "work"); link(chloe, marc, 3, "work"); link(chloe, julie, 2, "work"); link(marc, julie, 5, "work");
  link(ME_ID, paul, 3); link(hugo, nora, 1, "partner"); link(ME_ID, zoe, 3);
  return data;
}
