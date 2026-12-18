/*
 * photos.js — Photos de profil, stockées sur l'appareil dans IndexedDB
 * (beaucoup plus de place que localStorage, indispensable pour une carte géante).
 */

const PHOTO_DB_NAME = "social-photos";
const PHOTO_STORE_NAME = "photos";
const PHOTO_SIZE = 256;        // côté du carré final, en pixels
const PHOTO_QUALITY = 0.8;     // qualité JPEG

class PhotoStore {
  /*
   * constructor — Prépare le cache mémoire des photos.
   * Entrée : aucune. Sortie : instance de PhotoStore.
   */
  constructor() {
    this.cache = new Map();   // id de personne -> data URL
    this.db = null;
  }

  /*
   * init — Ouvre la base et charge toutes les photos en mémoire.
   * Entrée : aucune. Sortie : Promise résolue quand c'est prêt (jamais rejetée).
   */
  init() {
    const self = this;
    return new Promise(function (resolve) {
      if (!window.indexedDB) return resolve();
      let request;
      try { request = indexedDB.open(PHOTO_DB_NAME, 1); } catch (err) { return resolve(); }
      request.onupgradeneeded = function () { request.result.createObjectStore(PHOTO_STORE_NAME); };
      request.onerror = function () { resolve(); };
      request.onsuccess = function () {
        self.db = request.result;
        const tx = self.db.transaction(PHOTO_STORE_NAME, "readonly");
        const cursor_request = tx.objectStore(PHOTO_STORE_NAME).openCursor();
        cursor_request.onsuccess = function () {
          const cursor = cursor_request.result;
          if (cursor) {
            self.cache.set(cursor.key, cursor.value);
            cursor.continue();
          } else {
            resolve();
          }
        };
        cursor_request.onerror = function () { resolve(); };
      };
    });
  }

  /*
   * get — Photo d'une personne.
   * Entrée : id. Sortie : data URL ou "" si aucune.
   */
  get(id) {
    return this.cache.get(id) || "";
  }

  /*
   * set — Enregistre (ou retire si vide) la photo d'une personne.
   * Entrée : id, data_url (string, "" pour retirer). Sortie : aucune.
   */
  set(id, data_url) {
    if (data_url) this.cache.set(id, data_url);
    else this.cache.delete(id);
    if (!this.db) return;
    try {
      const store = this.db.transaction(PHOTO_STORE_NAME, "readwrite").objectStore(PHOTO_STORE_NAME);
      if (data_url) store.put(data_url, id);
      else store.delete(id);
    } catch (err) {
      console.warn("Photo non enregistrée", err);
    }
  }

  /*
   * keepOnly — Supprime les photos des personnes qui n'existent plus.
   * Entrée : ids (Set des ids encore présents). Sortie : aucune.
   */
  keepOnly(ids) {
    const self = this;
    Array.from(this.cache.keys()).forEach(function (id) { if (!ids.has(id)) self.set(id, ""); });
  }
}

const CROP_MAX_ZOOM = 5;       // zoom maximum dans l'éditeur de cadrage

/*
 * openCropper — Ouvre l'éditeur de cadrage : on déplace la photo au doigt (ou à la souris),
 * on zoome en pinçant, à la molette ou avec la barre, puis on valide.
 * Entrée : file (File image). Sortie : Promise<string|null> (data URL JPEG carrée, ou null si annulé).
 */
function openCropper(file) {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Image illisible")); };
    img.onload = function () {
      const nat_w = img.naturalWidth;
      const nat_h = img.naturalHeight;
      const view = Math.min(320, window.innerWidth - 64);
      const base_scale = view / Math.min(nat_w, nat_h);   // la photo couvre tout le cadre à zoom 1
      let zoom = 1;
      let pos_x = (view - nat_w * base_scale) / 2;         // position du coin haut-gauche de la photo
      let pos_y = (view - nat_h * base_scale) / 2;

      const dialog = document.createElement("dialog");
      dialog.className = "cropper";
      dialog.innerHTML = "<h2>Cadrer la photo</h2>" +
        "<p class='muted'>Glisse pour déplacer, pince ou utilise la barre pour zoomer.</p>" +
        "<div class='cropper-view' style='width:" + view + "px;height:" + view + "px'><div class='cropper-mask'></div></div>" +
        "<div class='cropper-zoom'><span aria-hidden='true'>−</span><input type='range' min='1' max='" + CROP_MAX_ZOOM + "' step='0.01' value='1' aria-label='Zoom'><span aria-hidden='true'>+</span></div>" +
        "<div class='actions'><button type='button' data-crop-cancel>Annuler</button><button type='button' class='primary' data-crop-ok>Valider</button></div>";
      const stage = dialog.querySelector(".cropper-view");
      const slider = dialog.querySelector("input[type='range']");
      img.className = "cropper-img";
      img.draggable = false;
      stage.insertBefore(img, stage.firstChild);
      document.body.appendChild(dialog);

      /*
       * render — Applique position et zoom (en gardant le cadre toujours rempli).
       * Entrée : aucune. Sortie : aucune.
       */
      const render = function () {
        const scale = base_scale * zoom;
        pos_x = Math.min(0, Math.max(view - nat_w * scale, pos_x));
        pos_y = Math.min(0, Math.max(view - nat_h * scale, pos_y));
        img.style.transform = "translate(" + pos_x + "px," + pos_y + "px) scale(" + scale + ")";
        slider.value = zoom;
      };

      /*
       * zoomAround — Change le zoom en gardant fixe le point (cx, cy) du cadre.
       * Entrée : next_zoom (number), cx, cy (px dans le cadre). Sortie : aucune.
       */
      const zoomAround = function (next_zoom, cx, cy) {
        next_zoom = Math.min(CROP_MAX_ZOOM, Math.max(1, next_zoom));
        const old_scale = base_scale * zoom;
        const new_scale = base_scale * next_zoom;
        pos_x = cx - (cx - pos_x) * new_scale / old_scale;
        pos_y = cy - (cy - pos_y) * new_scale / old_scale;
        zoom = next_zoom;
        render();
      };

      // Glisser (1 doigt / souris) et pincer (2 doigts) avec les Pointer Events.
      const pointers = new Map();
      let last_pinch = null;
      const local = function (evt) {
        const rect = stage.getBoundingClientRect();
        return { x: evt.clientX - rect.left, y: evt.clientY - rect.top };
      };
      stage.addEventListener("pointerdown", function (evt) {
        stage.setPointerCapture(evt.pointerId);
        pointers.set(evt.pointerId, local(evt));
        last_pinch = null;
      });
      stage.addEventListener("pointermove", function (evt) {
        if (!pointers.has(evt.pointerId)) return;
        const prev = pointers.get(evt.pointerId);
        const cur = local(evt);
        pointers.set(evt.pointerId, cur);
        if (pointers.size === 1) {
          pos_x += cur.x - prev.x;
          pos_y += cur.y - prev.y;
          render();
        } else if (pointers.size === 2) {
          const pts = Array.from(pointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
          if (last_pinch) {
            pos_x += mid.x - last_pinch.mid.x;
            pos_y += mid.y - last_pinch.mid.y;
            zoomAround(zoom * dist / last_pinch.dist, mid.x, mid.y);
          }
          last_pinch = { dist: dist, mid: mid };
        }
      });
      const release = function (evt) { pointers.delete(evt.pointerId); last_pinch = null; };
      stage.addEventListener("pointerup", release);
      stage.addEventListener("pointercancel", release);
      stage.addEventListener("wheel", function (evt) {
        evt.preventDefault();
        const p = local(evt);
        zoomAround(zoom * Math.exp(-evt.deltaY * 0.0015), p.x, p.y);
      }, { passive: false });
      slider.addEventListener("input", function () { zoomAround(Number(slider.value), view / 2, view / 2); });

      /*
       * finish — Ferme l'éditeur et renvoie le résultat.
       * Entrée : result (string ou null). Sortie : aucune.
       */
      const finish = function (result) {
        dialog.close();
        dialog.remove();
        URL.revokeObjectURL(url);
        resolve(result);
      };
      dialog.querySelector("[data-crop-cancel]").onclick = function () { finish(null); };
      dialog.addEventListener("cancel", function (evt) { evt.preventDefault(); finish(null); });
      dialog.querySelector("[data-crop-ok]").onclick = function () {
        const scale = base_scale * zoom;
        const canvas = document.createElement("canvas");
        canvas.width = PHOTO_SIZE;
        canvas.height = PHOTO_SIZE;
        canvas.getContext("2d").drawImage(img, -pos_x / scale, -pos_y / scale, view / scale, view / scale, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
        finish(canvas.toDataURL("image/jpeg", PHOTO_QUALITY));
      };

      render();
      dialog.showModal();
    };
    img.src = url;
  });
}
