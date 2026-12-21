const m = require('mongoose');
const { Schema } = m;
const ref = (to, extra = {}) => ({ type: Schema.Types.ObjectId, ref: to, ...extra });

const RoomS = new Schema({
  number: { type: String, required: true, unique: true },
  type: { type: String, enum: ['single', 'double', 'suite'], default: 'double' },
  price: { type: Number, required: true, min: 0 },
  capacity: { type: Number, default: 2, min: 1 },
  amenities: [String],                                   // EMBEDDING : tableau de valeurs
  status: { type: String, enum: ['available', 'maintenance'], default: 'available' }
});
RoomS.add({ description: String, image: String, pano: String,   // pano = prefixe des 6 faces de la visite 360 (ex: /img/360/double)
  details: { size: Number, bed: String, view: String, floor: Number, bathroom: [String], extras: [String] } });
RoomS.index({ type: 1, price: 1 });

// Fiche client : documents EMBARQUES (adresse, preferences, historique des sejours termines)
const GuestS = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  phone: String,
  nationality: String,
  address: { city: String, country: String },
  preferences: [String],
  stays: [new Schema({ booking: ref('Booking'), room: String, checkIn: Date, checkOut: Date, total: Number }, { _id: false })]
});

GuestS.index({ name: 1 });   // tri alphabetique + pagination des clients

const UserS = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['admin', 'reception', 'client'], default: 'client' },
  guest: ref('Guest')
}, { timestamps: true });

// Reservation = "reference etendue" : on garde les _id (room, guest) ET un SNAPSHOT des champs utiles
// => la reservation se lit seule (sans $lookup) et conserve le prix de l'epoque.
// Le paiement y est resume (embedding) ; le registre complet reste dans la collection "payments".
const BookingS = new Schema({
  room: ref('Room', { required: true }),
  guest: ref('Guest', { required: true }),
  roomInfo: new Schema({ number: String, type: { type: String }, pricePerNight: Number }, { _id: false }),
  guestInfo: { name: String, email: String },
  checkIn: { type: Date, required: true },
  checkOut: { type: Date, required: true },
  totalPrice: { type: Number, min: 0 },
  status: { type: String, enum: ['confirmed', 'checked_in', 'checked_out', 'cancelled'], default: 'confirmed' },
  paymentStatus: { type: String, enum: ['unpaid', 'paid', 'refunded'], default: 'unpaid' },
  payment: { reference: String, amount: Number, paidAt: Date, cardLast4: String, status: String }
}, { timestamps: true });
BookingS.index({ room: 1, checkIn: 1, checkOut: 1 });
BookingS.index({ guest: 1, createdAt: -1 });
BookingS.index({ status: 1, checkIn: 1 });
BookingS.index({ checkIn: -1 });                       // liste paginee triee par date de sejour

const PaymentS = new Schema({
  booking: { type: Schema.Types.ObjectId, required: true },   // reservation de chambre OU d'activite
  kind: { type: String, enum: ['room', 'activity'], default: 'room' },
  item: String,
  guest: ref('Guest'),
  guestName: String, roomNumber: String,               // snapshot pour l'affichage sans jointure
  account: ref('BankAccount'),
  amount: { type: Number, required: true, min: 0 },
  method: { type: String, default: 'card' },
  cardLast4: String,
  reference: { type: String, unique: true },
  status: { type: String, enum: ['paid', 'refunded'], default: 'paid' },
  paidAt: { type: Date, default: Date.now },
  refundedAt: Date
});
PaymentS.index({ booking: 1 });
PaymentS.index({ status: 1, paidAt: -1 });
PaymentS.index({ paidAt: -1 });
PaymentS.index({ guest: 1 });

const BankS = new Schema({
  type: { type: String, enum: ['customer', 'hotel'], default: 'customer' },
  holder: String,
  cardNumber: { type: String, unique: true, sparse: true },
  expiry: String,
  cvv: String,
  balance: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['active', 'blocked'], default: 'active' }
});

// Activites & services de l'hotel (piscine, spa, massages...), reservables et payables en ligne
const ActivityS = new Schema({
  name: { type: String, required: true },
  category: { type: String, enum: ['bien-etre', 'sport', 'gastronomie', 'excursion'], default: 'bien-etre' },
  icon: String, description: String,
  price: { type: Number, required: true, min: 0 },
  unit: { type: String, enum: ['par personne', 'par seance'], default: 'par personne' },
  duration: { type: Number, default: 60, min: 15 },
  open: { type: String, default: '09:00' }, close: { type: String, default: '20:00' },
  capacity: { type: Number, default: 10, min: 1 },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' }
});
const ActivityBookingS = new Schema({
  activity: ref('Activity', { required: true }), guest: ref('Guest', { required: true }),
  activityInfo: { name: String, category: String, price: Number, duration: Number },   // snapshot
  guestInfo: { name: String, email: String },
  date: { type: String, required: true }, time: { type: String, required: true },
  people: { type: Number, default: 1, min: 1 }, totalPrice: { type: Number, min: 0 },
  status: { type: String, enum: ['confirmed', 'cancelled'], default: 'confirmed' },
  paymentStatus: { type: String, enum: ['unpaid', 'paid', 'refunded'], default: 'unpaid' },
  payment: { reference: String, amount: Number, paidAt: Date, cardLast4: String, status: String }
}, { timestamps: true });
ActivityBookingS.index({ activity: 1, date: 1, time: 1 });   // calcul des places restantes par creneau
ActivityBookingS.index({ guest: 1, createdAt: -1 });
ActivityBookingS.index({ date: -1, time: -1 });

module.exports = {
  Room: m.model('Room', RoomS), Guest: m.model('Guest', GuestS), User: m.model('User', UserS),
  Booking: m.model('Booking', BookingS), Payment: m.model('Payment', PaymentS), BankAccount: m.model('BankAccount', BankS),
  Activity: m.model('Activity', ActivityS), ActivityBooking: m.model('ActivityBooking', ActivityBookingS)
};
