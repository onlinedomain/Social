/*
 * ui.js — Panneau latéral, boîtes de dialogue et notifications.
 */

/*
 * escapeHtml — Échappe un texte pour l'insérer dans du HTML.
 * Entrée : text (any). Sortie : string sûre.
 */
function escapeHtml(text) {
  return String(text == null ? "" : text).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

/*
 * todayIso — Date du jour au format AAAA-MM-JJ.
 * Entrée : aucune. Sortie : string.
 */
function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/*
 * formatAgo — « il y a 12 j » à partir d'une date.
 * Entrée : iso (string). Sortie : string.
 */
function formatAgo(iso) {
  const days = daysSince(iso);
  if (days === null) return "jamais noté";
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return "hier";
  if (days < 60) return "il y a " + days + " j";
  if (days < 730) return "il y a " + Math.round(days / 30) + " mois";
  return "il y a " + Math.round(days / 365) + " ans";
}

class Ui {
  /*
   * constructor — Prépare les éléments d'interface.
   * Entrée : store (Store), graph (GraphView). Sortie : instance de Ui.
   */
  constructor(store, graph) {
    this.store = store;
    this.graph = graph;
    this.panel = document.getElementById("id-panel-side");
    this.dialog = document.getElementById("id-dialog-main");
    this.dialog_body = document.getElementById("id-div-dialog-body");
    this.toast_el = document.getElementById("id-div-toast");
    this.current_id = null;
    this.toast_timer = null;
    const self = this;
    this.dialog.addEventListener("click", function (evt) {
      if (evt.target === self.dialog) self.closeDialog();
    });
  }

  /*
   * toast — Affiche un court message.
   * Entrée : message (string), action (optionnel { label, run }). Sortie : aucune.
   */
  toast(message, action) {
    const el = this.toast_el;
    el.innerHTML = "<span>" + escapeHtml(message) + "</span>" + (action ? "<button>" + escapeHtml(action.label) + "</button>" : "");
    if (action) el.querySelector("button").onclick = function () { action.run(); el.classList.remove("is-visible"); };
    el.classList.add("is-visible");
    clearTimeout(this.toast_timer);
    this.toast_timer = setTimeout(function () { el.classList.remove("is-visible"); }, action ? 6000 : 2600);
  }

  /*
   * openDialog — Ouvre la boîte de dialogue avec un contenu HTML.
   * Entrée : html (string). Sortie : élément conteneur.
   */
  openDialog(html) {
    this.dialog_body.innerHTML = html;
    if (!this.dialog.open) this.dialog.showModal();
    const self = this;
    this.dialog_body.querySelectorAll("[data-close]").forEach(function (b) { b.onclick = function () { self.closeDialog(); }; });
    return this.dialog_body;
  }

  /*
   * closeDialog — Ferme la boîte de dialogue.
   * Entrée : aucune. Sortie : aucune.
   */
  closeDialog() {
    if (this.dialog.open) this.dialog.close();
  }

  /*
   * circlePickerHtml — Sélecteur de cercle (boutons radio).
   * Entrée : name (string), selected (1-5). Sortie : string HTML.
   */
  circlePickerHtml(name, selected) {
    return "<div class='circle-picker'>" + CIRCLES.map(function (c) {
      return "<label title='" + escapeHtml(c.hint) + "' style='--c:" + c.color + "'><input type='radio' name='" + name + "' value='" + c.id + "'" +
        (c.id === Number(selected) ? " checked" : "") + "><span><b>" + c.id + "</b> " + escapeHtml(c.name) + "</span></label>";
    }).join("") + "</div>";
  }

  /*
   * groupChipsHtml — Liste de groupes cliquables.
   * Entrée : selected (tableau de strings). Sortie : string HTML.
   */
  groupChipsHtml(selected) {
    const store = this.store;
    const all = store.getAllGroups();
    selected.forEach(function (g) { if (all.indexOf(g) === -1) all.push(g); });
    return "<div class='chips' data-role='groups'>" + all.map(function (g) {
      return "<button type='button' class='chip" + (selected.indexOf(g) !== -1 ? " is-on" : "") + "' style='--c:" + store.getGroupColor(g) +
        "' data-group='" + escapeHtml(g) + "'>" + escapeHtml(g) + "</button>";
    }).join("") + "<input class='chip-new' placeholder='+ groupe' maxlength='30'></div>";
  }

  /*
   * bindGroupChips — Rend les chips de groupes interactives.
   * Entrée : root (HTMLElement), onChange(groups) optionnel. Sortie : fonction qui retourne les groupes sélectionnés.
   */
  bindGroupChips(root, on_change) {
    const box = root.querySelector("[data-role='groups']");
    const store = this.store;
    const read = function () {
      return Array.from(box.querySelectorAll(".chip.is-on")).map(function (b) { return b.dataset.group; });
    };
    box.addEventListener("click", function (evt) {
      const chip = evt.target.closest(".chip");
      if (!chip) return;
      chip.classList.toggle("is-on");
      if (on_change) on_change(read());
    });
    const input = box.querySelector(".chip-new");
    input.addEventListener("keydown", function (evt) {
      if (evt.key !== "Enter" && evt.key !== ",") return;
      evt.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      let chip = box.querySelector(".chip[data-group='" + CSS.escape(name) + "']");
      if (!chip) {
        chip = document.createElement("button");
        chip.type = "button";
        chip.className = "chip";
        chip.dataset.group = name;
        chip.textContent = name;
        chip.style.setProperty("--c", store.getGroupColor(name));
        box.insertBefore(chip, input);
      }
      chip.classList.add("is-on");
      input.value = "";
      if (on_change) on_change(read());
    });
    return read;
  }

  /*
   * personOptionsHtml — Options <datalist> avec toutes les personnes.
   * Entrée : exclude_id (string). Sortie : string HTML.
   */
  personOptionsHtml(exclude_id) {
    const list = [this.store.data.me].concat(this.store.data.people.slice().sort(function (a, b) { return a.name.localeCompare(b.name, "fr"); }));
    return list.filter(function (p) { return p.id !== exclude_id; })
      .map(function (p) { return "<option value='" + escapeHtml(p.name) + "'></option>"; }).join("");
  }

  /*
   * findPersonByName — Retrouve une personne par son nom exact (insensible à la casse).
   * Entrée : name (string). Sortie : personne ou undefined.
   */
  findPersonByName(name) {
    const key = (name || "").trim().toLowerCase();
    if (!key) return undefined;
    if ((this.store.data.me.name || "moi").toLowerCase() === key || key === "moi") return this.store.data.me;
    return this.store.data.people.find(function (p) { return p.name.toLowerCase() === key; });
  }

  /*
   * linkTypeOptionsHtml — Options du type de lien.
   * Entrée : selected (string). Sortie : string HTML.
   */
  linkTypeOptionsHtml(selected) {
    return LINK_TYPES.map(function (t) {
      return "<option value='" + t.id + "'" + (t.id === selected ? " selected" : "") + ">" + escapeHtml(t.name) + "</option>";
    }).join("");
  }

  /* ------------------------------------------------------------------ */
  /* Ajouter une personne                                                */
  /* ------------------------------------------------------------------ */

  /*
   * openAddPerson — Dialogue d'ajout (une personne ou plusieurs d'un coup).
   * Entrée : preset ({ circle, linked_to }) optionnel. Sortie : aucune.
   */
  openAddPerson(preset) {
    preset = preset || {};
    const self = this;
    const linked = preset.linked_to ? this.store.getPerson(preset.linked_to) : null;
    const root = this.openDialog(
      "<h2>Ajouter</h2>" +
      "<div class='tabs'><button class='is-active' data-tab='one'>Une personne</button><button data-tab='many'>Plusieurs d'un coup</button></div>" +
      "<form id='id-form-add-one' data-pane='one'>" +
        "<label>Nom<input name='name' required autocomplete='off' placeholder='Prénom Nom'></label>" +
        "<div class='field-label'>Proximité (cercle de Dunbar)</div>" + this.circlePickerHtml("circle", preset.circle || (this.store.data.people.length < 5 ? 1 : 3)) +
        "<div class='field-label'>Groupes</div>" + this.groupChipsHtml([]) +
        "<div class='row'><label>Connaît / lié à<input name='linked' list='id-datalist-people' placeholder='(optionnel) Moi, Léa…' value='" +
          escapeHtml(linked ? linked.name : "") + "'></label>" +
        "<label>Type de lien<select name='type'>" + this.linkTypeOptionsHtml("friend") + "</select></label></div>" +
        "<label>Comment vous vous êtes connus<input name='met' placeholder='Lycée, soirée chez Léa, LinkedIn…'></label>" +
        "<datalist id='id-datalist-people'>" + this.personOptionsHtml() + "</datalist>" +
        "<div class='actions'><button type='button' data-close>Fermer</button>" +
        "<button type='submit' name='again' value='1'>Ajouter + suivant</button><button type='submit' class='primary'>Ajouter</button></div>" +
      "</form>" +
      "<form id='id-form-add-many' data-pane='many' hidden>" +
        "<p class='muted'>Un nom par ligne. Idéal pour construire vite une carte géante.<br>Astuce : <code>Nom ; groupe1, groupe2</code></p>" +
        "<textarea name='names' rows='8' placeholder='Léa\nTom ; Études\nChloé ; Travail, Sport'></textarea>" +
        "<div class='field-label'>Cercle pour toutes ces personnes</div>" + this.circlePickerHtml("circle_many", 4) +
        "<label><input type='checkbox' name='link_me' checked> Les relier à moi</label>" +
        "<label><input type='checkbox' name='link_all'> Ils se connaissent tous entre eux</label>" +
        "<div class='actions'><button type='button' data-close>Fermer</button><button type='submit' class='primary'>Tout ajouter</button></div>" +
      "</form>"
    );

    root.querySelectorAll(".tabs button").forEach(function (b) {
      b.onclick = function () {
        root.querySelectorAll(".tabs button").forEach(function (x) { x.classList.toggle("is-active", x === b); });
        root.querySelectorAll("[data-pane]").forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.tab; });
      };
    });

    const form_one = root.querySelector("#id-form-add-one");
    const read_groups = this.bindGroupChips(form_one);
    form_one.name.focus();
    form_one.addEventListener("submit", function (evt) {
      evt.preventDefault();
      const is_again = evt.submitter && evt.submitter.name === "again";
      const name = form_one.elements.name.value.trim();
      if (!name) return;
      const target = self.findPersonByName(form_one.elements.linked.value);
      const person = createPerson({
        name: name, circle: Number(form_one.elements.circle.value), groups: read_groups(), met: form_one.elements.met.value.trim()
      });
      self.store.update("add-person", function (data) {
        data.people.push(person);
        if (target) data.links.push(createLink(target.id, person.id, form_one.elements.type.value, 2));
      });
      if (form_one.elements.linked.value.trim() && !target) self.toast("« " + form_one.elements.linked.value + " » introuvable : lien non créé.");
      else self.toast(name + " ajouté·e");
      if (is_again) {
        form_one.elements.name.value = "";
        form_one.elements.met.value = "";
        root.querySelector("#id-datalist-people").innerHTML = self.personOptionsHtml();
        form_one.elements.name.focus();
      } else {
        self.closeDialog();
        self.graph.focusNode(person.id);
        self.showPerson(person.id);
      }
    });

    const form_many = root.querySelector("#id-form-add-many");
    form_many.addEventListener("submit", function (evt) {
      evt.preventDefault();
      const circle = Number(form_many.elements.circle_many.value);
      const lines = form_many.elements.names.value.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) return;
      const people = lines.map(function (line) {
        const parts = line.split(";");
        const groups = (parts[1] || "").split(",").map(function (g) { return g.trim(); }).filter(Boolean);
        return createPerson({ name: parts[0].trim(), circle: circle, groups: groups });
      });
      const is_link_me = form_many.elements.link_me.checked;
      const is_link_all = form_many.elements.link_all.checked;
      self.store.update("add-many", function (data) {
        people.forEach(function (p, i) {
          data.people.push(p);
          if (is_link_me) data.links.push(createLink(ME_ID, p.id, "know", 1));
          if (is_link_all) for (let j = 0; j < i; j++) data.links.push(createLink(people[j].id, p.id, "know", 1));
        });
      });
      self.closeDialog();
      self.hidePanel();
      self.graph.clearFocus();
      self.toast(people.length + " personnes ajoutées");
    });
  }

  /* ------------------------------------------------------------------ */
  /* Panneau d'une personne                                              */
  /* ------------------------------------------------------------------ */

  /*
   * showPerson — Ouvre le panneau d'édition d'une personne (ou de « Moi »).
   * Entrée : id. Sortie : aucune.
   */
  showPerson(id) {
    const self = this;
    const store = this.store;
    const person = store.getPerson(id);
    if (!person) return this.hidePanel();
    this.current_id = id;
    const is_me = id === ME_ID;
    const links = store.getLinksOf(id);

    const relations_html = links.length ? links.map(function (l) {
      const other = store.getPerson(l.source === id ? l.target : l.source);
      const type = getLinkType(l.type);
      if (!other) return "";
      return "<li><button class='rel' data-goto='" + other.id + "'><i style='background:" + type.color + "'></i>" + escapeHtml(other.name) +
        "<small>" + escapeHtml(type.name) + " · " + "●".repeat(l.strength) + "</small></button>" +
        "<button class='icon' data-edit-link='" + l.id + "' title='Modifier le lien'>✎</button></li>";
    }).join("") : "<li class='muted'>Aucun lien pour l'instant.</li>";

    let html = "<div class='panel-head'><input class='name-input' name='name' value='" + escapeHtml(person.name) + "' aria-label='Nom'>" +
      "<button class='icon' data-close-panel title='Fermer'>✕</button></div>";

    if (is_me) {
      html += "<p class='muted'>C'est toi, au centre de la carte.</p>";
    } else {
      const circle = getCircle(person.circle);
      const birthday_days = daysToBirthday(person.birthday);
      html +=
        "<div class='field-label'>Cercle · <span class='muted'>" + escapeHtml(circle.hint) + "</span></div>" + this.circlePickerHtml("circle", person.circle) +
        "<div class='field-label'>Groupes</div>" + this.groupChipsHtml(person.groups) +
        "<div class='contact-box" + (isOverdue(person) ? " is-overdue" : "") + "'>" +
          "<div><b>Dernier contact :</b> " + escapeHtml(formatAgo(person.last_contact)) +
          (isOverdue(person) ? "<br><small>À recontacter (cercle " + escapeHtml(circle.name) + " : tous les " + circle.contact_days + " j)</small>" : "") + "</div>" +
          "<button class='primary small' data-contacted>Contacté aujourd'hui</button></div>" +
        "<div class='row'><label>Dernier contact<input type='date' name='last_contact' value='" + escapeHtml(person.last_contact) + "'></label>" +
        "<label>Anniversaire" + (birthday_days !== null && birthday_days <= 30 ? " 🎂 J-" + birthday_days : "") +
        "<input name='birthday' placeholder='JJ/MM ou AAAA-MM-JJ' value='" + escapeHtml(person.birthday) + "'></label></div>" +
        "<div class='row'><label>Téléphone<input type='tel' name='phone' value='" + escapeHtml(person.phone) + "'></label>" +
        "<label>E-mail<input type='email' name='email' value='" + escapeHtml(person.email) + "'></label></div>" +
        "<div class='quick-links'>" +
          (person.phone ? "<a href='tel:" + escapeHtml(person.phone) + "'>📞 Appeler</a><a href='sms:" + escapeHtml(person.phone) + "'>💬 SMS</a>" : "") +
          (person.email ? "<a href='mailto:" + escapeHtml(person.email) + "'>✉️ Mail</a>" : "") + "</div>" +
        "<label>Comment vous vous êtes connus<input name='met' value='" + escapeHtml(person.met) + "'></label>" +
        "<label>Notes<textarea name='notes' rows='4' placeholder='Centres d&#39;intérêt, enfants, projets, cadeaux…'>" + escapeHtml(person.notes) + "</textarea></label>";
    }

    html += "<div class='field-label'>Relations (" + links.length + ")</div><ul class='relations'>" + relations_html + "</ul>" +
      "<div class='connect-box'><input name='connect' list='id-datalist-panel' placeholder='Relier à… (nom)'>" +
      "<select name='connect_type'>" + this.linkTypeOptionsHtml(is_me ? "friend" : "know") + "</select>" +
      "<button data-connect>Relier</button><datalist id='id-datalist-panel'>" + this.personOptionsHtml(id) + "</datalist></div>" +
      "<div class='panel-actions'><button data-add-linked>+ Personne liée</button>" +
      (is_me ? "" : "<button class='danger' data-delete>Supprimer</button>") + "</div>";

    this.panel.innerHTML = html;
    this.panel.hidden = false;
    const panel = this.panel;

    // Sauvegarde automatique des champs texte.
    panel.querySelectorAll("input[name], textarea[name]").forEach(function (input) {
      if (["connect", "circle"].indexOf(input.name) !== -1) return;
      input.addEventListener("change", function () {
        let value = input.value.trim();
        if (input.name === "birthday") value = self.normalizeBirthday(value);
        if (input.name === "name" && !value) { input.value = person.name; return; }
        store.update("edit", function () {
          const target = store.getPerson(id);
          target[input.name] = value;
        });
        if (input.name === "birthday" || input.name === "last_contact" || input.name === "phone" || input.name === "email") self.showPerson(id);
      });
    });
    panel.querySelectorAll("input[name='circle']").forEach(function (radio) {
      radio.addEventListener("change", function () {
        store.update("edit-circle", function () { store.getPerson(id).circle = Number(radio.value); });
        self.showPerson(id);
      });
    });
    if (!is_me) {
      this.bindGroupChips(panel, function (groups) {
        store.update("edit-groups", function () { store.getPerson(id).groups = groups; });
      });
      panel.querySelector("[data-contacted]").onclick = function () {
        store.update("contacted", function () { store.getPerson(id).last_contact = todayIso(); });
        self.toast("Contact noté ✔");
        self.showPerson(id);
      };
      panel.querySelector("[data-delete]").onclick = function () { self.deletePerson(id); };
    }
    panel.querySelector("[data-close-panel]").onclick = function () { self.hidePanel(); self.graph.clearFocus(); };
    panel.querySelectorAll("[data-goto]").forEach(function (b) {
      b.onclick = function () { self.graph.focusNode(b.dataset.goto); self.graph.centerOn(b.dataset.goto); self.showPerson(b.dataset.goto); };
    });
    panel.querySelectorAll("[data-edit-link]").forEach(function (b) {
      b.onclick = function () { self.openLinkEditor(b.dataset.editLink); };
    });
    panel.querySelector("[data-add-linked]").onclick = function () { self.openAddPerson({ linked_to: id }); };
    const connect = function () {
      const other = self.findPersonByName(panel.querySelector("[name='connect']").value);
      if (!other || other.id === id) { self.toast("Personne introuvable"); return; }
      const type = panel.querySelector("[name='connect_type']").value;
      self.addOrUpdateLink(id, other.id, type, 2);
      self.showPerson(id);
      self.graph.focusNode(id);
    };
    panel.querySelector("[data-connect]").onclick = connect;
    panel.querySelector("[name='connect']").addEventListener("keydown", function (evt) { if (evt.key === "Enter") connect(); });
  }

  /*
   * normalizeBirthday — Convertit JJ/MM(/AAAA) en MM-JJ ou AAAA-MM-JJ.
   * Entrée : value (string). Sortie : string normalisée (ou valeur d'origine).
   */
  normalizeBirthday(value) {
    const fr = value.match(/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{4}))?$/);
    if (fr && !/^\d{4}/.test(value)) {
      const dd = fr[1].padStart(2, "0");
      const mm = fr[2].padStart(2, "0");
      return fr[3] ? fr[3] + "-" + mm + "-" + dd : mm + "-" + dd;
    }
    return value;
  }

  /*
   * hidePanel — Ferme le panneau latéral.
   * Entrée : aucune. Sortie : aucune.
   */
  hidePanel() {
    this.panel.hidden = true;
    this.current_id = null;
  }

  /*
   * refreshPanel — Rafraîchit le panneau après une modification externe (annuler…).
   * Entrée : aucune. Sortie : aucune.
   */
  refreshPanel() {
    if (this.current_id && !this.panel.hidden) {
      if (this.store.getPerson(this.current_id)) this.showPerson(this.current_id);
      else this.hidePanel();
    }
  }

  /*
   * deletePerson — Supprime une personne et ses liens (annulable).
   * Entrée : id. Sortie : aucune.
   */
  deletePerson(id) {
    const store = this.store;
    const person = store.getPerson(id);
    store.update("delete-person", function (data) {
      data.people = data.people.filter(function (p) { return p.id !== id; });
      data.links = data.links.filter(function (l) { return l.source !== id && l.target !== id; });
    });
    this.hidePanel();
    this.graph.clearFocus();
    this.toast(person.name + " supprimé·e", { label: "Annuler", run: function () { store.undo(); } });
  }

  /* ------------------------------------------------------------------ */
  /* Liens                                                               */
  /* ------------------------------------------------------------------ */

  /*
   * addOrUpdateLink — Crée un lien ou met à jour le lien existant entre deux personnes.
   * Entrée : a, b (ids), type (string), strength (1-3). Sortie : id du lien.
   */
  addOrUpdateLink(a, b, type, strength) {
    const existing = this.store.data.links.find(function (l) {
      return (l.source === a && l.target === b) || (l.source === b && l.target === a);
    });
    if (existing) {
      this.store.update("edit-link", function () { existing.type = type; existing.strength = strength; });
      return existing.id;
    }
    const link = createLink(a, b, type, strength);
    this.store.update("add-link", function (data) { data.links.push(link); });
    return link.id;
  }

  /*
   * openLinkPair — Dialogue après avoir choisi deux personnes en mode « Relier ».
   * Entrée : a, b (ids). Sortie : aucune.
   */
  openLinkPair(a, b) {
    const existing = this.store.data.links.find(function (l) {
      return (l.source === a && l.target === b) || (l.source === b && l.target === a);
    });
    if (existing) return this.openLinkEditor(existing.id);
    const id = this.addOrUpdateLink(a, b, a === ME_ID || b === ME_ID ? "friend" : "know", 2);
    this.openLinkEditor(id, true);
  }

  /*
   * openLinkEditor — Modifier le type, la force et la note d'un lien.
   * Entrée : link_id, is_new (boolean). Sortie : aucune.
   */
  openLinkEditor(link_id, is_new) {
    const self = this;
    const store = this.store;
    const link = store.data.links.find(function (l) { return l.id === link_id; });
    if (!link) return;
    const a = store.getPerson(link.source);
    const b = store.getPerson(link.target);
    const root = this.openDialog(
      "<h2>" + escapeHtml(a.name) + " ↔ " + escapeHtml(b.name) + "</h2>" +
      "<form id='id-form-link'>" +
        "<div class='field-label'>Type de relation</div><div class='type-picker'>" + LINK_TYPES.map(function (t) {
          return "<label style='--c:" + t.color + "'><input type='radio' name='type' value='" + t.id + "'" + (t.id === link.type ? " checked" : "") +
            "><span>" + escapeHtml(t.name) + "</span></label>";
        }).join("") + "</div>" +
        "<div class='field-label'>Force du lien</div><div class='type-picker'>" + [1, 2, 3].map(function (s) {
          return "<label style='--c:#7c5cff'><input type='radio' name='strength' value='" + s + "'" + (s === link.strength ? " checked" : "") +
            "><span>" + ["Faible", "Moyen", "Fort"][s - 1] + "</span></label>";
        }).join("") + "</div>" +
        "<label>Note<input name='note' value='" + escapeHtml(link.note) + "' placeholder='Ex : colocs en 2022'></label>" +
        "<div class='actions'><button type='button' class='danger' data-delete-link>Supprimer le lien</button>" +
        "<button type='submit' class='primary'>" + (is_new ? "OK" : "Enregistrer") + "</button></div>" +
      "</form>"
    );
    const form = root.querySelector("form");
    form.addEventListener("submit", function (evt) {
      evt.preventDefault();
      store.update("edit-link", function (data) {
        const l = data.links.find(function (x) { return x.id === link_id; });
        if (!l) return;
        l.type = form.elements.type.value;
        l.strength = Number(form.elements.strength.value);
        l.note = form.elements.note.value.trim();
      });
      self.closeDialog();
      self.refreshPanel();
    });
    root.querySelector("[data-delete-link]").onclick = function () {
      store.update("delete-link", function (data) { data.links = data.links.filter(function (l) { return l.id !== link_id; }); });
      self.closeDialog();
      self.refreshPanel();
      self.toast("Lien supprimé", { label: "Annuler", run: function () { store.undo(); } });
    };
  }

  /* ------------------------------------------------------------------ */
  /* Statistiques, filtres, aide                                         */
  /* ------------------------------------------------------------------ */

  /*
   * openStats — Statistiques par cercle, personnes à recontacter, anniversaires, connecteurs.
   * Entrée : aucune. Sortie : aucune.
   */
  openStats() {
    const self = this;
    const store = this.store;
    const people = store.data.people;
    const degree = {};
    store.data.links.forEach(function (l) {
      if (l.source !== ME_ID && l.target !== ME_ID) {
        degree[l.source] = (degree[l.source] || 0) + 1;
        degree[l.target] = (degree[l.target] || 0) + 1;
      }
    });
    const bars = CIRCLES.map(function (c) {
      const count = people.filter(function (p) { return p.circle === c.id; }).length;
      const pct = Math.min(100, (count / c.limit) * 100);
      return "<div class='bar'><span style='color:" + c.color + "'>" + c.id + ". " + escapeHtml(c.name) + "</span>" +
        "<div class='track'><div style='width:" + pct + "%;background:" + c.color + "'></div></div>" +
        "<b>" + count + "</b><small>/ " + c.limit + (count > c.limit ? " ⚠" : "") + "</small></div>";
    }).join("");
    const overdue = people.filter(isOverdue).sort(function (a, b) { return a.circle - b.circle; });
    const birthdays = people.map(function (p) { return { p: p, d: daysToBirthday(p.birthday) }; })
      .filter(function (x) { return x.d !== null && x.d <= 45; }).sort(function (a, b) { return a.d - b.d; });
    const connectors = people.filter(function (p) { return degree[p.id]; })
      .sort(function (a, b) { return degree[b.id] - degree[a.id]; }).slice(0, 8);
    const isolated = people.filter(function (p) { return !degree[p.id]; });
    const item = function (p, extra) {
      return "<li><button class='rel' data-goto='" + p.id + "'><i style='background:" + getCircle(p.circle).color + "'></i>" +
        escapeHtml(p.name) + "<small>" + extra + "</small></button></li>";
    };
    const root = this.openDialog(
      "<h2>Ta vie sociale</h2>" +
      "<p class='muted'>" + people.length + " personnes · " + store.data.links.length + " liens</p>" +
      "<h3>Cercles de Dunbar</h3>" + bars +
      "<h3>À recontacter (" + overdue.length + ")</h3><ul class='relations'>" +
        (overdue.map(function (p) { return item(p, formatAgo(p.last_contact)); }).join("") || "<li class='muted'>Tout le monde est à jour 🎉</li>") + "</ul>" +
      "<h3>Anniversaires à venir</h3><ul class='relations'>" +
        (birthdays.map(function (x) { return item(x.p, x.d === 0 ? "aujourd'hui 🎂" : "dans " + x.d + " j"); }).join("") || "<li class='muted'>Aucun dans les 45 jours (ou pas encore renseignés).</li>") + "</ul>" +
      "<h3>Super-connecteurs</h3><p class='muted'>Les personnes qui relient le plus de monde dans ton réseau.</p><ul class='relations'>" +
        (connectors.map(function (p) { return item(p, degree[p.id] + " liens"); }).join("") || "<li class='muted'>Relie des personnes entre elles pour les voir ici.</li>") + "</ul>" +
      (isolated.length ? "<h3>Liées seulement à toi (" + isolated.length + ")</h3><p class='muted'>Qui connaissent-elles ? Ajoute des liens pour enrichir la carte.</p><ul class='relations'>" +
        isolated.slice(0, 30).map(function (p) { return item(p, getCircle(p.circle).name); }).join("") + "</ul>" : "") +
      "<div class='actions'><button class='primary' data-close>Fermer</button></div>"
    );
    root.querySelectorAll("[data-goto]").forEach(function (b) {
      b.onclick = function () {
        self.closeDialog();
        self.graph.focusNode(b.dataset.goto);
        self.graph.centerOn(b.dataset.goto);
        self.showPerson(b.dataset.goto);
      };
    });
  }

  /*
   * openFilters — Choisir les groupes affichés.
   * Entrée : aucune. Sortie : aucune.
   */
  openFilters() {
    const self = this;
    const store = this.store;
    const used = new Set();
    store.data.people.forEach(function (p) { (p.groups.length ? p.groups : [NO_GROUP]).forEach(function (g) { used.add(g); }); });
    const groups = Array.from(used).sort(function (a, b) { return a.localeCompare(b, "fr"); });
    const hidden = this.graph.hidden_groups;
    const root = this.openDialog(
      "<h2>Groupes affichés</h2>" +
      (groups.length ? "<div class='chips'>" + groups.map(function (g) {
        return "<button class='chip" + (hidden.has(g) ? "" : " is-on") + "' data-group='" + escapeHtml(g) + "' style='--c:" +
          (g === NO_GROUP ? "#868e96" : store.getGroupColor(g)) + "'>" + escapeHtml(g) + "</button>";
      }).join("") + "</div>" : "<p class='muted'>Aucun groupe pour l'instant.</p>") +
      "<div class='actions'><button data-all>Tout afficher</button><button class='primary' data-close>OK</button></div>"
    );
    root.querySelectorAll(".chip").forEach(function (chip) {
      chip.onclick = function () {
        chip.classList.toggle("is-on");
        const next = new Set();
        root.querySelectorAll(".chip:not(.is-on)").forEach(function (c) { next.add(c.dataset.group); });
        self.graph.setHiddenGroups(next);
        self.updateBanner();
      };
    });
    root.querySelector("[data-all]").onclick = function () {
      root.querySelectorAll(".chip").forEach(function (c) { c.classList.add("is-on"); });
      self.graph.setHiddenGroups(new Set());
      self.updateBanner();
    };
  }

  /*
   * updateBanner — Bandeau d'état (mode Relier, filtre actif).
   * Entrée : aucune. Sortie : aucune.
   */
  updateBanner() {
    const banner = document.getElementById("id-div-banner");
    const parts = [];
    if (this.graph.is_link_mode) parts.push("🔗 Mode Relier : touche deux personnes pour les relier. <button data-banner='link'>Terminer</button>");
    if (this.graph.hidden_groups.size) parts.push("🏷️ Filtre actif (" + this.graph.hidden_groups.size + " groupe(s) masqué(s)). <button data-banner='filter'>Tout afficher</button>");
    banner.innerHTML = parts.join("<br>");
    banner.hidden = !parts.length;
    const self = this;
    banner.querySelectorAll("[data-banner]").forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.banner === "link") document.getElementById("id-button-link-mode").click();
        else { self.graph.setHiddenGroups(new Set()); self.updateBanner(); }
      };
    });
  }

  /*
   * openHelp — Explique le modèle utilisé.
   * Entrée : aucune. Sortie : aucune.
   */
  openHelp() {
    this.openDialog(
      "<h2>Le modèle : cercles de Dunbar + graphe</h2>" +
      "<p>L'anthropologue Robin Dunbar a montré que nos relations s'organisent en <b>couches</b> d'environ 5, 15, 50, 150 et 500 personnes : " +
      "plus on s'éloigne du centre, plus le lien est faible et moins on se voit.</p>" +
      "<ul class='help-list'>" + CIRCLES.map(function (c) {
        return "<li><i style='background:" + c.color + "'></i><b>" + c.id + ". " + escapeHtml(c.name) + "</b> (~" + c.limit + ") — " + escapeHtml(c.hint) +
          (c.contact_days ? " <small>Contact conseillé : tous les " + c.contact_days + " j.</small>" : "") + "</li>";
      }).join("") + "</ul>" +
      "<p>Par-dessus, Social ajoute un <b>graphe de liens</b> (comme les outils de cartographie de réseaux type Kumu) : qui connaît qui, " +
      "avec un type (famille, couple, travail…) et une force. Les <b>groupes</b> (Famille, Travail…) colorent le contour des bulles et occupent chacun " +
      "un secteur des cercles.</p>" +
      "<h3>Trois vues</h3><ul class='help-list'>" +
      "<li><b>Cercles</b> : toi au centre, chaque anneau = une couche de Dunbar.</li>" +
      "<li><b>Réseau</b> : disposition par forces, les amis communs se regroupent naturellement.</li>" +
      "<li><b>Groupes</b> : une bulle par groupe principal (le premier groupe d'une personne).</li></ul>" +
      "<h3>Raccourcis</h3><ul class='help-list'><li><b>N</b> ajouter · <b>L</b> relier · <b>/</b> rechercher · <b>F</b> recentrer · <b>Ctrl+Z</b> annuler · <b>Échap</b> fermer</li>" +
      "<li>Double-clic sur une personne : ajouter quelqu'un de lié à elle.</li></ul>" +
      "<h3>Confidentialité</h3><p>Tout est stocké <b>uniquement sur cet appareil</b> (rien n'est envoyé sur Internet). " +
      "Pense à faire « Sauvegarder (JSON) » de temps en temps, et à importer ce fichier pour passer d'un appareil à l'autre.</p>" +
      "<div class='actions'><button class='primary' data-close>Compris</button></div>"
    );
  }
}
