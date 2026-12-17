# Cahier des charges du configurateur entrepôt CPG Studio

Fonctionnalités à développer étape par étape

Version 1 • 2 novembre 2026 • Document de travail à valider avec Checkpoint

### Pourquoi ce document existe

Nous voulons permettre à un utilisateur de décrire un entrepôt, ses produits et son activité, puis de comparer des solutions de stockage. L’outil doit présenter un aménagement 3D, des résultats compréhensibles et un rapport. Ce document explique ce qu’il faut construire et comment vérifier que chaque partie fonctionne.

### Décision de périmètre

Le parcours commence directement par le bâtiment. Il ne contient aucune étape Register, aucun formulaire de coordonnées et aucune collecte de prospects. L’utilisateur utilise son compte et un workspace déjà existants dans CPG Studio. La connexion à l’application reste distincte du configurateur.

Aucune fonctionnalité IA, aucun import PDF ou DWG et aucun paiement ne sont inclus dans ce cahier des charges. Ces besoins pourront faire l’objet d’un autre document.

### Comment utiliser ce cahier des charges

- Lire les étapes dans l’ordre. Chaque étape présente le but, les saisies, les résultats et un test simple.
- Développer une étape puis faire valider ses critères avant de passer à la suivante.
- Les exemples chiffrés servent à tester les calculs. Ils ne sont pas des valeurs par défaut obligatoires.
- Les points portant la mention À valider nécessitent une décision de Checkpoint avant utilisation commerciale.

### Origine des règles

Le relevé du prototype Warehouse Wizard de prototype.omnione.ca sert de référence fonctionnelle. Les calculs de base ont été confrontés à des résultats observés. Les règles d’ingénierie, les tarifs et le placement complet doivent être approuvés ; une observation du prototype ne vaut pas approbation métier.

## Vue du parcours et mots à connaître

| Ordre | Étape | Ce que fait l’utilisateur |
| --- | --- | --- |
| 1 | Bâtiment | Décrit l’espace et les obstacles. |
| 2 | Produits | Décrit les palettes à stocker. |
| 3 | Activité | Décrit les entrées et sorties de palettes. |
| 4 | Manutention | Compare les types de chariots. |
| 5 | Stockage | Choisit et compare les aménagements. |
| 6 | Budget interne | Estime les coûts si son rôle l’autorise. |
| 7 | Rapport | Relit et exporte sa configuration. |

La vue 3D reste disponible pendant la configuration. L’étape Budget est masquée aux utilisateurs non autorisés. Le passage du stockage au rapport reste possible sans budget.

### Glossaire simple

| Mot | Signification dans cet outil |
| --- | --- |
| Workspace | Dossier de travail partagé contenant une configuration enregistrée. |
| SKU | Référence de produit. Exemple : un modèle de carton sur palette. |
| Position palette | Une place de stockage pour une palette complète. |
| Baie | Un module de rack entre deux cadres verticaux. |
| Niveau | Une hauteur de stockage dans une baie. |
| Rangée | Un ensemble de baies alignées. |
| Allée | Le passage réservé à la circulation ou à la manutention. |
| PPH | Nombre de palettes déplacées en une heure. |
| MHE | Équipements de manutention, notamment les chariots. |
| Capacité et allocation | Capacité : places physiquement disponibles. Allocation : places attribuées aux produits. |

### Unités et lecture des chiffres

Première version de référence : bâtiment en pieds, produits en pouces, charges en livres, budget en dollars canadiens. Chaque champ et chaque résultat porte son unité. Un changement futur vers les mètres devra convertir les valeurs sans changer la géométrie réelle. Les symboles et les arrondis doivent rester cohérents dans les formulaires, la 3D et le rapport.

## Étape 1 Décrire le bâtiment

But : connaître la place disponible avant d’installer des racks. L’utilisateur saisit les dimensions du bâtiment ; les résultats se mettent à jour sans bouton Calculer.

### Champs à prévoir

| Champ | Explication simple | Règle proposée |
| --- | --- | --- |
| Longueur et largeur | Dimensions du sol. | Minimum 50 ft pour chacune. |
| Hauteur libre | Hauteur réellement utilisable sous les obstacles du plafond. | De 10 à 80 ft. |
| Espacement X et Y | Distance souhaitée entre deux lignes de poteaux dans chaque direction. | Minimum 10 ft. |
| Largeur et profondeur du poteau | Dimensions de la section de chaque poteau. | Minimum 0,5 ft ; pas de 0,5. |
| Dégagement autour du poteau | Distance à garder libre entre un rack et un poteau. | Minimum 0 ; pas de 0,5 ft. |
| Dégagement des quatre murs | Distance à garder entre les racks et les murs avant, arrière, gauche et droit. | Minimum 0 ; pas de 0,5 ft. |

Ces bornes reprennent les champs observés du prototype et constituent une proposition à approuver. Les limites manquantes doivent être fixées avant de publier le formulaire. Après approbation, une nouvelle configuration démarre aux valeurs minimales valides ; les valeurs sauvegardées d’un workspace sont conservées.

### Résultats à montrer

- Surface du sol et volume du bâtiment.
- Nombre de lignes de poteaux dans chaque direction, nombre total de poteaux et espacement réel.
- Espace utilisable après retrait des distances aux murs.
- Avertissement si les dégagements ne laissent plus de place pour un rack.

### Exemple facile à vérifier

Pour 500 × 400 ft et 22 ft de hauteur : surface = 200 000 sqft ; volume = 4 400 000 ft³. Avec 8 ft devant et derrière, la longueur utile est 484 ft. Avec 6 ft à gauche et à droite, la largeur utile est 388 ft.

### Critères de validation

BAT01 — Modifier une dimension actualise les chiffres et la scène. BAT02 — Une valeur vide ou invalide affiche un message près du champ. BAT03 — Une enveloppe utile nulle ou négative bloque la génération d’un aménagement. BAT04 — Le serveur applique les mêmes contrôles que le formulaire.

## Étape 1 Placer les poteaux et respecter les distances

But : éviter que les racks traversent les poteaux ou occupent un espace qui doit rester libre. Cette partie utilise les valeurs saisies à l’étape Bâtiment.

### Fonctionnement attendu

- Afficher les poteaux à leur position réelle dans la scène et dans une vue de dessus.
- Add X ajoute une travée dans le sens de la longueur ; Add Y ajoute une travée dans le sens de la largeur.
- Le bouton de retrait associé enlève une travée et réduit la dimension correspondante, sans dépasser le minimum autorisé.
- Conserver l’espacement demandé lors de ces ajouts et retraits.
- Réserver autour de chaque poteau une zone interdite aux racks ; réserver également les dégagements des murs.

### Formule de grille observée

Le nombre de travées X est la partie entière inférieure de longueur ÷ espacement demandé. Le nombre de lignes est ce résultat + 1. L’espacement réel est longueur ÷ nombre de travées. Appliquer la même convention à Y après validation du cas non divisible dans cet axe.

| Exemple avec espacement X de 20 ft | Lignes X | Espacement réel |
| --- | --- | --- |
| Longueur 510 ft | 26 | 20,4 ft |
| Longueur 519 ft | 26 | 20,76 ft, affiché 20,8 |
| Longueur 520 ft | 27 | 20 ft |

### Exemple de poteaux

Avec 26 lignes X et 21 lignes Y, il y a 546 poteaux. Si les poteaux de bord sont exclus, les poteaux intérieurs sont 24 × 19 = 456. Ces deux compteurs doivent porter des noms différents.

### Critères de validation

BAT05 — Add X sur le bâtiment 500 × 400 avec espacement 20 produit une longueur 520 et 567 poteaux. Le retrait restaure le bâtiment initial. BAT06 — Aucun rack ne traverse une zone de poteau interdite. BAT07 — Une vue de dessus permet de comprendre les zones bloquées.

### À valider avant développement du placement

Checkpoint doit confirmer les distances métier, les exceptions éventuelles, les voies de sécurité et les règles de repli des baies doubles en simples. Le moteur complet de collision du prototype n’a pas été reproduit ; ce cahier exige un placement vérifiable, sans présumer que sa formule est connue.

## Étape 2 Décrire les produits à stocker

But : savoir quelles palettes doivent entrer dans les racks et combien de places elles nécessitent. L’utilisateur peut créer plusieurs lignes de produits, les modifier et les retirer.

| Saisie | Ce que cela signifie | Contrôle attendu |
| --- | --- | --- |
| Nom du produit | Nom lisible, par exemple Produit A. | Obligatoire ; longueur maximale à fixer. |
| Largeur et longueur | Dimensions de la charge sur palette. | Strictement positives ; pouces affichés. |
| Hauteur | Hauteur de charge utilisée pour le calcul des niveaux. | Strictement positive ; convention palette comprise ou non à approuver. |
| Positions demandées | Nombre de places à réserver pour ce produit. | Entier positif ; ne pas confondre avec les cartons par palette. |
| Niveaux souhaités | Nombre de hauteurs de stockage demandé. | Entier au moins égal à 1 ; vérifier le maximum disponible. |
| Mode de baie | Simple, double ou automatique. | Choix obligatoire ; comportement de repli expliqué. |

### Type de palette

Proposer CHEP GMA 40 × 48 in, Euro 31,5 × 47,2 in, Plastic 40 × 48 in, Industrial 48 × 48 in et Custom. Pour Custom, demander les dimensions. Afficher séparément le type de palette et la taille de la charge. Ne pas écraser silencieusement une dimension produit déjà saisie.

### Résultats et exemple

Afficher le nombre de produits, la demande totale, les niveaux disponibles et l’affectation par produit. Exemple : A demande 1 200 places et B 800 ; la demande totale est 2 000. L’allocation finale et le déficit éventuel apparaissent après le calcul du stockage.

### Cas où la hauteur ne suffit pas

Afficher clairement « 3 niveaux demandés, 2 possibles ». Demander une correction ou expliquer explicitement la réduction appliquée. La formule candidate de niveaux, encore à approuver, se trouve dans l’annexe technique ; elle ne doit pas être présentée comme une règle d’ingénierie certaine.

### Critères de validation

PRO01 — Ajouter ou retirer un produit met à jour la demande. PRO02 — Réduire la hauteur du bâtiment recalcule les niveaux possibles et indique les incompatibilités. PRO03 — Les dimensions de palette et de charge restent explicites. PRO04 — Chaque rangée est rattachée au produit qui l’occupe.

## Étape 3 Décrire les activités de la journée

But : estimer les mouvements à traiter et les besoins en chariots. Une équipe correspond ici à une période de travail, par exemple Matin ou Après midi.

### Saisies

- Créer, renommer et retirer une période de travail.
- Pour chaque période : palettes entrantes par heure, palettes sortantes par heure, heures de travail et opérateurs présents.
- Pour l’ensemble : jours de travail par semaine et palettes transportées par camion routier.

Les flux et opérateurs sont des entiers positifs ou nuls. La durée doit être positive ; les jours sont compris entre 1 et 7. Empêcher un total de durées supérieur à 24 heures si les périodes sont successives. Le traitement de périodes simultanées est hors première version, sauf décision de Checkpoint.

### Exemple de référence

| Période | Entrées par heure | Sorties par heure | Durée | Opérateurs |
| --- | --- | --- | --- | --- |
| Matin | 100 | 150 | 8 h | 4 |
| Après midi | 80 | 120 | 8 h | 4 |

Avec 5,5 jours/semaine et 26 palettes/camion : 16 h/jour, 88 h/semaine, 1 440 palettes entrantes et 2 160 sortantes par jour. La pointe observée est 150 palettes/h. Il y a 8 opérateurs cumulés dans la journée, mais au maximum 4 dans une période.

### Ne pas confondre les indicateurs

Le compteur du prototype donne 56 camions/jour en calculant uniquement les entrées : 1 440 ÷ 26, arrondi au supérieur. Notre libellé doit donc être Camions entrants estimés. Si les sorties sont ajoutées, afficher un deuxième compteur avec sa propre formule approuvée.

La pointe du prototype est le maximum des débits entrants et sortants de chaque période. Ce choix ne cumule pas les deux flux. Checkpoint doit confirmer si cette convention représente le travail réel attendu des chariots.

### Critères de validation

ACT01 — Modifier un débit actualise les volumes et la pointe. ACT02 — Avec 6 h le matin et 8 h l’après midi, les entrées deviennent 1 240/jour. ACT03 — Passer à 6 jours donne 84 h/semaine. ACT04 — Le libellé des camions précise le sens du flux compté.

## Étape 4 Comparer les chariots de manutention

But : comparer la place nécessaire à la circulation et le nombre de chariots permettant de traiter le débit. Ces chiffres sont des hypothèses de catalogue à approuver, pas une promesse de performance réelle.

| Type | Allée | Cycle | Débit par heure | Levée maximale | Charge |
| --- | --- | --- | --- | --- | --- |
| Counter Balance | 12 ft | 120 s | 30 | 240 in | 5 000 lb |
| Single Reach | 9 ft | 144 s | 25 | 360 in | 4 500 lb |
| Double Reach | 9,5 ft | 165 s | 22 | 360 in | 4 000 lb |
| VNA | 6 ft | 180 s | 20 | 540 in | 3 500 lb |

### Informations à afficher

- Une fiche du chariot choisi : allée, cycle, levée, charge et exigences de sol.
- Un comparatif dans le même bâtiment pour les quatre types.
- Le débit par chariot, la flotte recommandée et son utilisation théorique.
- Les incompatibilités avec le stockage, la hauteur de levée ou les exigences de sol. Une alerte ne doit pas se limiter à un mot sans explication.

### Calcul à reproduire après approbation

Débit par chariot = 3 600 ÷ durée du cycle, arrondi à l’entier le plus proche. Flotte = pointe ÷ débit par chariot, arrondi au supérieur. Utilisation = pointe ÷ capacité horaire totale de la flotte, affichée en pourcentage.

Exemple : avec Single Reach, 150 palettes/h et 25 par chariot, la recommandation est 6. Avec Double Reach, le prototype utilise 22 après arrondi : 154 palettes/h donnent 7 chariots et 155 en donnent 8. Le cas sans mouvement doit être défini : proposition, 0 chariot et utilisation non applicable.

### Critères de validation

MHE01 — Les mêmes entrées d’activité servent à tous les chariots. MHE02 — Les seuils 154 et 155 du Double Reach sont couverts par des tests. MHE03 — La sélection modifie la largeur des allées dans le calcul géométrique. MHE04 — Les restrictions sont expliquées et les combinaisons interdites sont bloquées.

### Décisions Checkpoint nécessaires

Confirmer cycles, sol, marges opérationnelles, précision avant arrondi et compatibilités. La charge admissible ne peut pas être validée par produit tant que le poids de sa palette n’est pas saisi ; l’ajout de ce champ doit être décidé avant de revendiquer cette vérification.

## Étape 5 Choisir le système de stockage

But : comparer différentes façons de ranger les palettes. Chaque option doit produire une géométrie et des résultats cohérents avec ses règles propres.

| Système | Explication simple | Donnée observée à confirmer |
| --- | --- | --- |
| Single Selective | Accès direct à chaque palette. | Densité ×1 ; sélectivité 100 %. |
| Double Deep | Deux palettes en profondeur. | ×1,6 ; 50 % ; équipement compatible requis. |
| Push Back | Les palettes sont poussées sur une file. La dernière entrée ressort d’abord. | ×2,2 ; 33 %. |
| Drive In | Stockage dense en profondeur, avec accès du chariot dans les couloirs de stockage. | ×2,8 ; 10 %. |
| Pallet Flow | Les palettes avancent sur des rouleaux par gravité. La première entrée ressort d’abord. | ×2,5 ; 20 %. |
| 2 Way Shuttle | Navette se déplaçant sur un axe principal. | ×3 ; 25 %. |
| 4 Way Shuttle | Navette capable de changer d’axe de déplacement. | ×3,5 ; 40 %. |

La sélectivité décrit la facilité d’accès direct aux palettes. Les multiplicateurs de densité sont des données affichées du prototype. Ils ne suffisent pas à calculer un plan réel : ne pas multiplier une capacité Selective pour annoncer celle d’un autre système.

### Résultats obligatoires

- Demande totale, capacité physique, positions allouées et positions manquantes.
- Rangées occupées et baies par rangée, en distinguant simples et doubles.
- Niveaux par produit, baies bloquées et conversions en baies courtes.
- Nombre d’allées réellement utilisé et surface de circulation, avec définition claire.

### Critères de validation

STO01 — La somme des positions par baie égale le total annoncé. STO02 — L’allocation ne dépasse jamais la capacité. STO03 — Une demande impossible affiche un déficit et ses raisons. STO04 — Aucun rack n’occupe les dégagements interdits. STO05 — Le changement de système recalcule la géométrie et les résultats, pas seulement son nom.

Livrer d’abord Single Selective avec des règles validées. Ajouter chaque autre système séparément après approbation de sa profondeur, de ses contraintes et de ses jeux d’essai.

## Vue 3D Comprendre le résultat

But : permettre à une personne non spécialiste de comprendre l’aménagement et de retrouver visuellement les résultats chiffrés. La vue occupe la majorité de l’espace disponible dans l’interface.

### Ce que la scène doit représenter

- Le bâtiment à ses proportions réelles, les poteaux et les espaces laissés libres.
- Les racks, leurs niveaux et les palettes affectées à chaque produit.
- Les zones de circulation et les équipements propres au système choisi.
- Des couleurs lisibles, une légende des produits et des dimensions accompagnées de leur unité.

### Commandes de navigation

Prévoir rotation libre, vue isométrique, dessus, avant, arrière, gauche et droite. Ajouter les vues techniques dessus, côté et façade. Fournir Recentrer, Zoom et Réinitialiser la vue. Les commandes doivent fonctionner avec la souris et disposer de libellés compréhensibles.

### Mouvements

Permettre de mettre en pause la rotation et les objets mobiles. Les chariots et navettes doivent suivre des chemins compatibles avec les allées. Une animation illustrative doit être présentée comme telle ; elle ne prouve pas que le débit horaire sera atteint. Une simulation opérationnelle détaillée n’est pas incluse dans cette version.

### Cas de contrôle visuel

Afficher un petit bâtiment avec un seul produit pour vérifier les proportions. Ajouter ensuite un poteau au voisinage d’une baie : la baie doit être déplacée, raccourcie selon une règle approuvée, ou supprimée du plan avec une explication. Changer la caméra ne doit pas déformer les dimensions du bâtiment.

### Critères de validation

VUE01 — Les chiffres, les racks visibles et les données du rapport proviennent du même calcul. VUE02 — Les trois dimensions restent lisibles. VUE03 — Réinitialiser la caméra affiche l’ensemble du bâtiment. VUE04 — Les objets ne traversent pas les racks ou poteaux. VUE05 — La pause arrête effectivement les mouvements concernés.

### Performance et accessibilité

Prévoir un état de chargement et une erreur compréhensible si la 3D ne peut pas démarrer. Les résultats chiffrés restent consultables. Le nombre maximal de baies et le temps de recalcul acceptable doivent être fixés avec un cas de référence matériel avant la recette finale.

## Étape 6 Estimer le budget interne

But : obtenir une estimation lisible pour les personnes autorisées. Cette étape est interne. Le rôle administrateur de l’application est proposé comme premier rôle autorisé ; Checkpoint doit approuver ce choix ou demander un droit spécifique.

### Champs et règles

- Tarif CAD par position, propre à chaque système de stockage.
- Tarif CAD par chariot, propre à chaque classe.
- Flotte budgétaire initialisée depuis la recommandation MHE.
- Tarif optionnel du bâtiment en CAD par sqft ; 0 signifie exclu.
- Pourcentages d’installation, de transport et de provision.

Si la flotte budgétaire est modifiée manuellement, afficher l’écart avec la recommandation. Lorsqu’une entrée d’activité change, proposer le réalignement sans supprimer silencieusement une dérogation. Les tarifs réels doivent être fournis par Checkpoint, avec leur date d’effet.

### Exemple de calcul appréhendable

| Poste | Calcul de référence | Montant CAD |
| --- | --- | --- |
| Stockage | 2 000 positions × 120 | 240 000 |
| Chariots | 6 × 62 500 | 375 000 |
| Bâtiment | Tarif 0 donc exclu | 0 |
| Sous total | Somme des trois postes | 615 000 |
| Installation | 12 % du sous total | 73 800 |
| Transport | 5 % du sous total | 30 750 |
| Provision | 8 % du sous total | 49 200 |
| Total | Sous total et trois majorations | 768 750 |

Chaque pourcentage s’applique au même sous-total, y compris le bâtiment lorsqu’il est inclus. Les pourcentages ne sont pas appliqués les uns après les autres. Les taxes et conditions de devis doivent être approuvées séparément.

### Critères de validation

BUD01 — L’exemple donne 768 750 CAD. BUD02 — Ajouter un tarif bâtiment le fait entrer dans le sous-total et dans l’assiette des majorations. BUD03 — Un utilisateur non autorisé ne peut obtenir les coûts ni par l’écran, ni par l’API, ni par un export. BUD04 — Une dérogation de flotte reste visible.

## Étape 7 Relire et exporter le rapport

But : présenter une configuration compréhensible et partageable. Le rapport reprend le nom du workspace ; il ne demande pas de remplir une nouvelle inscription.

### Contenu commun

- Bâtiment, grille de poteaux et dégagements.
- Produits, dimensions, demande, niveaux et modes de baie.
- Périodes de travail, flux, volumes et hypothèses de pointe.
- Chariot retenu, largeur d’allée et flotte recommandée.
- Système de stockage, capacité, allocation, déficit et contraintes.
- Date, unités, version des règles de calcul et avertissements restant à résoudre.

### Deux sorties différentes

Rapport client : données techniques et hypothèses utiles à la compréhension, sans tarifs ni coûts internes. Rapport interne : mêmes informations avec les tarifs, la flotte budgétaire et les montants détaillés. Chaque sortie doit être construite avec une liste explicite de champs autorisés.

Première livraison : récapitulatif lisible à l’écran et téléchargement JSON. Un PDF mis en page pourra être livré ensuite si Checkpoint le demande. Le prototype fournit du JSON dans les essais réalisés ; ne pas annoncer un PDF déjà disponible.

### Défaut du prototype à éviter

Le budget masqué à l’écran reste présent dans son export client, à l’intérieur des résultats de calcul. Notre export doit exclure ces champs à tous les niveaux. Cacher un bouton ou retirer seulement le bloc Budget ne suffit pas.

### Critères de validation

RAP01 — Les valeurs du rapport correspondent exactement à la configuration enregistrée. RAP02 — Le JSON client ne contient aucun coût, tarif ou total financier. RAP03 — Le téléchargement interne est réservé au rôle autorisé. RAP04 — Un déficit ou une incompatibilité reste visible dans le rapport. RAP05 — Les fichiers indiquent les unités et la version du moteur.

### Présentation des avertissements

Écrire par exemple « 120 places manquent pour le produit B » ou « Le chariot choisi ne peut pas atteindre le niveau demandé ». Éviter un simple FITS ou TIGHT sans définition. Ne jamais annoncer une implantation approuvée si des règles ou des contraintes restent non validées.

## Organisation du développement et sauvegarde

Cette page s’adresse au développeur. Elle transforme le parcours utilisateur en lots livrables sans imposer une réécriture des fonctionnalités déjà présentes.

| Lot | Travail à réaliser | Condition pour passer au suivant |
| --- | --- | --- |
| 1 | Configuration versionnée et sauvegarde par workspace. | Rechargement et changement de workspace fiables. |
| 2 | Bâtiment, grille, poteaux et dégagements. | Tests BAT01 à BAT07 validés. |
| 3 | Produits et placement Single Selective. | Comptage cohérent et déficit explicite. |
| 4 | Activité et chariots de manutention. | Formules et compatibilités approuvées. |
| 5 | Autres systèmes de stockage un par un. | Chaque système a ses règles et ses cas de recette. |
| 6 | Vue 3D complète et mouvements. | Scène cohérente avec le calcul. |
| 7 | Budget autorisé et rapports filtrés. | Tests d’accès et d’export validés. |

### Persistance et droits

Sauvegarder les entrées dans le workspace sélectionné. Une réouverture restaure les paramètres. Un changement de workspace n’écrase pas celui que l’utilisateur quitte. Conserver les règles owner et utilisateurs partagés existantes ; une lecture ou écriture non autorisée est refusée côté serveur. Afficher l’état de sauvegarde uniquement si nécessaire, notamment en cas d’erreur.

### Séparation technique attendue

Frontend : une page par étape dans le layout existant, avec composants de champs réutilisés. Backend Python : router reçoit la requête, handler coordonne, service applique les règles et accède aux modèles SQLModel. Le moteur de calcul reste séparé des accès à la base pour pouvoir être testé indépendamment.

La scène, les indicateurs et le rapport consomment le même résultat calculé. Les dépendances FastAPI contrôlent la session et le rôle ; les opérations sur un workspace utilisent les contrôles de propriétaire ou de membre déjà prévus. Ajouter une permission interne au budget après approbation du modèle de rôles.

### Contrôles indispensables

Valider les champs et leurs combinaisons côté serveur. Versionner le schéma et les règles. Protéger les mises à jour concurrentes pour éviter qu’un utilisateur écrase silencieusement les changements d’un autre. Prévoir une erreur de calcul lisible et conserver la dernière configuration valide.

## Annexe Calculs et décisions à faire approuver

### Calculs de référence vérifiés sur les essais

| Indicateur | Règle de référence |
| --- | --- |
| Surface et volume | Longueur × largeur ; puis surface × hauteur. |
| Entrées et sorties par jour | Somme du débit de chaque période × sa durée, séparément par sens. |
| Heures par semaine | Somme des heures de période × jours par semaine. |
| Pointe observée | Maximum de tous les débits entrants et sortants. |
| Camions entrants | Entrées journalières ÷ palettes par camion, arrondi au supérieur. |
| Débit et flotte MHE | Débit = 3 600 ÷ cycle arrondi ; flotte = pointe ÷ débit arrondi au supérieur. |
| Capacité de baie | Palettes par poutre × niveaux effectifs × profondeur réelle en palettes. |

### Formule candidate des niveaux

Prendre la hauteur du bâtiment en pouces, retirer 24 pouces, puis diviser par la hauteur du produit augmentée de 12 pouces. Garder la partie entière inférieure. Cette formule correspond aux seuils observés ; les marges de 24 et 12 pouces sont inférées et doivent être approuvées.

Exemple : bâtiment 22 ft, produit 60 in : (264 − 24) ÷ (60 + 12) donne 3 niveaux après arrondi inférieur. Le traitement des cas trop bas et le minimum admis restent à définir. Aucun résultat invalide ne doit être masqué par un niveau forcé sans explication.

### Questions précises pour Checkpoint

- Quelles dimensions, distances aux murs et marges autour des poteaux faut-il imposer pour chaque solution ?
- La hauteur produit inclut-elle la palette ? Quelles réserves verticales appliquer ?
- Comment placer les baies et attribuer les rangées entre produits ? Quelles règles de repli sont autorisées ?
- Quelles profondeurs, contraintes FIFO ou LIFO et compatibilités MHE faut-il appliquer aux sept stockages ?
- La pointe doit-elle prendre le maximum des flux ou additionner certains mouvements ? Quelle marge de productivité prévoir ?
- Quels tarifs CAD, taxes, dates d’effet et rôles autorisés au budget faut-il utiliser ?

Le cahier des charges est prêt à être utilisé comme plan de réalisation. Les points ci-dessus doivent être tranchés avant de qualifier les résultats de validés pour un projet client. Les sources techniques détaillées sont conservées dans reference.html, formulas.html et les fichiers JSON du même dossier.

Sources : [référence fonctionnelle](reference.html), [vérification des formules](formulas.html), [scénarios observés](scenarios.json).
