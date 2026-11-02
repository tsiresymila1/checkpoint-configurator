# Intégration dans CPG Studio

État au 2 novembre 2026. Référence : [cahier des charges](cahier-des-charges.md).

Le configurateur propose **Warehouse study** pour décrire un bâtiment et **Automation concept** pour retrouver le concept automatisé existant. Les sauvegardes existantes restent indépendantes. Aucun Register n'a été ajouté.

## Commits fonctionnels

| Commit                         | Livraison                                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `161a8b9`                      | Schéma versionné, validation serveur, sauvegarde par workspace et modèle de calcul testable.                                  |
| `fae579e`                      | Bâtiment, grille de poteaux, dégagements, boutons Add X/Y, vues 3D et plan synchronisées.                                     |
| `15a69a5`                      | Produits multiples, palettes et modes de baie, allocation Single Selective, équipes, flux et comparaison des quatre chariots. |
| `df689a4`                      | Budget interne séparé, restriction administrateur côté serveur, export client et export interne.                              |
| Commit de finalisation suivant | Contrôles visuels, adaptation mobile, lisibilité du code et filtrage imbriqué des exports.                                    |

## Fonctionnement livré

- Bâtiment en pieds, palettes et charges en pouces. Chaque champ affiche son unité.
- Grille calculée par arrondi inférieur, puis ajustement de l'espacement réel. Poteaux de bord et poteaux intérieurs comptés séparément.
- Dégagements des quatre murs et zone d'exclusion des poteaux appliqués aux baies.
- Produits multiples avec demande, niveaux souhaités, dimensions de charge et de palette distinctes. Les changements de palette ne remplacent pas les dimensions de charge.
- Baies de une ou deux palettes le long de la poutre. Le mode automatique peut employer une baie courte si la double ne passe pas. Cela ne signifie pas stockage double profondeur.
- Single Selective conceptuel : rangées dédiées aux produits, une face par rangée et une allée adjacente. Chaque baie participe au décompte. Une rangée commencée est calculée sur toute sa longueur ; de nouvelles rangées sont ajoutées tant que la demande n'est pas satisfaite.
- Équipes successives limitées à 24 h/jour, flux quotidiens, heures hebdomadaires, pointe, opérateurs et camions entrants.
- Quatre classes de chariots avec calcul de flotte, utilisation, largeur d'allée et contrôle de portée verticale. Les conditions de sol sont affichées ; elles ne sont pas vérifiées sur site. Aucun contrôle de charge n'est revendiqué sans poids de palette.
- Budget CAD : tarifs par système et chariot, bâtiment optionnel, pourcentages sur le même sous-total et dérogation de flotte conservée jusqu'au réalignement explicite. Les tarifs démarrent à zéro.
- Le budget est réservé aux administrateurs existants. Les membres n'en reçoivent pas les données, y compris dans les listes de workspaces et les réponses de sauvegarde.
- Rapport technique JSON avec nom de workspace, unités, version des règles, résultats et avertissements. Export interne distinct avec budget. Export client filtré à chaque niveau.
- Vues isométrique, dessus, avant et côté, plan 2D, cadrage, plein écran, affichage des palettes et des dégagements. Même résultat géométrique pour le calcul, la scène et le rapport.

## Hypothèses et limites explicites

Le placement est un concept conservateur, pas la reproduction du moteur privé Omnione. Il utilise 6 pouces de marge latérale par palette et 0,5 pied de marge en profondeur. La formule candidate de hauteur reste `floor((hauteur_ft × 12 − 24) / (hauteur_charge_in + 12))`. Elle peut produire zéro niveau ; le déficit n'est pas masqué.

La capacité indique les positions des baies générées, pas un maximum global optimisé du bâtiment. Le moteur ne vérifie pas les portes, charges, sprinklers, itinéraires incendie ni les poteaux dans les allées. Les allées doivent être examinées par un spécialiste.

La version interactive est limitée à 25 000 baies avec avertissement explicite. Les détails de palettes sont masqués au-delà de 20 000 positions allouées, sans modifier les résultats ni les racks.

Les six autres systèmes restent visibles mais désactivés : Double Deep, Push Back, Drive In, Pallet Flow, 2 Way Shuttle et 4 Way Shuttle. Le cahier demande des profondeurs, contraintes et cas de recette propres à chacun. Aucun multiplicateur de densité n'a été utilisé pour inventer une capacité. L'animation automatisée existante reste accessible dans Automation concept ; elle n'est pas présentée comme une simulation de débit du nouveau plan.

## Vérifications

- 42 tests Python et 41 tests JavaScript réussis, incluant les fonctions existantes.
- TypeScript et build Vite réussis. Avertissement de taille de bundle Three.js existant.
- Lint des nouveaux fichiers Python réussi.
- Navigateur Chromium : parcours des étapes, saisies, produits, équipes, budget, exports client/interne et absence d'onglet budget pour un membre.
- Captures contrôlées à 1440, 768 et 390 pixels ; aucun débordement horizontal ni exception JavaScript. Les essais de l'interface utilisent une API simulée ; les permissions et sauvegardes sont aussi testées séparément avec le vrai backend et une base temporaire.

Les configurations et budgets utilisent les contrôles d'accès et de révision existants. Les anciens réglages `configurator` et `pallet` ne sont pas migrés ni supprimés.
