// Removes the demo accounts created by `npm run seed` and every incident they
// touched, so the Impact page and admin stats show only real pilot data.
//
//   npm run purge-demo            # preview what would be deleted
//   npm run purge-demo -- --yes   # actually delete
//
// Real accounts (any email not ending in @demo.test) are never touched.
import mongoose from 'mongoose';
import { config } from './config.js';
import { User } from './models/User.js';
import { Incident } from './models/Incident.js';

const DEMO = /@demo\.test$/i;

async function main() {
  await mongoose.connect(config.mongoUri);
  const confirm = process.argv.includes('--yes');

  const demoUsers = await User.find({ email: DEMO }).select('_id email');
  const ids = demoUsers.map((u) => u._id);

  // Incidents whose accepted responder, or any alerted responder, is a demo account,
  // plus anything with no real responder involved at all is left alone on purpose.
  const incidents = await Incident.find({
    $or: [{ assignedTo: { $in: ids } }, { 'dispatches.responder': { $in: ids } }],
  }).select('_id trackingCode');

  console.log(`Demo accounts: ${demoUsers.length}`);
  console.log(`Incidents involving demo accounts: ${incidents.length}`);

  if (!confirm) {
    console.log('\nDry run. Re-run with --yes to delete these.');
  } else {
    await Incident.deleteMany({ _id: { $in: incidents.map((i) => i._id) } });
    await User.deleteMany({ _id: { $in: ids } });
    console.log('\nDeleted. Real responders and survey responses were not touched.');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
