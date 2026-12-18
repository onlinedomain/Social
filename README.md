# Social

**Social** est une PWA (application web installable, utilisable hors-ligne) pour dessiner la carte géante de tes relations.

👉 **App : https://onlinedomain.github.io/Social/**

## Le modèle : cercles de Dunbar + liaisons

- **Cercles de Dunbar** (Robin Dunbar, anthropologue) : nos relations s'organisent en couches d'environ
  **5 intimes, 15 proches, 50 amis, 150 connaissances, 500 réseau**. Chaque personne est placée dans un cercle.
  Un anneau **vert / jaune / rouge** autour de chaque personne indique si tu l'as contactée récemment, selon des délais
  par cercle entièrement réglables dans **Menu → Paramètres** (par défaut : 7/14 j, 30/60 j, 90/180 j, 365/730 j).
- **Liaisons** entre personnes, avec un ressenti sur 5 crans, du vert au rouge :
  s'adorent · s'apprécient · se connaissent · tendu · se détestent (+ nature facultative : famille, couple, travail…).
- **Groupes** (Famille, Travail, Sport…) : regroupés sur chaque anneau dans la vue Cercles, bulles dans la vue Groupes.
  Ajout, renommage, suppression et couleur de chaque groupe dans **Menu → Paramètres**.

## Utilisation

- **Photos de profil** : choisis une image depuis ton téléphone (à l'ajout ou via **Modifier**). Elle est recadrée,
  compressée et stockée sur l'appareil (IndexedDB), et incluse dans la sauvegarde JSON.
- **Toucher** une personne : sa fiche s'affiche en lecture seule. Seule la **date du dernier contact** s'y modifie
  (sélecteur de date ou bouton « Aujourd'hui ») ; le bouton **Modifier** en bas permet de changer le reste.
- **Rester appuyé** sur une personne : mode liaison. Touche une ou plusieurs autres personnes, règle la barre de chaque
  liaison, puis **Valider** (ou **Annuler**).
- Toucher une liaison : modifier son ressenti, sa nature, ou la supprimer.
- Sur téléphone : vues (Cercles, Réseau, Groupes) dans la barre du bas, **+** en bas à gauche, menu en bas à droite,
  filtre par groupe en haut à droite.
- Filtre (en haut à droite) : par statut de contact (bouton « Seulement à recontacter ») et par groupe.
- Menu : statistiques (cercles, à recontacter, anniversaires, super-connecteurs, tensions), afficher / masquer les
  liaisons, recentrer, export PNG, sauvegarde / import JSON, aide.
- **Verrouillage** (menu ☰ → Verrouillage) : code de 4 à 6 chiffres à l'ouverture, avec l'empreinte digitale
  ou Face ID si l'appareil le permet, et reverrouillage après un délai en arrière-plan.
- **Confidentialité** : les données restent dans le navigateur (localStorage), rien n'est envoyé à un serveur.
  Utilise « Sauvegarder (JSON) » pour garder une copie ou passer d'un appareil à l'autre.

Raccourcis clavier : `N` ajouter · `/` rechercher · `F` recentrer · `Ctrl+Z` annuler · `Échap` fermer.

## Technique

Site statique (HTML/CSS/JS sans build), [Cytoscape.js](https://js.cytoscape.org/) 3.35 embarqué dans `vendor/`,
service worker `sw.js` pour le hors-ligne. Pour tester en local : `python3 -m http.server` puis http://localhost:8000.

L'ancien projet Lock-E est conservé dans `legacy/lock-e/`.
