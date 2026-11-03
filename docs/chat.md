# Chat CPG Studio

Le moteur utilise PydanticAI. Les conversations et fichiers restent privés à leur propriétaire. Les comptes disposant de l’accès Chat peuvent utiliser les connexions MCP partagées.

## Modèles

Dans **Connections → Manage model APIs** (menu administrateur), un administrateur configure les modèles, les URL OpenAI Responses, OpenAI compatible ou Anthropic, les clés et les utilisateurs autorisés. Un endpoint compatible local peut fonctionner sans clé. OPENAI_API_KEY reste disponible comme connexion par défaut.

Les clés et jetons enregistrés sont chiffrés côté serveur. Sauvegarder ensemble la base et data/chat-encryption.key : perdre ce fichier rend les secrets enregistrés inutilisables. Ne jamais placer de secrets dans des variables VITE_.

## Ajouter des MCP dans le chat

1. Ouvrir **Connections** dans le menu administrateur.
2. Zoho apparaît par défaut et conserve sa connexion existante. Sélectionner Zoho pour le modifier, ou **Add MCP** pour ajouter un serveur.
3. Saisir un identifiant unique, un nom, une URL HTTPS et le transport Streamable HTTP ou SSE. Renseigner un jeton Bearer si nécessaire ; laisser le champ vide pour conserver le jeton enregistré.
4. Enregistrer : les outils sont redécouverts sans redémarrage. Désactiver la connexion avec **Connection enabled** si nécessaire.

Les connexions sont partagées avec les utilisateurs du Chat. Les secrets ne sont renvoyés ni au navigateur ni au modèle. Changer une URL avec des identifiants enregistrés demande un nouveau jeton ou un effacement explicite. Les actions en attente doivent être résolues avant de modifier leur connexion.

Les serveurs publics et Bearer peuvent être ajoutés directement dans ce formulaire. Pour OAuth, enregistrer la connexion puis cliquer sur **Connect with OAuth** ou **Reconnect with OAuth**.

### Connexion OAuth

1. Enregistrer et activer le MCP, puis cliquer sur **Connect with OAuth**.
2. Une fenêtre ouvre la page du service. Se connecter et vérifier les permissions demandées. Si le navigateur bloque la fenêtre, utiliser **Open authorization page**.
3. Après acceptation, le service revient vers l’application. Le chat vérifie la connexion, ferme la fenêtre et rafraîchit les outils. Les jetons restent chiffrés côté serveur et leur renouvellement est automatique.

Les MCP compatibles peuvent enregistrer CPG Studio automatiquement. Si le service exige un client OAuth préenregistré, ouvrir **Registered OAuth client**, fournir son identifiant et son éventuel secret, puis utiliser l’URL de retour affichée : `https://votre-application/api/chat/mcp-oauth/callback`. Les scopes peuvent être précisés si nécessaire.

L’origine publique exacte de l’application doit figurer dans `ALLOWED_ORIGINS`. HTTPS est exigé en production ; HTTP est accepté pour les retours sur localhost en développement. Les serveurs OAuth et leurs endpoints doivent utiliser HTTPS.

Le retour doit arriver dans la même session administrateur CPG Studio que celle qui a commencé la connexion. Le parcours utilise PKCE et une vérification de state, expire après dix minutes et peut être annulé. En cas de redémarrage du serveur, relancer la connexion. Les retours invalides ou déjà utilisés sont rejetés. L’ancienne connexion est conservée jusqu’à la réussite de la nouvelle autorisation.

### Configuration serveur

ZOHO_MCP_URL, ZOHO_MCP_TOKEN et ZOHO_MCP_OAUTH_FILE restent utilisables. Le fichier OAuth privé contient une connexion déjà autorisée ; les jetons expirés peuvent être renouvelés. CHAT_MCP_SERVERS permet de préconfigurer plusieurs serveurs avec id, label, url HTTPS et, au besoin, token_env, oauth_file ou transport: "sse".

Une connexion enregistrée dans l’interface remplace celle du même identifiant, y compris pour sa désactivation. Zoho reste présent lorsque d’autres serveurs sont ajoutés.

### Confirmations

**Confirmation required** concerne l’action : le Chat affiche les arguments exacts et attend une approbation ou un refus. Seuls les outils explicitement déclarés en lecture seule passent directement. Une action interrompue est incertaine : vérifier le service externe avant de la relancer.

**Reconnect required** concerne l’authentification : un administrateur doit renouveler l’autorisation MCP/OAuth. Une confirmation dans le chat ne remplace pas cette autorisation.

## Cache et consommation

- Le catalogue MCP est conservé dix minutes. Seules les définitions pertinentes sont envoyées au modèle.
- Les résultats de lecture sont conservés quinze secondes par utilisateur, connexion et arguments. Les données fraîches contournent ce cache ; une écriture ou une modification de connexion l’invalide. Les réponses finales du modèle ne sont pas mises en cache par l’application.
- Les instructions et schémas de modèle restent stables. OpenAI utilise une clé par compte et conversation ; Anthropic reçoit ses points de cache. Les endpoints compatibles personnalisés conservent leur propre comportement. Les tokens réellement reconnus comme cachés par le fournisseur apparaissent sous la réponse. Les tarifs et la disponibilité dépendent du fournisseur : les tokens cachés ne sont pas nécessairement gratuits.
- Au-delà d’environ 48 000 caractères de contexte actif, les échanges anciens sont résumés puis cette mémoire est réutilisée. Au moins les trois derniers tours utilisateur restent complets. Les appels d’outils restent avec leurs résultats. Les pièces jointes sont prises en compte dans l’estimation.

L’historique complet, les anciens résultats et les fichiers restent consultables. Seul le contexte envoyé au modèle est réduit. La mémoire persiste après rechargement ou redémarrage. Une nouvelle synthèse traite les échanges anciens ajoutés depuis la précédente mémoire.

Le résumé peut omettre un détail : le chat le signale. Pour une valeur exacte manquante, consulter le message d’origine et la rappeler au modèle. Une mémoire ne constitue jamais une autorisation de modifier des données.

La synthèse est une requête supplémentaire, incluse dans les tokens et la limite mensuelle existante. Son coût est amorti sur les échanges suivants, sans garantie de pourcentage d’économie. CHAT_CONTEXT_CHARS ajuste le seuil estimé (8 000 à 200 000, défaut 48 000). La limite de douze tours de modèle par envoi reste active. Si la synthèse échoue, aucun historique n’est supprimé.

## Fichiers et rendus

Six fichiers maximum par message, 10 Mo par fichier et 20 Mo au total. Les images et PDF vont aux modèles qui les acceptent ; les endpoints compatibles reçoivent un extrait textuel des PDF. Les textes UTF-8 et documents Office fournissent un extrait de 60 000 caractères, sans recalcul des formules. Les autres formats peuvent être conservés et téléchargés sans prétendre que le modèle les lit.

Les blocs Markdown chart affichent des barres, lignes ou secteurs. Les blocs html sont affichés dans une iframe isolée, avec scripts locaux autorisés, sans accès réseau ni accès à l’application. Les fichiers HTML téléchargés puis ouverts hors de l’application ne bénéficient pas de cette isolation.

Les protocoles et opérations sont testés avec des modèles et outils simulés. La génération et les économies réelles nécessitent une connexion de modèle configurée ; aucune écriture réelle n’est nécessaire pour ces tests.

Les comptes membres ne voient pas la page `/admin/connections` ; les API de configuration restent réservées aux administrateurs. Dans le chat, **Connections** sert uniquement à consulter les MCP et leurs outils.

Le sélecteur en haut du chat choisit une connexion API existante, parmi celles autorisées pour le compte. Le sélecteur du composeur affiche uniquement les modèles de cette connexion. Changer de connexion sélectionne son modèle par défaut disponible. Ouvrir une conversation restaure sa connexion et son modèle ; une nouvelle conversation conserve le choix courant. Les choix sont bloqués pendant une réponse ou une confirmation en attente.

Sans connexion enregistrée ni connexion d’environnement explicitement configurée (clé et identifiant de modèle), la liste reste vide. Aucun identifiant de modèle n’est inventé par défaut.

Les modales gardent leur en-tête et leurs actions visibles. Seul le contenu central défile, y compris sur mobile ; les boutons de formulaire restent associés à leur formulaire.

## Assistant des outils

La navigation affiche les outils sous le workspace ouvert. Le chat général reste accessible séparément pour Zoho et les services connectés.

Dans Warehouse study, Automation concept et Pallet calculator, **Ask assistant** ouvre un panneau flottant. Il reprend le streaming, les modèles autorisés, les fichiers, les graphiques et les MCP du chat général. Chaque utilisateur conserve un historique distinct par workspace et par outil, accessible avec le bouton History ; réduire le panneau conserve la conversation ouverte.

L’assistant peut lire les paramètres de l’outil actif et proposer une modification. Les dimensions du bâtiment sont en pieds, celles des produits dans l’étude en pouces ; le calculateur de palettes utilise mm et kg. Toute modification attend une confirmation montrant les arguments exacts. Les droits et la révision du workspace sont vérifiés au moment de l’application. Une révision périmée impose une nouvelle lecture et une nouvelle proposition. Après application, l’outil se recharge avec les nouvelles valeurs ; des saisies locales concurrentes ne sont pas écrasées silencieusement.

Les dimensions de charge et de palette enregistrées dans Pallet calculator servent de valeurs initiales aux nouveaux produits du configurateur, avec conversion mm → pouces et prise en compte du motif sélectionné et du débord. Les produits existants ne sont pas modifiés automatiquement. Une charge incompatible avec les limites de dimensions de l’étude conserve les valeurs initiales habituelles.

Le chat de l’outil peut aussi piloter son interface : changer d’étape, passer en 3D/Plan, réinitialiser la caméra, afficher les résultats et ouvrir les rapports existants. Warehouse study permet également les caméras prédéfinies, le focus sur un produit et l’affichage des palettes, colonnes, dégagements et mouvements. Automation concept propose les vues et son calcul de géométrie ; il n’expose pas de rapport imprimable.

L’outil `interact_active_tool` commence par `inspect` pour découvrir les commandes et choix réellement disponibles. Chaque commande attend le retour de l’interface ouverte avant de conclure à une réussite ; une erreur ou une absence de retour n’est pas présentée comme une exécution réussie. Les commandes de vue n’altèrent pas les paramètres enregistrés. Les sélections persistantes (MHE, stockage, palette, packaging, motif) passent toujours par `update_active_tool` et sa confirmation. Aucun JavaScript ni sélecteur DOM fourni par le modèle n’est exécuté.
