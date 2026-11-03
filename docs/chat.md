# Chat CPG Studio

Le moteur utilise PydanticAI. Les conversations et fichiers restent privés à leur propriétaire. Les comptes disposant de l’accès Chat peuvent utiliser les connexions MCP partagées.

## Modèles

Dans **Chat → Models**, un administrateur configure les modèles, les URL OpenAI Responses, OpenAI compatible ou Anthropic, les clés et les utilisateurs autorisés. Un endpoint compatible local peut fonctionner sans clé. OPENAI_API_KEY reste disponible comme connexion par défaut.

Les clés et jetons enregistrés sont chiffrés côté serveur. Sauvegarder ensemble la base et data/chat-encryption.key : perdre ce fichier rend les secrets enregistrés inutilisables. Ne jamais placer de secrets dans des variables VITE_.

## Ajouter des MCP dans le chat

1. Ouvrir **Chat → Connections → Manage MCP servers** avec un compte administrateur.
2. Zoho apparaît par défaut et conserve sa connexion existante. Sélectionner Zoho pour le modifier, ou **Add MCP** pour ajouter un serveur.
3. Saisir un identifiant unique, un nom, une URL HTTPS et le transport Streamable HTTP ou SSE. Renseigner un jeton Bearer si nécessaire ; laisser le champ vide pour conserver le jeton enregistré.
4. Enregistrer : les outils sont redécouverts sans redémarrage. Désactiver la connexion avec **Connection enabled** si nécessaire.

Les connexions sont partagées avec les utilisateurs du Chat. Les secrets ne sont renvoyés ni au navigateur ni au modèle. Changer une URL avec des identifiants enregistrés demande un nouveau jeton ou un effacement explicite. Les actions en attente doivent être résolues avant de modifier leur connexion.

Les serveurs publics et Bearer peuvent être ajoutés directement dans ce formulaire. Zoho conserve son OAuth déjà autorisé. Pour les autres serveurs OAuth, l’autorisation initiale reste une configuration administrateur côté serveur : le chat ne fournit pas encore de parcours OAuth interactif.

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
