# Le Grand Hôtel — Hotel Reservation System (Node.js + Express + MongoDB)

Application web complète : **catalogue de chambres avec visite 360°**, réservation et paiement en ligne (banque virtuelle),
**activités & spa**, espaces **Admin / Réception / Client**, tableau de bord avec agrégations MongoDB.

## 1. Prérequis
- **Docker Desktop** (obligatoire) — https://www.docker.com/products/docker-desktop
- **MongoDB Compass** (explorer la base et écrire des requêtes) — https://www.mongodb.com/try/download/compass
- Git et VS Code (recommandés)

## 2. Démarrer (3 commandes, dans le dossier du projet)
```bash
docker compose up -d --build                  # 1) lance MongoDB + l'application
docker compose --profile restore run --rm restore   # 2a) données EXACTES du propriétaire (si data/hotel_db.gz existe)
# OU
docker compose --profile seed run --rm seed          # 2b) données GÉNÉRÉES (60 chambres, 600 clients, ~7 400 réservations)
```
Puis ouvrir **http://localhost:3000** (Ctrl+F5 si la page reste vide).

> ⚠️ Si le port 27017 ou 3000 est déjà utilisé (un autre MongoDB local, par exemple), arrêtez-le ou changez le port à gauche dans `docker-compose.yml`.

## 3. Comptes de démonstration
| Rôle | Email | Mot de passe |
|---|---|---|
| Admin | admin@hotel.com | admin123 |
| Réception | reception@hotel.com | recep123 |
| Client | client@hotel.com | client123 |
| Client | john@hotel.com | client123 |

**Cartes de test (banque virtuelle)** : `4111 1111 1111 1111` Sara Alaoui 12/30 CVV 123 (valide) · `4242 4242 4242 4242` John Smith 11/29 CVV 456 (valide) ·
`5555 5555 5555 4444` Faible Solde 10/30 CVV 789 (solde insuffisant) · `4000 0000 0000 0002` Carte Bloquee 09/30 CVV 321 (bloquée).

## 4. Se connecter à la base (partie data)
Compass → `mongodb://localhost:27017` → base **`hotel_db`**. Le dossier `docs/requetes-mongodb.txt` contient des requêtes prêtes à coller
dans l'onglet **MONGOSH** (CRUD, agrégations, `$facet`, `$bucket`, `explain()`). ⚠️ Dans le shell de Compass, **une ligne vide termine la saisie** :
collez les requêtes une par une, sans ligne vide au milieu.

### Dictionnaire des collections
| Collection | Contenu | Champs principaux |
|---|---|---|
| `rooms` | chambres (60) | number, type, price, capacity, amenities[], status, `details`{size, bed, view, floor, bathroom[], extras[]}, pano, image |
| `guests` | clients (600) | name, email, nationality, `address`{city, country}, preferences[], `stays`[] (historique embarqué) |
| `users` | comptes de connexion | name, email, password (bcrypt), role (admin/reception/client), guest → `guests` |
| `bookings` | réservations de chambres | room → `rooms`, guest → `guests`, **`roomInfo`/`guestInfo` (snapshots)**, checkIn, checkOut, totalPrice, status, paymentStatus, `payment`{} |
| `payments` | registre des paiements | booking, kind (room/activity), item, guest, account → `bankaccounts`, amount, status (paid/refunded), paidAt, reference |
| `bankaccounts` | banque virtuelle | type (customer/hotel), holder, cardNumber, expiry, cvv, balance, status |
| `activities` | piscine, spa, massages, sport… | name, category, price, unit, duration, open, close, capacity, status |
| `activitybookings` | réservations d'activités | activity, guest, activityInfo, guestInfo, date, time, people, totalPrice, status, `payment`{} |

Statuts de réservation : `confirmed` → `checked_in` → `checked_out`, ou `cancelled`. Paiement : `unpaid` / `paid` / `refunded`.

**Choix de modélisation à connaître** : références (`room`, `guest`) **+ snapshots** (`roomInfo`, `guestInfo`) pour lire une réservation sans jointure et garder le prix de l'époque ;
documents embarqués (`details`, `address`, `stays`, `payment`) ; paiements dans une collection à part (registre) avec un résumé dans la réservation.
Des index existent sur `bookings` (room+dates, guest, status+checkIn, checkIn), `payments` (paidAt, status, guest), `activitybookings`.

### Pistes d'analyse
Revenu par mois / par type de chambre · taux d'occupation par mois · taux d'annulation · saisonnalité · durée moyenne de séjour ($bucket) ·
meilleurs clients et nationalités · taux de remplissage des activités · chambres les plus rentables.

## 5. Commandes utiles
```bash
docker compose ps                       # état des services
docker compose logs -f app              # journaux de l'application
docker compose down                     # arrêter (les données restent dans le volume)
docker compose down -v                  # arrêter ET effacer la base (repartir de zéro)
```

## 6. Travailler à deux (Git)
```bash
git pull                                # récupérer le travail de l'autre
git checkout -b ma-fonctionnalite       # une branche par tâche
git add . && git commit -m "message" && git push -u origin ma-fonctionnalite
```
Chacun a **sa propre base locale** : une modification des données chez l'un n'affecte pas l'autre. Pour partager l'état de la base,
le propriétaire met à jour `data/hotel_db.gz` (voir `data/LISEZMOI.txt`) puis le pousse sur Git.

## 7. Structure
```
server.js  models.js  validators.js     backend (API REST, JWT, rôles, agrégations)
public/index.html                        frontend (une seule page) + public/img (images + visites 360°)
seed.js (petit jeu)  seed-large.js (grand jeu)   génération de données
docker-compose.yml  Dockerfile           environnement reproductible
docs/requetes-mongodb.txt                requêtes MongoDB (CRUD + agrégations)
```
