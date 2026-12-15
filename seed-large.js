// =====================================================================================
//  seed-large.js : jeu de donnees REALISTE a grande echelle (≈ 60 chambres, 600 clients,
//  ≈ 8 000 reservations sur 18 mois + 3 mois a venir, ≈ 12 000 paiements, activites...)
//  Usage :  node seed-large.js          (efface puis recree toute la base hotel_db)
//           DRY=1 node seed-large.js    (simulation sans base : verifie la coherence)
// =====================================================================================
require('dotenv').config();
const mongoose = require('mongoose'), bcrypt = require('bcryptjs');
const { Room, Guest, Booking, User, Payment, BankAccount, Activity, ActivityBooking } = require('./models');
const DRY = !!process.env.DRY, N_GUESTS = +process.env.GUESTS || 600, DAYS_BACK = +process.env.DAYS_BACK || 540, DAYS_AHEAD = 90, N_ABOOK = +process.env.ABOOKINGS || 4500;

let seed = 20261208; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)], chance = p => rnd() < p;
const wpick = o => { let r = rnd() * Object.values(o).reduce((a, b) => a + b, 0); for (const [k, v] of Object.entries(o)) if ((r -= v) < 0) return k; };
const DAY = 864e5, MIN = 6e4, NOW = new Date(), TODAY = Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), NOW.getUTCDate());
const at = (n, h = 0) => new Date(TODAY + n * DAY + h * 36e5), ds = n => at(n).toISOString().slice(0, 10), oid = () => new mongoose.Types.ObjectId();

// ---------------- chambres : 6 etages x 10
const TYPE = {
  single: { base: 350, size: [16, 20], cap: 1, bed: '1 lit simple (90 x 200 cm)', am: ['wifi', 'tv'], pano: 'single', img: '/img/101.svg', bath: ["Douche a l'italienne", 'Seche-cheveux', 'Produits de toilette offerts'], ex: ['Bureau de travail', 'Coffre-fort', 'Bouilloire et the'], desc: 'Chambre cosy et calme, ideale pour un voyageur seul.' },
  double: { base: 650, size: [24, 30], cap: 2, bed: '1 lit king size (180 x 200 cm)', am: ['wifi', 'tv', 'clim'], pano: 'double', img: '/img/102.svg', bath: ['Douche effet pluie', 'Double vasque', 'Peignoirs et chaussons', 'Produits bio'], ex: ['TV ecran plat', 'Machine a cafe', 'Minibar'], desc: 'Chambre spacieuse avec grand lit, climatisation et decoration soignee.' },
  balcon: { base: 780, size: [28, 34], cap: 3, bed: '1 lit double + canape-lit', am: ['wifi', 'balcon', 'clim'], pano: 'balcon', img: '/img/201.svg', bath: ["Douche a l'italienne", 'Double vasque', 'Peignoirs'], ex: ['Balcon avec mobilier', 'Coffre-fort', 'Machine a cafe'], desc: 'Chambre lumineuse avec balcon prive, ideale pour une famille.' },
  suite: { base: 1400, size: [50, 70], cap: 4, bed: '1 lit king size + salon', am: ['wifi', 'jacuzzi', 'minibar', 'clim'], pano: 'suite', img: '/img/301.svg', bath: ['Bain jacuzzi', 'Douche effet pluie', 'Double vasque en marbre', 'Peignoirs et chaussons'], ex: ['Salon prive', 'Minibar premium', 'Service de majordome', 'Acces prioritaire au spa'], desc: 'Suite de prestige avec salon prive, jacuzzi et services premium.' } };
const layout = f => Array.from({ length: 10 }, (_, i) => i + 1).map(i => f === 1 ? (i <= 5 ? 'single' : 'double') : f === 2 ? 'double' : f === 3 ? (i <= 5 ? 'balcon' : 'double') : f === 4 ? (i <= 6 ? 'double' : 'balcon') : f === 5 ? (i <= 5 ? 'double' : 'suite') : (i <= 3 ? 'double' : 'suite'));
const VIEWS = { 1: ['Vue sur la cour interieure', 'Vue sur la ville'], 2: ['Vue sur la ville', 'Vue sur la mer'], 3: ['Vue sur le jardin', 'Vue sur la ville'], 4: ['Vue sur la mer', 'Vue sur la piscine'], 5: ['Vue sur la mer', 'Vue panoramique'], 6: ['Vue panoramique sur la ville', 'Vue panoramique sur la mer'] };
const rooms = [];
for (let f = 1; f <= 6; f++) layout(f).forEach((type, i) => {
  const T = TYPE[type], number = String(f * 100 + i + 1);
  rooms.push({ _id: oid(), number, type, price: Math.round((T.base + f * 25 + ri(0, 5) * 10) / 10) * 10, capacity: T.cap, amenities: T.am, status: 'available', image: T.img, pano: '/img/360/' + T.pano,
    description: T.desc, details: { size: ri(...T.size), bed: T.bed, view: pick(VIEWS[f]), floor: f, bathroom: T.bath, extras: T.ex }, __v: 0 });
});
for (const n of ['205', '404', '603']) rooms.find(r => r.number === n).status = 'maintenance';   // 3 chambres en maintenance

// ---------------- clients
const NAT = {
  Marocaine: { w: 38, f: ['Mohamed', 'Ahmed', 'Youssef', 'Karim', 'Omar', 'Hamza', 'Amine', 'Reda', 'Soufiane', 'Hassan', 'Sara', 'Fatima', 'Aya', 'Salma', 'Imane', 'Meryem', 'Yasmine', 'Nadia', 'Khadija', 'Zineb'], l: ['Alaoui', 'Bennani', 'El Idrissi', 'Tazi', 'Fassi', 'Berrada', 'Chraibi', 'Lahlou', 'Mansouri', 'Haddad', 'Benjelloun', 'Ouazzani', 'El Amrani', 'Cherkaoui', 'Skalli'], c: [['Rabat', 'Maroc'], ['Casablanca', 'Maroc'], ['Fes', 'Maroc'], ['Marrakech', 'Maroc'], ['Tanger', 'Maroc'], ['Agadir', 'Maroc']] },
  Francaise: { w: 18, f: ['Emma', 'Lucas', 'Lea', 'Hugo', 'Chloe', 'Louis', 'Camille', 'Nathan', 'Manon', 'Theo', 'Julie', 'Antoine'], l: ['Martin', 'Dubois', 'Laurent', 'Bernard', 'Moreau', 'Petit', 'Durand', 'Leroy', 'Roux', 'Fournier', 'Girard'], c: [['Paris', 'France'], ['Lyon', 'France'], ['Marseille', 'France'], ['Toulouse', 'France']] },
  Espagnole: { w: 9, f: ['Carlos', 'Lucia', 'Javier', 'Maria', 'Pablo', 'Carmen', 'Diego', 'Elena'], l: ['Garcia', 'Fernandez', 'Lopez', 'Martinez', 'Sanchez', 'Perez', 'Gomez'], c: [['Madrid', 'Espagne'], ['Barcelone', 'Espagne'], ['Seville', 'Espagne']] },
  Britannique: { w: 8, f: ['John', 'Oliver', 'Emily', 'Harry', 'Sophie', 'George', 'Charlotte', 'James'], l: ['Smith', 'Jones', 'Taylor', 'Brown', 'Wilson', 'Evans', 'Walker'], c: [['Londres', 'Royaume-Uni'], ['Manchester', 'Royaume-Uni']] },
  Allemande: { w: 7, f: ['Anna', 'Lukas', 'Lena', 'Felix', 'Julia', 'Jonas', 'Laura', 'Paul'], l: ['Mueller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Wagner', 'Becker'], c: [['Berlin', 'Allemagne'], ['Munich', 'Allemagne'], ['Hambourg', 'Allemagne']] },
  Belge: { w: 5, f: ['Sophie', 'Thomas', 'Marie', 'Nicolas', 'Laura', 'Maxime'], l: ['Laurent', 'Peeters', 'Janssens', 'Maes', 'Dupont', 'Claes'], c: [['Bruxelles', 'Belgique'], ['Anvers', 'Belgique']] },
  Italienne: { w: 5, f: ['Marco', 'Giulia', 'Luca', 'Francesca', 'Matteo', 'Chiara'], l: ['Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano'], c: [['Rome', 'Italie'], ['Milan', 'Italie']] },
  Americaine: { w: 5, f: ['Michael', 'Jessica', 'David', 'Ashley', 'Daniel', 'Emily'], l: ['Johnson', 'Miller', 'Davis', 'Anderson', 'Thomas', 'Moore'], c: [['New York', 'Etats-Unis'], ['Chicago', 'Etats-Unis']] },
  Saoudienne: { w: 3, f: ['Abdullah', 'Fahad', 'Noura', 'Khalid', 'Reem', 'Saud'], l: ['Al Saud', 'Al Harbi', 'Al Qahtani', 'Al Otaibi'], c: [['Riyad', 'Arabie saoudite'], ['Djeddah', 'Arabie saoudite']] },
  Neerlandaise: { w: 2, f: ['Daan', 'Emma', 'Sem', 'Julia', 'Lars'], l: ['de Jong', 'Jansen', 'de Vries', 'Bakker'], c: [['Amsterdam', 'Pays-Bas'], ['Rotterdam', 'Pays-Bas']] } };
const PREFS = ['etage eleve', 'non-fumeur', 'calme', 'vue mer', 'lit double', 'climatisation', 'petit-dejeuner tardif', 'proche ascenseur'];
const FIXED = [['Sara Alaoui', 'client@hotel.com', 'Marocaine', 'Rabat', 'Maroc'], ['John Smith', 'john@mail.com', 'Britannique', 'Londres', 'Royaume-Uni'], ['Karim Bennani', 'karim@mail.com', 'Marocaine', 'Casablanca', 'Maroc'],
  ['Emma Dubois', 'emma@mail.com', 'Francaise', 'Paris', 'France'], ['Lucas Martin', 'lucas@mail.com', 'Francaise', 'Lyon', 'France'], ['Fatima Zahra El Idrissi', 'fatima@mail.com', 'Marocaine', 'Fes', 'Maroc'],
  ['Carlos Garcia', 'carlos@mail.com', 'Espagnole', 'Madrid', 'Espagne'], ['Anna Mueller', 'anna@mail.com', 'Allemande', 'Berlin', 'Allemagne'], ['Youssef Tazi', 'youssef@mail.com', 'Marocaine', 'Marrakech', 'Maroc'],
  ['Sophie Laurent', 'sophie@mail.com', 'Belge', 'Bruxelles', 'Belgique'], ['Omar Haddad', 'omar@mail.com', 'Marocaine', 'Tanger', 'Maroc']];
const guests = [], usedMail = new Set(FIXED.map(x => x[1])), usedName = new Set(FIXED.map(x => x[0]));
for (let i = 0; i < N_GUESTS; i++) {
  let name, email, nat, city, country;
  if (i < FIXED.length) [name, email, nat, city, country] = FIXED[i];
  else { let k = 0; do { nat = wpick(Object.fromEntries(Object.entries(NAT).map(([k, v]) => [k, v.w]))); name = pick(NAT[nat].f) + ' ' + pick(NAT[nat].l) + (k++ > 20 ? ' ' + String.fromCharCode(65 + ri(0, 25)) + '.' : ''); } while (usedName.has(name)); usedName.add(name);
    [city, country] = pick(NAT[nat].c); email = name.toLowerCase().replace(/[^a-z]+/g, '.') + i + '@mail.com'; }
  guests.push({ _id: oid(), name, email, phone: '06' + String(ri(10000000, 99999999)), nationality: nat, address: { city, country }, preferences: Array.from(new Set(Array.from({ length: ri(0, 2) }, () => pick(PREFS)))), stays: [], __v: 0 });
}

// ---------------- comptes bancaires virtuels (1 carte par client) + cartes speciales + compte de l'hotel
const accounts = guests.map((g, i) => ({ _id: oid(), type: 'customer', holder: g.name, cardNumber: i === 0 ? '4111111111111111' : i === 1 ? '4242424242424242' : '4' + String(i).padStart(14, '0') + '1', expiry: i === 1 ? '11/29' : '12/30', cvv: i === 1 ? '456' : '123', balance: i < 2 ? 80000 : ri(5000, 150000), status: 'active', __v: 0 }));
accounts.push({ _id: oid(), type: 'customer', holder: 'Faible Solde', cardNumber: '5555555555554444', expiry: '10/30', cvv: '789', balance: 100, status: 'active', __v: 0 },
  { _id: oid(), type: 'customer', holder: 'Carte Bloquee', cardNumber: '4000000000000002', expiry: '09/30', cvv: '321', balance: 9000, status: 'blocked', __v: 0 });
const hotelAcc = { _id: oid(), type: 'hotel', holder: 'Le Grand Hotel', balance: 0, status: 'active', __v: 0 }; accounts.push(hotelAcc);

// ---------------- reservations de chambres : planning sequentiel par chambre => AUCUN chevauchement
const bookings = [], payments = []; let payN = 0;
const hot = m => [3, 5, 6, 7, 8, 11].includes(m);
const popular = () => Math.min(guests.length - 1, Math.floor(Math.pow(rnd(), 1.7) * guests.length));   // quelques clients fideles
const mkPayment = (bookingId, kind, item, gi, amount, paidAt, status, roomNumber, refundedAt) => {
  const p = { _id: oid(), booking: bookingId, kind, item, guest: guests[gi]._id, guestName: guests[gi].name, roomNumber, account: accounts[gi]._id, amount, method: 'card', cardLast4: accounts[gi].cardNumber.slice(-4), reference: 'PAY-' + String(++payN).padStart(6, '0'), status, paidAt, refundedAt, __v: 0 };
  if (!roomNumber) delete p.roomNumber; if (!refundedAt) delete p.refundedAt;
  payments.push(p); if (status === 'paid') hotelAcc.balance += amount;
  return { reference: p.reference, amount, paidAt, cardLast4: p.cardLast4, status };
};
for (const r of rooms) {
  let t = -DAYS_BACK + ri(0, 6); const limit = r.status === 'maintenance' ? -2 : DAYS_AHEAD;
  while (t < limit) {
    const nights = +wpick({ 1: 14, 2: 28, 3: 24, 4: 12, 5: 9, 6: 4, 7: 9 }), e = t + nights, s0 = at(t, 14), e0 = at(e, 12), gi = popular();
    let status, pay;
    if (e0 <= NOW) { const x = rnd(); if (x < .89) { status = 'checked_out'; pay = 'paid'; } else if (x < .97) { status = 'cancelled'; pay = chance(.7) ? 'refunded' : 'unpaid'; } else { status = 'confirmed'; pay = 'unpaid'; } }   // 3% no-show
    else if (s0 <= NOW) { status = 'checked_in'; pay = chance(.95) ? 'paid' : 'unpaid'; }
    else if (chance(.07)) { status = 'cancelled'; pay = chance(.6) ? 'refunded' : 'unpaid'; }
    else { status = 'confirmed'; pay = chance(.8) ? 'paid' : 'unpaid'; }
    let created = at(t - ri(3, 45), ri(8, 20)); if (created > NOW) created = new Date(NOW - ri(1, 48) * 36e5);
    const _id = oid(), total = nights * r.price, g = guests[gi];
    const doc = { _id, room: r._id, guest: g._id, roomInfo: { number: r.number, type: r.type, pricePerNight: r.price }, guestInfo: { name: g.name, email: g.email }, checkIn: s0, checkOut: e0, totalPrice: total, status, paymentStatus: pay, createdAt: created, updatedAt: created, __v: 0 };
    if (pay !== 'unpaid') { const paidAt = new Date(created.getTime() + ri(1, 30) * MIN), refundedAt = pay === 'refunded' ? new Date(Math.min(NOW.getTime(), created.getTime() + ri(1, 10) * DAY)) : undefined;
      doc.payment = mkPayment(_id, 'room', 'Chambre ' + r.number, gi, total, paidAt, pay === 'refunded' ? 'refunded' : 'paid', r.number, refundedAt); }
    if (status === 'checked_out') g.stays.push({ booking: _id, room: r.number, checkIn: s0, checkOut: e0, total });
    bookings.push(doc); t = e + (hot(at(e).getUTCMonth()) ? ri(0, 2) : ri(0, 6));
  }
}

// ---------------- activites + reservations d'activites (capacite par creneau respectee)
const ACT = [['Piscine chauffee', 'bien-etre', '🏊', 60, 60, '08:00', '20:00', 25, 10, 'Piscine exterieure chauffee a 28 degres, transats et serviettes fournies.'], ['Hammam traditionnel', 'bien-etre', '♨️', 150, 45, '10:00', '21:00', 8, 7, 'Gommage au savon noir et vapeur chaude dans un hammam oriental.'],
  ['Sauna finlandais', 'bien-etre', '🔥', 120, 30, '10:00', '21:00', 6, 5, 'Sauna en bois de cedre, douche froide et espace de repos avec the offert.'], ['Massage relaxant', 'bien-etre', '💆', 450, 60, '10:00', '20:00', 4, 9, 'Massage aux huiles essentielles par nos praticiens.'],
  ['Massage aux pierres chaudes', 'bien-etre', '🪨', 600, 75, '10:00', '19:00', 3, 4, 'Massage profond aux pierres de basalte chauffees.'], ['Gommage et enveloppement', 'bien-etre', '🌿', 500, 60, '10:00', '19:00', 3, 3, 'Gommage corporel et enveloppement a l\'argile de l\'Atlas.'],
  ['Soin du visage', 'bien-etre', '🧴', 380, 60, '10:00', '19:00', 3, 4, 'Nettoyage en profondeur, masque hydratant et massage du visage.'], ['Salle de sport et coaching', 'sport', '🏋️', 100, 60, '07:00', '21:00', 12, 5, 'Salle equipee avec coach personnel sur demande.'],
  ['Yoga au lever du soleil', 'sport', '🧘', 90, 60, '07:00', '09:00', 10, 4, 'Seance de yoga douce en terrasse, tapis fournis.'], ['Tennis', 'sport', '🎾', 80, 60, '08:00', '19:00', 4, 3, 'Court de tennis eclaire, raquettes et balles fournies.'],
  ['Aquagym', 'sport', '🤽', 70, 45, '09:00', '18:00', 15, 3, 'Cours collectif d\'aquagym anime par un coach.'], ['Diner gastronomique', 'gastronomie', '🍽️', 350, 120, '19:00', '23:00', 30, 8, 'Menu degustation 5 services signe par notre chef.'],
  ['Cours de cuisine marocaine', 'gastronomie', '🥘', 300, 120, '10:00', '16:00', 8, 3, 'Atelier tajine et patisseries avec notre chef, degustation incluse.'], ['Degustation de the', 'gastronomie', '🍵', 90, 60, '15:00', '19:00', 12, 2, 'Rituel du the a la menthe et patisseries traditionnelles.'],
  ['Visite guidee de la medina', 'excursion', '🧭', 200, 180, '09:00', '15:00', 12, 6, 'Decouverte des souks, des monuments et de la gastronomie locale.'], ['Excursion a la plage privee', 'excursion', '🏖️', 150, 240, '09:00', '14:00', 16, 3, 'Navette, parasol et dejeuner de poissons sur la plage.'],
  ['Balade a cheval', 'excursion', '🐎', 350, 120, '08:00', '16:00', 6, 2, 'Promenade a cheval en foret avec guide equestre.']];
const activities = ACT.map(([name, category, icon, price, duration, open, close, capacity, , description]) => ({ _id: oid(), name, category, icon, price, unit: 'par personne', duration, open, close, capacity, description, status: 'active', __v: 0 }));
const slots = a => { const [oh, om] = a.open.split(':').map(Number), [ch, cm] = a.close.split(':').map(Number), st = Math.max(30, a.duration), o = []; for (let t = oh * 60 + om; t + a.duration <= ch * 60 + cm; t += st) o.push(String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0')); return o; };
const wsum = ACT.map(a => a[8]), wtot = wsum.reduce((a, b) => a + b, 0), used = new Map(), abookings = [];
for (let tries = 0; abookings.length < N_ABOOK && tries < N_ABOOK * 4; tries++) {
  let x = rnd() * wtot, ai = 0; while ((x -= wsum[ai]) >= 0) ai++; const a = activities[ai], day = ri(-DAYS_BACK, 60), time = pick(slots(a)), people = ri(1, 4), key = a.name + ds(day) + time;
  if ((used.get(key) || 0) + people > a.capacity) continue; used.set(key, (used.get(key) || 0) + people);
  const gi = popular(), g = guests[gi], past = day < 0, _id = oid(), total = a.price * people;
  const status = chance(past ? .07 : .1) ? 'cancelled' : 'confirmed', pay = status === 'cancelled' ? (chance(.6) ? 'refunded' : 'unpaid') : (past || chance(.85) ? 'paid' : 'unpaid');
  let created = at(day - ri(0, 20), ri(8, 20)); if (created > NOW) created = new Date(NOW - ri(1, 48) * 36e5);
  const doc = { _id, activity: a._id, guest: g._id, activityInfo: { name: a.name, category: a.category, price: a.price, duration: a.duration }, guestInfo: { name: g.name, email: g.email }, date: ds(day), time, people, totalPrice: total, status, paymentStatus: pay, createdAt: created, updatedAt: created, __v: 0 };
  if (pay !== 'unpaid') { const paidAt = new Date(created.getTime() + ri(1, 30) * MIN); doc.payment = mkPayment(_id, 'activity', a.name, gi, total, paidAt, pay === 'refunded' ? 'refunded' : 'paid', undefined, pay === 'refunded' ? new Date(paidAt.getTime() + ri(1, 5) * DAY) : undefined); }
  abookings.push(doc);
}

// ---------------- comptes de connexion
const hash = p => bcrypt.hashSync(p, 10), H = { admin: hash('admin123'), rec: hash('recep123'), cli: hash('client123') };
const users = [['Administrateur', 'admin@hotel.com', H.admin, 'admin'], ['Reception', 'reception@hotel.com', H.rec, 'reception'], ['Reception Soir', 'reception2@hotel.com', H.rec, 'reception'], ['Reception Nuit', 'reception3@hotel.com', H.rec, 'reception']]
  .map(([name, email, password, role]) => ({ _id: oid(), name, email, password, role, createdAt: NOW, updatedAt: NOW, __v: 0 }));
guests.slice(0, 80).forEach((g, i) => users.push({ _id: oid(), name: g.name, email: i === 1 ? 'john@hotel.com' : g.email, password: H.cli, role: 'client', guest: g._id, createdAt: NOW, updatedAt: NOW, __v: 0 }));

// ---------------- controles de coherence (avant toute ecriture)
(function check() {
  const by = {}; for (const b of bookings) if (b.status !== 'cancelled') (by[b.roomInfo.number] = by[b.roomInfo.number] || []).push(b);
  for (const [n, l] of Object.entries(by)) { l.sort((a, b) => a.checkIn - b.checkIn); for (let i = 1; i < l.length; i++) if (l[i].checkIn < l[i - 1].checkOut) throw new Error('Chevauchement chambre ' + n); }
  for (const [k, v] of used) { const a = activities.find(x => k.startsWith(x.name)); if (v > a.capacity) throw new Error('Capacite depassee ' + k); }
  const sum = payments.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0); if (sum !== hotelAcc.balance) throw new Error('Solde hotel incoherent');
  console.log('Controles OK : aucun chevauchement, capacites respectees, solde de l\'hotel = paiements encaisses');
})();

const cnt = (arr, k) => arr.reduce((o, x) => (o[x[k]] = (o[x[k]] || 0) + 1, o), {});
function summary() {
  console.log(`\n${rooms.length} chambres | ${guests.length} clients | ${users.length} comptes | ${accounts.length} comptes bancaires | ${activities.length} activites`);
  console.log(`${bookings.length} reservations de chambres`, cnt(bookings, 'status'), '| paiements :', cnt(bookings, 'paymentStatus'));
  console.log(`${abookings.length} reservations d'activites`, cnt(abookings, 'status'));
  console.log(`${payments.length} paiements (${payments.filter(p => p.status === 'refunded').length} rembourses) | encaisse par l'hotel : ${hotelAcc.balance.toLocaleString('fr-FR')} MAD`);
  console.log('\nComptes : admin@hotel.com/admin123 | reception@hotel.com/recep123 | client@hotel.com/client123 | john@hotel.com/client123');
  console.log('Cartes : 4111111111111111 Sara Alaoui 12/30 123 | 4242424242424242 John Smith 11/29 456 | 5555555555554444 (solde insuffisant) | 4000000000000002 (bloquee)');
}
if (DRY) { summary(); process.exit(0); }

(async () => {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/hotel_db');
  const MODELS = { Room, Guest, User, Booking, Payment, BankAccount, Activity, ActivityBooking };
  await Promise.all(Object.values(MODELS).map(M => M.deleteMany()));
  await Promise.all(Object.values(MODELS).map(M => M.init()));
  const put = async (M, docs) => { for (let i = 0; i < docs.length; i += 1000) await M.collection.insertMany(docs.slice(i, i + 1000)); process.stdout.write(`  ${M.modelName}: ${docs.length}\n`); };
  console.log('Insertion...');
  await put(Room, rooms); await put(Guest, guests); await put(User, users); await put(BankAccount, accounts); await put(Activity, activities);
  await put(Booking, bookings); await put(Payment, payments); await put(ActivityBooking, abookings);
  summary(); process.exit(0);
})().catch(e => { console.error('Erreur seed-large:', e.message); process.exit(1); });
