/*
 * lock.js — Verrouillage de l'application : code PIN + empreinte digitale / Face ID (WebAuthn).
 * Le réglage est gardé à part des données (clé LOCK_KEY), il n'est donc ni exporté ni importé.
 */

const LOCK_KEY = "social.lock.v1";
const LOCK_PIN_MIN = 4;
const LOCK_PIN_MAX = 6;
const LOCK_MAX_TRIES = 5;          // essais avant une pause forcée
const LOCK_PAUSE_MS = 30000;       // durée de la pause après trop d'erreurs
const LOCK_PBKDF2_ROUNDS = 150000;
const LOCK_DELAYS = [
  [0, "Dès que je quitte l'appli"],
  [60, "Après 1 minute en arrière-plan"],
  [300, "Après 5 minutes en arrière-plan"],
  [900, "Après 15 minutes en arrière-plan"],
  [-1, "Seulement quand l'appli est relancée"]
];
const LOCK_DEFAULT_DELAY = 60;

/*
 * bytesToBase64 — Convertit des octets en base64url.
 * Entrée : bytes (ArrayBuffer | Uint8Array). Sortie : string.
 */
function bytesToBase64(bytes) {
  const arr = new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < arr.length; i++) text += String.fromCharCode(arr[i]);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/*
 * base64ToBytes — Convertit du base64url en octets.
 * Entrée : text (string). Sortie : Uint8Array.
 */
function base64ToBytes(text) {
  const plain = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const arr = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) arr[i] = plain.charCodeAt(i);
  return arr;
}

/*
 * randomBytes — Octets aléatoires.
 * Entrée : count (number). Sortie : Uint8Array.
 */
function randomBytes(count) {
  return crypto.getRandomValues(new Uint8Array(count));
}

/*
 * hashPin — Empreinte PBKDF2 du code PIN (le code lui-même n'est jamais stocké).
 * Entrée : pin (string), salt (string base64url). Sortie : Promise<string base64url>.
 */
function hashPin(pin, salt) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"])
    .then(function (key) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", salt: base64ToBytes(salt), iterations: LOCK_PBKDF2_ROUNDS, hash: "SHA-256" }, key, 256);
    })
    .then(bytesToBase64);
}

/*
 * keypadHtml — Pavé numérique (évite le clavier du téléphone).
 * Entrée : aucune. Sortie : string HTML.
 */
function keypadHtml() {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "bio", "0", "del"];
  return "<div class='lock-dots'></div><div class='lock-keypad'>" + keys.map(function (k) {
    if (k === "del") return "<button type='button' data-key='del' aria-label='Effacer'>⌫</button>";
    if (k === "bio") return "<button type='button' data-key='bio' class='lock-bio' aria-label='Empreinte digitale' hidden>" + FINGERPRINT_SVG + "</button>";
    return "<button type='button' data-key='" + k + "'>" + k + "</button>";
  }).join("") + "</div>";
}

const FINGERPRINT_SVG = "<svg viewBox='0 0 24 24' width='28' height='28' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'>" +
  "<path d='M12 11v3.5a7 7 0 0 1-1.5 4.3'/><path d='M8.6 8.6A4 4 0 0 1 16 11v2a11 11 0 0 1-.7 3.9'/>" +
  "<path d='M8 11v1.5a8 8 0 0 1-1.6 4.8'/><path d='M5.3 6.4A8 8 0 0 1 20 11v1.5'/><path d='M4 11a8 8 0 0 1 .5-2.8'/>" +
  "<path d='M18.6 16.5c-.2 1-.5 2-.9 2.9'/></svg>";

/*
 * bindKeypad — Gère la saisie au pavé numérique.
 * Entrée : root (HTMLElement contenant keypadHtml), options {length, onComplete(pin), onBio()}.
 * Sortie : objet {clear(), shake()}.
 */
function bindKeypad(root, options) {
  let value = "";
  const dots = root.querySelector(".lock-dots");
  const length = options.length || LOCK_PIN_MAX;

  function render() {
    let html = "";
    const shown = Math.max(options.length || LOCK_PIN_MIN, value.length);
    for (let i = 0; i < shown; i++) html += "<i" + (i < value.length ? " class='is-on'" : "") + "></i>";
    dots.innerHTML = html;
  }
  function press(key) {
    if (key === "bio") { if (options.onBio) options.onBio(); return; }
    if (key === "del") value = value.slice(0, -1);
    else if (value.length < length) value += key;
    render();
    if (options.length && value.length === options.length) options.onComplete(value);
    else if (options.onChange) options.onChange(value);
  }
  root.querySelector(".lock-keypad").addEventListener("click", function (evt) {
    const btn = evt.target.closest("[data-key]");
    if (btn && !btn.disabled) press(btn.dataset.key);
  });
  root.addEventListener("keydown", function (evt) {
    if (/^[0-9]$/.test(evt.key)) press(evt.key);
    else if (evt.key === "Backspace") press("del");
    else if (evt.key === "Enter" && options.onEnter) options.onEnter(value);
  });
  render();
  return {
    clear: function () { value = ""; render(); },
    shake: function () { dots.classList.remove("is-shaking"); void dots.offsetWidth; dots.classList.add("is-shaking"); },
    value: function () { return value; }
  };
}

class AppLock {
  /*
   * constructor — Charge le réglage et verrouille tout de suite si besoin.
   * Entrée : aucune. Sortie : instance.
   */
  constructor() {
    this.config = this.loadConfig();
    this.is_locked = false;
    this.hidden_at = 0;
    this.tries = 0;
    this.paused_until = 0;
    this.dialog = null;
    const self = this;
    if (this.isEnabled()) this.lock(true);
    else document.documentElement.classList.remove("lock-pending");
    document.addEventListener("visibilitychange", function () { self.onVisibility(); });
  }

  /*
   * loadConfig — Lit le réglage enregistré.
   * Entrée : aucune. Sortie : objet {pin_hash, salt, pin_length, credential_id, delay} ou null.
   */
  loadConfig() {
    try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || null; } catch (e) { return null; }
  }

  /*
   * saveConfig — Enregistre (ou supprime) le réglage.
   * Entrée : config (objet | null). Sortie : aucune.
   */
  saveConfig(config) {
    this.config = config;
    if (config) localStorage.setItem(LOCK_KEY, JSON.stringify(config));
    else localStorage.removeItem(LOCK_KEY);
  }

  /*
   * isEnabled / hasBiometric — État du verrouillage.
   * Entrée : aucune. Sortie : boolean.
   */
  isEnabled() { return !!(this.config && this.config.pin_hash); }
  hasBiometric() { return !!(this.config && this.config.credential_id); }

  /*
   * isBiometricAvailable — L'appareil a-t-il un capteur (empreinte, Face ID, Windows Hello) ?
   * Entrée : aucune. Sortie : Promise<boolean>.
   */
  isBiometricAvailable() {
    if (!window.PublicKeyCredential || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return Promise.resolve(false);
    return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; });
  }

  /*
   * onVisibility — Note l'heure de mise en arrière-plan et reverrouille au retour si le délai est dépassé.
   * Entrée : aucune. Sortie : aucune.
   */
  onVisibility() {
    if (!this.isEnabled() || this.is_locked) return;
    if (document.visibilityState === "hidden") { this.hidden_at = Date.now(); return; }
    const delay = this.config.delay === undefined ? LOCK_DEFAULT_DELAY : this.config.delay;
    if (delay < 0 || !this.hidden_at) return;
    if (Date.now() - this.hidden_at >= delay * 1000) this.lock(false);
  }

  /*
   * lock — Affiche l'écran de verrouillage par-dessus tout.
   * Entrée : is_startup (boolean : ouverture de l'appli). Sortie : aucune.
   */
  lock(is_startup) {
    if (!this.isEnabled() || this.is_locked) return;
    this.is_locked = true;
    const self = this;
    const dialog = document.createElement("dialog");
    dialog.className = "lock-screen";
    dialog.innerHTML = "<div class='lock-inner'><img src='icons/icon.svg' alt='' width='64' height='64'>" +
      "<h2>Social est verrouillé</h2><p class='lock-message'>Entre ton code" + (this.hasBiometric() ? " ou utilise ton empreinte" : "") + "</p>" +
      keypadHtml() + "<button type='button' class='lock-forgot small icon'>Code oublié ?</button></div>";
    document.body.appendChild(dialog);
    this.dialog = dialog;
    // Échap ou retour Android ne doivent pas fermer l'écran tant que ce n'est pas déverrouillé.
    dialog.addEventListener("cancel", function (evt) { evt.preventDefault(); });
    dialog.addEventListener("close", function () { if (self.is_locked) dialog.showModal(); });
    dialog.showModal();
    dialog.setAttribute("tabindex", "-1");
    dialog.focus();
    document.documentElement.classList.remove("lock-pending");

    const message = dialog.querySelector(".lock-message");
    const keypad = bindKeypad(dialog, {
      length: this.config.pin_length,
      onComplete: function (pin) { self.tryPin(pin, keypad, message); },
      onBio: function () { self.tryBiometric(message); }
    });
    const bio = dialog.querySelector(".lock-bio");
    bio.hidden = !this.hasBiometric();
    dialog.querySelector(".lock-forgot").onclick = function () { self.forgotPin(); };
    if (this.hasBiometric()) this.tryBiometric(message, is_startup);
  }

  /*
   * unlock — Retire l'écran de verrouillage.
   * Entrée : aucune. Sortie : aucune.
   */
  unlock() {
    this.is_locked = false;
    this.tries = 0;
    this.hidden_at = 0;
    if (this.dialog) {
      const dialog = this.dialog;
      this.dialog = null;
      dialog.classList.add("is-leaving");
      setTimeout(function () { dialog.close(); dialog.remove(); }, 180);
    }
  }

  /*
   * tryPin — Vérifie le code saisi.
   * Entrée : pin (string), keypad (objet de bindKeypad), message (HTMLElement). Sortie : aucune.
   */
  tryPin(pin, keypad, message) {
    const self = this;
    if (Date.now() < this.paused_until) {
      keypad.clear();
      message.textContent = "Trop d'essais : attends " + Math.ceil((this.paused_until - Date.now()) / 1000) + " s";
      return;
    }
    hashPin(pin, this.config.salt).then(function (hash) {
      if (hash === self.config.pin_hash) { self.unlock(); return; }
      self.tries += 1;
      keypad.shake();
      keypad.clear();
      if (self.tries >= LOCK_MAX_TRIES) {
        self.tries = 0;
        self.paused_until = Date.now() + LOCK_PAUSE_MS;
        message.textContent = "Trop d'essais : attends 30 s";
      } else {
        message.textContent = "Code incorrect (" + (LOCK_MAX_TRIES - self.tries) + " essai" + (LOCK_MAX_TRIES - self.tries > 1 ? "s" : "") + " avant une pause)";
      }
    });
  }

  /*
   * tryBiometric — Demande l'empreinte / Face ID au système.
   * Entrée : message (HTMLElement), is_silent (boolean : ne pas afficher d'erreur si refus automatique).
   * Sortie : aucune.
   */
  tryBiometric(message, is_silent) {
    const self = this;
    if (!this.hasBiometric() || this.is_asking) return;
    this.is_asking = true;
    navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: "public-key", id: base64ToBytes(this.config.credential_id), transports: ["internal"] }],
        userVerification: "required",
        timeout: 60000
      }
    }).then(function (credential) {
      self.is_asking = false;
      if (credential) self.unlock();
    }).catch(function () {
      self.is_asking = false;
      if (!is_silent && self.is_locked) message.textContent = "Empreinte non reconnue : réessaie ou entre ton code";
    });
  }

  /*
   * registerBiometric — Crée la clé d'empreinte sur cet appareil.
   * Entrée : aucune. Sortie : Promise<boolean>.
   */
  registerBiometric() {
    const self = this;
    return navigator.credentials.create({
      publicKey: {
        rp: { name: "Social" },
        user: { id: randomBytes(16), name: "social", displayName: "Social" },
        challenge: randomBytes(32),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        timeout: 60000,
        attestation: "none"
      }
    }).then(function (credential) {
      if (!credential) return false;
      const config = Object.assign({}, self.config, { credential_id: bytesToBase64(credential.rawId) });
      self.saveConfig(config);
      return true;
    }).catch(function () { return false; });
  }

  /*
   * forgotPin — Code oublié : seule issue, tout effacer de cet appareil.
   * Entrée : aucune. Sortie : aucune.
   */
  forgotPin() {
    const text = "Sans le code, la seule solution est d'effacer TOUTES les données de Social sur cet appareil " +
      "(personnes, liens, photos). Tu pourras ensuite réimporter une sauvegarde.\n\nTout effacer ?";
    if (!confirm(text)) return;
    localStorage.clear();
    try { indexedDB.deleteDatabase("social-photos"); } catch (e) { /* rien */ }
    location.reload();
  }

  /*
   * pinFormHtml — Contenu d'une étape de saisie de code dans les réglages.
   * Entrée : title (string), hint (string). Sortie : string HTML.
   */
  pinFormHtml(title, hint) {
    return "<h2>" + title + "</h2><p class='muted lock-step-hint'>" + hint + "</p><div class='lock-setup'>" + keypadHtml() + "</div>" +
      "<div class='actions'><button type='button' data-close>Annuler</button><button type='button' class='primary' data-ok disabled>Continuer</button></div>";
  }

  /*
   * askPin — Étape de saisie d'un code (longueur libre 4 à 6 chiffres) dans la boîte de dialogue.
   * Entrée : ui (Ui), title, hint (string), length (number | 0 = libre). Sortie : Promise<string>.
   */
  askPin(ui, title, hint, length) {
    const self = this;
    return new Promise(function (resolve) {
      const root = ui.openDialog(self.pinFormHtml(title, hint));
      const ok = root.querySelector("[data-ok]");
      const keypad = bindKeypad(root, {
        length: length || 0,
        onComplete: function (pin) { resolve(pin); },
        onChange: function (value) { ok.disabled = value.length < LOCK_PIN_MIN; },
        onEnter: function (value) { if (value.length >= LOCK_PIN_MIN) resolve(value); }
      });
      if (length) ok.hidden = true;
      ok.onclick = function () { resolve(keypad.value()); };
    });
  }

  /*
   * checkCurrentPin — Demande le code actuel avant un changement sensible.
   * Entrée : ui (Ui). Sortie : Promise<boolean>.
   */
  checkCurrentPin(ui) {
    const self = this;
    return this.askPin(ui, "Code actuel", "Entre ton code actuel pour continuer.", this.config.pin_length).then(function (pin) {
      return hashPin(pin, self.config.salt).then(function (hash) {
        if (hash === self.config.pin_hash) return true;
        ui.toast("Code incorrect");
        ui.closeDialog();
        return false;
      });
    });
  }

  /*
   * setupPin — Choix d'un nouveau code (saisi deux fois).
   * Entrée : ui (Ui). Sortie : Promise<boolean>.
   */
  setupPin(ui) {
    const self = this;
    return this.askPin(ui, "Choisis un code", "De " + LOCK_PIN_MIN + " à " + LOCK_PIN_MAX + " chiffres. Il te sera demandé à l'ouverture de l'appli.", 0)
      .then(function (first) {
        return self.askPin(ui, "Confirme le code", "Entre le même code une seconde fois.", first.length).then(function (second) {
          if (first !== second) { ui.toast("Les deux codes ne correspondent pas"); return self.setupPin(ui); }
          const salt = bytesToBase64(randomBytes(16));
          return hashPin(first, salt).then(function (hash) {
            const old = self.config || {};
            self.saveConfig({ pin_hash: hash, salt: salt, pin_length: first.length, credential_id: old.credential_id || "",
              delay: old.delay === undefined ? LOCK_DEFAULT_DELAY : old.delay });
            return true;
          });
        });
      });
  }

  /*
   * openSettings — Réglages du verrouillage (menu burger).
   * Entrée : ui (Ui). Sortie : aucune.
   */
  openSettings(ui) {
    const self = this;
    this.isBiometricAvailable().then(function (has_sensor) {
      if (!self.isEnabled()) {
        const root = ui.openDialog("<h2>Verrouillage</h2>" +
          "<p class='muted'>Protège Social par un code à l'ouverture" + (has_sensor ? ", et par ton empreinte digitale (ou Face ID)" : "") + ".</p>" +
          "<div class='actions'><button type='button' data-close>Fermer</button><button type='button' class='primary' data-enable>Activer le verrouillage</button></div>");
        root.querySelector("[data-enable]").onclick = function () {
          self.setupPin(ui).then(function () {
            if (!has_sensor) { ui.toast("Verrouillage activé"); self.openSettings(ui); return; }
            self.registerBiometric().then(function (is_ok) {
              ui.toast(is_ok ? "Verrouillage activé avec l'empreinte" : "Verrouillage activé (code seulement)");
              self.openSettings(ui);
            });
          });
        };
        return;
      }
      const delay = self.config.delay === undefined ? LOCK_DEFAULT_DELAY : self.config.delay;
      const root = ui.openDialog("<h2>Verrouillage</h2>" +
        "<p class='muted'>Activé : un code" + (self.hasBiometric() ? " ou ton empreinte" : "") + " est demandé à chaque ouverture de l'appli.</p>" +
        "<h3>Empreinte digitale / Face ID</h3>" +
        (has_sensor
          ? "<label class='check'><input type='checkbox' data-bio" + (self.hasBiometric() ? " checked" : "") + "> Déverrouiller avec mon empreinte</label>"
          : "<p class='muted'>Aucun capteur d'empreinte disponible sur cet appareil ou ce navigateur.</p>") +
        "<h3>Reverrouiller quand je reviens dans l'appli</h3>" +
        "<select data-delay>" + LOCK_DELAYS.map(function (d) {
          return "<option value='" + d[0] + "'" + (d[0] === delay ? " selected" : "") + ">" + d[1] + "</option>";
        }).join("") + "</select>" +
        "<div class='lock-buttons'><button type='button' data-lock-now>Verrouiller maintenant</button><button type='button' data-change>Changer le code</button></div>" +
        "<div class='actions'><button type='button' class='danger' data-disable>Désactiver</button><button type='button' class='primary' data-close>Terminé</button></div>");
      root.querySelector("[data-delay]").onchange = function (evt) {
        self.saveConfig(Object.assign({}, self.config, { delay: Number(evt.target.value) }));
        ui.toast("Délai enregistré");
      };
      const bio = root.querySelector("[data-bio]");
      if (bio) bio.onchange = function () {
        if (!bio.checked) {
          self.saveConfig(Object.assign({}, self.config, { credential_id: "" }));
          ui.toast("Empreinte désactivée");
          return;
        }
        self.registerBiometric().then(function (is_ok) {
          bio.checked = is_ok;
          ui.toast(is_ok ? "Empreinte activée" : "Empreinte non enregistrée");
        });
      };
      root.querySelector("[data-lock-now]").onclick = function () { ui.closeDialog(); self.lock(false); };
      root.querySelector("[data-change]").onclick = function () {
        self.checkCurrentPin(ui).then(function (is_ok) {
          if (!is_ok) return;
          self.setupPin(ui).then(function () { ui.toast("Code modifié"); self.openSettings(ui); });
        });
      };
      root.querySelector("[data-disable]").onclick = function () {
        self.checkCurrentPin(ui).then(function (is_ok) {
          if (!is_ok) return;
          self.saveConfig(null);
          ui.closeDialog();
          ui.toast("Verrouillage désactivé");
        });
      };
    });
  }
}

const app_lock = new AppLock();
