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

/*
 * resizePhoto — Recadre une image au centre en carré et la compresse.
 * Entrée : file (File image). Sortie : Promise<string> (data URL JPEG).
 */
function resizePhoto(file) {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = PHOTO_SIZE;
      canvas.height = PHOTO_SIZE;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", PHOTO_QUALITY));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("Image illisible"));
    };
    img.src = url;
  });
}
