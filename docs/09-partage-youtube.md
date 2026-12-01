# Partage de YouTube mobile vers HomeStream

## Résultat du 30 novembre 2026

Le Hisense et son service VIDAA répondaient sur le réseau local. Le descripteur DIAL annoncé par SSDP a répondu en HTTP 200 sur le port 3366. Les lectures de l’état ont donné HTTP 404 pour HomeStream et HTTP 403 pour YouTube. La sonde mDNS n’a reçu aucune annonce Google Cast du Hisense durant la mesure. Aucun appairage ni lancement d’application n’a été déclenché lors de cette étude.

DIAL sert à découvrir et lancer une application déjà compatible côté écran. Il ne définit pas le protocole de commande qui suit. Le code TV mentionné par YouTube appartient à son client TV. Le SDK Google Cast permet d’associer un récepteur web personnalisé à une application émettrice qui connaît son identifiant. Dans l’installation actuelle, aucun chemin validé ne fait apparaître HomeStream dans le bouton Cast de l’app YouTube officielle. [DIAL pour les développeurs](https://www.dial-multiscreen.org/dial/details-for-developers) · [Aide YouTube](https://support.google.com/youtube/answer/7640706) · [Enregistrement Google Cast](https://developers.google.com/cast/docs/registration)

## Parcours à prototyper

**YouTube mobile → Partager → HomeStream → Invidious sur le Hisense.** Le téléphone transmet le lien au NAS, qui extrait l’identifiant vidéo et passe une URL Invidious au lanceur VIDAA déjà appairé. Le projecteur ouvre le lecteur mode salon et charge la vidéo via Invidious. L’application YouTube native du projecteur reste hors de ce parcours.

- Sur iPhone, un raccourci recevant une URL ou du texte depuis la feuille de partage est une option. [Raccourcis iPhone](https://support.apple.com/guide/shortcuts/apd163eb9f95/ios)
- Sur Android, une petite application compagnon peut accepter le lien avec le mécanisme de partage Android. Une web app installée est aussi envisageable si les conditions de Chrome sont remplies. [Partage Android](https://developer.android.com/develop/ui/compose/sharing/receive) · [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)

Première version proposée. Appairer le téléphone localement, vérifier l’origine YouTube des liens, construire une URL Invidious à partir d’un identifiant de vidéo valide et lancer seulement sur le Hisense déjà appairé. Prévoir un retour clair lorsque l’appareil dort. Le lancement, la lecture et les commandes depuis un vrai téléphone restent à tester. Au stade de cette première étude, aucun point d’entrée mobile n’avait été déployé.

## Prototype déployé le 30 novembre 2026

1. Depuis l’accueil sur le Hisense, ouvrir **Partager** pour voir le code de huit chiffres.
2. Sur le même réseau Wi‑Fi, ouvrir [Envoyer au salon](http://192.168.1.10:8772/envoyer) et saisir le code.
3. Dans YouTube mobile, utiliser **Partager → Copier le lien**, le coller dans la page HomeStream puis l’envoyer. Appuyer sur OK sur le Hisense si la vidéo attend une action de lecture.

Le compte du téléphone est conservé dans son navigateur. Une nouvelle association remplace la précédente. Le code expire après cinq minutes. Les essais vérifient la validation des liens, le refus sans association, l’envoi HTTP 202 et le chargement de la page vidéo par le Hisense. L’essai depuis un téléphone n’a pas encore été réalisé. Un raccourci iPhone peut utiliser l’URL et les paramètres affichés sous **Configurer un raccourci mobile** après association. La feuille de partage directe d’Android reste à intégrer.

## Association par QR et raccourcis mobiles

Le menu **Partager** sur le Hisense affiche le QR de la même association que le code manuel. Le scanner sur le téléphone préremplit le code dans la page **Envoyer au salon**. La confirmation est donnée sur le téléphone. L’adresse contient le code dans un fragment retiré par le navigateur. Le code est toujours à usage unique et expire après cinq minutes.

Un raccourci de la feuille de partage peut ouvrir `http://192.168.1.10:8772/envoyer#url=` suivi du lien YouTube encodé. HomeStream préremplit alors le lien et attend un appui sur **Ouvrir sur le projecteur**. La page **Configurer un raccourci mobile** décrit aussi l’envoi direct par API avec le jeton de l’appareil associé.

## Départ au temps indiqué dans le lien

Un lien `https://youtu.be/…?t=1m20s` ouvre le même point de lecture dans Invidious. L’heure est normalisée en secondes. Les positions invalides ou ambigües laissent la vidéo commencer au début. Un lancement de test depuis l’API HomeStream a fait demander au Hisense la page Invidious contenant `t=9`. [Paramètres de lecture Invidious](https://docs.invidious.io/url-parameters/#time-controls)

## Compagnon Android pour la feuille de partage

Installer [Envoyer au salon pour Android](http://192.168.1.10:8772/partage-android.apk) sur un téléphone connecté au même Wi-Fi. Dans l’application YouTube, **Partager → Envoyer au salon** ouvre HomeStream dans le navigateur avec le lien prérempli. Le navigateur conserve son association. Confirmer avec **Ouvrir sur le projecteur**.

L’APK est signé localement et le manifeste reçoit `ACTION_SEND` au format `text/plain`. Le compagnon délègue au navigateur pour éviter de stocker un deuxième jeton. L’installation sur un vrai téléphone reste à tester. [Feuille de partage Android](https://developer.android.com/develop/ui/compose/sharing/receive)
