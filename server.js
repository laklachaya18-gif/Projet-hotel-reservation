require('dotenv').config();
const express = require('express'), cors = require('cors'), mongoose = require('mongoose');
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const { Room, Guest, Booking, User, Payment, BankAccount, Activity, ActivityBooking } = require('./models');
const applyValidators = require('./validators');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const ACTIVE = ['confirmed', 'checked_in'], STAFF = ['admin', 'reception'];
const app = express();
app.use(cors(), express.json(), express.static('public'));

const wrap = fn => (req, res) => fn(req, res).catch(e =>
  res.status(e.status || (e.code === 11000 ? 409 : 400)).json({ error: e.code === 11000 ? 'Valeur deja existante (doublon)' : e.message }));
const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
const pub = (q, s, n) => n();
const auth = (...roles) => (q, s, n) => {
  try { q.user = jwt.verify((q.headers.authorization || '').replace('Bearer ', ''), SECRET); }
  catch (e) { return s.status(401).json({ error: 'Connexion requise' }); }
  if (roles.length && !roles.includes(q.user.role)) return s.status(403).json({ error: 'Acces refuse pour votre role' });
  n();
};
const sign = u => jwt.sign({ id: u._id, role: u.role, name: u.name, guest: u.guest }, SECRET, { expiresIn: '7d' });
// Vues sans jointure : les snapshots embarques (roomInfo, guestInfo) remplacent le populate
const view = b => { const o = b.toObject(); return { ...o, room: { _id: o.room, ...(o.roomInfo || {}) }, guest: { _id: o.guest, ...(o.guestInfo || {}) } }; };
const pview = p => { const o = p.toObject(); return { ...o, guest: { name: o.guestName }, booking: { room: { number: o.roomNumber } } }; };
// ---------- Pagination + recherche cote serveur (listes volumineuses : milliers de documents)
const rx = s => new RegExp(String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const pageOf = q => { const limit = Math.min(Math.max(parseInt(q.limit) || 25, 1), 100000), page = Math.max(parseInt(q.page) || 1, 1); return { limit, page, skip: (page - 1) * limit }; };
async function paged(Model, filter, q, sort, map, extra) {
  const { limit, page, skip } = pageOf(q);
  const [docs, total] = await Promise.all([Model.find(filter).sort(sort).skip(skip).limit(limit), Model.countDocuments(filter)]);
  return { items: extra ? await extra(docs) : docs.map(map || (x => x)), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}
const out = u => ({ id: u._id, name: u.name, email: u.email, role: u.role });

// ---------- Authentification
app.post('/api/auth/register', wrap(async (q, s) => {
  const { name, email, password, phone } = q.body;
  if (!name || !email || !password || password.length < 6) fail('Nom, email et mot de passe (6 caracteres min) requis');
  const mail = email.toLowerCase();
  if (await User.findOne({ email: mail })) fail('Email deja utilise', 409);
  const g = await Guest.findOne({ email: mail }) || await Guest.create({ name, email: mail, phone });
  const u = await User.create({ name, email: mail, password: await bcrypt.hash(password, 10), role: 'client', guest: g._id });
  s.status(201).json({ token: sign(u), user: out(u) });
}));
app.post('/api/auth/login', wrap(async (q, s) => {
  const u = await User.findOne({ email: String(q.body.email || '').toLowerCase() });
  if (!u || !await bcrypt.compare(String(q.body.password || ''), u.password)) fail('Email ou mot de passe incorrect', 401);
  s.json({ token: sign(u), user: out(u) });
}));

// ---------- Equipe (admin)
app.get('/api/users', auth('admin'), wrap(async (q, s) => s.json(await User.find({ role: { $ne: 'client' } }).select('-password'))));
app.post('/api/users', auth('admin'), wrap(async (q, s) => {
  const { name, email, password, role } = q.body;
  if (!['admin', 'reception'].includes(role) || !password || password.length < 6) fail('Role et mot de passe (6 caracteres min) requis');
  s.status(201).json(out(await User.create({ name, email, role, password: await bcrypt.hash(password, 10) })));
}));
app.delete('/api/users/:id', auth('admin'), wrap(async (q, s) => {
  if (q.params.id === q.user.id) fail('Impossible de supprimer votre propre compte');
  await User.findOneAndDelete({ _id: q.params.id, role: { $ne: 'client' } }); s.json({ ok: true });
}));

// ---------- CRUD generique
function crud(Model, read, write) {
  const r = express.Router();
  r.get('/', read, wrap(async (q, s) => s.json(await Model.find().sort('-_id'))));
  r.get('/:id', read, wrap(async (q, s) => s.json(await Model.findById(q.params.id) || fail('Introuvable', 404))));
  r.post('/', write, wrap(async (q, s) => s.status(201).json(await Model.create(q.body))));
  r.put('/:id', write, wrap(async (q, s) => s.json(await Model.findByIdAndUpdate(q.params.id, q.body, { new: true, runValidators: true }) || fail('Introuvable', 404))));
  r.delete('/:id', write, wrap(async (q, s) => { await Model.findByIdAndDelete(q.params.id); s.json({ ok: true }); }));
  return r;
}

// ---------- Chambres
app.get('/api/rooms/available', wrap(async (q, s) => {
  const { checkIn, checkOut } = q.query;
  if (!checkIn || !checkOut) fail('checkIn et checkOut requis');
  const busy = await Booking.distinct('room', { status: { $in: ACTIVE }, checkIn: { $lt: new Date(checkOut) }, checkOut: { $gt: new Date(checkIn) } });
  s.json(await Room.find({ _id: { $nin: busy }, status: 'available' }));
}));
app.put('/api/rooms/:id', auth('admin'), wrap(async (q, s) => {
  const r = await Room.findByIdAndUpdate(q.params.id, q.body, { new: true, runValidators: true }) || fail('Introuvable', 404);
  await Booking.updateMany({ room: r._id }, { 'roomInfo.number': r.number, 'roomInfo.type': r.type });   // propage le snapshot (le prix historique reste)
  await Payment.updateMany({ booking: { $in: await Booking.distinct('_id', { room: r._id }) } }, { roomNumber: r.number });
  s.json(r);
}));
app.put('/api/guests/:id', auth(...STAFF), wrap(async (q, s) => {
  const g = await Guest.findByIdAndUpdate(q.params.id, q.body, { new: true, runValidators: true }) || fail('Introuvable', 404);
  await Booking.updateMany({ guest: g._id }, { 'guestInfo.name': g.name, 'guestInfo.email': g.email });
  await Payment.updateMany({ guest: g._id }, { guestName: g.name });
  s.json(g);
}));
app.put('/api/rooms/:id/status', auth(...STAFF), wrap(async (q, s) =>
  s.json(await Room.findByIdAndUpdate(q.params.id, { status: q.body.status }, { new: true, runValidators: true }) || fail('Introuvable', 404))));
app.use('/api/rooms', crud(Room, pub, auth('admin')));
app.get('/api/guests', auth(...STAFF), wrap(async (q, s) => {
  const f = {}; if (q.query.q) { const r = rx(q.query.q); f.$or = [{ name: r }, { email: r }, { nationality: r }, { 'address.city': r }]; }
  s.json(await paged(Guest, f, q.query, q.query.sort === 'name' ? 'name' : '-_id', null, async docs => {
    const st = await Booking.aggregate([{ $match: { guest: { $in: docs.map(d => d._id) }, status: { $ne: 'cancelled' } } }, { $group: { _id: '$guest', n: { $sum: 1 }, spent: { $sum: '$totalPrice' } } }]);
    const m = Object.fromEntries(st.map(x => [String(x._id), x]));
    return docs.map(d => ({ ...d.toObject(), bookingCount: (m[String(d._id)] || {}).n || 0, spent: (m[String(d._id)] || {}).spent || 0 }));
  }));
}));
app.use('/api/guests', crud(Guest, auth(...STAFF), auth(...STAFF)));

// ---------- Banque virtuelle + paiement en ligne
const mask = a => '•••• ' + String(a.cardNumber || '0000').slice(-4);
app.get('/api/bank', auth('admin'), wrap(async (q, s) => {
  const hotel = await BankAccount.findOne({ type: 'hotel' }), agg = await BankAccount.aggregate([{ $match: { type: 'customer' } }, { $group: { _id: null, n: { $sum: 1 }, total: { $sum: '$balance' } } }]);
  s.json({ hotel: hotel ? hotel.balance : 0, accounts: (agg[0] || {}).n || 0, customers: (agg[0] || {}).total || 0 });
}));

async function charge(b, card, kind = 'room') {
  if (!card) fail('Informations de carte requises');
  if (b.paymentStatus === 'paid') fail('Reservation deja payee');
  const num = String(card.number || '').replace(/\s/g, '');
  const acc = await BankAccount.findOne({ cardNumber: num, type: 'customer' });
  if (!acc) fail('Carte inconnue de la banque');
  if (acc.status !== 'active') fail('Carte bloquee par la banque');
  if ((acc.holder || '').toLowerCase() !== String(card.holder || '').trim().toLowerCase()) fail('Nom du titulaire incorrect');
  const [mm, yy] = String(card.expiry || '').trim().split('/');
  if (acc.expiry !== `${mm}/${yy}`) fail('Date d\'expiration incorrecte');
  if (new Date(2000 + +yy, +mm, 1) <= new Date()) fail('Carte expiree');
  if (acc.cvv !== String(card.cvv)) fail('Code CVV incorrect');
  // Debit ATOMIQUE : la condition balance >= montant evite tout solde negatif (pas besoin de transaction)
  if (!await BankAccount.findOneAndUpdate({ _id: acc._id, balance: { $gte: b.totalPrice } }, { $inc: { balance: -b.totalPrice } })) fail('Solde insuffisant');
  await BankAccount.updateOne({ type: 'hotel' }, { $inc: { balance: b.totalPrice } });
  const p = await Payment.create({ booking: b._id, guest: b.guest, guestName: b.guestInfo.name, kind, item: kind === 'room' ? 'Chambre ' + b.roomInfo.number : b.activityInfo.name, roomNumber: b.roomInfo ? b.roomInfo.number : undefined, account: acc._id, amount: b.totalPrice, cardLast4: num.slice(-4),
    reference: 'PAY-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase() });
  b.paymentStatus = 'paid';
  b.payment = { reference: p.reference, amount: p.amount, paidAt: p.paidAt, cardLast4: p.cardLast4, status: 'paid' };   // resume embarque
  await b.save();
  return p;
}
async function refund(b) {
  const p = await Payment.findOne({ booking: b._id, status: 'paid' });
  if (!p) return null;
  await BankAccount.updateOne({ _id: p.account }, { $inc: { balance: p.amount } });
  await BankAccount.updateOne({ type: 'hotel' }, { $inc: { balance: -p.amount } });
  p.status = 'refunded'; p.refundedAt = new Date(); await p.save();
  b.paymentStatus = 'refunded'; if (b.payment) b.payment.status = 'refunded'; await b.save();
  return p;
}

app.get('/api/payments', auth(...STAFF), wrap(async (q, s) => {
  const f = {}; if (q.query.status) f.status = q.query.status;
  if (q.query.q) { const r = rx(q.query.q); f.$or = [{ reference: r }, { guestName: r }, { item: r }]; }
  s.json(await paged(Payment, f, q.query, '-paidAt', pview));
}));
app.get('/api/payments/mine', auth('client'), wrap(async (q, s) =>
  s.json((await Payment.find({ guest: q.user.guest }).sort('-paidAt')).map(pview))));
app.post('/api/payments/:id/refund', auth(...STAFF), wrap(async (q, s) => {
  const p = await Payment.findById(q.params.id) || fail('Paiement introuvable', 404);
  if (p.status !== 'paid') fail('Paiement deja rembourse');
  const b = await (p.kind === 'activity' ? ActivityBooking : Booking).findById(p.booking) || fail('Reservation introuvable', 404);
  if (b.status === 'confirmed') b.status = 'cancelled';
  s.json(await refund(b));
}));

// ---------- Reservations
const own = (q, b) => { if (q.user.role === 'client' && String(b.guest) !== String(q.user.guest)) fail('Acces refuse', 403); };
app.get('/api/bookings', auth(...STAFF), wrap(async (q, s) => {
  const f = {}; if (q.query.status) f.status = q.query.status;
  if (q.query.q) { const r = rx(q.query.q); f.$or = [{ 'guestInfo.name': r }, { 'roomInfo.number': r }]; }
  s.json(await paged(Booking, f, q.query, '-checkIn', view));
}));
// Tableau de bord de la reception : uniquement ce qui concerne aujourd'hui (pas toute la table)
app.get('/api/bookings/today', auth(...STAFF), wrap(async (q, s) => {
  const end = new Date(); end.setUTCHours(23, 59, 59, 999);
  const [a, d, h] = await Promise.all([
    Booking.find({ status: 'confirmed', checkIn: { $lte: end }, checkOut: { $gt: end } }).limit(200),
    Booking.find({ status: 'checked_in', checkOut: { $lte: end } }).limit(200),
    Booking.find({ status: 'checked_in' }).limit(300)]);
  s.json({ arrivals: a.map(view), departures: d.map(view), inHouse: h.map(view) });
}));
app.get('/api/bookings/mine', auth('client'), wrap(async (q, s) => s.json((await Booking.find({ guest: q.user.guest }).sort('-createdAt')).map(view))));

app.post('/api/bookings', auth(), wrap(async (q, s) => {
  const { room, checkIn, checkOut, card } = q.body;
  const isClient = q.user.role === 'client', guest = isClient ? q.user.guest : q.body.guest;
  if (isClient && !card) fail('Le paiement en ligne par carte est obligatoire');
  const ci = new Date(checkIn), co = new Date(checkOut);
  if (isNaN(ci) || isNaN(co) || co <= ci) fail('Dates invalides (depart apres arrivee)');
  const r = await Room.findById(room) || fail('Chambre introuvable', 404);
  if (r.status !== 'available') fail('Chambre indisponible (maintenance)');
  const g = guest && await Guest.findById(guest);
  if (!g) fail('Client introuvable', 404);
  if (await Booking.findOne({ room, status: { $in: ACTIVE }, checkIn: { $lt: co }, checkOut: { $gt: ci } })) fail('Chambre deja reservee sur cette periode', 409);
  const b = await Booking.create({ room, guest, checkIn: ci, checkOut: co, totalPrice: Math.ceil((co - ci) / 86400000) * r.price,
    roomInfo: { number: r.number, type: r.type, pricePerNight: r.price }, guestInfo: { name: g.name, email: g.email } });
  if (card) try { await charge(b, card); } catch (e) { await Booking.findByIdAndDelete(b._id); throw e; }  // paiement refuse => pas de reservation
  s.status(201).json(b);
}));

app.put('/api/bookings/:id', auth(...STAFF), wrap(async (q, s) => {
  const b = await Booking.findById(q.params.id) || fail('Introuvable', 404);
  const ci = new Date(q.body.checkIn || b.checkIn), co = new Date(q.body.checkOut || b.checkOut), room = q.body.room || b.room;
  if (isNaN(ci) || isNaN(co) || co <= ci) fail('Dates invalides (depart apres arrivee)');
  const r = await Room.findById(room) || fail('Chambre introuvable', 404);
  if (await Booking.findOne({ _id: { $ne: b._id }, room, status: { $in: ACTIVE }, checkIn: { $lt: co }, checkOut: { $gt: ci } })) fail('Chambre deja reservee sur cette periode', 409);
  const total = Math.ceil((co - ci) / 86400000) * r.price;
  if (b.paymentStatus === 'paid' && total !== b.totalPrice) fail('Reservation payee : le prix change. Remboursez puis recreez la reservation.');
  Object.assign(b, { room, checkIn: ci, checkOut: co, totalPrice: total, roomInfo: { number: r.number, type: r.type, pricePerNight: r.price } });
  s.json(await b.save());
}));
app.delete('/api/bookings/:id', auth('admin'), wrap(async (q, s) => {
  const b = await Booking.findById(q.params.id) || fail('Introuvable', 404);
  if (b.paymentStatus === 'paid') fail('Remboursez la reservation avant de la supprimer');
  await b.deleteOne(); s.json({ ok: true });
}));

app.patch('/api/bookings/:id/cancel', auth(), wrap(async (q, s) => {
  const b = await Booking.findById(q.params.id) || fail('Introuvable', 404);
  own(q, b);
  if (b.status !== 'confirmed') fail('Seule une reservation confirmee peut etre annulee');
  b.status = 'cancelled'; await refund(b);   // remboursement automatique si deja payee
  s.json(await b.save());
}));
app.patch('/api/bookings/:id/checkin', auth(...STAFF), wrap(async (q, s) => {
  const b = await Booking.findById(q.params.id) || fail('Introuvable', 404);
  if (b.status !== 'confirmed') fail('Check-in impossible pour ce statut');
  b.status = 'checked_in'; s.json(await b.save());
}));
app.patch('/api/bookings/:id/checkout', auth(...STAFF), wrap(async (q, s) => {
  const b = await Booking.findById(q.params.id) || fail('Introuvable', 404);
  if (b.status !== 'checked_in') fail('Check-out impossible pour ce statut');
  if (b.paymentStatus !== 'paid') fail('Paiement en ligne requis avant le check-out');
  b.status = 'checked_out'; await b.save();
  await Guest.updateOne({ _id: b.guest }, { $push: { stays: { booking: b._id, room: b.roomInfo.number, checkIn: b.checkIn, checkOut: b.checkOut, total: b.totalPrice } } });  // historique embarque
  s.json(view(b));
}));
app.put('/api/bookings/:id/pay', auth(), wrap(async (q, s) => {
  const b = await Booking.findById(q.params.id) || fail('Introuvable', 404);
  own(q, b);
  if (b.status === 'cancelled') fail('Reservation annulee');
  s.json(await charge(b, q.body.card));
}));

// ---------- Activites & Spa : catalogue public, reservation + paiement en ligne
app.use('/api/activities', crud(Activity, pub, auth('admin')));
app.get('/api/activity-bookings', auth(...STAFF), wrap(async (q, s) => {
  const f = {}; if (q.query.status) f.status = q.query.status;
  if (q.query.q) { const r = rx(q.query.q); f.$or = [{ 'activityInfo.name': r }, { 'guestInfo.name': r }]; }
  s.json(await paged(ActivityBooking, f, q.query, '-date -time'));
}));
app.get('/api/activity-bookings/mine', auth('client'), wrap(async (q, s) => s.json(await ActivityBooking.find({ guest: q.user.guest }).sort('-createdAt'))));
app.post('/api/activity-bookings', auth(), wrap(async (q, s) => {
  const { activity, date, time, card } = q.body, isClient = q.user.role === 'client', guest = isClient ? q.user.guest : q.body.guest;
  if (isClient && !card) fail('Le paiement en ligne par carte est obligatoire');
  const a = await Activity.findById(activity) || fail('Activite introuvable', 404);
  if (a.status !== 'active') fail('Activite indisponible');
  const n = Math.max(1, parseInt(q.body.people) || 1);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(time || '')) fail('Date ou heure invalide');
  if (date < new Date().toISOString().slice(0, 10)) fail('Date passee');
  const g = guest && await Guest.findById(guest);
  if (!g) fail('Client introuvable', 404);
  const taken = ((await ActivityBooking.aggregate([{ $match: { activity: a._id, date, time, status: { $ne: 'cancelled' } } }, { $group: { _id: null, n: { $sum: '$people' } } }]))[0] || {}).n || 0;
  if (taken + n > a.capacity) fail(`Creneau complet (${Math.max(0, a.capacity - taken)} place(s) restante(s))`, 409);
  const b = await ActivityBooking.create({ activity: a._id, guest: g._id, date, time, people: n, totalPrice: a.unit === 'par seance' ? a.price : a.price * n,
    activityInfo: { name: a.name, category: a.category, price: a.price, duration: a.duration }, guestInfo: { name: g.name, email: g.email } });
  if (card) try { await charge(b, card, 'activity'); } catch (e) { await ActivityBooking.findByIdAndDelete(b._id); throw e; }
  s.status(201).json(b);
}));
app.patch('/api/activity-bookings/:id/cancel', auth(), wrap(async (q, s) => {
  const b = await ActivityBooking.findById(q.params.id) || fail('Introuvable', 404);
  own(q, b);
  if (b.status !== 'confirmed') fail('Reservation deja annulee');
  b.status = 'cancelled'; await refund(b); s.json(await b.save());
}));
app.put('/api/activity-bookings/:id/pay', auth(), wrap(async (q, s) => {
  const b = await ActivityBooking.findById(q.params.id) || fail('Introuvable', 404);
  own(q, b);
  if (b.status === 'cancelled') fail('Reservation annulee');
  s.json(await charge(b, q.body.card, 'activity'));
}));

// ---------- Statistiques (admin) : pipelines d'aggregation
app.get('/api/stats', auth('admin'), wrap(async (q, s) => {
  const today = new Date(), live = { status: { $ne: 'cancelled' } };
  const [rooms, occupied, revenue, topRooms, byType, avg, statuses, nat, pay, facet, guestsN, upcoming] = await Promise.all([
    Room.countDocuments(),
    Booking.countDocuments({ status: { $in: ACTIVE }, checkIn: { $lte: today }, checkOut: { $gt: today } }),
    Payment.aggregate([{ $match: { status: 'paid' } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } }, total: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Booking.aggregate([{ $match: live }, { $group: { _id: '$room', bookings: { $sum: 1 }, revenue: { $sum: '$totalPrice' } } },
      { $sort: { bookings: -1 } }, { $limit: 5 },
      { $lookup: { from: 'rooms', localField: '_id', foreignField: '_id', as: 'room' } }, { $unwind: '$room' },
      { $project: { number: '$room.number', type: '$room.type', bookings: 1, revenue: 1 } }]),
    Booking.aggregate([{ $match: live }, { $group: { _id: '$roomInfo.type', revenue: { $sum: '$totalPrice' }, bookings: { $sum: 1 } } }, { $sort: { revenue: -1 } }]),  // sans $lookup grace au snapshot
    Booking.aggregate([{ $match: live }, { $group: { _id: null, avg: { $avg: { $divide: [{ $subtract: ['$checkOut', '$checkIn'] }, 86400000] } } } }]),
    Booking.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Guest.aggregate([{ $match: { nationality: { $nin: [null, ''] } } }, { $group: { _id: '$nationality', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 5 }]),
    Payment.aggregate([{ $group: { _id: '$status', total: { $sum: '$amount' } } }]),
    // $facet : plusieurs analyses en un seul passage ; $bucket : repartition par duree de sejour
    Booking.aggregate([{ $match: live }, { $addFields: { nights: { $ceil: { $divide: [{ $subtract: ['$checkOut', '$checkIn'] }, 86400000] } } } },
      { $facet: {
        lengths: [{ $bucket: { groupBy: '$nights', boundaries: [1, 2, 4, 8, 1000], default: 'autre', output: { n: { $sum: 1 } } } }],
        monthly: [{ $group: { _id: { $dateToString: { format: '%Y-%m', date: '$checkIn' } }, n: { $sum: 1 } } }, { $sort: { _id: 1 } }] } }])
    ,
    Guest.countDocuments(), Booking.find({ status: 'confirmed', checkIn: { $gte: new Date() } }).sort('checkIn').limit(5)
  ]);
  const totalB = statuses.reduce((a, x) => a + x.n, 0), canc = (statuses.find(x => x._id === 'cancelled') || {}).n || 0;
  const sum = k => (pay.find(x => x._id === k) || {}).total || 0;
  s.json({ rooms, occupied, occupancyRate: rooms ? Math.round(occupied / rooms * 100) : 0, revenue, topRooms, byType,
    nationalities: nat, avgStay: (avg[0] || {}).avg || 0, cancelRate: totalB ? Math.round(canc / totalB * 100) : 0, paid: sum('paid'), refunded: sum('refunded'),
    guests: guestsN, upcoming: upcoming.map(view), stayLengths: (facet[0] || {}).lengths || [], monthlyBookings: (facet[0] || {}).monthly || [] });
}));

const PORT = process.env.PORT || 3000;
mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/hotel_db')
  .then(async () => {
    await Promise.all(Object.values(mongoose.models).map(M => M.init()));   // construit les index
    await applyValidators();
    if (!await User.countDocuments())
      await User.create({ name: 'Administrateur', email: 'admin@hotel.com', password: await bcrypt.hash('admin123', 10), role: 'admin' });
    if (!await BankAccount.findOne({ type: 'hotel' })) await BankAccount.create({ type: 'hotel', holder: 'Le Grand Hotel', balance: 0 });
    app.listen(PORT, () => console.log(`Serveur: http://localhost:${PORT}`));
  })
  .catch(e => { console.error('Demarrage impossible:', e.message); process.exit(1); });
