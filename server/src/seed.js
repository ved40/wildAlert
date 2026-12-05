// Demo data: one admin plus verified responders around Tumakuru and Bengaluru.
// Usage: npm run seed            (adds missing demo users)
//        npm run seed -- --reset (wipes users + incidents first)
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { User } from './models/User.js';
import { Incident } from './models/Incident.js';
import { toPoint } from './utils/geo.js';

const PASSWORD = 'Rescue@123';
const ADMIN_PASSWORD = 'Admin@123';

const responders = [
  { name: 'Dr. Ananya Rao', email: 'ananya.vet@demo.test', role: 'vet', org: 'Tumakuru Wildlife Clinic', lic: 'KVC-10231', species: ['bird', 'mammal'], lat: 13.3392, lng: 77.1140 },
  { name: 'Suresh Gowda', email: 'suresh@demo.test', role: 'rescuer', org: 'Siddaganga Animal Rescue', lic: 'KFD-RS-5521', species: ['reptile', 'mammal'], lat: 13.3219, lng: 77.1173 },
  { name: 'Meera Nair', email: 'meera@demo.test', role: 'rescuer', org: 'Wings of Hope Bird Rescue', lic: 'KFD-RS-6102', species: ['bird'], lat: 13.3500, lng: 77.0900 },
  { name: 'Dr. Karthik Iyer', email: 'karthik.vet@demo.test', role: 'vet', org: 'Bengaluru Exotic Care', lic: 'KVC-20877', species: ['bird', 'reptile', 'amphibian'], lat: 12.9716, lng: 77.5946 },
  { name: 'Farhan Sheikh', email: 'farhan@demo.test', role: 'rescuer', org: 'Snake Rescue Bengaluru', lic: 'KFD-RS-7310', species: ['reptile'], lat: 12.9352, lng: 77.6245 },
  { name: 'Priya Menon', email: 'priya@demo.test', role: 'rescuer', org: 'Urban Wildlife Trust', lic: 'KFD-RS-7788', species: ['mammal', 'bird', 'other'], lat: 13.0358, lng: 77.5970 },
  { name: 'Dr. Lakshmi Hegde', email: 'lakshmi.vet@demo.test', role: 'vet', org: 'Tumakuru Govt Veterinary Hospital', lic: 'KVC-30112', species: ['mammal', 'bird', 'reptile', 'other'], lat: 13.3409, lng: 77.1010 },
];

async function main() {
  if (process.env.NODE_ENV === 'production' && !process.argv.includes('--i-know')) {
    console.error('Refusing to seed demo accounts (known passwords) in production. Use `npm run create-admin`.');
    process.exit(1);
  }
  await mongoose.connect(config.mongoUri);
  await Promise.all([User.init(), Incident.init()]);

  if (process.argv.includes('--reset')) {
    await Promise.all([User.deleteMany({}), Incident.deleteMany({})]);
    console.log('Cleared users and incidents');
  }

  if (!(await User.exists({ email: 'admin@demo.test' }))) {
    await User.create({
      name: 'Admin',
      email: 'admin@demo.test',
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10),
      role: 'admin',
      verified: true,
    });
  }

  const hash = await bcrypt.hash(PASSWORD, 10);
  let added = 0;
  for (const r of responders) {
    if (await User.exists({ email: r.email })) continue;
    await User.create({
      name: r.name,
      email: r.email,
      passwordHash: hash,
      role: r.role,
      organization: r.org,
      licenseNumber: r.lic,
      species: r.species,
      verified: true,
      available: true,
      serviceRadiusKm: 40,
      phone: '+91 90000 00000',
      location: toPoint(r.lat, r.lng),
      locationUpdatedAt: new Date(),
    });
    added += 1;
  }

  console.log(`Seed complete (${added} responders added).`);
  console.log(`  Admin:     admin@demo.test / ${ADMIN_PASSWORD}`);
  console.log(`  Responder: e.g. meera@demo.test / ${PASSWORD}`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
