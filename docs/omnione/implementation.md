# Intégration dans CPG Studio

État au 2 novembre 2026. Référence : [cahier des charges](cahier-des-charges.md).

Le configurateur propose **Warehouse study** pour décrire un bâtiment et **Automation concept** pour retrouver le concept automatisé existant. Les sauvegardes existantes restent indépendantes. Aucun Register n'a été ajouté.

Sur ordinateur, l'étude occupe la hauteur disponible : la vue 3D n'a aucun bloc en dessous. Les indicateurs sont au-dessus, les avertissements et comparatifs s'ouvrent à la demande, et le menu Display regroupe les options et la légende. Les formulaires longs défilent verticalement dans le panneau ; les boutons de grille s'adaptent à sa largeur. Sur mobile, les saisies précèdent la vue pour conserver cette même séparation.

## Commits fonctionnels

| Commit    | Livraison                                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `161a8b9` | Schéma versionné, validation serveur, sauvegarde par workspace et modèle de calcul testable.                                  |
| `fae579e` | Bâtiment, grille de poteaux, dégagements, boutons Add X/Y, vues 3D et plan synchronisées.                                     |
| `15a69a5` | Produits multiples, palettes et modes de baie, allocation Single Selective, équipes, flux et comparaison des quatre chariots. |
| `df689a4` | Budget interne séparé, restriction administrateur côté serveur, export client et export interne.                              |
| `8ac2fd6` | Contrôles visuels, adaptation mobile, lisibilité du code et filtrage imbriqué des exports.                                    |
| `3b8c31e` | Double Deep : deux positions réelles en profondeur et chariot Double Reach.                                                   |
| `319228d` | Push Back : trois positions, chariots de support et pente conceptuelle.                                                       |
| `d2c4f23` | Drive In : cinq positions, entrées ouvertes et rails latéraux.                                                                |
| `351f401` | Pallet Flow : quatre positions, rouleaux et deux allées FIFO.                                                                 |
| `a781c10` | Navette deux directions : huit positions, rails et interface de levage.                                                       |
| `080aeff` | Navette quatre directions : huit positions et voie centrale de transfert sans stockage.                                       |

## Fonctionnement livré

- Bâtiment en pieds, palettes et charges en pouces. Chaque champ affiche son unité.
- Grille calculée par arrondi inférieur, puis ajustement de l'espacement réel. Poteaux de bord et poteaux intérieurs comptés séparément.
- Dégagements des quatre murs et zone d'exclusion des poteaux appliqués aux baies.
- Produits multiples avec demande, niveaux souhaités, dimensions de charge et de palette distinctes. Les changements de palette ne remplacent pas les dimensions de charge.
- Baies de une ou deux palettes le long de la poutre. Le mode automatique peut employer une baie courte si la double ne passe pas. Cela ne signifie pas stockage double profondeur.
- Single Selective : faces dos à dos, allées partagées et rangées attribuées au produit ayant la demande restante la plus élevée. Les baies s'adaptent aux poteaux et la rangée s'arrête lorsque la demande est satisfaite, sans racks vides supplémentaires.
- Équipes successives limitées à 24 h/jour, flux quotidiens, heures hebdomadaires, pointe, opérateurs et camions entrants.
- Quatre classes de chariots avec calcul de flotte, utilisation, largeur d'allée et contrôle de portée verticale. Les conditions de sol sont affichées ; elles ne sont pas vérifiées sur site. Aucun contrôle de charge n'est revendiqué sans poids de palette.
- Budget CAD : tarifs par système et chariot, bâtiment optionnel, pourcentages sur le même sous-total et dérogation de flotte conservée jusqu'au réalignement explicite. Les tarifs de référence démarrent aux valeurs du prototype Omnione ; ils restent à confirmer pour le projet.
- Le budget est réservé aux administrateurs existants. Les membres n'en reçoivent pas les données, y compris dans les listes de workspaces et les réponses de sauvegarde.
- Rapport technique JSON avec nom de workspace, unités, version des règles, résultats et avertissements. Export interne distinct avec budget. Export client filtré à chaque niveau.
- Vues isométrique, dessus, avant et côté, plan 2D, cadrage, plein écran, affichage des palettes et des dégagements. Même résultat géométrique pour le calcul, la scène et le rapport.

## Hypothèses et limites explicites

Les nouvelles études reprennent maintenant l'initialisation du prototype : bâtiment 500 × 400 × 22 ft, grille 20 × 20 ft, poteaux 2 × 2 ft avec dégagement 1,5 ft, murs avant/arrière 8 ft et gauche/droite 6 ft. Product A demande 1 200 positions sur 3 niveaux (40 × 48 × 60 in, baie double) ; Product B demande 800 positions sur 2 niveaux (40 × 48 × 80 in, auto). Morning et Afternoon durent 8 h chacune, avec respectivement 100/150 et 80/120 palettes entrantes/sortantes par heure et 4 opérateurs par équipe ; 5,5 jours/semaine et 26 palettes/camion. Single Reach et Single Selective sont présélectionnés.

Les nouveaux budgets reprennent 120/130/250/150/305/485/900 CAD par position pour les sept systèmes, 48 500/62 500/72 000/131 500 CAD par chariot, bâtiment exclu et majorations 12/5/8 %. La flotte budgétaire initiale est 2, comme dans le prototype ; la recommandation opérationnelle est 6 avec cette activité. Cette dérogation est affichée et peut être réalignée avec « Use recommendation ». Les études et budgets déjà enregistrés ne sont pas remplacés.

Ces valeurs ont été vérifiées dans l'initialisation publique de [CPG_Configurator.jsx](https://prototype.omnione.ca/src/CPG_Configurator.jsx). Le choix antérieur de démarrer aux minima est remplacé par cet alignement, à la demande de l'utilisateur. Les tarifs ne constituent pas un devis ni des prix fournisseurs validés.

Le moteur est maintenant versionné `warehouse-concept-3`, avec le schéma d'entrées version 1 conservé pour les sauvegardes existantes. Les coordonnées du sol, de la grille et des collisions ont été corrigées : X représente la largeur et Z la longueur. La grille reste entièrement dans l'enveloppe du bâtiment, y compris lorsqu'il n'est pas carré.

Le placement sélectif reprend les dimensions de baie et la logique de faces dos à dos observées dans le prototype. Sur la configuration de référence, les 418 baies correspondent une par une à l'export Omnione après conversion des axes : 18 rangées, 400 tentatives bloquées, 2 003 places physiques et 2 000 places allouées. Le compteur d'allées compte les 10 allées effectivement générées, alors que le prototype compte les 19 emplacements d'allées possibles dans tout le bâtiment. Cette concordance du cas de référence n'est pas une validation d'ingénierie pour toutes les configurations.

Les autres systèmes conservent les profondeurs conceptuelles autorisées et les marges de 6 pouces latéralement et 0,5 pied en profondeur par palette. La formule candidate de hauteur reste `floor((hauteur_ft − 2) / pas_vertical_ft)` : le pas comprend la hauteur de charge, 12 pouces de marge et, pour les systèmes inclinés, la montée du rail sur la profondeur. Elle peut produire zéro niveau ; le déficit n'est pas masqué.

La capacité indique les positions des baies générées, pas un maximum global optimisé du bâtiment. Le moteur ne vérifie pas les portes, charges, sprinklers ni les itinéraires incendie. Les allées du sélectif sont décalées pour éviter les lignes de poteaux ; les accès des autres systèmes et les connexions entre allées doivent encore être examinés par un spécialiste.

La version interactive est limitée à 25 000 baies avec avertissement explicite. Les détails de palettes sont masqués au-delà de 20 000 positions allouées, sans modifier les résultats ni les racks.

Les sept systèmes sont sélectionnables. Les six nouveaux concepts ont été autorisés avec des hypothèses explicites. Chaque capacité compte les cellules géométriques réellement générées : palettes le long de la poutre × palettes en profondeur × niveaux. Une baie partiellement occupée conserve une allocation entre zéro et sa capacité ; le reliquat de sa rangée n'est pas affecté artificiellement à un autre produit.

| Système          | Profondeur hypothétique       | Accès et représentation                                            | Chariots autorisés dans ce concept          |
| ---------------- | ----------------------------- | ------------------------------------------------------------------ | ------------------------------------------- |
| Single Selective | 1 palette                     | Faces dos à dos, accès partagé et baies courtes autour des poteaux | Les quatre classes                          |
| Double Deep      | 2 palettes                    | LIFO par paire, deux cellules physiques                            | Double Reach                                |
| Push Back        | 3 palettes                    | LIFO, une file par baie, carts et rails à 2 %                      | Counter Balance, Single Reach               |
| Drive In         | 5 palettes                    | LIFO, une file par baie, fronts ouverts et rails de support        | Counter Balance                             |
| Pallet Flow      | 4 palettes                    | FIFO, une file par baie, rouleaux à 2 %, deux allées distinctes    | Counter Balance, Single Reach               |
| 2 Way Shuttle    | 8 palettes                    | LIFO frontal, un axe et lift schématique                           | Counter Balance, Single Reach à l'interface |
| 4 Way Shuttle    | 8 palettes, deux groupes de 4 | Gestion automatisée, rails sur deux axes et voie centrale          | Counter Balance, Single Reach à l'interface |

Ces profondeurs, les pentes de 2 % et les restrictions de chariots sont **des choix de concept**, pas des spécifications constructeur. Les autres caractéristiques restent à étudier : compatibilité des palettes, encombrement réel des véhicules dans Drive In, guidage, freins, charges et marges dynamiques.

La voie centrale quatre directions a une largeur égale au maximum de 4 ft et du pas de profondeur de la palette. Elle ne contient aucune position palette et sépare réellement les blocs dans le plan et la 3D. Les poteaux restent exclus des enveloppes complètes des baies ; le moteur n'optimise pas le routage de cette voie entre les baies bloquées. Le rapport donne séparément la surface des allées d'accès et celle des voies de transfert.

Le calcul de flotte des systèmes à navettes concerne uniquement les chariots d'alimentation au sol. La portée de levée de ces chariots ne limite pas les niveaux automatiques, qui utilisent le lift conceptuel. Leur débit automatisé et le nombre de navettes ou de lifts ne sont pas calculés. Le budget indique explicitement que voitures navettes, lifts, convoyeurs et logiciel de pilotage sont exclus. L'animation existante reste accessible dans Automation concept ; les nouveaux équipements sont des représentations statiques.

Le comparatif montre les sept systèmes avec le même chariot sélectionné. Une incompatibilité bloque le placement et indique les chariots requis. Les hypothèses sélectionnées et le périmètre de manutention accompagnent les exports client et interne.

Références de principe consultées : [Double Deep et fourches télescopiques](https://www.interlakemecalux.com/warehouse-racking/pallet-racking), [Push Back LIFO et distinction avec Pallet Flow FIFO](https://www.interlakemecalux.com/warehouse-racking/push-back-pallet-racking), [Drive In et Drive Through](https://www.interlakemecalux.com/warehouse-racking/drive-in-pallet-racking), [Pallet Shuttle](https://www.mecalux.com/warehouse-racking-and-shelving/pallet-shuttle), [navettes quatre directions et lifts](https://www.mecalux.com/warehouse-automation/4-way-pallet-shuttle). Ces sources décrivent les principes ; elles ne valident pas les dimensions choisies pour notre concept.

## Scènes par étape

Le changement d'étape pilote la 3D et le plan en conservant le bâtiment, ses poteaux et ses dégagements. Product ajoute des échantillons de palettes chargées aux dimensions saisies, avec jusqu'à quatre niveaux empilés par SKU. Operation Data ajoute des camions devant les quais de réception et d'expédition lorsque leurs flux sont positifs. MHE ajoute le type de chariot sélectionné et la flotte calculée, limitée à six modèles affichés. Storage System, Budget et Report montrent l'implantation complète calculée. Le cadrage inclut le bâtiment et les camions extérieurs.

Les palettes comportent des lattes, des cartons, des sangles et un film transparent. Les camions et les quatre types de chariots disposent de roues cylindriques, de carrosseries arrondies et de détails de cabine et de manutention. Chaque chariot choisit individuellement sa position initiale, ses destinations dans son segment d'allée, sa vitesse et ses pauses. Les modèles sont alignés sur leur ligne et s'orientent vers leur destination, avec une rotation progressive pendant l'arrêt avant un changement de sens. Une commande Marche/Pause reste disponible. Le mouvement est désactivé au démarrage lorsque le système demande une réduction des animations, et s'arrête en quittant MHE ou en passant au plan statique. Les segments partagés sont séparés longitudinalement entre chariots ; une allée absente ou trop courte n'est pas animée. Ce mouvement illustratif ne valide ni cycles de manutention, ni trafic, ni giration constructeur. Les modifications d'entrées actualisent la scène sans modifier le format des études sauvegardées.

Chaque onglet d'étape possède une icône Lucide et conserve son libellé visible. Dans Budget, « Generate report » remplace « Next » et mène à Report ; les autres étapes conservent leur navigation habituelle.

Si le calcul ne place aucun rack, les trois dernières étapes conservent le bâtiment et affichent la raison dans la vue. Le cas sauvegardé « 4 Way Shuttle + VNA » reste inchangé : le message indique l'incompatibilité et mène au choix MHE. Un chariot compatible permet de régénérer le stockage. Les paramètres sauvegardés ne sont jamais remplacés automatiquement.

Les hypothèses du système de stockage sont repliables, fermées par défaut et sans défilement interne. Le panneau conserve une seule barre fine de 5 px, sans flèches, visible au survol, au focus et pendant le défilement.

## Vérifications

- Tests des six nouvelles géométries : profondeurs physiques, pentes et niveaux, accès FIFO, restrictions de chariots, voie sans stockage, collisions avec poteaux et allocation non négative pour les rangées partiellement remplies.
- 69 tests JavaScript réussis, incluant les fonctions existantes, les valeurs de démarrage Omnione, les limites de grille, le cadrage des quatre vues et les trajets MHE bornés. Les 43 tests Python de la livraison précédente restent la dernière vérification backend ; cette modification concerne le frontend. Sauvegarde des sept choix de système vérifiée précédemment via le vrai backend.
- TypeScript et build Vite réussis. Avertissement de taille de bundle Three.js existant.
- Lint des nouveaux fichiers Python réussi.
- Navigateur Chromium : sélection des sept systèmes, vues 3D et plan de chacun, export client avec les règles correspondantes, budget et export interne, et absence d'onglet budget pour un membre.
- Captures contrôlées à 1440, 768 et 390 pixels ; aucun débordement horizontal ni exception JavaScript. Les essais de l'interface utilisent une API simulée ; les permissions et sauvegardes sont aussi testées séparément avec le vrai backend et une base temporaire.

Les configurations et budgets utilisent les contrôles d'accès et de révision existants. Les anciens réglages `configurator` et `pallet` ne sont pas migrés ni supprimés.
