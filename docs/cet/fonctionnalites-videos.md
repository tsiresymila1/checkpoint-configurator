# CET Material Handling : fonctionnalités vues dans les vidéos

Source : playlist YouTube « CET Material Handling (in German) », 8 vidéos (environ 34 min), sous-titres allemands d'origine, traduits.
Ce sont des vidéos de démonstration : elles montrent ce que le logiciel fait, pas comment il le calcule. Les mots entre guillemets sont les termes du logiciel.

Légende de la comparaison avec CPG Studio : **Présent**, **Partiel**, **Absent**, **À vérifier** (non contrôlé dans le code).

## 1. Essential Pallet Racking (4 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Éditeur de charges (« Unit Load Editor ») | Palettes EU, japonaises, nord-américaines (GMA), palettes spéciales, caisses grillagées ; logo et texture sur la palette | Présent (SKU Wizard, palettes, sans palette) ; textures et logos : à vérifier |
| Pré-configurateur en onglets | Baie (niveaux, lisses), Cadre (échelles), Rack (disposition), Flue gap (distance entre rangées dos à dos) | Présent (configurator) |
| Outil « Row » | Dessine une rangée en 2D et 3D, en temps réel | Absent (une rangée à la fois, pas de dessin sur plan) |
| Collision avec l'architecture | Avertit tout de suite ; les charges en conflit avec un poteau sont retirées automatiquement | Absent |
| Protections, dosserets, tunnels | Ajout simple, retrait de charges pour faire un tunnel | Présent (protections, tunnel, organisateur) |
| Recalcul automatique | Changer la hauteur ou la largeur d'une baie recalcule positions de palettes et espacement des lisses | Présent |
| Symboles de coupe | Sur une baie ou toute la rangée, génèrent les élévations | Partiel (rapport d'élévation PDF) |
| Liste de pièces au « lasso » | On entoure un rack, une nomenclature complète en un clic | Partiel (nomenclature par configuration) |
| Mise en page papier | Élévation, 3D, 2D et nomenclature sur une même feuille | Partiel (PDF) |

## 2. CollabPro (7 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Gestionnaire de fichiers cloud | Projet découpé en « zones » ; chaque zone s'ouvre en lecture ou en édition | Partiel (workspaces) |
| Travail simultané | Pendant qu'une zone est en lecture seule, d'autres l'éditent | Absent |
| Versions et commentaires | Chaque enregistrement demande un commentaire ; historique : qui, quand, quoi | Absent |
| Groupes de feuilles | Plusieurs zones regroupées pour la documentation | Absent |
| Approbation des feuilles | Envoi pour validation, aperçu PDF, commentaires, statut en temps réel | Absent |
| Pièces jointes | Rendus Twinmotion, CAD, PDF, manuels | Absent |
| Gestion des performances | Zones chargées mais masquées pour alléger | Sans objet |

## 3. Importer un PDF (1,5 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Glisser-déposer d'un PDF | Choix d'une zone, rotation, déplacement | Absent |
| Mise à l'échelle | On mesure une longueur connue du PDF et on tape la vraie valeur : tout le plan est remis à l'échelle | Absent |
| Affichage en 2D et 3D | Le PDF sert de fond, on place les racks dessus | Absent |

## 4. Importer un fichier CAD (3 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Point zéro | Fixe la position exacte du DWG dans le projet | Absent |
| Import DWG | Plan de bâtiment en 2D et 3D ; options pour symboles CAD, objets 3D, matériaux | Absent |
| Onglet « Layers » CAD | Filtre les calques, repère les poteaux, règle visibilité, points d'accroche et couleurs | Absent |
| Sélection d'un élément | Surligne son calque | Absent |
| « Thin walls » | Transforme un calque (ex. poteaux) en murs 3D en un clic | Absent |
| Contrôle de collision | Les racks en conflit avec ces murs sont marqués ou modifiés | Absent |

Cette vidéo répond à la question restée ouverte dans l'analyse précédente : **l'import DWG existe**.

## 5. Navigation (3 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Zoom, panoramique, rotation | Molette, clic molette, clic droit ; mêmes gestes en 2D et 3D | Présent (3D) |
| Outils de la barre 3D | Orbite, rotation, hauteur de caméra ; raccourcis Ctrl | À vérifier |
| Placement sans maintenir la souris | Un clic place le module, un nouveau module s'accroche au curseur | Absent |
| Boîte de configuration verte | Apparaît avant le placement : Tab pour passer d'un réglage à l'autre, espace pour changer, pavé numérique pour une valeur exacte (5000 mm) | Partiel (carte de réglages) |
| Alignement automatique | Le nouveau module s'aligne sur le précédent | Absent |
| « PGC » (configuration paramétrique et graphique) | Le nom que Configura donne à ce principe | Partiel |

## 6. Création d'offre et présentation (6 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Étiquettes (« Tagging ») | Catégories et phases (Phase 1, 2, 3), chacune avec sa couleur ; marquage par rectangle, forme libre ou élément par élément ; surligné en 2D et 3D | Absent |
| Vue de calcul | Filtre par étiquette, nomenclature par phase | Absent |
| Facteurs de coût | Remises, coûts environnementaux, manutention, emballage, montage | Absent |
| Prix | Par pièce, par groupe de marchandises ou depuis une liste de prix | Absent |
| « PaperView » | Modèles de feuilles, coupes 2D, liste d'articles, vue 3D, mode noir et blanc, échelle, glisser-déposer | Partiel (PDF d'élévation) |
| Contrôle d'affichage des feuilles | Calques de coupe, objets CET, éléments de construction | Absent |
| « CET PhotoLab » | Rendu intégré : préréglages, mode expert, éclairage, matériaux, profondeur de champ ; retouche (luminosité, saturation, filigrane) | Absent |
| Twinmotion (Epic Games) | Envoi du plan, animations, chemins pour personnes et véhicules, vidéo de survol | Absent |

## 7. Essential Conveyors (5 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Convoyeurs cartons et palettes | Transport, accumulation, gravité, tri, transferts, élévateurs | Absent |
| Dessin au curseur | La direction se règle à la souris, les réglages restent dans la boîte verte | Absent |
| Accrochage automatique | Détecte les points de raccord et poursuit la direction | Absent |
| Outil point à point | Relie deux convoyeurs avec des options de raccord en 2D et 3D | Absent |
| Polyligne | Boucles et courbes, chaque tronçon reste paramétrable | Absent |
| Pentes | Convoyeur « bosse de chameau », inclinaison continuée automatiquement | Absent |
| Supports automatiques | À la bonne hauteur, ils suivent les changements de hauteur et les obstacles | Absent |
| Garde-corps et couvercles | À gauche, à droite ou des deux côtés, manuel ou automatique | Absent |
| Cotation automatique | Vue de côté avec les mesures générées | Partiel (cotes dans le PDF du rack) |
| Palettes | Chaînes, table tournante, rouleaux, poste de contrôle, passage piéton, magasin de palettes | Absent |
| Nomenclature et prix | Lasso, pièces avec quantités et références, prix depuis une liste importée, métrique ou impérial | Absent |

## 8. Niveaux (4 min)

| Fonction | Détail | CPG Studio |
|---|---|---|
| Niveaux (étages) | Rectangulaires, ronds ou de forme libre ; activation et visibilité en un clic | Absent |
| Propriétés d'un niveau | Hauteur de plafond (ex. 8 m), matériau ou couleur du sol | Partiel (hauteur libre du bâtiment) |
| Murs générés depuis un calque CAD | Rend les poteaux visibles en 3D en deux clics | Absent |
| Ouvertures dans un étage | Pour y faire passer convoyeurs ou élévateurs | Absent |
| Convoyeurs multi-niveaux | Chaque module est rattaché à son niveau, supports automatiques | Absent |

## 9. Sources supplémentaires (conférences CET Experience, YouTube, en anglais)

Ces conférences sont données par des fabricants ou des utilisateurs. Elles montrent des fonctions que les vidéos allemandes et les pages commerciales ne mentionnent pas. Les extraits entre guillemets sont traduits.

### 9.1 NEDCON, « Elevate Your Warehouse » (mezzanines, rack à plusieurs niveaux) ; vidéos TLvor-BZVJ8 et wObjz6bECiI

C'est un outil interne du fabricant NEDCON (appelé CSA), construit sur CET. Il montre jusqu'où un fabricant peut aller.

| Fonction | Détail | CPG Studio |
|---|---|---|
| Trois produits dans un projet | Rack à palettes, rayonnage, système à plusieurs niveaux avec mezzanine | Partiel (rack sélectif seul) |
| Pré-configurateur | Largeur d'allée, hauteur du plancher, charge par tablette, nombre de tablettes, profondeur des cadres, contreventement ouvert ou fermé | Présent (équivalent pour le rack sélectif) |
| Mezzanine par clic | Plancher posé sur le système ; charge au mètre carré réglable (250 puis 500 kg/m²), recalcul de la structure | Absent |
| Escalier, portillon à palettes, allée de transfert, plateforme | Chacun se pose d'un clic, avec ses réglages (hauteur d'escalier, côté du palier) | Absent |
| Calcul structurel intégré | Menu « Structural design » : tables de charge, résultat « le meilleur choix de composants », rapport complet enregistré dans le dessin ; ratio inférieur à 1 = valide, supérieur à 1 = rouge | Partiel (capacité de lisse indicative seulement) |
| Validation en direct | Connexion au serveur du fabricant (« Rack Design Software ») pour valider les racks et rayonnages | Absent |
| Paramètres de site | Pays et norme de calcul, séisme (accélération du sol, type de sol, classe d'importance, durée de vie), incoterms, adresse de livraison | Absent |
| Prix en direct | Affiché en coin de l'écran, il augmente quand on ajoute un élément | Absent |
| Nomenclature enrichie | Quantités, poids total, temps de calcul, coût d'installation (taux horaire) | Partiel (pas de poids total ni de coût) |
| Élévations | Vues de face et de côté, au début ou au milieu d'une rangée, avec l'escalier visible | Partiel |
| Panneau arrière ou cadres fermés | Se change sur le dessin, ou dans le pré-configurateur | Présent (contreventement) |

### 9.2 AJ Products, « Not Your Ordinary Pallet Rack » (rack à fûts de whisky) ; vidéo 7Kaps2AUK2M

Cas d'un fabricant qui a réduit le temps de devis en standardisant ses pièces.

| Fonction | Détail |
|---|---|
| Extension sur mesure | Rangées, allée de maintenance, allée arrière : on étire un connecteur et les cadres suivent, avec 4 cadres standard |
| Profondeur modulaire | Réglage par pas de 50 mm avec des pièces standard, au lieu de pièces spéciales à dessiner et numéroter à chaque projet |
| Couverture | Environ 90 % des projets en standard, 10 % de spéciaux à la main |
| Élévations personnalisées | Longueurs de rails, distance entre cadres, hauteurs ; remplacent des dessins AutoCAD |
| Nomenclature | Export Excel, lien direct avec l'ERP (Microsoft Dynamics), calcul du nombre de camions |
| Canaux (« channels ») | Masquent le prix à certains utilisateurs, par exemple les agents |
| Logo du client sur les fûts | Personnalise le devis |
| « Legend » | Compte les palettes ou fûts ; sert à vérifier que le rack contient bien le nombre promis |
| Limites avouées | Pas de rack suivant la pente d'un toit, pas d'escalier dans le rack, niveau de détail à réduire pour les grands projets |

### 9.3 Bibliothèque Material Handling, « Crash Course » ; vidéo TrSDUoPLdVg

| Fonction | Détail |
|---|---|
| Bibliothèque de produits de fabricants | On glisse un produit (levage, convoyeur…) : bloc 2D et 3D, prix, lien vers le site du fabricant |
| Filtre par catégorie ou par logo | Pour un utilisateur qui ne connaît pas les fabricants |
| Fiche de réglages verte | Options visibles (soufflets, position haute ou basse), avec surcoût possible par option |
| Catalogue en Excel | Une ligne par produit : numéro de pièce, description, prix, adresse web, poids ; onglet d'options séparé |
| Échelle garantie | Chaque bloc a la bonne taille, contrairement à un fichier CAD mal mis à l'échelle |
| Mesure d'usage | Analyses réservées au fabricant (en préparation) |

### 9.4 Speedrack, extension fabricant ; vidéo USv77gULjGE

Pré-configurateur (rack formé à froid ou structurel : profondeur, hauteur, largeur de baie), baies de tunnel, rangées étirées ou appliquées à tout le plan, plans 2D, 3D, élévations et nomenclature avec **les vraies références du fabricant**, cartouches personnalisés.

### 9.5 Cabinet de conseil (Miebach), déploiement ; vidéo 21yNyrCQ2iU

Usage en phases : conception conceptuelle, conception détaillée, appel d'offres (suivi des pièces et quantités). Un modèle complet d'entrepôt avec animation Twinmotion (convoyeurs, véhicules guidés) a servi à faire valider le concept par le client final.

### 9.6 Vue d'ensemble CET ; vidéo 5vGU4L38p-s

« Règles de produit intégrées qui empêchent les erreurs », calcul de prix, **optimisation structurelle**, devis, export vers un logiciel de commande, lien avec les systèmes existants.

## Images extraites

102 images (une toutes les 15 secondes) sont dans `docs/cet/images/`, nommées `v<numéro de vidéo>_<ordre>.jpg` (numéro dans l'ordre de la playlist). La vidéo 7 (Conveyors) n'a pas d'images : l'extraction a manqué de mémoire. Exemples : `v4_006.jpg` (onglet des calques CAD), `v6_006.jpg` (convoyeurs, étiquettes et vue 3D).

## Ce qui n'apparaît pas dans les vidéos

Simulation de débit, règles de conformité, import IFC ou Revit, export DWG. Aucune source n'en parle ; cela ne prouve pas leur absence. Le calcul de structure existe bien, mais dans les extensions des fabricants (cas NEDCON), pas dans les vidéos de base.

## Priorités déduites

1. **Import d'un plan** (PDF mis à l'échelle, puis DWG avec calques et poteaux) : c'est le point de départ de presque tout projet client.
2. **Dessin d'une rangée sur le plan** avec accrochage, boîte de réglages et alerte de collision avec les poteaux.
3. **Lasso de nomenclature**, prix depuis une liste, facteurs de coût et étiquettes de phases : de quoi sortir un devis.
4. **Feuilles de présentation** : plan, élévations, 3D et nomenclature sur une même page.
5. **Niveaux, convoyeurs, rendus, travail d'équipe** : plus tard.
