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
    if (action) el.querySelector("button").onclick = function (event) { event.stopPropagation(); action.run(); el.classList.remove("is-visible"); };
    el.onclick = function () { el.classList.remove("is-visible"); };
    // popover : passe au-dessus des fenêtres ouvertes (couche supérieure)
    if (el.showPopover) { try { if (el.matches(":popover-open")) el.hidePopover(); el.showPopover(); } catch (e) { /* ancien navigateur */ } }
    void el.offsetWidth;
    el.classList.add("is-visible");
    clearTimeout(this.toast_timer);
    this.toast_timer = setTimeout(function () { el.classList.remove("is-visible"); }, action ? 3000 : 1500);
  }

  /*
   * openDialog — Ouvre la boîte de dialogue avec un contenu HTML.
   * Entrée : html (string). Sortie : élément conteneur.
   */
  openDialog(html) {
    this.dialog_body.innerHTML = html;
    if (!this.dialog.open) this.dialog.showModal();
    // le focus va sur la boîte elle-même : aucun champ n'est sélectionné, donc pas de clavier sur téléphone
    this.dialog.setAttribute("tabindex", "-1");
    this.dialog.focus();
    this.dialog.scrollTop = 0;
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
        store.ensureGroup(name);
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
   * feelingOptionsHtml — Options <select> des 5 crans de ressenti.
   * Entrée : selected (1-5). Sortie : string HTML.
   */
  feelingOptionsHtml(selected) {
    return FEELINGS.map(function (f) {
      return "<option value='" + f.value + "'" + (f.value === Number(selected) ? " selected" : "") + ">" + escapeHtml(f.name) + "</option>";
    }).join("");
  }

  /*
   * natureOptionsHtml — Options <select> de la nature d'une liaison.
   * Entrée : selected (string). Sortie : string HTML.
   */
  natureOptionsHtml(selected) {
    return LINK_NATURES.map(function (n) {
      return "<option value='" + n.id + "'" + (n.id === (selected || "") ? " selected" : "") + ">" + escapeHtml(n.name) + "</option>";
    }).join("");
  }

  /*
   * feelingSliderHtml — Barre à tirer à 5 crans (vert → rouge).
   * Entrée : name (string, attribut name), value (1-5), key (string, identifiant data-key). Sortie : string HTML.
   */
  feelingSliderHtml(name, value, key) {
    const feeling = getFeeling(value);
    return "<div class='feeling' style='--c:" + feeling.color + "'>" +
      "<input type='range' min='1' max='5' step='1' name='" + name + "' value='" + feeling.value + "'" + (key ? " data-key='" + escapeHtml(key) + "'" : "") +
      " aria-label='Ressenti'>" +
      "<div class='feeling-scale'><span>S'apprécient</span><span>Se connaissent</span><span>Se détestent</span></div>" +
      "<output>" + escapeHtml(feeling.name) + "</output></div>";
  }

  /*
   * bindFeelingSliders — Met à jour couleur et texte des barres quand on les tire.
   * Entrée : root (HTMLElement), on_change(key, value) optionnel. Sortie : aucune.
   */
  bindFeelingSliders(root, on_change) {
    root.querySelectorAll(".feeling input[type='range']").forEach(function (range) {
      range.addEventListener("input", function () {
        const feeling = getFeeling(range.value);
        const box = range.closest(".feeling");
        box.style.setProperty("--c", feeling.color);
        box.querySelector("output").textContent = feeling.name;
        if (on_change) on_change(range.dataset.key, feeling.value);
      });
    });
  }

  /*
   * avatarHtml — Photo ronde (ou initiales) d'une personne.
   * Entrée : id, name (string), size ("big" | "small"). Sortie : string HTML.
   */
  avatarHtml(id, name, size) {
    const photo = id ? this.store.photos.get(id) : "";
    const initials = (name || "?").split(/\s+/).map(function (w) { return w.charAt(0); }).join("").slice(0, 2).toUpperCase();
    return "<div class='avatar avatar-" + (size || "big") + "'>" +
      (photo ? "<img src='" + photo + "' alt=''>" : "<span>" + escapeHtml(initials) + "</span>") + "</div>";
  }

  /*
   * photoPickerHtml — Bloc photo : aperçu + bouton pour choisir une image du téléphone.
   * Entrée : id (string ou null pour une nouvelle personne), name (string). Sortie : string HTML.
   */
  photoPickerHtml(id, name) {
    const has_photo = id && this.store.photos.get(id);
    return "<div class='photo-picker'>" + this.avatarHtml(id, name, "big") +
      "<div class='photo-actions'><label class='button-like'>" + (has_photo ? "Changer la photo" : "Choisir une photo") +
      "<input type='file' accept='image/*' data-photo-input hidden></label>" +
      (has_photo ? "<button type='button' class='danger small' data-photo-remove>Retirer</button>" : "") + "</div></div>";
  }

  /*
   * bindPhotoPicker — Gère le choix d'une photo (recadrage + compression).
   * Entrée : root (HTMLElement), on_change(data_url) appelé avec la nouvelle photo ("" si retirée). Sortie : aucune.
   */
  bindPhotoPicker(root, on_change) {
    const self = this;
    const input = root.querySelector("[data-photo-input]");
    if (input) input.addEventListener("change", function () {
      const file = input.files[0];
      if (!file) return;
      input.value = ""; // pour pouvoir rechoisir la même image
      openCropper(file).then(function (data_url) {
        if (!data_url) return;
        const avatar = root.querySelector(".photo-picker .avatar");
        if (avatar) avatar.innerHTML = "<img src='" + data_url + "' alt=''>";
        on_change(data_url);
      }).catch(function () { self.toast("Image illisible"); });
    });
    const remove = root.querySelector("[data-photo-remove]");
    if (remove) remove.onclick = function () { on_change(""); };
  }

  /*
   * statusText — Phrase décrivant le statut de contact d'une personne.
   * Entrée : person. Sortie : string HTML.
   */
  statusText(person) {
    const status = this.store.getStatus(person);
    const rule = this.store.getSettings().contact[person.circle];
    const circle = getCircle(person.circle);
    if (status === "none") {
      return rule && (rule.green || rule.red) ? "Pas encore de date de contact." : "Pas de suivi pour le cercle " + escapeHtml(circle.name) + ".";
    }
    return "<b style='color:" + CONTACT_STATUS[status].color + "'>" + CONTACT_STATUS[status].name + "</b> · vert jusqu'à " + rule.green +
      " j, rouge à partir de " + rule.red + " j (cercle " + escapeHtml(circle.name) + ")";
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
        this.photoPickerHtml(null, "") +
        "<label>Nom<input name='name' required autocomplete='off' placeholder='Prénom Nom'></label>" +
        "<div class='field-label'>Proximité (cercle de Dunbar)</div>" + this.circlePickerHtml("circle", preset.circle || (this.store.data.people.length < 5 ? 1 : 3)) +
        "<div class='field-label'>Groupes</div>" + this.groupChipsHtml([]) +
        "<div class='row'><label>Connaît / lié à<input name='linked' list='id-datalist-people' placeholder='(optionnel) Moi, Léa…' value='" +
          escapeHtml(linked ? linked.name : "") + "'></label>" +
        "<label>Ressenti<select name='feeling'>" + this.feelingOptionsHtml(2) + "</select></label></div>" +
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
    let new_photo = "";
    this.bindPhotoPicker(form_one, function (data_url) { new_photo = data_url; });
    form_one.addEventListener("submit", function (evt) {
      evt.preventDefault();
      const is_again = evt.submitter && evt.submitter.name === "again";
      const name = form_one.elements.name.value.trim();
      if (!name) return;
      const target = self.findPersonByName(form_one.elements.linked.value);
      const person = createPerson({
        name: name, circle: Number(form_one.elements.circle.value), groups: read_groups(), met: form_one.elements.met.value.trim()
      });
      if (new_photo) self.store.photos.set(person.id, new_photo);
      self.store.update("add-person", function (data) {
        data.people.push(person);
        if (target) data.links.push(createLink(target.id, person.id, form_one.elements.feeling.value));
      });
      if (form_one.elements.linked.value.trim() && !target) self.toast("« " + form_one.elements.linked.value + " » introuvable : lien non créé.");
      else self.toast(name + " ajouté·e");
      if (is_again) {
        form_one.elements.name.value = "";
        form_one.elements.met.value = "";
        new_photo = "";
        form_one.querySelector(".photo-picker .avatar").innerHTML = "<span>?</span>";
        root.querySelector("#id-datalist-people").innerHTML = self.personOptionsHtml();
        form_one.elements.name.focus();
      } else {
        self.closeDialog();
        // on attend la fin de l'animation de placement avant de centrer sur la nouvelle personne
        setTimeout(function () { self.graph.focusNode(person.id); self.showPerson(person.id); }, 600);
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
          if (is_link_me) data.links.push(createLink(ME_ID, p.id, 3));
          if (is_link_all) for (let j = 0; j < i; j++) data.links.push(createLink(people[j].id, p.id, 3));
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
   * relationsHtml — Liste des relations d'une personne.
   * Entrée : id (string), is_editable (boolean : affiche le bouton de modification). Sortie : string HTML.
   */
  relationsHtml(id, is_editable) {
    const store = this.store;
    const links = store.getLinksOf(id).slice().sort(function (a, b) { return a.feeling - b.feeling; });
    if (!links.length) return "<li class='muted'>Aucune liaison. Reste appuyé sur une personne pour la relier.</li>";
    return links.map(function (l) {
      const other = store.getPerson(l.source === id ? l.target : l.source);
      if (!other) return "";
      const feeling = getFeeling(l.feeling);
      const nature = l.nature ? getNature(l.nature).name + " · " : "";
      return "<li><button class='rel' data-goto='" + other.id + "'><i style='background:" + feeling.color + "'></i>" + escapeHtml(other.name) +
        "<small>" + escapeHtml(nature + feeling.name) + "</small></button>" +
        (is_editable ? "<button class='icon' data-edit-link='" + l.id + "' title='Modifier la liaison' aria-label='Modifier la liaison'>✎</button>" : "") + "</li>";
    }).join("");
  }

  /*
   * bindRelations — Rend la liste des relations cliquable (aller à la personne / modifier la liaison).
   * Entrée : root (HTMLElement). Sortie : aucune.
   */
  bindRelations(root) {
    const self = this;
    root.querySelectorAll("[data-goto]").forEach(function (b) {
      b.onclick = function () { self.graph.focusNode(b.dataset.goto); self.showPerson(b.dataset.goto); };
    });
    root.querySelectorAll("[data-edit-link]").forEach(function (b) {
      b.onclick = function () { self.openLinkEditor(b.dataset.editLink); };
    });
  }

  /*
   * openPanel — Affiche le panneau latéral avec un contenu.
   * Entrée : html (string). Sortie : élément panneau.
   */
  openPanel(html) {
    this.panel.innerHTML = html;
    this.panel.hidden = false;
    this.panel.scrollTop = 0;
    document.body.classList.add("has-panel");
    const self = this;
    const close = this.panel.querySelector("[data-close-panel]");
    if (close) close.onclick = function () { self.hidePanel(); self.graph.clearFocus(); };
    return this.panel;
  }

  /*
   * showPerson — Fiche d'une personne en LECTURE SEULE, avec un bouton « Modifier » en bas.
   * Entrée : id. Sortie : aucune.
   */
  showPerson(id) {
    const self = this;
    const person = this.store.getPerson(id);
    if (!person) return this.hidePanel();
    this.current_id = id;
    this.panel_mode = "view";
    const is_me = id === ME_ID;
    const count = this.store.getLinksOf(id).length;
    const status = is_me ? "none" : this.store.getStatus(person);
    let html = "<div class='panel-head'><div class='head-id' style='--ring:" + CONTACT_STATUS[status].color + "'>" +
      this.avatarHtml(id, person.name, "big") + "<h2>" + escapeHtml(person.name) + "</h2></div>" +
      "<button class='icon' data-close-panel title='Fermer' aria-label='Fermer'>✕</button></div>";

    if (is_me) {
      html += "<p class='muted'>C'est toi, au centre de la carte.</p>";
    } else {
      const circle = getCircle(person.circle);
      const birthday_days = daysToBirthday(person.birthday);
      const store = this.store;
      const facts = [];
      if (person.met) facts.push(["Rencontre", escapeHtml(person.met)]);
      if (person.birthday) facts.push(["Anniversaire", escapeHtml(this.formatBirthday(person.birthday)) +
        (birthday_days !== null && birthday_days <= 30 ? " <span class='pill'>dans " + birthday_days + " j</span>" : "")]);
      if (person.phone) facts.push(["Téléphone", "<a href='tel:" + escapeHtml(person.phone) + "'>" + escapeHtml(person.phone) + "</a>"]);
      if (person.email) facts.push(["E-mail", "<a href='mailto:" + escapeHtml(person.email) + "'>" + escapeHtml(person.email) + "</a>"]);
      html +=
        "<div class='tags'><span class='circle-tag' style='--c:" + circle.color + "'>" + circle.id + " · " + escapeHtml(circle.name) + "</span>" +
          person.groups.map(function (g) { return "<span class='group-tag' style='--c:" + store.getGroupColor(g) + "'>" + escapeHtml(g) + "</span>"; }).join("") +
        "</div>" +
        "<div class='contact-box status-" + status + "'>" +
          "<div class='contact-line'><i class='status-dot'></i><div><b>Dernier contact :</b> " + escapeHtml(formatAgo(person.last_contact)) +
          "<br><small>" + this.statusText(person) + "</small></div></div>" +
          "<div class='contact-edit'><input type='date' data-last-contact max='" + todayIso() + "' value='" + escapeHtml(person.last_contact) + "' aria-label='Date du dernier contact'>" +
          "<button class='small primary' data-contact-today>Aujourd'hui</button></div></div>" +
        (facts.length ? "<dl class='facts'>" + facts.map(function (f) { return "<dt>" + f[0] + "</dt><dd>" + f[1] + "</dd>"; }).join("") + "</dl>" : "") +
        (person.notes ? "<div class='field-label'>Notes</div><p class='notes'>" + escapeHtml(person.notes) + "</p>" : "");
    }

    html += "<div class='field-label'>Relations (" + count + ")</div><ul class='relations'>" + this.relationsHtml(id, false) + "</ul>" +
      "<button class='primary wide' data-edit>Modifier</button>";

    const panel = this.openPanel(html);
    this.bindRelations(panel);
    panel.querySelector("[data-edit]").onclick = function () { self.editPerson(id); };
    // seule chose modifiable depuis la fiche : la date du dernier contact
    const set_contact = function (iso) {
      self.store.update("contacted", function () { self.store.getPerson(id).last_contact = iso; });
      self.showPerson(id);
    };
    const date_input = panel.querySelector("[data-last-contact]");
    if (date_input) {
      date_input.addEventListener("change", function () { set_contact(date_input.value); });
      panel.querySelector("[data-contact-today]").onclick = function () { set_contact(todayIso()); self.toast("Contact noté"); };
    }
    this.graph.centerOn(id);
  }

  /*
   * formatBirthday — Affiche un anniversaire en JJ/MM(/AAAA).
   * Entrée : birthday (MM-JJ ou AAAA-MM-JJ). Sortie : string.
   */
  formatBirthday(birthday) {
    const parts = birthday.split("-");
    if (parts.length === 2) return parts[1] + "/" + parts[0];
    if (parts.length === 3) return parts[2] + "/" + parts[1] + "/" + parts[0];
    return birthday;
  }

  /*
   * editPerson — Fiche d'une personne en MODIFICATION (sauvegarde automatique).
   * Entrée : id. Sortie : aucune.
   */
  editPerson(id) {
    const self = this;
    const store = this.store;
    const person = store.getPerson(id);
    if (!person) return this.hidePanel();
    this.current_id = id;
    this.panel_mode = "edit";
    const is_me = id === ME_ID;
    const count = store.getLinksOf(id).length;

    let html = "<div class='panel-head'><input class='name-input' name='name' value='" + escapeHtml(person.name) + "' aria-label='Nom'>" +
      "<button class='icon' data-close-panel title='Fermer' aria-label='Fermer'>✕</button></div>";

    html += this.photoPickerHtml(id, person.name);
    if (!is_me) {
      const circle = getCircle(person.circle);
      html +=
        "<div class='field-label'>Cercle · <span class='muted'>" + escapeHtml(circle.hint) + "</span></div>" + this.circlePickerHtml("circle", person.circle) +
        "<div class='field-label'>Groupes</div>" + this.groupChipsHtml(person.groups) +
        "<label>Anniversaire<input name='birthday' placeholder='JJ/MM' value='" + escapeHtml(person.birthday ? this.formatBirthday(person.birthday) : "") + "'></label>" +
        "<div class='row'><label>Téléphone<input type='tel' name='phone' value='" + escapeHtml(person.phone) + "'></label>" +
        "<label>E-mail<input type='email' name='email' value='" + escapeHtml(person.email) + "'></label></div>" +
        "<label>Comment vous vous êtes connus<input name='met' value='" + escapeHtml(person.met) + "'></label>" +
        "<label>Notes<textarea name='notes' rows='4' placeholder='Centres d&#39;intérêt, enfants, projets, cadeaux…'>" + escapeHtml(person.notes) + "</textarea></label>";
    }

    html += "<div class='field-label'>Relations (" + count + ")</div><ul class='relations'>" + this.relationsHtml(id, true) + "</ul>" +
      "<div class='panel-actions'><button data-add-linked>Ajouter une personne liée</button>" +
      (is_me ? "" : "<button class='danger' data-delete>Supprimer</button>") + "</div>" +
      "<button class='primary wide' data-done>Terminé</button>";

    const panel = this.openPanel(html);

    this.bindPhotoPicker(panel, function (data_url) {
      store.setPhoto(id, data_url);
      self.editPerson(id);
    });
    panel.querySelectorAll("input[name], textarea[name]").forEach(function (input) {
      if (input.name === "circle") return;
      input.addEventListener("change", function () {
        let value = input.value.trim();
        if (input.name === "birthday") value = self.normalizeBirthday(value);
        if (input.name === "name" && !value) { input.value = person.name; return; }
        store.update("edit", function () { store.getPerson(id)[input.name] = value; });
      });
    });
    panel.querySelectorAll("input[name='circle']").forEach(function (radio) {
      radio.addEventListener("change", function () {
        store.update("edit-circle", function () { store.getPerson(id).circle = Number(radio.value); });
        self.editPerson(id);
      });
    });
    if (!is_me) {
      this.bindGroupChips(panel, function (groups) {
        store.update("edit-groups", function () { store.getPerson(id).groups = groups; });
      });
      panel.querySelector("[data-delete]").onclick = function () { self.deletePerson(id); };
    }
    this.bindRelations(panel);
    panel.querySelector("[data-add-linked]").onclick = function () { self.openAddPerson({ linked_to: id }); };
    panel.querySelector("[data-done]").onclick = function () {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      self.showPerson(id);
    };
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
    document.body.classList.remove("has-panel");
  }

  /*
   * refreshPanel — Rafraîchit le panneau après une modification externe (annuler…).
   * Entrée : aucune. Sortie : aucune.
   */
  refreshPanel() {
    if (this.current_id && !this.panel.hidden) {
      if (!this.store.getPerson(this.current_id)) this.hidePanel();
      else if (this.panel_mode === "edit") this.editPerson(this.current_id);
      else this.showPerson(this.current_id);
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
   * saveLinks — Crée ou met à jour plusieurs liaisons depuis une même personne (mode liaison).
   * Entrée : source (id), targets ([{ id, feeling }]). Sortie : aucune.
   */
  saveLinks(source, targets) {
    if (!targets.length) return;
    this.store.update("add-link", function (data) {
      targets.forEach(function (t) {
        const existing = data.links.find(function (l) {
          return (l.source === source && l.target === t.id) || (l.source === t.id && l.target === source);
        });
        if (existing) existing.feeling = t.feeling;
        else data.links.push(createLink(source, t.id, t.feeling));
      });
    });
  }

  /*
   * renderLinkMode — Bandeau et panneau du mode liaison (une barre par personne choisie).
   * Entrée : aucune. Sortie : aucune.
   */
  renderLinkMode() {
    const self = this;
    const graph = this.graph;
    const bar = document.getElementById("id-div-linkbar");
    document.body.classList.toggle("is-link-mode", graph.is_link_mode);
    if (!graph.is_link_mode) {
      bar.hidden = true;
      if (this.panel_mode === "link") this.hidePanel();
      return;
    }
    const source = this.store.getPerson(graph.link_source);
    document.getElementById("id-p-linkbar-text").innerHTML = "<b>Mode liaison · " + escapeHtml(source ? source.name : "") + "</b><br>" +
      "Touchez une ou plusieurs autres personnes pour les relier.";
    document.getElementById("id-button-link-validate").disabled = !graph.link_targets.length;
    bar.hidden = false;

    if (!graph.link_targets.length) {
      if (this.panel_mode === "link" || !this.panel.hidden) this.hidePanel();
      return;
    }
    this.panel_mode = "link";
    this.current_id = null;
    const store = this.store;
    const html = "<div class='panel-head'><h2>Liaisons de " + escapeHtml(source.name) + "</h2></div>" +
      "<p class='muted'>Règle le ressenti de chaque liaison.</p>" +
      graph.link_targets.map(function (t) {
        const person = store.getPerson(t.id);
        return "<div class='link-row'><div class='link-row-head'><b>" + escapeHtml(person ? person.name : "?") + "</b>" +
          "<button class='icon' data-remove-target='" + t.id + "' title='Retirer' aria-label='Retirer'>✕</button></div>" +
          self.feelingSliderHtml("feeling_" + t.id, t.feeling, t.id) + "</div>";
      }).join("");
    const panel = this.openPanel(html);
    this.bindFeelingSliders(panel, function (key, value) { graph.setTargetFeeling(key, value); });
    panel.querySelectorAll("[data-remove-target]").forEach(function (b) {
      b.onclick = function () { graph.toggleLinkTarget(b.dataset.removeTarget); };
    });
  }

  /*
   * openLinkEditor — Modifier le ressenti, la nature et la note d'une liaison.
   * Entrée : link_id. Sortie : aucune.
   */
  openLinkEditor(link_id) {
    const self = this;
    const store = this.store;
    const link = store.data.links.find(function (l) { return l.id === link_id; });
    if (!link) return;
    const a = store.getPerson(link.source);
    const b = store.getPerson(link.target);
    const root = this.openDialog(
      "<h2>" + escapeHtml(a.name) + " · " + escapeHtml(b.name) + "</h2>" +
      "<form id='id-form-link'>" +
        "<div class='field-label'>Ressenti</div>" + this.feelingSliderHtml("feeling", link.feeling) +
        "<label>Nature de la relation<select name='nature'>" + this.natureOptionsHtml(link.nature) + "</select></label>" +
        "<label>Note<input name='note' value='" + escapeHtml(link.note) + "' placeholder='Ex : colocs en 2022'></label>" +
        "<div class='actions'><button type='button' class='danger' data-delete-link>Supprimer la liaison</button>" +
        "<button type='button' data-close>Annuler</button><button type='submit' class='primary'>Enregistrer</button></div>" +
      "</form>"
    );
    this.bindFeelingSliders(root);
    const form = root.querySelector("form");
    form.addEventListener("submit", function (evt) {
      evt.preventDefault();
      store.update("edit-link", function (data) {
        const l = data.links.find(function (x) { return x.id === link_id; });
        if (!l) return;
        l.feeling = Number(form.elements.feeling.value);
        l.nature = form.elements.nature.value;
        l.note = form.elements.note.value.trim();
      });
      self.closeDialog();
      self.refreshPanel();
    });
    root.querySelector("[data-delete-link]").onclick = function () {
      store.update("delete-link", function (data) { data.links = data.links.filter(function (l) { return l.id !== link_id; }); });
      self.closeDialog();
      self.refreshPanel();
      self.toast("Liaison supprimée", { label: "Annuler", run: function () { store.undo(); } });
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
    const settings = store.getSettings();
    const rank = { red: 0, yellow: 1 };
    const overdue = people.filter(function (p) { return isOverdue(p, settings); }).sort(function (a, b) {
      return rank[store.getStatus(a)] - rank[store.getStatus(b)] || a.circle - b.circle;
    });
    const birthdays = people.map(function (p) { return { p: p, d: daysToBirthday(p.birthday) }; })
      .filter(function (x) { return x.d !== null && x.d <= 45; }).sort(function (a, b) { return a.d - b.d; });
    const connectors = people.filter(function (p) { return degree[p.id]; })
      .sort(function (a, b) { return degree[b.id] - degree[a.id]; }).slice(0, 8);
    const isolated = people.filter(function (p) { return !degree[p.id]; });
    const tensions = store.data.links.filter(function (l) { return l.feeling >= 4; });
    const item = function (p, extra) {
      return "<li><button class='rel' data-goto='" + p.id + "'><i style='background:" + getCircle(p.circle).color + "'></i>" +
        escapeHtml(p.name) + "<small>" + extra + "</small></button></li>";
    };
    const root = this.openDialog(
      "<h2>Ta vie sociale</h2>" +
      "<p class='muted'>" + people.length + " personnes · " + store.data.links.length + " liens</p>" +
      "<h3>Cercles de Dunbar</h3>" + bars +
      "<h3>À recontacter (" + overdue.length + ")</h3><ul class='relations'>" +
        (overdue.map(function (p) {
          return "<li><button class='rel' data-goto='" + p.id + "'><i style='background:" + CONTACT_STATUS[store.getStatus(p)].color + "'></i>" +
            escapeHtml(p.name) + "<small>" + escapeHtml(formatAgo(p.last_contact)) + "</small></button></li>";
        }).join("") || "<li class='muted'>Tout le monde est à jour 🎉</li>") + "</ul>" +
      "<h3>Anniversaires à venir</h3><ul class='relations'>" +
        (birthdays.map(function (x) { return item(x.p, x.d === 0 ? "aujourd'hui 🎂" : "dans " + x.d + " j"); }).join("") || "<li class='muted'>Aucun dans les 45 jours (ou pas encore renseignés).</li>") + "</ul>" +
      "<h3>Super-connecteurs</h3><p class='muted'>Les personnes qui relient le plus de monde dans ton réseau.</p><ul class='relations'>" +
        (connectors.map(function (p) { return item(p, degree[p.id] + " liens"); }).join("") || "<li class='muted'>Relie des personnes entre elles pour les voir ici.</li>") + "</ul>" +
      (tensions.length ? "<h3>Tensions (" + tensions.length + ")</h3><ul class='relations'>" + tensions.map(function (l) {
        const a = store.getPerson(l.source), b = store.getPerson(l.target);
        return a && b ? "<li><button class='rel' data-goto='" + b.id + "'><i style='background:" + getFeeling(l.feeling).color + "'></i>" +
          escapeHtml(a.name) + " · " + escapeHtml(b.name) + "<small>" + escapeHtml(getFeeling(l.feeling).name) + "</small></button></li>" : "";
      }).join("") + "</ul>" : "") +
      (isolated.length ? "<h3>Liées seulement à toi (" + isolated.length + ")</h3><p class='muted'>Qui connaissent-elles ? Ajoute des liens pour enrichir la carte.</p><ul class='relations'>" +
        isolated.slice(0, 30).map(function (p) { return item(p, getCircle(p.circle).name); }).join("") + "</ul>" : "") +
      "<div class='actions'><button class='primary' data-close>Fermer</button></div>"
    );
    root.querySelectorAll("[data-goto]").forEach(function (b) {
      b.onclick = function () {
        self.closeDialog();
        self.graph.focusNode(b.dataset.goto);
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
    const graph = this.graph;
    const used = new Set();
    store.data.people.forEach(function (p) { (p.groups.length ? p.groups : [NO_GROUP]).forEach(function (g) { used.add(g); }); });
    const groups = store.getAllGroups().filter(function (g) { return used.has(g); }).concat(used.has(NO_GROUP) ? [NO_GROUP] : []);
    const counts = { green: 0, yellow: 0, red: 0, none: 0 };
    store.data.people.forEach(function (p) { counts[store.getStatus(p)]++; });
    const root = this.openDialog(
      "<h2>Filtrer</h2>" +
      "<h3>Contact</h3>" +
      "<button type='button' class='primary small' data-only-overdue>Seulement à recontacter (" + (counts.red + counts.yellow) + ")</button>" +
      "<div class='chips' data-role='status' style='margin-top:10px'>" + ["red", "yellow", "green", "none"].map(function (k) {
        return "<button class='chip" + (graph.hidden_statuses.has(k) ? "" : " is-on") + "' data-status='" + k + "' style='--c:" + CONTACT_STATUS[k].color + "'>" +
          escapeHtml(CONTACT_STATUS[k].name) + " (" + counts[k] + ")</button>";
      }).join("") + "</div>" +
      "<h3>Groupes</h3>" +
      (groups.length ? "<div class='chips' data-role='group'>" + groups.map(function (g) {
        return "<button class='chip" + (graph.hidden_groups.has(g) ? "" : " is-on") + "' data-group='" + escapeHtml(g) + "' style='--c:" +
          (g === NO_GROUP ? "#868e96" : store.getGroupColor(g)) + "'>" + escapeHtml(g) + "</button>";
      }).join("") + "</div>" : "<p class='muted'>Aucun groupe pour l'instant.</p>") +
      "<div class='actions'><button data-all>Tout afficher</button><button class='primary' data-close>OK</button></div>"
    );
    const apply = function () {
      const statuses = new Set();
      root.querySelectorAll("[data-status]:not(.is-on)").forEach(function (c) { statuses.add(c.dataset.status); });
      const hidden_groups = new Set();
      root.querySelectorAll("[data-group]:not(.is-on)").forEach(function (c) { hidden_groups.add(c.dataset.group); });
      graph.hidden_statuses = statuses;
      graph.setHiddenGroups(hidden_groups);
      self.updateBanner();
    };
    root.querySelectorAll(".chip").forEach(function (chip) {
      chip.onclick = function () { chip.classList.toggle("is-on"); apply(); };
    });
    root.querySelector("[data-only-overdue]").onclick = function () {
      root.querySelectorAll("[data-status]").forEach(function (c) {
        c.classList.toggle("is-on", c.dataset.status === "red" || c.dataset.status === "yellow");
      });
      apply();
      self.closeDialog();
      graph.fitPeople();
    };
    root.querySelector("[data-all]").onclick = function () {
      root.querySelectorAll(".chip").forEach(function (c) { c.classList.add("is-on"); });
      apply();
    };
  }

  /*
   * clearFilters — Retire tous les filtres (groupes et contact).
   * Entrée : aucune. Sortie : aucune.
   */
  clearFilters() {
    this.graph.hidden_statuses = new Set();
    this.graph.setHiddenGroups(new Set());
    this.updateBanner();
  }

  /*
   * updateBanner — Bandeau d'état (filtres actifs).
   * Entrée : aucune. Sortie : aucune.
   */
  updateBanner() {
    const banner = document.getElementById("id-div-banner");
    const graph = this.graph;
    const parts = [];
    const statuses = graph.hidden_statuses;
    if (statuses.size === 2 && statuses.has("green") && statuses.has("none")) parts.push("À recontacter uniquement");
    else if (statuses.size) parts.push(statuses.size + " statut(s) masqué(s)");
    if (graph.hidden_groups.size) parts.push(graph.hidden_groups.size + " groupe(s) masqué(s)");
    const is_active = parts.length > 0;
    banner.innerHTML = is_active ? "Filtre : " + escapeHtml(parts.join(" · ")) + " <button data-banner='filter'>Tout afficher</button>" : "";
    banner.hidden = !is_active;
    document.getElementById("id-button-filter").classList.toggle("is-active", is_active);
    const self = this;
    const button = banner.querySelector("[data-banner]");
    if (button) button.onclick = function () { self.clearFilters(); };
  }

  /*
   * openSettings — Paramètres : délais de contact par cercle (vert / rouge), personnes sans date, anneau.
   * Entrée : aucune. Sortie : aucune.
   */
  openSettings() {
    const self = this;
    const store = this.store;
    const settings = store.getSettings();
    const root = this.openDialog(
      "<h2>Paramètres</h2>" +
      "<h3>Délais avant de recontacter</h3>" +
      "<p class='muted'>Pour chaque cercle : l'anneau reste <b style='color:" + CONTACT_STATUS.green.color + "'>vert</b> jusqu'au premier délai, " +
      "devient <b style='color:" + CONTACT_STATUS.yellow.color + "'>jaune</b> ensuite, puis <b style='color:" + CONTACT_STATUS.red.color + "'>rouge</b> " +
      "à partir du second. Mets 0 et 0 pour ne pas suivre un cercle.</p>" +
      "<form id='id-form-settings'><div class='settings-grid'><span></span><span class='muted'>Vert jusqu'à (j)</span><span class='muted'>Rouge à partir de (j)</span>" +
      CIRCLES.map(function (c) {
        const rule = settings.contact[c.id];
        return "<span class='settings-circle' style='--c:" + c.color + "'><i></i>" + escapeHtml(c.name) + "</span>" +
          "<input type='number' inputmode='numeric' min='0' max='9999' name='green_" + c.id + "' value='" + rule.green + "' aria-label='" + escapeHtml(c.name) + " : vert jusqu&#39;à'>" +
          "<input type='number' inputmode='numeric' min='0' max='9999' name='red_" + c.id + "' value='" + rule.red + "' aria-label='" + escapeHtml(c.name) + " : rouge à partir de'>";
      }).join("") + "</div>" +
      "<h3>Personnes suivies sans date de contact</h3>" +
      "<select name='no_date'>" + [["none", "Gris (pas encore de suivi)"], ["yellow", "Jaune"], ["red", "Rouge"]].map(function (o) {
        return "<option value='" + o[0] + "'" + (settings.no_date === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
      }).join("") + "</select>" +
      "<label class='check'><input type='checkbox' name='show_ring'" + (settings.show_ring ? " checked" : "") + "> Afficher l'anneau de couleur autour des personnes</label>" +
      "<button type='button' class='small' data-defaults>Remettre les délais par défaut</button>" +
      "<h3>Groupes</h3>" +
      "<p class='muted'>Renomme, change la couleur (touche la pastille) ou supprime un groupe. Un renommage s'applique à toutes les personnes du groupe ; " +
      "une suppression retire le groupe des personnes (bouton « Annuler » juste après l&#39;enregistrement).</p>" +
      "<div class='groups-editor'>" + store.getAllGroups().map(function (name) {
        const count = store.data.people.filter(function (p) { return p.groups.indexOf(name) !== -1; }).length;
        return self.groupRowHtml(name, store.getGroupColor(name), count);
      }).join("") + "</div>" +
      "<button type='button' data-add-group>+ Ajouter un groupe</button>" +
      "<div class='actions'>" +
      "<button type='button' data-close>Annuler</button><button type='submit' class='primary'>Enregistrer</button></div></form>"
    );
    const form = root.querySelector("form");
    const editor = root.querySelector(".groups-editor");
    editor.addEventListener("click", function (evt) {
      const remove = evt.target.closest("[data-remove-group]");
      if (remove) remove.closest(".group-row").remove();
    });
    root.querySelector("[data-add-group]").onclick = function () {
      const used = new Set(Array.from(editor.querySelectorAll("input[type='color']")).map(function (i) { return i.value; }));
      const color = GROUP_PALETTE.find(function (c) { return !used.has(c); }) || GROUP_PALETTE[0];
      editor.insertAdjacentHTML("beforeend", self.groupRowHtml("", color, 0));
      editor.lastElementChild.querySelector("input[type='text']").focus();
    };
    root.querySelector("[data-defaults]").onclick = function () {
      CIRCLES.forEach(function (c) {
        form.elements["green_" + c.id].value = DEFAULT_SETTINGS.contact[c.id].green;
        form.elements["red_" + c.id].value = DEFAULT_SETTINGS.contact[c.id].red;
      });
      form.elements.no_date.value = DEFAULT_SETTINGS.no_date;
      form.elements.show_ring.checked = DEFAULT_SETTINGS.show_ring;
    };
    form.addEventListener("submit", function (evt) {
      evt.preventDefault();
      const raw = { contact: {}, no_date: form.elements.no_date.value, show_ring: form.elements.show_ring.checked };
      CIRCLES.forEach(function (c) {
        raw.contact[c.id] = { green: form.elements["green_" + c.id].value, red: form.elements["red_" + c.id].value };
      });
      // Groupes : nouvelle liste, renommages et suppressions
      const groups = [];
      const renames = {};
      const kept = new Set();
      editor.querySelectorAll(".group-row").forEach(function (row) {
        const name = row.querySelector("input[type='text']").value.trim().slice(0, 30);
        const original = row.dataset.original;
        if (!name) return;
        if (original) { kept.add(original); if (original !== name) renames[original] = name; }
        if (!groups.some(function (g) { return g.name === name; })) groups.push({ name: name, color: row.querySelector("input[type='color']").value });
      });
      const deleted = new Set(store.getAllGroups().filter(function (g) { return !kept.has(g); }));
      store.update("settings", function (data) {
        data.settings = normalizeSettings(raw);
        data.groups = groups;
        data.people.forEach(function (p) {
          const next = [];
          p.groups.forEach(function (g) {
            if (deleted.has(g)) return;
            const name = renames[g] || g;
            if (next.indexOf(name) === -1) next.push(name);
          });
          p.groups = next;
        });
      });
      if (self.graph.hidden_groups.size) { self.graph.hidden_groups = new Set(); self.graph.applyFilters(); self.updateBanner(); }
      self.closeDialog();
      self.refreshPanel();
      self.toast("Paramètres enregistrés", { label: "Annuler", run: function () { store.undo(); } });
    });
  }

  /*
   * groupRowHtml — Ligne d'édition d'un groupe (couleur, nom, nombre de personnes, suppression).
   * Entrée : name (string, "" pour un nouveau), color (hex), count (number). Sortie : string HTML.
   */
  groupRowHtml(name, color, count) {
    return "<div class='group-row' data-original='" + escapeHtml(name) + "'>" +
      "<input type='color' value='" + escapeHtml(color) + "' aria-label='Couleur du groupe'>" +
      "<input type='text' maxlength='30' value='" + escapeHtml(name) + "' placeholder='Nom du groupe' aria-label='Nom du groupe'>" +
      "<small class='muted'>" + count + " pers.</small>" +
      "<button type='button' class='icon' data-remove-group title='Supprimer le groupe' aria-label='Supprimer le groupe'>✕</button></div>";
  }

  /*
   * openHelp — Explique le modèle utilisé.
   * Entrée : aucune. Sortie : aucune.
   */
  openHelp() {
    this.openDialog(
      "<h2>Le modèle : cercles de Dunbar et liaisons</h2>" +
      "<p>L'anthropologue Robin Dunbar a montré que nos relations s'organisent en <b>couches</b> d'environ 5, 15, 50, 150 et 500 personnes : " +
      "plus on s'éloigne du centre, plus le lien est faible et moins on se voit.</p>" +
      "<ul class='help-list'>" + CIRCLES.map(function (c) {
        return "<li><i style='background:" + c.color + "'></i><b>" + c.id + ". " + escapeHtml(c.name) + "</b> (~" + c.limit + ") — " + escapeHtml(c.hint) +
          "</li>";
      }).join("") + "</ul>" +
      "<p>Par-dessus, Social dessine les <b>liaisons</b> entre les personnes, colorées selon le ressenti :</p>" +
      "<ul class='help-list'>" + FEELINGS.map(function (f) {
        return "<li><i style='background:" + f.color + "'></i>" + escapeHtml(f.name) + "</li>";
      }).join("") + "</ul>" +
      "<h3>Anneau de contact</h3><p>L'anneau autour de chaque personne indique quand tu l'as contactée pour la dernière fois : " +
      "<b style='color:" + CONTACT_STATUS.green.color + "'>vert</b> à jour, <b style='color:" + CONTACT_STATUS.yellow.color + "'>jaune</b> bientôt, " +
      "<b style='color:" + CONTACT_STATUS.red.color + "'>rouge</b> à recontacter. Les délais de chaque cercle se règlent dans <b>Menu → Paramètres</b>. " +
      "Note la date d'un contact directement depuis la fiche de la personne.</p>" +
      "<h3>Utilisation</h3><ul class='help-list'>" +
      "<li><b>Toucher</b> une personne : voir sa fiche. Le bouton <b>Modifier</b> en bas permet de la changer.</li>" +
      "<li><b>Rester appuyé</b> sur une personne : mode liaison. Touche une ou plusieurs autres personnes, règle chaque barre, puis <b>Valider</b>.</li>" +
      "<li>Toucher une liaison : modifier son ressenti, sa nature ou la supprimer.</li>" +
      "<li>Double-toucher une personne : ajouter quelqu'un de lié à elle.</li>" +
      "<li>Clavier : <b>N</b> ajouter · <b>/</b> rechercher · <b>F</b> recentrer · <b>Ctrl+Z</b> annuler · <b>Échap</b> fermer.</li></ul>" +
      "<h3>Confidentialité</h3><p>Tout est stocké <b>uniquement sur cet appareil</b> (rien n'est envoyé sur Internet). " +
      "Pense à faire « Sauvegarder (JSON) » de temps en temps, et à importer ce fichier pour passer d'un appareil à l'autre.</p>" +
      "<div class='actions'><button class='primary' data-close>Compris</button></div>"
    );
  }

}
