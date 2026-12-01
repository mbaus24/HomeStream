# HomeStream

Interface média pour le salon, pilotable à la télécommande. Le portail web réunit Jellyfin, Immich, Invidious, Privch et les applications VIDAA configurées. Il inclut un mode de lecture YouTube utilisable au clavier et une vue Twitch avec chat ou vidéo seule.

## Déploiement local

- Adapter les adresses LAN d’exemple et les chemins de données dans les fichiers de `deploy/` et les paramètres des modules avant de lancer les services.
- Démarrer les services sélectionnés à partir des modèles Docker Compose. Les fichiers montrant les secrets, les sessions et les identifiants sont propres à chaque installation.
- Consulter les [commandes de la télécommande](docs/08-telecommande.md) et le [partage YouTube](docs/09-partage-youtube.md).
- Le lancement VIDAA utilise un appareil compatible et déjà appairé. Le portail web reste accessible indépendamment du lancement distant.
- Les sources Android sont fournies sans APK signé. Les ressources d’essai vidéo du diagnostic sont également absentes de cet export.

Les notices des dépendances intégrées figurent à côté de leurs sources. Invidious et Privch sont des projets distincts.
