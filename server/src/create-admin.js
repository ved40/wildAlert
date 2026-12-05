// Creates (or resets the password of) a real admin account. Use this instead of
// the demo seed on a live deployment.
//
//   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" npm run create-admin
//   (you are prompted for the password; or set ADMIN_PASSWORD for scripted setups)
import readline from 'node:readline';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { User } from './models/User.js';
import { Validator } from './utils/validate.js';

function ask(question, { hidden = false } = {}) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    }
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a); });
  });
}

async function main() {
  const v = new Validator();
  const email = v.email(process.env.ADMIN_EMAIL || (await ask('Admin email: ')));
  const name = v.name(process.env.ADMIN_NAME || (await ask('Admin name: ')));
  const password = v.newPassword(process.env.ADMIN_PASSWORD || (await ask('Password (min 8, mixed case + digit): ', { hidden: true })));
  v.done();
  if (/@demo\.test$/i.test(email)) throw new Error('Use a real email: @demo.test accounts are deleted by purge-demo.');

  await mongoose.connect(config.mongoUri);
  await User.init();
  const passwordHash = await bcrypt.hash(password, 12);
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') throw new Error(`${email} already exists as a ${existing.role}; pick a different email.`);
    existing.passwordHash = passwordHash;
    await existing.save();
    console.log(`Password reset for admin ${email}`);
  } else {
    await User.create({ name, email, passwordHash, role: 'admin', verified: true });
    console.log(`Admin created: ${email}`);
  }
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e.details ? JSON.stringify(e.details) : e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
