// Validation de schema cote MongoDB ($jsonSchema) : s'ajoute a la validation de Mongoose
const mongoose = require('mongoose');
const num = { bsonType: ['int', 'long', 'double', 'decimal'], minimum: 0 };
const V = {
  rooms: { required: ['number', 'price', 'type', 'status'], properties: { number: { bsonType: 'string' }, type: { enum: ['single', 'double', 'suite'] }, price: num, status: { enum: ['available', 'maintenance'] } } },
  bookings: { required: ['room', 'guest', 'checkIn', 'checkOut', 'status'], properties: { checkIn: { bsonType: 'date' }, checkOut: { bsonType: 'date' }, totalPrice: num, status: { enum: ['confirmed', 'checked_in', 'checked_out', 'cancelled'] } } },
  payments: { required: ['booking', 'amount', 'status'], properties: { amount: num, status: { enum: ['paid', 'refunded'] } } },
  activities: { required: ['name', 'price', 'category'], properties: { price: num, category: { enum: ['bien-etre', 'sport', 'gastronomie', 'excursion'] } } },
  activitybookings: { required: ['activity', 'guest', 'date', 'time'], properties: { totalPrice: num, status: { enum: ['confirmed', 'cancelled'] } } },
  bankaccounts: { required: ['type', 'balance'], properties: { balance: num, status: { enum: ['active', 'blocked'] } } }
};
module.exports = async () => {
  const db = mongoose.connection.db;
  for (const [name, schema] of Object.entries(V)) {
    try {
      await mongoose.connection.createCollection(name).catch(() => {});
      await db.command({ collMod: name, validator: { $jsonSchema: { bsonType: 'object', ...schema } }, validationLevel: 'moderate', validationAction: 'error' });
    } catch (e) { console.log('Validateur ignore pour', name, '-', e.message); }
  }
};
