/*
 * model.js — Le modèle de données de Social.
 *
 * Modèle : cercles de Dunbar (proximité émotionnelle) + graphe typé (qui connaît qui).
 *  - Chaque personne appartient à UN cercle (1 = intime … 5 = réseau).
 *  - Chaque personne peut avoir plusieurs groupes (Famille, Travail, Études…).
 *  - Les liens relient deux personnes (ou toi et une personne) avec un type et une force.
 */

/* Cercles de Dunbar : taille théorique, fréquence de contact conseillée (jours). */
const CIRCLES = [
  { id: 1, name: "Intime",        limit: 5,    contact_days: 7,   color: "#ff6b8b", hint: "Les personnes vers qui tu te tournes en cas de crise." },
  { id: 2, name: "Proches",       limit: 15,   contact_days: 30,  color: "#ffa94d", hint: "Les amis très proches, la famille proche." },
  { id: 3, name: "Amis",          limit: 50,   contact_days: 90,  color: "#ffd43b", hint: "Tu les inviterais à une grande fête." },
  { id: 4, name: "Connaissances", limit: 150,  contact_days: 365, color: "#69db7c", hint: "Tu sais qui ils sont et ce qui vous lie." },
  { id: 5, name: "Réseau",        limit: 500,  contact_days: 0,   color: "#74c0fc", hint: "Les visages et noms que tu reconnais." }
];

/* Types de liens entre deux personnes. */
const LINK_TYPES = [
  { id: "family",   name: "Famille",       color: "#ff8787", style: "solid"  },
  { id: "partner",  name: "Couple",        color: "#f06595", style: "solid"  },
  { id: "friend",   name: "Amitié",        color: "#ffd43b", style: "solid"  },
  { id: "work",     name: "Travail",       color: "#4dabf7", style: "solid"  },
  { id: "study",    name: "Études",        color: "#9775fa", style: "solid"  },
  { id: "know",     name: "Se connaissent", color: "#adb5bd", style: "dashed" },
  { id: "conflict", name: "Tension",       color: "#fa5252", style: "dotted" }
];

/* Groupes proposés par défaut (l'utilisateur peut en créer d'autres librement). */
const DEFAULT_GROUPS = ["Famille", "Amis", "Travail", "Études", "Sport", "Voisins", "En ligne"];

/* Palette pour colorer automatiquement les groupes. */
const GROUP_PALETTE = ["#ff8787", "#ffd43b", "#4dabf7", "#9775fa", "#63e6be", "#ffa94d", "#f783ac", "#a9e34b", "#66d9e8", "#e599f7"];

const ME_ID = "me";
const SCHEMA_VERSION = 1;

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
    group_colors: {}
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
 * createLink — Construit un lien entre deux nœuds.
 * Entrée : source (id), target (id), type (id de LINK_TYPES), strength (1-3).
 * Sortie : objet lien.
 */
function createLink(source, target, type, strength) {
  return { id: createId("l"), source: source, target: target, type: type || "know", strength: strength || 2, note: "" };
}

/*
 * getCircle — Retourne la définition d'un cercle.
 * Entrée : id (1-5). Sortie : objet cercle.
 */
function getCircle(id) {
  return CIRCLES.find(function (c) { return c.id === Number(id); }) || CIRCLES[2];
}

/*
 * getLinkType — Retourne la définition d'un type de lien.
 * Entrée : id (string). Sortie : objet type.
 */
function getLinkType(id) {
  return LINK_TYPES.find(function (t) { return t.id === id; }) || LINK_TYPES[5];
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
 * isOverdue — Indique si on devrait recontacter la personne selon son cercle.
 * Entrée : person. Sortie : boolean.
 */
function isOverdue(person) {
  const circle = getCircle(person.circle);
  if (!circle.contact_days) return false;
  const days = daysSince(person.last_contact);
  return days === null ? person.circle <= 2 : days > circle.contact_days;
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
  const known_ids = new Set([ME_ID]);
  raw.people.forEach(function (p) {
    if (!p || !p.name) return;
    const person = createPerson(p);
    person.circle = Math.min(5, Math.max(1, Number(person.circle) || 3));
    person.groups = Array.isArray(person.groups) ? person.groups.filter(Boolean) : [];
    if (known_ids.has(person.id)) person.id = createId("p");
    known_ids.add(person.id);
    data.people.push(person);
  });
  (raw.links || []).forEach(function (l) {
    if (!l || !known_ids.has(l.source) || !known_ids.has(l.target) || l.source === l.target) return;
    const link = Object.assign(createLink(l.source, l.target, l.type, l.strength), l);
    data.links.push(link);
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
  const link = function (a, b, type, strength) { data.links.push(createLink(a, b, type, strength)); };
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

  link(ME_ID, maman, "family", 3); link(ME_ID, papa, "family", 3); link(ME_ID, hugo, "family", 3);
  link(maman, papa, "partner", 3); link(maman, hugo, "family", 3); link(papa, hugo, "family", 3);
  link(ME_ID, lea, "friend", 3); link(lea, nora, "friend", 2); link(lea, sam, "know", 1);
  link(ME_ID, sam, "friend", 3); link(sam, yanis, "friend", 2); link(sam, alex, "know", 1); link(yanis, alex, "know", 1);
  link(ME_ID, ines, "study", 2); link(ines, tom, "study", 2); link(tom, emma, "study", 1); link(ines, emma, "know", 1);
  link(ME_ID, chloe, "work", 2); link(chloe, marc, "work", 2); link(chloe, julie, "work", 2); link(marc, julie, "conflict", 1);
  link(ME_ID, paul, "know", 1); link(hugo, nora, "partner", 3); link(ME_ID, zoe, "know", 1);
  return data;
}
