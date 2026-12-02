/* Reset a user's password (e.g. a locked-out admin). Runs against the database in server/.env (MONGODB_URI).

   npm run user:reset-password -- admin@aspire.com NewPass@123
   npm run user:list                                   -> shows every login email, role and status

   If the email doesn't exist yet, it is created as an Admin. The account is also set to Active. */
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';

const [, , cmd, emailArg, passArg] = process.argv;

async function main() {
  await mongoose.connect(process.env.MONGODB_URI, { family: 4 });

  if (cmd === 'list') {
    const users = await User.find().select('name email role status').sort({ role: 1, name: 1 }).lean();
    if (!users.length) console.log('No users yet — the server creates the first admin on start.');
    users.forEach((u) => console.log(`  ${u.email.padEnd(34)} ${String(u.role).padEnd(10)} ${u.status || 'Active'}   ${u.name}`));
    return;
  }

  const email = String(emailArg || '').trim().toLowerCase();
  const password = String(passArg || '');
  if (!email || password.length < 6) throw new Error('Usage: npm run user:reset-password -- <email> <new password (6+ characters)>');

  let user = await User.findOne({ email });
  if (!user) {
    user = new User({ name: 'Administrator', email, role: 'Admin' });
    console.log(`No user with ${email} — creating it as an Admin.`);
  }
  user.password = password; // hashed on save
  user.status = 'Active';
  await user.save();
  console.log(`Done. Sign in with ${email} and the new password.`);
}

main()
  .catch((err) => { console.error('Stopped:', err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
