# Cahier des charges : du configurateur de rack au poste de conception d'entrepôt

Fonctionnalités à développer par lots, tirées de l'analyse de CET Material Handling

Version 1 • 8 décembre 2026 • Document de travail à valider avec Checkpoint

### Pourquoi ce document existe

Le System Configurator configure aujourd'hui une rangée de rack sélectif. Warehouse study place des racks conceptuels dans un bâtiment. Nous voulons un outil où un concepteur importe le plan d'un bâtiment, y dessine ses rangées, voit les conflits, obtient une nomenclature chiffrée et sort des documents prêts pour le client et l'installateur.

Ce cahier décrit ce qu'il faut construire et comment vérifier chaque partie. Il traduit en exigences les fonctions observées dans l'analyse [fonctionnalités des vidéos](fonctionnalites-videos.md).

### Ce que ce document n'est pas

- Ce n'est pas une copie de CET. Nous reprenons des **fonctions** (importer un plan, dessiner une rangée, chiffrer). Nous ne reprenons ni leur code, ni leurs symboles, ni leurs catalogues, ni leur nom, ni l'apparence de leur interface.
- Les fonctions viennent de vidéos et de pages publiques. Elles disent ce que le logiciel fait, pas comment il le calcule. Chaque règle de calcul ci-dessous est à définir et à valider par l'ingénierie de Checkpoint.

### Comment utiliser ce cahier des charges

- Lire les lots dans l'ordre de livraison (voir la fin du document). Un lot est terminé quand tous ses tests d'acceptation passent.
- Colonne **Priorité** : **P1** indispensable pour le lot, **P2** utile, **P3** plus tard.
- La mention **À valider** signale une décision de Checkpoint nécessaire avant utilisation commerciale.
- Colonne **Source** : où la fonction a été observée (numéro de la section de l'analyse). Les fonctions sans source viennent de besoins internes.

### Glossaire simple

| Mot | Signification dans cet outil |
| --- | --- |
| Projet | Un dossier de travail contenant un ou plusieurs plans. |
| Plan | Une vue de dessus d'un bâtiment, avec ses poteaux, ses murs et les objets placés. |
| Objet placé | Une rangée de rack, une mezzanine, une protection, etc., posée sur le plan. |
| Rangée | Des baies alignées entre deux cadres d'extrémité. |
| Baie | Un module de rack entre deux cadres verticaux. |
| Fond de plan | Un PDF ou un DWG importé sous le dessin, comme référence. |
| Nomenclature | La liste des pièces avec quantités (BOM). |
| Lasso | Entourer une zone du plan pour en tirer une nomenclature. |
| Étiquette | Un marquage coloré (par exemple « Phase 1 ») appliqué à des objets. |
| Feuille | Une page de document (plan, élévation, nomenclature, 3D) prête à exporter en PDF. |

### Unités

Le bâtiment est saisi en pieds, les produits en pouces, les charges en livres, comme le reste de CPG Studio. L'utilisateur peut basculer en mètres et millimètres. Chaque champ affiche son unité. Les calculs gardent une seule unité interne.

---

## Principe : un modèle commun d'objets placés

Chaque objet du plan (rangée, mezzanine, protection…) est décrit de la même façon :

| Élément | Rôle |
| --- | --- |
| Type | Selective, drive-in, mezzanine, etc. |
| Paramètres | Les réglages saisis par l'utilisateur. |
| Position | Emplacement et rotation sur le plan, niveau du bâtiment. |
| Règles | Contrôles qui produisent des alertes. |
| Géométrie | Ce qui est dessiné en 2D et en 3D. |
| Lignes de nomenclature | Ce que l'objet ajoute à la liste des pièces. |

Ainsi, ajouter un type d'objet n'oblige pas à réécrire le plan, la nomenclature, le devis ni les PDF.

---

## Lot 0 : socle

**But.** Préparer le code pour que plusieurs rangées puissent vivre sur un même plan, sans rien casser.

**À réutiliser.** `src/features/system-configurator/configurator.ts` (environ 3 700 lignes : calcul, règles, nomenclature, géométrie 3D dans un seul fichier), `src/components/system-configurator.tsx`, `src/features/system-configurator/systems.ts`, le catalogue de configurations (version 2) et l'enregistrement par workspace.

| ID | Exigence | Test d'acceptation | Priorité |
| --- | --- | --- | --- |
| L0-1 | Le calcul d'une rangée (dimensions, règles, nomenclature) est séparé de l'affichage 3D et de l'interface. | Les tests existants (`tests/system-configurator.test.mjs`) passent sans modification de résultat. | P1 |
| L0-2 | Une rangée peut être calculée sans fenêtre ni scène 3D (calcul « à sec »). | Un test calcule 50 rangées de suite sans navigateur. | P1 |
| L0-3 | Un projet contient une liste d'objets placés au format ci-dessus, enregistrée avec le workspace. | Enregistrer, recharger : mêmes objets, mêmes positions. | P1 |
| L0-4 | Les anciennes sauvegardes (une seule configuration) s'ouvrent comme un plan à une rangée. | Ouvrir trois sauvegardes anciennes : même nomenclature qu'avant. | P1 |
| L0-5 | La taille maximale d'une sauvegarde de projet est relevée et documentée. | Un projet de 200 rangées s'enregistre ; au-delà, un message clair. À valider. | P2 |

---

## Lot 1 : prix et devis

**But.** Sortir un devis à partir de la nomenclature existante. C'est le lot au meilleur rapport valeur sur effort.

**Existant.** La nomenclature (section Summary & BOM, export CSV) n'a aucun prix. `src/warehouse-budget.ts` calcule un budget par position, à ne pas confondre.

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L1-1 | Un administrateur importe une liste de prix (Excel ou CSV) : référence, description, prix, devise, unité. | Importer 500 lignes ; les erreurs (doublon, prix vide) sont listées ligne par ligne sans bloquer le reste. | P1 | 6, 7, 9.3 |
| L1-2 | Chaque ligne de nomenclature reçoit son prix par la référence. Une ligne sans prix est signalée, pas mise à zéro en silence. | Une nomenclature de 40 lignes dont 3 sans prix affiche « 3 lignes sans prix » et le total le précise. | P1 | 6, 9.1 |
| L1-3 | Le prix peut aussi venir d'un groupe de marchandises (par exemple « lisses ») quand la pièce n'a pas de prix propre. | Retirer le prix d'une lisse : le prix du groupe s'applique et la ligne est marquée « prix de groupe ». | P2 | 6 |
| L1-4 | Des facteurs de coût s'ajoutent au total : remise, montage, emballage, manutention, transport. Chacun est en pourcentage ou en montant. | Un total de 10 000 avec remise 5 % puis montage 8 % donne le résultat attendu, et l'ordre d'application est affiché. | P1 | 6, 9.1 |
| L1-5 | Un coût d'installation peut se calculer à partir d'un temps par pièce et d'un taux horaire. | Temps et taux saisis : le coût d'installation apparaît comme une ligne distincte. | P2 | 9.1 |
| L1-6 | La nomenclature affiche aussi le poids total. | Le poids total est la somme poids unitaire × quantité, vérifiée sur un exemple à la main. | P2 | 9.1 |
| L1-7 | Un devis PDF contient : en-tête client et projet, lignes, facteurs, total, conditions et validité. | Un devis de référence est relu et approuvé par une personne des ventes. À valider. | P1 | 6 |
| L1-8 | Le prix affiché change quand la configuration change, sans action de l'utilisateur. | Ajouter un niveau : le total monte dans la seconde. | P1 | 9.1 |
| L1-9 | Des profils masquent les prix (par exemple un agent externe voit la nomenclature sans prix). Le serveur ne transmet pas les prix à ces profils. | Un compte sans droit de prix ne reçoit aucun prix dans la réponse de l'API. | P1 | 9.2 |
| L1-10 | Les prix sont versionnés : un devis garde la liste de prix utilisée. | Changer la liste ; l'ancien devis garde ses prix. | P2 | |
| L1-11 | Les prix ne figurent pas dans l'export client sauf choix explicite. | Export client sans prix par défaut. À valider. | P1 | |

**À valider.** Source des prix (fichier fourni par Checkpoint ou fabricant), devise (CAD), taxes, arrondis.

---

## Lot 2 : fond de plan (PDF et DWG)

**But.** Partir du vrai bâtiment du client.

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L2-1 | L'utilisateur glisse un PDF dans le plan. Il choisit la page et la zone à utiliser. | Un PDF de 5 pages : choisir la page 3 et une zone rectangulaire. | P1 | 3 |
| L2-2 | Mise à l'échelle : l'utilisateur mesure une longueur connue sur le PDF et tape la vraie valeur ; tout le fond est remis à l'échelle. | Mesurer 200 px, saisir 10 m ; une longueur de contrôle de 20 m mesurée ensuite est exacte à 0,5 % près. À valider. | P1 | 3 |
| L2-3 | Le fond peut être déplacé, tourné, masqué, verrouillé. | Verrouillé, il ne bouge pas quand on déplace une rangée. | P1 | 3 |
| L2-4 | Le fond est visible en 2D et optionnellement à plat en 3D. | Option de 3D cochée : le PDF s'étale sous les racks. | P2 | 3 |
| L2-5 | Import d'un DWG (et DXF) : l'utilisateur définit d'abord un point zéro, puis importe le plan. | Le même DWG importé avec le même point zéro donne la même position à chaque fois. | P1 | 4 |
| L2-6 | Panneau des calques : liste, filtre, visibilité, couleur, possibilité de s'accrocher ou non. | Masquer un calque le retire de l'écran ; l'accrochage ne se fait plus dessus. | P1 | 4 |
| L2-7 | Cliquer un élément surligne son calque. | Cliquer un poteau : le calque « poteaux » est mis en évidence dans la liste. | P2 | 4 |
| L2-8 | « Murs depuis un calque » : un calque (poteaux, murs) devient une structure 3D pleine, utilisée par la détection de collision. | Le calque des poteaux d'un DWG de test produit le bon nombre de poteaux. | P1 | 4, 8 |
| L2-9 | L'unité du DWG (pouces, mm…) est détectée ou demandée ; une unité incohérente est signalée. | Un DWG en mm importé comme pouces affiche un avertissement de taille. | P1 | 9.3 |
| L2-10 | Le fond de plan reste dans le projet (pas de lien vers un fichier local). | Ouvrir le projet sur un autre ordinateur : le fond est présent. | P1 | |
| L2-11 | Taille maximale du fichier et temps d'import affichés ; un fichier trop lourd est refusé avec un message clair. | Un DWG de 50 Mo : message ou import en moins de la limite fixée. À valider. | P2 | |

**Hors périmètre de ce lot.** Export DWG, import IFC ou Revit : aucune source ne les décrit.

---

## Lot 3 : dessiner sur le plan

**But.** Poser, déplacer et copier des rangées sur le plan, avec alerte de collision.

**À réutiliser.** `src/warehouse-study.ts` (grille de poteaux, dégagements, collisions de rangées), l'édition 3D du System Configurator (glisser une lisse, un cadre), l'outil de mesure à accrochage.

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L3-1 | Outil « Rangée » : un clic pose le début, un second clic la fin ; la rangée se dessine en 2D et en 3D en même temps. | Dessiner une rangée de 12 baies ; elle apparaît dans les deux vues. | P1 | 1 |
| L3-2 | La rangée suit les réglages de la configuration choisie (cadre, lisses, niveaux, décks…). | Changer le nombre de niveaux dans la configuration : toutes les rangées de ce type changent. | P1 | 1, 9.1 |
| L3-3 | Un nombre entier de baies : la longueur dessinée s'arrondit au nombre de baies, ou la dernière baie s'adapte (choix de l'utilisateur). | Dessiner 30 pi avec baies de 8 pi : 3 baies de 8 pi + message de reste de 6 pi, ou 4 baies ajustées. | P1 | 1 |
| L3-4 | Accrochage : aux murs, aux poteaux, aux autres rangées, à la grille, aux calques CAD. L'accroche trouvée est annoncée au curseur. | Approcher une rangée d'un mur : elle s'arrête au dégagement réglé. | P1 | 4, 5 |
| L3-5 | Boîte de réglages avant la pose : Tab passe d'un champ à l'autre, la barre d'espace change une option, un nombre exact se tape au clavier. | Poser une rangée de longueur 5 000 mm uniquement au clavier. | P2 | 5 |
| L3-6 | Rangées dos à dos : deuxième rangée jumelée avec l'espace entre rangées (« flue ») réglé. | Deux rangées dos à dos : l'espace saisi est respecté et mesuré. | P1 | 1 |
| L3-7 | Détection de collision avec poteaux et murs. Une rangée qui touche une obstruction est marquée en rouge avec la raison. | Poser une rangée sur un poteau : rouge et message « poteau en conflit ». | P1 | 1, 4 |
| L3-8 | Au choix de l'utilisateur : retirer automatiquement les positions de charge en conflit avec un poteau, ou refuser la pose. | Option « retirer » : la baie perd la position en conflit ; la nomenclature suit. | P2 | 1 |
| L3-9 | Allée minimale : alerte si l'allée entre deux rangées est plus étroite que la valeur du chariot choisi. | Chariot demandant 12 pi, allée de 10 pi : alerte. À valider (valeurs par chariot). | P1 | |
| L3-10 | Déplacer, tourner, copier, aligner, supprimer une ou plusieurs rangées. Annuler et rétablir. | Copier 5 rangées, annuler : retour à l'état exact. | P1 | |
| L3-11 | Placement continu : après une pose, une nouvelle rangée suit le curseur et s'aligne sur la précédente. | Poser 4 rangées parallèles avec 4 clics. | P2 | 5 |
| L3-12 | Détection des chevauchements entre rangées et entre tout objet placé. | Deux rangées qui se recouvrent : alerte. | P1 | |
| L3-13 | Performance : un plan de 200 rangées reste fluide (niveau de détail réduit au loin, détails de charges masqués au-delà d'un seuil). | 200 rangées : plus de 30 images par seconde sur un ordinateur de bureau de référence. À valider (matériel de référence). | P2 | 9.2 |
| L3-14 | Navigation 2D et 3D : zoom à la molette, panoramique, orbite, hauteur de caméra. | Mêmes gestes en 2D et en 3D. | P2 | 5 |

---

## Lot 4 : nomenclature globale, lasso et étiquettes

**But.** Chiffrer tout un entrepôt, ou une zone, ou une phase.

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L4-1 | La nomenclature d'un projet regroupe toutes les rangées, avec une colonne « où » (rangée, zone, niveau). | Trois rangées identiques : quantités ×3 et détail par rangée. | P1 | 1, 7 |
| L4-2 | Lasso : l'utilisateur entoure une zone (rectangle ou forme libre) ; la nomenclature de cette zone s'affiche. | Entourer 2 rangées sur 5 : la liste ne contient que ces 2 rangées. | P1 | 1, 6 |
| L4-3 | Étiquettes : catégories créées par l'utilisateur (par exemple « Phase »), chacune avec des valeurs colorées (Phase 1, 2, 3). | Créer « Phase » avec 3 valeurs et 3 couleurs. | P1 | 6 |
| L4-4 | Une étiquette s'applique par rectangle, forme libre ou objet par objet, et se voit en 2D et en 3D. | Étiqueter 4 rangées en Phase 1 ; elles sont colorées dans les deux vues. | P1 | 6 |
| L4-5 | La nomenclature se filtre par étiquette, et le devis aussi. | Filtre « Phase 2 » : liste et total de la phase 2 seulement. | P1 | 6 |
| L4-6 | Une pièce commune à plusieurs rangées (cadre partagé dos à dos) n'est comptée qu'une fois. | Deux rangées dos à dos : le nombre de cadres correspond au calcul à la main. | P1 | |
| L4-7 | Export Excel et CSV de la nomenclature, avec accents lisibles dans Excel. | Ouvrir le CSV dans Excel : aucun caractère abîmé. | P1 | 7, 9.2 |
| L4-8 | Un « légende » compte les positions de palettes ou de charges (total, par produit) et les compare à un besoin saisi. | Besoin de 2 000 positions, 1 960 dessinées : avertissement « il manque 40 ». | P1 | 9.2 |
| L4-9 | Envoi de la nomenclature vers le système de gestion de l'entreprise (Zoho ou ERP). | Une nomenclature de test arrive dans l'outil cible avec les bonnes références. À valider (système cible). | P3 | 9.2 |

---

## Lot 5 : feuilles et documents

**But.** Produire les documents que reçoivent le client et l'installateur.

**À réutiliser.** `src/features/system-configurator/pdf-elevation.ts` et `elevation-report-pdf.ts` (élévations PDF), le rapport de charge de palettes.

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L5-1 | Une feuille est une page à gabarit : cartouche, logo, titre, date, échelle, numéro de feuille. | Trois feuilles du même projet ont le même cartouche. | P1 | 6 |
| L5-2 | Sur une feuille, on place des vues : plan 2D d'une zone, vue 3D, élévation, nomenclature. Glisser, redimensionner. | Une feuille avec un plan, une élévation et une nomenclature. | P1 | 1, 6 |
| L5-3 | Plan d'installation coté : vue de dessus avec rangées, allées, distances aux murs et aux poteaux, numéros de rangée. | Les cotes affichées sont égales aux valeurs du modèle à 1 mm près. | P1 | 9.2 |
| L5-4 | Plan d'ancrage : position de chaque pied et type d'ancrage. | Le nombre d'ancrages égale celui de la nomenclature. | P1 | 9.2 |
| L5-5 | Symboles de coupe : placer un trait de coupe sur une baie ou sur une rangée génère l'élévation correspondante sur la feuille. | Une coupe au milieu d'une rangée donne l'élévation de la baie voulue. | P1 | 1, 9.1 |
| L5-6 | Élévation de côté, au début ou au milieu d'une rangée. | Les hauteurs de lisses cotées égalent celles du modèle. | P2 | 9.1 |
| L5-7 | Les cotes de l'élévation incluent longueurs de rails, distance entre cadres et hauteurs. | Un jeu de cotes de référence est relu par un dessinateur. À valider. | P2 | 9.2 |
| L5-8 | Options d'affichage de la feuille : noir et blanc, échelle, orientation, calques visibles. | Le mode noir et blanc donne un PDF sans couleur. | P2 | 6 |
| L5-9 | Export PDF en couleur, quelle que soit la configuration d'impression du navigateur. | Le PDF d'une feuille A3 s'ouvre à la bonne taille. | P1 | |
| L5-10 | Les modèles de feuille sont enregistrés et partagés dans le workspace. | Un second utilisateur réutilise le modèle. | P3 | 6 |

---

## Lot 6 : règles, structure et capacité

**But.** Passer d'une capacité « indicative » à un calcul qu'un ingénieur peut signer. C'est le lot où les décisions de Checkpoint comptent le plus.

**Existant.** La capacité d'une paire de lisses est indicative (`configurator.ts`), la capacité du plancher et les alertes de niveaux sont des contrôles simples.

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L6-1 | Paramètres de site : pays, norme de calcul, séisme (accélération du sol, type de sol, classe d'importance, durée de vie), neige, adresse. | Chaque champ est enregistré avec le projet et figure sur le rapport. | P1 | 9.1 |
| L6-2 | Tables de capacité fournies par le fabricant : cadre, lisse, ancrage, selon la norme choisie. | Une table de référence importée remplace la capacité indicative. À valider (fournisseur). | P1 | 9.1 |
| L6-3 | Calcul de structure : pour chaque baie, ratio charge sur capacité. Inférieur à 1 : valide ; égal ou supérieur : rouge. | Une baie surchargée de 10 % affiche un ratio de 1,10 en rouge. | P1 | 9.1 |
| L6-4 | « Meilleur choix de composants » : le système propose la plus petite lisse ou le plus petit cadre qui passe, avec l'écart de prix. | Charge de test : propose la lisse suffisante et indique le surcoût. | P2 | 9.1 |
| L6-5 | Rapport de structure enregistré dans le projet, daté, avec la version de la table et de la règle. | Rouvrir un projet : le rapport d'origine est intact. | P1 | 9.1 |
| L6-6 | Tout résultat dit s'il est « calculé avec table du fabricant » ou « indicatif ». | Sans table : mention « indicatif » partout, y compris sur les PDF. | P1 | |
| L6-7 | Alerte pour une configuration que le fabricant n'autorise pas (cadre trop bas pour le nombre de niveaux). | Une combinaison interdite de test bloque l'export. À valider (règles). | P1 | 1 |
| L6-8 | Validation externe optionnelle : appel d'un service du fabricant (par exemple un serveur de calcul) ; son résultat s'ajoute au rapport. | Service simulé : succès et échec sont affichés. | P3 | 9.1 |
| L6-9 | Un ingénieur peut verrouiller un calcul approuvé ; toute modification ensuite le marque « non approuvé ». | Modifier un niveau après verrouillage : le statut change. | P2 | |

**À valider avec l'ingénierie.** Normes visées (CSA, ANSI/RMI, autre), niveau de sismicité par région, qui signe, texte légal du rapport.

---

## Lot 7 : niveaux et mezzanine

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L7-1 | Niveaux du bâtiment (étages) : rectangulaires, ronds ou de forme libre ; hauteur de plafond ; matériau ou couleur du sol. | Deux niveaux de couleurs différentes. | P2 | 8 |
| L7-2 | Activer ou masquer un niveau ; chaque objet appartient à un niveau. | Masquer le niveau 2 cache ses objets et les retire de la vue de calcul. | P2 | 8 |
| L7-3 | Ouvertures dans un plancher (cage d'escalier, passage). | Une ouverture empêche de poser un objet sur sa surface. | P3 | 8 |
| L7-4 | Mezzanine : plancher sur structure autoportante ou sur racks ; charge au mètre carré réglable (valeur de départ à valider). | Passer la charge de 250 à 500 kg/m² change structure et prix. | P2 | 9.1 |
| L7-5 | Escalier (hauteur, côté du palier), portillon à palettes, plateforme, allée de transfert : chacun se pose d'un clic. | Un escalier de 1 000 mm de haut apparaît avec ses pièces dans la nomenclature. | P2 | 9.1 |
| L7-6 | Garde-corps automatiques sur les bords ouverts. | Les bords d'une mezzanine rectangulaire reçoivent des garde-corps, sauf aux accès. | P2 | 9.1, 7 |

---

## Lot 8 : autres systèmes de stockage

Chaque système est un type d'objet du modèle commun, avec ses règles, sa géométrie et sa nomenclature. Les profondeurs et pentes de Warehouse study sont des **choix de concept**, pas des spécifications fabricant.

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L8-1 | Drive-in et push-back configurables comme le sélectif (rails, profondeur de files, règles de chariot). | Une rangée drive-in de 5 palettes de profondeur sort avec sa nomenclature. | P2 | pages produit |
| L8-2 | Pallet flow (rouleaux, pente, deux allées FIFO). | La pente de rouleaux est affichée et vérifiée contre une plage permise. À valider. | P3 | |
| L8-3 | Cantilever : colonnes et bras, positions et longueurs réglables, butées de roulement. | Un bras de 3 m s'ajoute à 4 niveaux différents. | P3 | pages produit |
| L8-4 | Protections (garde-corps, bornes, protège-poteau) posées sur le plan, aux extrémités des rangées ou sur une ligne libre. | Les protections de fin de rangée suivent la rangée quand on la déplace. | P2 | |
| L8-5 | Tablettes (shelving). | Une tablette perforée avec capacité du fabricant. | P3 | pages produit |
| L8-6 | Pente de toit : une rangée se raccourcit par baie suivant une limite de hauteur inclinée. | Un toit en pente limite la hauteur de chaque cadre ; aucun cadre ne la dépasse. | P3 | 9.2 (limite de CET) |
| L8-7 | Escalier à l'intérieur d'un rack : les lisses voisines sont raccourcies. | À valider avec un fabricant. | P3 | 9.2 (limite de CET) |

---

## Lot 9 : présentation au client

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L9-1 | Lien de consultation 3D en lecture seule, sans compte, avec date d'expiration. | Le lien s'ouvre dans un navigateur privé et expire à la date prévue. | P2 | |
| L9-2 | Vues enregistrées (caméras) et parcours automatique entre elles. | Trois vues enregistrées se jouent dans l'ordre. | P3 | 6 |
| L9-3 | Image de rendu de haute qualité (éclairage, matériaux). | Une image de 3 840 px sans bord dentelé. À valider. | P3 | 6 |
| L9-4 | Export d'un modèle 3D (GLB, déjà présent) du plan complet. | Le GLB s'ouvre dans un visionneur externe. | P2 | |
| L9-5 | Panorama 360°. | Une image panoramique navigable. | P3 | 8 |
| L9-6 | Logo du client appliqué sur les palettes ou les charges. | Un logo apparaît sur toutes les charges d'un produit. | P3 | 1, 9.2 |
| L9-7 | Personnes, chariots et camions animés pour les présentations. | Réalité virtuelle et envoi à un moteur de rendu : hors de ce lot. | P3 | 6, 9.5 |

---

## Lot 10 : travail d'équipe

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L10-1 | Historique des versions : qui, quand, quoi, avec un commentaire obligatoire à l'enregistrement. | Dix enregistrements, dix lignes d'historique. | P2 | 2 |
| L10-2 | Retour à une version précédente. | Restaurer la version 3 : le projet est identique à celle-ci. | P2 | 2 |
| L10-3 | Zones d'un projet ouvertes en lecture seule pendant que d'autres éditent. | Deux utilisateurs : l'un édite la zone A, l'autre la voit sans pouvoir la modifier. | P3 | 2 |
| L10-4 | Demande d'approbation d'une feuille, avec commentaire, état en temps réel. | L'approbateur reçoit la demande ; le statut se met à jour pour tous. | P3 | 2 |
| L10-5 | Pièces jointes (images, PDF, documents) rattachées au projet. | Un PDF joint se retrouve à la réouverture. | P3 | 2 |

---

## Lot 11 : catalogue de produits et prix

| ID | Exigence | Test d'acceptation | Priorité | Source |
| --- | --- | --- | --- | --- |
| L11-1 | Le catalogue de produits (numéro de pièce, description, prix, adresse web, poids, options) s'alimente par un fichier Excel. | Importer un fichier de 100 produits. | P2 | 9.3 |
| L11-2 | Une option peut ajouter un surcoût (par exemple acier inoxydable). | Choisir l'option : le prix monte du surcoût. | P3 | 9.3 |
| L11-3 | Tous les blocs importés ont la bonne taille : un contrôle compare les dimensions au catalogue. | Un modèle 3D à l'échelle erronée est refusé avec un message. | P2 | 9.3 |
| L11-4 | Le fournisseur (ou l'équipe produit) voit combien de fois chaque produit est utilisé. | Un tableau d'usage par produit sur 30 jours. | P3 | 9.3 |

---

## Lot 12 : convoyeurs (plus tard)

Un lot entier, avec ses règles : modules de transport, accumulation, tri, pentes, supports et garde-corps automatiques, raccord point à point, nomenclature avec prix. Il ne sera spécifié qu'après les lots 0 à 5, si Checkpoint confirme le besoin. Source : section 7 de l'analyse.

---

## Exigences transversales

| ID | Exigence | Test d'acceptation |
| --- | --- | --- |
| T-1 | Annuler et rétablir sur toute action de dessin, de saisie et de suppression. | Vingt actions, vingt annulations, retour à l'état d'origine. |
| T-2 | Enregistrement automatique sans perte : fermer le navigateur au milieu d'une édition ne détruit pas le travail. | Fermer, rouvrir : dernier état à moins de 30 secondes près. |
| T-3 | Droits : prix, calcul approuvé et liste de prix réservés aux rôles autorisés, **contrôlés côté serveur**. | Un membre sans droit n'obtient jamais la donnée en appelant l'API directement. |
| T-4 | Tout calcul est testé par un test automatique dont les valeurs ont été vérifiées à la main. | Chaque règle a au moins un cas de référence. |
| T-5 | Les résultats gardent la version de la règle utilisée (comme `warehouse-concept-3`). | Un rapport ancien indique sa version de règle. |
| T-6 | Interface utilisable au clavier et sur écran de 1 280 px ; thèmes clair et sombre. | Parcours complet d'un projet au clavier. |
| T-7 | Aucun nom, aucun symbole ni aucun texte propre à un autre éditeur de logiciel. | Relecture avant livraison. |
| T-8 | Mesure d'usage anonyme par fonction (nombre d'utilisations) pour décider des priorités suivantes. | Tableau mensuel par fonction. À valider (vie privée). |

---

## Ordre de livraison

| Ordre | Lot | Dépend de | Résultat visible |
| --- | --- | --- | --- |
| 1 | Lot 1 : prix et devis | rien | Un devis PDF depuis une configuration actuelle |
| 2 | Lot 0 : socle | rien (en parallèle du lot 1) | Rien de visible : la base est prête |
| 3 | Lot 2 : fond de plan | lot 0 | Un bâtiment réel sous le dessin |
| 4 | Lot 3 : dessiner sur le plan | lots 0 et 2 | Une implantation complète avec alertes |
| 5 | Lot 4 : nomenclature globale | lot 3 (et lot 1 pour les prix) | Devis d'un entrepôt, par zone et par phase |
| 6 | Lot 5 : feuilles et documents | lots 3 et 4 | Documents prêts pour l'installateur |
| 7 | Lot 6 : structure et capacité | lot 0, **tables du fabricant** | Calculs que l'ingénieur peut signer |
| 8 | Lots 7, 8 : niveaux, mezzanine, systèmes | lots 3 et 6 | Plus de produits configurables |
| 9 | Lots 9, 10, 11 | lots 3 à 5 | Présentation, équipe, catalogues |
| 10 | Lot 12 : convoyeurs | tout le reste | À décider |

Le lot 6 peut démarrer plus tôt dès que les tables de capacité sont fournies : il ne dépend pas du dessin.

## Décisions à prendre avant de commencer

| Décision | Pour quel lot |
| --- | --- |
| Liste de prix de départ et devise ; qui la maintient | 1 |
| Modèle de devis approuvé par les ventes | 1 |
| Un plan de bâtiment réel (PDF et DWG) pour les tests | 2 |
| Unités par défaut (pieds ou mètres) pour un client donné | 2 et 3 |
| Valeurs d'allée minimale par chariot | 3 |
| Un plan d'installation modèle | 5 |
| Tables de capacité des fabricants, normes visées, personne qui valide | 6 |
| Système de gestion cible (Zoho, ERP) | 4 |
| Matériel de référence pour la performance | 3 |

## Ce que ce document ne couvre pas

- Export DWG, import IFC ou Revit, simulation de débit, réalité virtuelle, intelligence artificielle, paiement : aucune source ne les décrit, ou ils sont hors périmètre.
- Les valeurs chiffrées des tests sont des exemples. Les valeurs réelles (tolérances, allées, charges) sont à valider.
- Les fonctions viennent de vidéos de démonstration. Là où un détail manque, il est écrit « à valider » plutôt qu'inventé.


---

## État de la maquette au 9 décembre 2026

La maquette interactive (`docs/cet/warehouse-designer.html`) est un prototype séparé : elle n'est pas dans le code de CPG Studio. Elle a servi à valider le parcours et les écrans. Les données et les prix y sont des exemples. Le tableau dit, pour chaque exigence, ce qui a été essayé dans la maquette. « Fait » veut dire démontré dans la maquette, pas livré dans CPG Studio.

**Légende.** **Fait** : démontré. **Partiel** : une partie seulement (précisée). **Non** : pas dans la maquette.

### Lot 0 : socle

| ID | État | Remarque |
| --- | --- | --- |
| L0-1, L0-2 | Hors maquette | Concerne le code de CPG Studio. |
| L0-3 | Fait | Rangées et objets forment une liste unique, enregistrée en JSON. |
| L0-4, L0-5 | Non | |

### Lot 1 : prix et devis

| ID | État | Remarque |
| --- | --- | --- |
| L1-1 | Partiel | Liste de prix collée en texte (pas de fichier Excel). Erreurs de ligne signalées. |
| L1-2 | Fait | Une ligne sans prix est signalée et le total est marqué incomplet. |
| L1-3 | Non | Les prix se règlent par ligne ; pas de prix par groupe de marchandises. |
| L1-4 | Fait | Remise, transport, installation (heures et taux). L'ordre est affiché. |
| L1-5, L1-6 | Fait | Coût d'installation par cadre, poids total. |
| L1-7 | Partiel | Devis à l'écran, copiable en texte. Pas de PDF. |
| L1-8 | Fait | Le prix suit chaque changement. |
| L1-9 | Partiel | Vue « agent » qui masque les prix, côté écran seulement. Rien n'est protégé côté serveur. |
| L1-10, L1-11 | Non | |

### Lot 2 : fond de plan

| ID | État | Remarque |
| --- | --- | --- |
| L2-1 | Partiel | PNG et JPG testés. PDF (première page) branché mais non vérifié. |
| L2-2 | Fait | Mise à l'échelle par deux points et longueur réelle. |
| L2-3 | Partiel | Position, largeur et opacité réglables. Ni rotation ni verrou. |
| L2-4 | Fait | Le fond apparaît à plat en 3D. |
| L2-5 | Partiel | **DXF** lu, avec unité et point zéro. Le **DWG** n'est pas lu par un navigateur : export DXF nécessaire. |
| L2-6 | Fait | Afficher, accrocher, couleur par calque. |
| L2-7 | Non | |
| L2-8 | Fait | Case « Walls » par calque : murs 3D fins et poteaux. |
| L2-9 | Fait | Unité choisie ou détectée, taille affichée avant l'import. |
| L2-10 | Fait | Le fond est dans le projet (limite de taille du navigateur). |
| L2-11 | Non | |

### Lot 3 : dessiner sur le plan

| ID | État | Remarque |
| --- | --- | --- |
| L3-1, L3-3, L3-4, L3-6, L3-7, L3-8, L3-9, L3-10, L3-12, L3-14 | Fait | Rangée, baies entières, accrochage, dos à dos, collisions avec poteaux et murs, retrait des charges, allée minimale par chariot, copier, déplacer, tourner, annuler, chevauchements, navigation. |
| L3-2 | Partiel | Les réglages se changent par rangée et par défaut. Pas de configuration partagée entre rangées. |
| L3-5 | Partiel | Champs de la boîte de réglages au clavier. Pas de pose par pavé numérique. |
| L3-11, L3-13 | Non | |

### Lot 4 : nomenclature globale

| ID | État | Remarque |
| --- | --- | --- |
| L4-1 | Partiel | Nomenclature de tout le projet. Pas de colonne « où ». |
| L4-2, L4-5, L4-8 | Fait | Lasso, filtre par phase, légende des positions. |
| L4-3, L4-4 | Partiel | Trois phases aux couleurs modifiables. Marquage à l'unité et par lasso. Ni nouvelle catégorie, ni forme libre. |
| L4-6 | Fait | Un cadre partagé dos à dos est compté une fois, avec des entretoises en plus. |
| L4-7 | Partiel | Copie en CSV, pas d'Excel. |
| L4-9 | Non | |

### Lot 5 : feuilles et documents

| ID | État | Remarque |
| --- | --- | --- |
| L5-1, L5-2, L5-5 | Fait | Feuille A3 avec cartouche, vues déplaçables et redimensionnables, symboles de coupe qui génèrent l'élévation. |
| L5-3 | Partiel | Plan de la feuille avec longueurs de rangée, écarts entre rangées, dimensions du bâtiment et repères de coupe. Pas de distances aux poteaux. |
| L5-4 | Partiel | Plan d'ancrage : quatre ancrages par cadre, nombre égal à celui de la nomenclature. Pas de type d'ancrage par pied. |
| L5-6, L5-7 | Partiel | Élévation d'une baie ou d'une rangée avec cotes de niveaux, hauteur de cadre, largeur de baie. Pas de vue de côté. |
| L5-9 | Partiel | Copie de la feuille en SVG, pas de PDF. |
| L5-8, L5-10 | Non | |

### Lot 6 : structure et capacité

| ID | État | Remarque |
| --- | --- | --- |
| L6-2 | Partiel | Table de capacités collée en texte (lisse et cadre, en livres). Valeurs indicatives tant qu'aucune table n'est chargée. |
| L6-3 | Fait | Ratio charge sur capacité par rangée : vert, orange à 0,9, rouge à 1. Le rouge compte comme conflit. |
| L6-4 | Partiel | Le configurateur compare les trois longueurs de lisse pour la charge choisie. Pas de choix automatique du composant. |
| L6-5 | Partiel | Rapport copiable en texte. Il n'est pas enregistré dans le projet. |
| L6-6 | Fait | Chaque résultat dit « indicative » ou « table ». |
| L6-7 | Partiel | Règle de profondeur de cadre contre la palette. |
| L6-9 | Fait | Approbation par un ingénieur ; tout changement ensuite la marque « non approuvée ». |
| L6-1, L6-8 | Non | Pas de paramètres de site (séisme, sol), pas de service externe. |

### Lots 7 à 12

| ID | État | Remarque |
| --- | --- | --- |
| L7-1, L7-2 | Partiel | Niveaux ajoutés ou retirés, élévation et plafond réglables, visibilité par niveau. Pas de couleur de sol. |
| L7-4, L7-6 | Partiel | Mezzanine redimensionnable avec ses panneaux, colonnes et garde-corps comptés. Pas de charge au m². |
| L7-3, L7-5 | Non | Ni ouvertures, ni escaliers. |
| L8-4 | Fait | Protecteurs déposés sur le plan. |
| L8-1 à L8-3, L8-5 à L8-7 | Non | |
| L9-1 à L9-7 | Non | Seule une image 3D peut être mise sur la feuille. |
| L10-1, L10-2 | Partiel | Versions avec commentaire, enregistrées dans le navigateur. |
| L10-3 à L10-5 | Non | |
| L11-1 à L11-4 | Non | Les modèles de charges sont intégrés. |
| L12 | Partiel | Convoyeur bande ou rouleaux, supports, rails, motorisation, nomenclature. Ni courbes, ni trieurs, ni raccords. |

### Exigences transversales

| ID | État | Remarque |
| --- | --- | --- |
| T-1 | Fait | Annuler et rétablir. |
| T-2 | Partiel | Enregistrement automatique dans le navigateur, sans compte. |
| T-6 | Partiel | Clavier et écran de téléphone pour les gestes principaux. |
| T-7 | Fait | Aucun nom, symbole ni texte d'un autre éditeur. |
| T-3, T-4, T-5, T-8 | Non | |

### Ce que la maquette ajoute au cahier des charges

- Aperçu 3D des modèles de charges, avec dimensions et nombre par baie.
- Tunnels de baie (sans lisse ni charge sur les deux premiers niveaux) et profondeur de cadre réglable.
- Calques CAD lus d'un vrai DXF, détection des poteaux, murs générés par calque.
- Coupes et élévations générées depuis le modèle.
- Type de chariot (contrepoids, à mât rétractable, allée très étroite) : bande d'allée verte ou rouge, hauteur de levée, charge nominale réduite avec la hauteur, lignes de nomenclature propres au chariot (guides au sol pour l'allée très étroite, marquage pour les autres, chariots à acheter). Complète L3-9.
- Deux espaces de travail : Warehouse layout et Architecture.
- Options de rack comme dans le System Configurator de CPG Studio : type de lisse, goupille de sécurité, platelage (grillagé en cascade ou encastré, barres), profil, épaisseur et fentes des montants, motif de contreventement, platine, ancrage, cales, organisateur, type de protecteur. Elles changent la 3D, la nomenclature et le plan d'ancrage, pas la capacité. Les vidéos de CET ne montrent pas ce niveau de détail ; il vient sans doute des extensions de fabricants (à vérifier).
- Clic droit ou double-clic sur un objet du plan : fenêtre de propriétés avec position X et Y, niveau, rotation, distance à la rangée voisine (au-dessus, en dessous, à gauche, à droite, avec le choix de déplacer l'une ou l'autre) et distance aux murs. Clic droit dans le vide : ajouter une rangée, un protecteur, une mezzanine, coller. Comme dans Archicad. Complète L3-10.
- Modèles de charges : un clic applique le modèle à la rangée choisie (ou à toutes, ou aux nouvelles rangées) ; dimensions, poids et couleur modifiables ; la vraie taille de la charge est dessinée en 2D et en 3D, et une alerte signale une charge trop haute pour l'écart entre niveaux.
- Tableau des chariots modifiable : ajouter, supprimer, régler allée, levée, charge, prix, guide au sol.
- Nomenclature modifiable : description, quantité (avec rappel de la quantité calculée), prix, lignes libres et lignes masquées, le tout enregistré avec le projet. Elle complète L1-2, L1-4 et L4-1.

À décider avant le développement : où le point de départ est un DXF ou un PDF, la liste de prix réelle, et les tables de capacité (lot 6).
