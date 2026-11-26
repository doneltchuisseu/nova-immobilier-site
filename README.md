# Nova Immobilier — site web

Site vitrine et espace de gestion pour la promotion immobilière et la commercialisation de terrains à Yaoundé.

## Contenu
- **Accueil** : présentation, slogan, dernières disponibilités.
- **À propos** : présentation, vision, mission, valeurs.
- **Nos terrains** : catalogue avec recherche et filtres, fiche détaillée (photos, quartier, superficie, prix en FCFA, caractéristiques), demande de visite.
- **Services** et **Contact** (formulaire, WhatsApp, coordonnées).
- **Bouton WhatsApp** flottant sur toutes les pages.
- **Espace administrateur** `/admin` : ajout, modification, suppression des annonces et photos ; suivi des demandes de visite et des messages.

Le catalogue démarre **vide** : aucune annonce fictive n'est incluse.

## Installation (Node.js 22.5 ou plus)

```bash
npm install
cp .env.example .env        # puis renseigner les coordonnées réelles
npm run create-admin -- votre@email.cm "mot de passe d'au moins 12 caractères"
npm start
```

Le site est alors disponible sur http://localhost:3000 et l'administration sur http://localhost:3000/admin.

## Configuration (fichier `.env`)
| Variable | Rôle |
|---|---|
| `SITE_URL` | Adresse publique du site (sitemap, SEO, liens) |
| `COMPANY_WHATSAPP` | Numéro WhatsApp en format international, chiffres seulement (ex. `237600000000`) |
| `COMPANY_PHONE`, `COMPANY_EMAIL`, `COMPANY_ADDRESS` | Coordonnées affichées |
| `TRUST_PROXY=1` | À activer derrière un proxy HTTPS (Nginx, Caddy, hébergeur) |
| `DB_FILE` | Emplacement de la base SQLite (par défaut `data/nova.db`) |

## Sécurité
- Mots de passe hachés (scrypt), sessions en cookie `HttpOnly` + `SameSite=Strict`, expiration après 8 h.
- Limitation des tentatives de connexion et des envois de formulaires.
- Protection CSRF sur les écritures d'administration, en-têtes de sécurité (CSP, HSTS en production).
- Photos : seuls JPG, PNG et WebP sont acceptés, contrôle de la signature du fichier, 5 Mo maximum.
- Anti-spam : champ piège sur les formulaires.

## Tests
```bash
npm test
```

## Mise en production
- Servir le site en HTTPS (obligatoire pour la sécurité des sessions et pour le SEO).
- Sauvegarder régulièrement `data/nova.db` et le dossier `public/uploads/`.
- Ajouter une vraie photo d'accueil : remplacer `public/img/hero.svg` par `hero.jpg` dans la règle `.hero` de `public/css/style.css`.

## SEO
Chaque page a son titre, sa description, son URL canonique et ses balises Open Graph. Les fiches terrains ont des données structurées (schema.org), `sitemap.xml` est généré dynamiquement et `robots.txt` bloque `/admin`.
