# Social

**Social** est une PWA (application web installable, utilisable hors-ligne) pour dessiner la carte géante de tes relations.

👉 **App : https://onlinedomain.github.io/Social/**

## Le modèle : cercles de Dunbar + graphe de liens

- **Cercles de Dunbar** (Robin Dunbar, anthropologue) : nos relations s'organisent en couches d'environ
  **5 intimes, 15 proches, 50 amis, 150 connaissances, 500 réseau**. Chaque personne est placée dans un cercle.
  Social te dit qui recontacter selon le rythme conseillé du cercle (7 j, 30 j, 90 j, 1 an).
- **Graphe typé** (comme les outils de cartographie de réseaux) : qui connaît qui, avec un type
  (famille, couple, amitié, travail, études, se connaissent, tension) et une force (1 à 3).
- **Groupes** (Famille, Travail, Sport…) : couleur du contour, secteur angulaire dans la vue Cercles.

## Fonctionnalités

- 3 vues : **Cercles** (toi au centre), **Réseau** (disposition par forces), **Groupes** (blocs par groupe).
- Ajout rapide, **ajout en masse** (un nom par ligne, `Nom ; groupe1, groupe2`), mode **Relier** (touche deux personnes).
- Fiche personne : cercle, groupes, dernier contact (« Contacté aujourd'hui »), anniversaire, téléphone, e-mail, notes, relations.
- Statistiques : remplissage des cercles, à recontacter, anniversaires à venir, super-connecteurs, personnes isolées.
- Recherche, filtre par groupe, annuler (Ctrl+Z), export PNG, sauvegarde / import JSON.
- **Confidentialité** : les données restent dans le navigateur (localStorage), rien n'est envoyé à un serveur.
  Utilise « Sauvegarder (JSON) » pour garder une copie ou passer d'un appareil à l'autre.

Raccourcis : `N` ajouter · `L` relier · `/` rechercher · `F` recentrer · `Échap` fermer.

## Technique

Site statique (HTML/CSS/JS sans build), [Cytoscape.js](https://js.cytoscape.org/) 3.35 embarqué dans `vendor/`,
service worker `sw.js` pour le hors-ligne. Pour tester en local : `python3 -m http.server` puis http://localhost:8000.

L'ancien projet Lock-E est conservé dans `legacy/lock-e/`.
