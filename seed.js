require('dotenv').config();
const mongoose = require('mongoose'), bcrypt = require('bcryptjs');
const { Room, Guest, Booking, User, Payment, BankAccount, Activity, ActivityBooking } = require('./models');

// ====================== JEU DE DONNEES COMPLET (tous les cas) ======================
const DAY = 86400000, d = n => new Date(Date.now() + n * DAY), ds = n => d(n).toISOString().slice(0, 10);
const B = (details) => details;

const ROOMS = [   // [numero, type, prix, capacite, equipements, image, pano, description, details]
  ['101', 'single', 400, 1, ['wifi', 'tv'], '/img/101.svg', 'single', 'Chambre cosy et calme, ideale pour un voyageur seul.', { size: 18, bed: '1 lit simple (90 x 200 cm)', view: 'Vue sur la ville', floor: 1, bathroom: ["Douche a l'italienne", 'Seche-cheveux', 'Produits de toilette offerts'], extras: ['Bureau de travail', 'Coffre-fort', 'Bouilloire et the'] }],
  ['102', 'double', 700, 2, ['wifi', 'tv', 'clim'], '/img/102.svg', 'double', 'Chambre spacieuse avec grand lit king size et climatisation.', { size: 26, bed: '1 lit king size (180 x 200 cm)', view: 'Vue sur la mer', floor: 2, bathroom: ['Douche effet pluie', 'Double vasque', 'Peignoirs et chaussons', 'Produits bio'], extras: ['TV ecran plat 50 pouces', 'Machine a cafe', 'Minibar'] }],
  ['103', 'single', 450, 1, ['wifi', 'tv', 'clim'], '/img/101.svg', 'single', 'Chambre single climatisee, calme et lumineuse.', { size: 20, bed: '1 lit simple (100 x 200 cm)', view: 'Vue sur la cour interieure', floor: 1, bathroom: ["Douche a l'italienne", 'Seche-cheveux'], extras: ['Bureau', 'Climatisation'] }],
  ['201', 'double', 800, 3, ['wifi', 'balcon'], '/img/201.svg', 'balcon', "Chambre lumineuse avec balcon prive donnant sur le jardin, jusqu'a 3 personnes.", { size: 30, bed: '1 lit double + canape-lit', view: 'Balcon prive vue jardin', floor: 2, bathroom: ["Douche a l'italienne", 'Double vasque', 'Peignoirs'], extras: ['Balcon avec mobilier', 'Climatisation', 'Machine a cafe'] }],
  ['202', 'double', 750, 2, ['wifi', 'tv', 'clim'], '/img/102.svg', 'double', 'Chambre double elegante avec vue degagee.', { size: 25, bed: '1 lit queen size (160 x 200 cm)', view: 'Vue sur la mer', floor: 2, bathroom: ['Douche effet pluie', 'Seche-cheveux', 'Produits bio'], extras: ['TV ecran plat', 'Minibar'] }],
  ['203', 'double', 850, 3, ['wifi', 'balcon', 'clim'], '/img/201.svg', 'balcon', 'Chambre familiale avec balcon et climatisation.', { size: 32, bed: '1 lit double + lit simple', view: 'Balcon vue jardin', floor: 2, bathroom: ["Douche a l'italienne", 'Baignoire', 'Peignoirs'], extras: ['Balcon', 'Coffre-fort', 'Machine a cafe'] }],
  ['301', 'suite', 1500, 4, ['wifi', 'jacuzzi', 'minibar'], '/img/301.svg', 'suite', "Suite de prestige avec salon prive, bain jacuzzi et minibar.", { size: 55, bed: '1 lit king size + salon', view: 'Vue panoramique sur la ville', floor: 3, bathroom: ['Bain jacuzzi', 'Douche effet pluie', 'Double vasque en marbre', 'Peignoirs et chaussons'], extras: ['Salon prive', 'Minibar premium', 'Service de majordome', 'Acces prioritaire au spa'] }],
  ['302', 'suite', 1600, 4, ['wifi', 'jacuzzi', 'minibar', 'clim'], '/img/301.svg', 'suite', 'Suite junior avec grand salon et baignoire balneo.', { size: 60, bed: '1 lit king size + salon', view: 'Vue panoramique sur la ville', floor: 3, bathroom: ['Bain jacuzzi', 'Douche effet pluie', 'Double vasque en marbre'], extras: ['Salon prive', 'Minibar premium', 'Acces prioritaire au spa'] }]];

const GUESTS = [   // [nom, email, tel, nationalite, ville, pays, preferences]
  ['Sara Alaoui', 'client@hotel.com', '0600000001', 'Marocaine', 'Rabat', 'Maroc', ['etage eleve', 'non-fumeur']],
  ['John Smith', 'john@mail.com', '0600000002', 'Britannique', 'Londres', 'Royaume-Uni', ['calme']],
  ['Karim Bennani', 'karim@mail.com', '0600000003', 'Marocaine', 'Casablanca', 'Maroc', ['lit double']],
  ['Emma Dubois', 'emma@mail.com', '0600000004', 'Francaise', 'Paris', 'France', ['vue mer', 'non-fumeur']],
  ['Lucas Martin', 'lucas@mail.com', '0600000005', 'Francaise', 'Lyon', 'France', []],
  ['Fatima Zahra El Idrissi', 'fatima@mail.com', '0600000006', 'Marocaine', 'Fes', 'Maroc', ['chambre calme']],
  ['Carlos Garcia', 'carlos@mail.com', '0600000007', 'Espagnole', 'Madrid', 'Espagne', ['climatisation']],
  ['Anna Mueller', 'anna@mail.com', '0600000008', 'Allemande', 'Berlin', 'Allemagne', ['petit-dejeuner tardif']],
  ['Youssef Tazi', 'youssef@mail.com', '0600000009', 'Marocaine', 'Marrakech', 'Maroc', []],
  ['Sophie Laurent', 'sophie@mail.com', '0600000010', 'Belge', 'Bruxelles', 'Belgique', ['etage eleve']],
  ['Omar Haddad', 'omar@mail.com', '0600000011', 'Marocaine', 'Tanger', 'Maroc', []]];   // Omar : aucune carte bancaire

// Reservations de chambres : [chambre, client, debut(j), fin(j), statut, paiement]
const BOOKINGS = [
  // ---- passees (terminees et payees) reparties sur ~5 mois => graphiques de revenus par mois
  ['301', 1, -145, -142, 'checked_out', 'paid'], ['203', 6, -110, -106, 'checked_out', 'paid'], ['201', 3, -130, -125, 'checked_out', 'paid'], ['101', 2, -140, -137, 'checked_out', 'paid'],
  ['102', 1, -120, -116, 'checked_out', 'paid'], ['202', 9, -100, -97, 'checked_out', 'paid'], ['101', 5, -95, -92, 'checked_out', 'paid'], ['301', 3, -85, -82, 'checked_out', 'paid'],
  ['103', 9, -80, -77, 'checked_out', 'paid'], ['102', 4, -70, -66, 'checked_out', 'paid'], ['201', 7, -60, -57, 'checked_out', 'paid'], ['302', 5, -55, -52, 'checked_out', 'paid'],
  ['101', 8, -50, -48, 'checked_out', 'paid'], ['202', 1, -40, -36, 'checked_out', 'paid'], ['301', 9, -35, -32, 'checked_out', 'paid'], ['103', 6, -20, -17, 'checked_out', 'paid'],
  ['203', 2, -15, -12, 'checked_out', 'paid'], ['302', 6, -10, -7, 'checked_out', 'paid'],
  // ---- annulees : remboursees / jamais payees
  ['102', 3, -30, -26, 'cancelled', 'refunded'], ['301', 9, -20, -18, 'cancelled', 'refunded'], ['101', 6, 2, 4, 'cancelled', 'refunded'], ['201', 2, 3, 5, 'cancelled', 'unpaid'],
  // ---- sejours en cours (checked_in)
  ['102', 0, -1, 2, 'checked_in', 'paid'], ['201', 4, -2, 1, 'checked_in', 'paid'],
  ['202', 8, -1, 0, 'checked_in', 'paid'],     // depart aujourd'hui
  ['301', 7, -2, 0, 'checked_in', 'paid'],     // depart aujourd'hui
  ['302', 8, -1, 3, 'checked_in', 'unpaid'],   // en sejour SANS paiement : le check-out sera refuse tant qu'il n'est pas paye
  // ---- arrivees du jour (confirmees)
  ['103', 2, 0, 3, 'confirmed', 'paid'], ['203', 5, 0, 2, 'confirmed', 'unpaid'],
  // ---- no-show : confirmee mais jamais arrivee
  ['101', 3, -3, -1, 'confirmed', 'unpaid'],
  // ---- a venir
  ['101', 0, 6, 8, 'confirmed', 'unpaid'], ['301', 4, 7, 10, 'confirmed', 'paid'], ['201', 5, 5, 9, 'confirmed', 'paid'], ['102', 7, 10, 13, 'confirmed', 'paid'],
  ['302', 1, 12, 14, 'confirmed', 'paid'], ['202', 0, 14, 16, 'confirmed', 'unpaid'], ['103', 8, 20, 22, 'confirmed', 'unpaid'], ['302', 10, 20, 22, 'confirmed', 'unpaid'],
  ['203', 7, 25, 30, 'confirmed', 'paid']];

const ACTIVITIES = [   // [nom, categorie, icone, prix, duree, ouverture, fermeture, capacite, description]
  ['Piscine chauffee', 'bien-etre', '🏊', 60, 60, '08:00', '20:00', 25, 'Piscine exterieure chauffee a 28 degres, transats et serviettes fournies.'],
  ['Hammam traditionnel', 'bien-etre', '♨️', 150, 45, '10:00', '21:00', 8, 'Gommage au savon noir et vapeur chaude dans un hammam de style oriental.'],
  ['Sauna finlandais', 'bien-etre', '🔥', 120, 30, '10:00', '21:00', 6, 'Sauna en bois de cedre, douche froide et espace de repos avec the offert.'],
  ['Massage relaxant', 'bien-etre', '💆', 450, 60, '10:00', '20:00', 4, 'Massage aux huiles essentielles par nos praticiens.'],
  ['Soin du visage', 'bien-etre', '🧴', 380, 60, '10:00', '19:00', 3, 'Nettoyage en profondeur, masque hydratant et massage du visage.'],
  ['Salle de sport et coaching', 'sport', '🏋️', 100, 60, '07:00', '21:00', 12, 'Salle equipee avec coach personnel sur demande.'],
  ['Yoga au lever du soleil', 'sport', '🧘', 90, 60, '07:00', '09:00', 10, 'Seance de yoga douce en terrasse, tapis fournis.'],
  ['Diner gastronomique', 'gastronomie', '🍽️', 350, 120, '19:00', '23:00', 30, 'Menu degustation 5 services signe par notre chef.'],
  ['Visite guidee de la medina', 'excursion', '🧭', 200, 180, '09:00', '15:00', 12, 'Decouverte des souks, des monuments et de la gastronomie locale.']];

// Reservations d'activites : [activite, client, jour, heure, personnes, statut, paiement]
const ABOOKINGS = [
  ['Massage relaxant', 3, -60, '15:00', 1, 'confirmed', 'paid'], ['Piscine chauffee', 0, -30, '10:00', 2, 'confirmed', 'paid'], ['Hammam traditionnel', 5, -14, '13:00', 2, 'confirmed', 'paid'],
  ['Diner gastronomique', 7, -5, '19:00', 2, 'confirmed', 'paid'], ['Sauna finlandais', 1, -3, '11:00', 2, 'confirmed', 'paid'], ['Piscine chauffee', 9, -10, '12:00', 2, 'cancelled', 'refunded'],
  ['Piscine chauffee', 4, 0, '15:00', 3, 'confirmed', 'paid'], ['Massage relaxant', 0, 0, '17:00', 1, 'confirmed', 'unpaid'],
  ['Yoga au lever du soleil', 9, 1, '07:00', 6, 'confirmed', 'paid'], ['Yoga au lever du soleil', 6, 1, '07:00', 4, 'confirmed', 'paid'],   // creneau COMPLET (10/10)
  ['Massage relaxant', 2, 2, '10:00', 4, 'confirmed', 'paid'],                                                                           // creneau COMPLET (4/4)
  ['Diner gastronomique', 1, 3, '21:00', 2, 'confirmed', 'paid'], ['Visite guidee de la medina', 7, 4, '09:00', 3, 'confirmed', 'paid'],
  ['Soin du visage', 5, 5, '14:00', 1, 'confirmed', 'unpaid'], ['Salle de sport et coaching', 8, 6, '08:00', 1, 'confirmed', 'unpaid'],
  ['Hammam traditionnel', 0, 7, '10:00', 2, 'cancelled', 'refunded'], ['Sauna finlandais', 10, 8, '16:00', 1, 'cancelled', 'unpaid'], ['Diner gastronomique', 3, 10, '19:00', 4, 'confirmed', 'paid']];

// ---- controle de coherence AVANT toute ecriture (aucun chevauchement sur une meme chambre)
(function validate() {
  const by = {};
  for (const [r, g, s, e, st] of BOOKINGS) {
    if (e <= s) throw new Error(`Dates invalides : ${r} ${s}->${e}`);
    if (!['confirmed', 'checked_in'].includes(st) && st !== 'checked_out') continue;
    (by[r] = by[r] || []).push([s, e, g]);
  }
  for (const [r, l] of Object.entries(by)) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++)
    if (l[i][0] < l[j][1] && l[j][0] < l[i][1]) throw new Error(`Chevauchement chambre ${r}: ${l[i]} / ${l[j]}`);
  console.log(`Planning valide : ${BOOKINGS.length} reservations, ${ABOOKINGS.length} reservations d'activites`);
})();

(async () => {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/hotel_db');
  await Promise.all([Room, Guest, Booking, User, Payment, BankAccount, Activity, ActivityBooking].map(M => M.deleteMany()));
  const rooms = await Room.insertMany(ROOMS.map(([number, type, price, capacity, amenities, image, pano, description, details]) => ({ number, type, price, capacity, amenities, image, pano: '/img/360/' + pano, description, details })));
  const R = Object.fromEntries(rooms.map(r => [r.number, r]));
  const guests = await Guest.insertMany(GUESTS.map(([name, email, phone, nationality, city, country, preferences]) => ({ name, email, phone, nationality, address: { city, country }, preferences })));
  const h = p => bcrypt.hash(p, 10);
  await User.create([
    { name: 'Administrateur', email: 'admin@hotel.com', password: await h('admin123'), role: 'admin' },
    { name: 'Reception', email: 'reception@hotel.com', password: await h('recep123'), role: 'reception' },
    { name: 'Sara Alaoui', email: 'client@hotel.com', password: await h('client123'), role: 'client', guest: guests[0]._id },
    { name: 'John Smith', email: 'john@hotel.com', password: await h('client123'), role: 'client', guest: guests[1]._id }]);

  // ---- banque virtuelle : une carte par client (sauf Omar) + 2 cartes speciales + compte de l'hotel
  const cards = guests.slice(0, 10).map((g, i) => ({ holder: g.name, cardNumber: i === 0 ? '4111111111111111' : i === 1 ? '4242424242424242' : '400000000000' + (1000 + i), expiry: i === 1 ? '11/29' : '12/30', cvv: i === 0 ? '123' : i === 1 ? '456' : '123', balance: 100000 }));
  const accounts = await BankAccount.create([...cards,
    { holder: 'Faible Solde', cardNumber: '5555555555554444', expiry: '10/30', cvv: '789', balance: 100 },
    { holder: 'Carte Bloquee', cardNumber: '4000000000000002', expiry: '09/30', cvv: '321', balance: 9000, status: 'blocked' },
    { type: 'hotel', holder: 'Le Grand Hotel', balance: 0 }]);
  const acc = i => accounts[i], delta = new Map(); let hotel = 0, ref = 1000;
  const mkPay = (_id, kind, item, gi, total, paidAt, pay, roomNumber) => {
    const a = acc(gi), p = { booking: _id, kind, item, guest: guests[gi]._id, guestName: guests[gi].name, roomNumber, account: a._id, amount: total, cardLast4: a.cardNumber.slice(-4),
      reference: 'PAY-' + (ref++), status: pay === 'refunded' ? 'refunded' : 'paid', paidAt, refundedAt: pay === 'refunded' ? new Date(paidAt.getTime() + 2 * DAY) : undefined };
    if (pay === 'paid') { delta.set(a._id, (delta.get(a._id) || 0) - total); hotel += total; }
    return [p, { reference: p.reference, amount: total, paidAt, cardLast4: p.cardLast4, status: p.status }];
  };

  // ---- reservations de chambres + paiements
  const payments = [], stays = {};
  const bdocs = BOOKINGS.map(([num, gi, s, e, status, pay]) => {
    const r = R[num], g = guests[gi], _id = new mongoose.Types.ObjectId(), total = (e - s) * r.price;
    const doc = { _id, room: r._id, guest: g._id, roomInfo: { number: num, type: r.type, pricePerNight: r.price }, guestInfo: { name: g.name, email: g.email },
      checkIn: d(s), checkOut: d(e), totalPrice: total, status, paymentStatus: pay, createdAt: d(Math.min(s - 4, -1)) };
    if (pay !== 'unpaid') { const [p, emb] = mkPay(_id, 'room', 'Chambre ' + num, gi, total, d(Math.min(s - 4, -1)), pay, num); payments.push(p); doc.payment = emb; }
    if (status === 'checked_out') (stays[gi] = stays[gi] || []).push({ booking: _id, room: num, checkIn: doc.checkIn, checkOut: doc.checkOut, total });
    return doc;
  });
  await Booking.insertMany(bdocs);
  for (const [gi, l] of Object.entries(stays)) await Guest.updateOne({ _id: guests[gi]._id }, { $push: { stays: { $each: l } } });   // historique embarque

  // ---- activites + reservations d'activites
  const acts = await Activity.insertMany(ACTIVITIES.map(([name, category, icon, price, duration, open, close, capacity, description]) => ({ name, category, icon, price, unit: 'par personne', duration, open, close, capacity, description })));
  const A = Object.fromEntries(acts.map(a => [a.name, a]));
  const adocs = ABOOKINGS.map(([name, gi, day, time, people, status, pay]) => {
    const a = A[name], g = guests[gi], _id = new mongoose.Types.ObjectId(), total = a.price * people;
    const doc = { _id, activity: a._id, guest: g._id, activityInfo: { name, category: a.category, price: a.price, duration: a.duration }, guestInfo: { name: g.name, email: g.email },
      date: ds(day), time, people, totalPrice: total, status, paymentStatus: pay, createdAt: d(Math.min(day - 2, -1)) };
    if (pay !== 'unpaid') { const [p, emb] = mkPay(_id, 'activity', name, gi, total, d(Math.min(day - 2, -1)), pay); payments.push(p); doc.payment = emb; }
    return doc;
  });
  await ActivityBooking.insertMany(adocs);
  await Payment.insertMany(payments);

  // ---- soldes bancaires finaux (debits des paiements en cours, credits sur le compte de l'hotel)
  for (const [id, dl] of delta) await BankAccount.updateOne({ _id: id }, { $inc: { balance: dl } });
  await BankAccount.updateOne({ type: 'hotel' }, { $inc: { balance: hotel } });

  const c = k => bdocs.filter(b => b.status === k).length;
  console.log(`\nDonnees inserees : ${rooms.length} chambres, ${guests.length} clients, ${acts.length} activites`);
  console.log(`Reservations de chambres : ${c('checked_out')} terminees, ${c('checked_in')} en cours, ${c('confirmed')} confirmees, ${c('cancelled')} annulees`);
  console.log(`Reservations d'activites : ${adocs.length} | Paiements : ${payments.length} (${payments.filter(p => p.status === 'refunded').length} rembourses) | Encaisse par l'hotel : ${hotel} MAD`);
  console.log('\nComptes : admin@hotel.com/admin123 | reception@hotel.com/recep123 | client@hotel.com/client123 | john@hotel.com/client123');
  console.log('Cartes : 4111111111111111 Sara Alaoui 12/30 123 | 4242424242424242 John Smith 11/29 456 | 5555555555554444 Faible Solde 10/30 789 (solde insuffisant) | 4000000000000002 Carte Bloquee 09/30 321 (bloquee)');
  process.exit();
})().catch(e => { console.error('Erreur seed:', e.message); process.exit(1); });
