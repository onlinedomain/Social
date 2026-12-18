# Social

**Social** est une PWA (application web installable, utilisable hors-ligne) pour dessiner la carte géante de tes relations.

👉 **App : https://onlinedomain.github.io/Social/**

## Le modèle : cercles de Dunbar + liaisons

- **Cercles de Dunbar** (Robin Dunbar, anthropologue) : nos relations s'organisent en couches d'environ
  **5 intimes, 15 proches, 50 amis, 150 connaissances, 500 réseau**. Chaque personne est placée dans un cercle.
  Social te dit qui recontacter selon le rythme conseillé du cercle (7 j, 30 j, 90 j, 1 an).
- **Liaisons** entre personnes, avec un ressenti sur 5 crans, du vert au rouge :
  s'adorent · s'apprécient · se connaissent · tendu · se détestent (+ nature facultative : famille, couple, travail…).
- **Groupes** (Famille, Travail, Sport…) : couleur du contour, secteur angulaire dans la vue Cercles.

## Utilisation

- **Toucher** une personne : sa fiche s'affiche en lecture seule ; le bouton **Modifier** en bas permet de la changer.
- **Rester appuyé** sur une personne : mode liaison. Touche une ou plusieurs autres personnes, règle la barre de chaque
  liaison, puis **Valider** (ou **Annuler**).
- Toucher une liaison : modifier son ressenti, sa nature, ou la supprimer.
- Sur téléphone : vues (Cercles, Réseau, Groupes) dans la barre du bas, **+** en bas à gauche, menu en bas à droite,
  filtre par groupe en haut à droite.
- Menu : statistiques (cercles, à recontacter, anniversaires, super-connecteurs, tensions), afficher / masquer les
  liaisons, recentrer, export PNG, sauvegarde / import JSON, aide.
- **Confidentialité** : les données restent dans le navigateur (localStorage), rien n'est envoyé à un serveur.
  Utilise « Sauvegarder (JSON) » pour garder une copie ou passer d'un appareil à l'autre.

Raccourcis clavier : `N` ajouter · `/` rechercher · `F` recentrer · `Ctrl+Z` annuler · `Échap` fermer.

## Technique

Site statique (HTML/CSS/JS sans build), [Cytoscape.js](https://js.cytoscape.org/) 3.35 embarqué dans `vendor/`,
service worker `sw.js` pour le hors-ligne. Pour tester en local : `python3 -m http.server` puis http://localhost:8000.

L'ancien projet Lock-E est conservé dans `legacy/lock-e/`.
