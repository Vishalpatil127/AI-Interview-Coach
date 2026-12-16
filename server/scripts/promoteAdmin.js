import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';
import AdminAuditLog from '../models/AdminAuditLog.js';

dotenv.config();

async function promoteAdmin(email) {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Usage: npm run admin:promote -- existing-user@example.com');
  }

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/fullstack');
  try {
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('_id role status');
    if (!user) throw new Error('No registered account exists for that email');
    if (user.status === 'disabled') throw new Error('Re-enable this account before granting administrator access');
    if (user.role === 'admin') {
      console.info('Account is already an administrator.');
      return;
    }

    user.role = 'admin';
    await user.save();
    await AdminAuditLog.create({
      actorType: 'system',
      action: 'user.role.granted',
      entityType: 'user',
      entityId: user._id,
      previousValue: 'user',
      newValue: 'admin',
    });
    console.info('Administrator role assigned. Sign in through the existing login page.');
  } finally {
    await mongoose.disconnect();
  }
}

promoteAdmin(process.argv[2]).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
