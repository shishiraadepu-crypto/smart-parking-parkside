const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
require('dotenv').config();

const connectDB = require('./config/db');
const User = require('./models/User');
const Vehicle = require('./models/Vehicle');
const ParkingSlot = require('./models/ParkingSlot');
const Reservation = require('./models/Reservation');
const ParkingTransaction = require('./models/ParkingTransaction');

const SEED_USERS = [
  {
    name: 'Ramesh Kumar',
    email: 'ramesh.kumar@parkingops.com',
    password: 'AdmPark#2026!',
    role: 'admin',
  },
  {
    name: 'Suresh Reddy',
    email: 'suresh.reddy@parkingops.com',
    password: 'GateOps@9482',
    role: 'staff',
  },
  {
    name: 'Ananya Sharma',
    email: 'ananya.sharma@mail.com',
    password: 'Ananya#7341!',
    role: 'user',
  },
  {
    name: 'Karthik Nair',
    email: 'karthik.nair@mail.com',
    password: 'Karthik@8412',
    role: 'user',
  },
  {
    name: 'Priya Patel',
    email: 'priya.patel@mail.com',
    password: 'Priya#EV2026',
    role: 'user',
  },
  {
    name: 'Vikram Desai',
    email: 'vikram.desai@mail.com',
    password: 'Vikram@5539!',
    role: 'user',
  },
];

const SEED_SLOTS = [
  // Level 1 - North Zone (Cars)
  { slotCode: 'C-101', area: 'Level 1 - North Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-102', area: 'Level 1 - North Zone', floor: 1, vehicleCategory: 'car', status: 'reserved' },
  { slotCode: 'C-103', area: 'Level 1 - North Zone', floor: 1, vehicleCategory: 'car', status: 'occupied' },
  { slotCode: 'C-104', area: 'Level 1 - North Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-105', area: 'Level 1 - North Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-106', area: 'Level 1 - North Zone', floor: 1, vehicleCategory: 'car', status: 'maintenance' },

  // Level 1 - South Zone (Cars)
  { slotCode: 'C-107', area: 'Level 1 - South Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-108', area: 'Level 1 - South Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-109', area: 'Level 1 - South Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-110', area: 'Level 1 - South Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-111', area: 'Level 1 - South Zone', floor: 1, vehicleCategory: 'car', status: 'available' },
  { slotCode: 'C-112', area: 'Level 1 - South Zone', floor: 1, vehicleCategory: 'car', status: 'available' },

  // Level 2 - Two-Wheeler Bay (Bikes)
  { slotCode: 'B-201', area: 'Level 2 - Two-Wheeler Bay', floor: 2, vehicleCategory: 'bike', status: 'available' },
  { slotCode: 'B-202', area: 'Level 2 - Two-Wheeler Bay', floor: 2, vehicleCategory: 'bike', status: 'reserved' },
  { slotCode: 'B-203', area: 'Level 2 - Two-Wheeler Bay', floor: 2, vehicleCategory: 'bike', status: 'available' },
  { slotCode: 'B-204', area: 'Level 2 - Two-Wheeler Bay', floor: 2, vehicleCategory: 'bike', status: 'available' },
  { slotCode: 'B-205', area: 'Level 2 - Two-Wheeler Bay', floor: 2, vehicleCategory: 'bike', status: 'occupied' },
  { slotCode: 'B-206', area: 'Level 2 - Two-Wheeler Bay', floor: 2, vehicleCategory: 'bike', status: 'available' },

  // EV Charging Zone (EVs)
  { slotCode: 'EV-301', area: 'EV Charging Zone', floor: 3, vehicleCategory: 'ev', status: 'reserved' },
  { slotCode: 'EV-302', area: 'EV Charging Zone', floor: 3, vehicleCategory: 'ev', status: 'available' },
  { slotCode: 'EV-303', area: 'EV Charging Zone', floor: 3, vehicleCategory: 'ev', status: 'available' },
  { slotCode: 'EV-304', area: 'EV Charging Zone', floor: 3, vehicleCategory: 'ev', status: 'maintenance' },
  { slotCode: 'EV-305', area: 'EV Charging Zone', floor: 3, vehicleCategory: 'ev', status: 'available' },
  { slotCode: 'EV-306', area: 'EV Charging Zone', floor: 3, vehicleCategory: 'ev', status: 'available' },
];

const minutesAgo = (mins) => new Date(Date.now() - mins * 60 * 1000);
const minutesFromNow = (mins) => new Date(Date.now() + mins * 60 * 1000);
const calcDuration = (entryTime, exitTime) =>
  Math.max(1, Math.ceil((exitTime.getTime() - entryTime.getTime()) / 60000));

const seed = async () => {
  await connectDB();

  console.log('Clearing existing collections...');
  await Promise.all([
    ParkingTransaction.deleteMany({}),
    Reservation.deleteMany({}),
    Vehicle.deleteMany({}),
    ParkingSlot.deleteMany({}),
    User.deleteMany({}),
  ]);
  console.log('  Cleared Users, Vehicles, ParkingSlots, Reservations, and ParkingTransactions.');

  // 1. Seed users
  console.log('Seeding user accounts...');
  const userByEmail = new Map();
  for (const account of SEED_USERS) {
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(account.password, salt);
    const user = await User.create({
      name: account.name,
      email: account.email,
      passwordHash,
      role: account.role,
      accountStatus: 'approved',
      approvedAt: new Date(),
    });
    userByEmail.set(account.email, user);
  }

  const gateStaff = userByEmail.get('suresh.reddy@parkingops.com');
  const ananya = userByEmail.get('ananya.sharma@mail.com');
  const karthik = userByEmail.get('karthik.nair@mail.com');
  const priya = userByEmail.get('priya.patel@mail.com');
  const vikram = userByEmail.get('vikram.desai@mail.com');

  // 2. Seed parking slots
  console.log('Seeding parking slots...');
  const insertedSlots = await ParkingSlot.insertMany(SEED_SLOTS);
  const slotByCode = new Map(insertedSlots.map((s) => [s.slotCode, s]));

  // 3. Seed vehicles
  console.log('Seeding vehicles...');
  const vehicleDocs = [
    { vehicleNumber: 'TS09EX4521', vehicleType: 'car', ownerId: ananya._id },
    { vehicleNumber: 'TS07MR5501', vehicleType: 'car', ownerId: ananya._id },
    { vehicleNumber: 'TS07GK8832', vehicleType: 'car', ownerId: karthik._id },
    { vehicleNumber: 'TS08HN1209', vehicleType: 'bike', ownerId: karthik._id },
    { vehicleNumber: 'TS09EV0045', vehicleType: 'ev', ownerId: priya._id },
    { vehicleNumber: 'TS10EV0108', vehicleType: 'ev', ownerId: priya._id },
    { vehicleNumber: 'TS30AB3314', vehicleType: 'car', ownerId: vikram._id },
    { vehicleNumber: 'TS09BK2148', vehicleType: 'bike', ownerId: vikram._id },
  ];
  const insertedVehicles = await Vehicle.insertMany(vehicleDocs);
  const vehicleByNumber = new Map(insertedVehicles.map((v) => [v.vehicleNumber, v]));

  // 4. Seed reservations (3 confirmed, 2 completed, 1 cancelled)
  console.log('Seeding reservations...');
  const confirmedRes1 = await Reservation.create({
    userId: ananya._id,
    vehicleId: vehicleByNumber.get('TS09EX4521')._id,
    slotId: slotByCode.get('C-102')._id,
    startTime: minutesFromNow(30),
    endTime: minutesFromNow(210),
    status: 'confirmed',
  });

  const confirmedRes2 = await Reservation.create({
    userId: karthik._id,
    vehicleId: vehicleByNumber.get('TS08HN1209')._id,
    slotId: slotByCode.get('B-202')._id,
    startTime: minutesFromNow(60),
    endTime: minutesFromNow(300),
    status: 'confirmed',
  });

  const confirmedRes3 = await Reservation.create({
    userId: priya._id,
    vehicleId: vehicleByNumber.get('TS09EV0045')._id,
    slotId: slotByCode.get('EV-301')._id,
    startTime: minutesFromNow(15),
    endTime: minutesFromNow(195),
    status: 'confirmed',
  });

  await Reservation.create({
    userId: vikram._id,
    vehicleId: vehicleByNumber.get('TS30AB3314')._id,
    slotId: slotByCode.get('C-108')._id,
    startTime: minutesAgo(1620),
    endTime: minutesAgo(1500),
    status: 'cancelled',
  });

  const completedRes1 = await Reservation.create({
    userId: ananya._id,
    vehicleId: vehicleByNumber.get('TS07MR5501')._id,
    slotId: slotByCode.get('C-101')._id,
    startTime: minutesAgo(1740),
    endTime: minutesAgo(1560),
    status: 'completed',
  });

  const completedRes2 = await Reservation.create({
    userId: priya._id,
    vehicleId: vehicleByNumber.get('TS10EV0108')._id,
    slotId: slotByCode.get('EV-302')._id,
    startTime: minutesAgo(3060),
    endTime: minutesAgo(2880),
    status: 'completed',
  });

  // 5. Seed parking transactions (5 completed + 2 active)
  console.log('Seeding parking transactions...');
  const completedEntries = [
    {
      reservationId: completedRes1._id,
      vehicleNumber: 'TS07MR5501',
      slotCode: 'C-101',
      entryTime: minutesAgo(1735),
      exitTime: minutesAgo(1568),
    },
    {
      reservationId: completedRes2._id,
      vehicleNumber: 'TS10EV0108',
      slotCode: 'EV-302',
      entryTime: minutesAgo(3052),
      exitTime: minutesAgo(2905),
    },
    {
      reservationId: null,
      vehicleNumber: 'TS30AB3314',
      slotCode: 'C-107',
      entryTime: minutesAgo(4320),
      exitTime: minutesAgo(4185),
    },
    {
      reservationId: null,
      vehicleNumber: 'TS08HN1209',
      slotCode: 'B-201',
      entryTime: minutesAgo(2160),
      exitTime: minutesAgo(1950),
    },
    {
      reservationId: null,
      vehicleNumber: 'TS09EX4521',
      slotCode: 'C-109',
      entryTime: minutesAgo(620),
      exitTime: minutesAgo(495),
    },
  ];

  const txDocs = completedEntries.map((item) => ({
    reservationId: item.reservationId,
    vehicleId: vehicleByNumber.get(item.vehicleNumber)._id,
    slotId: slotByCode.get(item.slotCode)._id,
    entryTime: item.entryTime,
    exitTime: item.exitTime,
    durationMinutes: calcDuration(item.entryTime, item.exitTime),
    recordedBy: gateStaff._id,
  }));

  // Active parking sessions (slots C-103 and B-205 are marked 'occupied')
  txDocs.push(
    {
      reservationId: null,
      vehicleId: vehicleByNumber.get('TS07GK8832')._id,
      slotId: slotByCode.get('C-103')._id,
      entryTime: minutesAgo(85),
      exitTime: null,
      durationMinutes: 0,
      recordedBy: gateStaff._id,
    },
    {
      reservationId: null,
      vehicleId: vehicleByNumber.get('TS09BK2148')._id,
      slotId: slotByCode.get('B-205')._id,
      entryTime: minutesAgo(42),
      exitTime: null,
      durationMinutes: 0,
      recordedBy: gateStaff._id,
    }
  );

  await ParkingTransaction.insertMany(txDocs);

  console.log('\nDatabase seeded successfully!');
  console.log(`  Users:        ${SEED_USERS.length}`);
  console.log(`  Slots:        ${insertedSlots.length}`);
  console.log(`  Vehicles:     ${insertedVehicles.length}`);
  console.log(`  Reservations: 6 (3 confirmed, 2 completed, 1 cancelled)`);
  console.log(`  Transactions: ${txDocs.length} (5 completed, 2 active)`);
  console.log(`  Confirmed Reservation IDs: ${confirmedRes1._id}, ${confirmedRes2._id}, ${confirmedRes3._id}`);

  console.log('\nSeeded Login Credentials:');
  console.log('------------------------------------------------------------------');
  for (const account of SEED_USERS) {
    console.log(
      `  [${account.role.toUpperCase().padEnd(5)}] ${account.email.padEnd(28)} | Password: ${account.password}`
    );
  }
  console.log('------------------------------------------------------------------');
};

seed()
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
