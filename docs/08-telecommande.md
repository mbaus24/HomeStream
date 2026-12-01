# HomeStream sur le Hisense

Ouvrir [HomeStream](http://192.168.1.10:8772/) sur le vidéoprojecteur. Jellyfin reçoit la sélection à la première ouverture. Ensuite HomeStream sélectionne la dernière tuile ouverte dans ce navigateur. Appuyer sur OK pour la rouvrir. Le contour jaune signale la carte sélectionnée. Le navigateur la fait défiler si nécessaire.

| Commande | Action sur l’accueil HomeStream |
| --- | --- |
| Flèches | Déplacer la sélection |
| OK | Ouvrir la carte sélectionnée ou activer le bouton |
| Rouge | Sélectionner la première carte de la médiathèque |
| Vert | Sélectionner Free TV |
| Jaune | Sélectionner le premier service de vidéos en ligne |
| Bleu | Sélectionner le lien Diagnostic |
| Info | Ouvrir ou fermer l’aide de la télécommande |
| Maison | Revenir à l’accueil VIDAA |

Les touches de couleur déplacent la sélection. Appuyer sur OK pour ouvrir le service choisi. Le bouton **Aide télécommande** en bas de l’accueil ouvre la même aide que la touche Info. Fermer l’aide redonne le focus à l’élément précédent.

Le raccourci vert suivi d’OK a ouvert Free TV pendant l’essai sur le Hisense. Les touches Info, rouge, jaune et bleu sont implémentées sur la base des codes observés dans le diagnostic. Leur parcours complet reste à confirmer. Une application externe peut avoir sa propre gestion de la télécommande.

## Repères visuels de l’accueil

Sur grand écran, les six tuiles tiennent en deux lignes. Utiliser **Aide** pour retrouver le guide des touches depuis l’accueil.

Chaque service a une illustration et un accent de couleur. Jellyfin est turquoise, Immich corail, Free TV ambre, Prime Video bleu, Invidious rouge et Privch violet. Les titres restent visibles sur un fond assombri. Le contour jaune marque la sélection au déplacement avec les flèches.

## Ouverture au réveil

Le service Docker `wake` surveille la disponibilité réseau du Hisense. Trois observations consécutives hors ligne arment le détecteur. Deux observations joignables déclenchent une seule ouverture de HomeStream. Pour l’essai, laisser le projecteur en veille environ 40 secondes, le rallumer, puis attendre au moins 25 secondes après son retour réseau.

La touche **Maison** continue de mener à VIDAA. Le détecteur ne réagit pas à l’affichage de l’accueil VIDAA. Si le service réseau reste joignable durant la veille, la transition n’est pas visible et le lancement peut ne pas se produire. Le démarrage du service Docker et l’ouverture depuis VIDAA ont été vérifiés. Le cycle physique complet reste à valider.

Pour désactiver cette fonction, retirer le service `wake` de la configuration Docker HomeStream et appliquer la mise à jour. Le service `homestream` et le port 8772 sont indépendants de ce déclencheur.

## Forcer le mode salon sur l’accueil

Ouvrir [HomeStream en mode salon](http://192.168.1.10:8772/?salon=1&direct=1). Les flèches déplacent la sélection et OK ouvre la tuile. Le curseur web est invisible et la sélection est indiquée par un contour jaune. Le curseur propre à l’interface VIDAA dépend du système hors de cette page.

## Ouvrir depuis le hub VIDAA

L’ouverture par le raccourci de l’accueil HomeStream passe automatiquement par le relais appairé sur le Hisense. Les flèches déplacent ensuite la sélection. [Ouvrir le relais](http://192.168.1.10:8772/lancer-salon) reste une option si le hub demande une adresse. Le bouton **Mode salon** de l’accueil permet de relancer manuellement.

## Navigation dans les apps

- Sur l’accueil, Gauche depuis Prime Video sélectionne Immich. Les tuiles sont prioritaires dans la direction de la flèche. Bas depuis la dernière rangée donne accès aux commandes du bas.
- Sur YouTube, **Pour toi** présente les vidéos longues des chaînes importées. Appuyer sur Retour dans la recherche rend la sélection à la navigation. Dans une vidéo, Retour quitte d’abord le plein écran, puis ramène à la liste précédente ou à Pour toi. Depuis Pour toi, Retour ouvre HomeStream.
- Sur Twitch, Retour ramène de la lecture aux favoris et de la liste à HomeStream. Les miniatures et le statut des profils sont réutilisés pendant trois minutes.

Dans les listes YouTube, **Pour toi**, **Abonnements**, la recherche et les filtres restent accessibles. OK sur **Filters** ou son équivalent localisé ouvre et referme les filtres. Les cartes gardent la miniature et le titre, avec la chaîne à proximité.

Dans YouTube, **Abonnements** est accessible sans connexion depuis le réseau local. Le menu **Chaînes suivies** s’ouvre avec OK. **Pour toi** reste accessible depuis la barre du haut, y compris sans compte connecté.

**Pour toi** s’enrichit des vidéos déjà regardées dans le navigateur du salon. Il propose également des chaînes nouvelles. **Abonnements** conserve les vidéos récentes et les chaînes déjà suivies.

Dans le lecteur Twitch, **Plein écran** ou **F** bascule de la vidéo avec le chat et le titre à la vidéo seule. **Retour** réaffiche le chat avant de revenir aux favoris. Dans YouTube, **Bas** sélectionne la barre et **Gauche/Droite** avancent par grands sauts. Au pointeur, clique ou fais glisser le curseur vers la position voulue.

**Prime Video** ouvre l’application native du Hisense. Depuis l’accueil, Vert sélectionne Free TV. Bas sélectionne Prime Video et OK l’ouvre.

Le chat Twitch affiche automatiquement les emotes 7TV, BetterTTV et FrankerFaceZ. Les favoris du salon sont ajoutés lors de la première ouverture sur un navigateur du réseau local.

Le lecteur YouTube affiche le titre, **Retour** et **Plein écran** en haut. La barre du bas garde **Lecture** et les commandes de déplacement. L’en-tête Invidious et les commandes de compte restent hors de l’écran de lecture.
