import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';

const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const LETTER_REGEX = /[A-Za-z]/;
const DIGIT_REGEX = /[0-9]/;
const ALLOWED_ROLES = ['admin', 'super_admin'];

async function createAdmin() {
  const name = (process.env.ADMIN_NAME || '').trim();
  const rawPhone = (process.env.ADMIN_PHONE || '').trim().replace(/[\s-]+/g, '');
  const password = process.env.ADMIN_PASSWORD || '';
  const role = (process.env.ADMIN_ROLE || 'admin').trim();

  const errors = [];
  if (name.length < 2 || name.length > 60) {
    errors.push('ADMIN_NAME must be between 2 and 60 characters');
  }
  if (!PHONE_REGEX.test(rawPhone)) {
    errors.push('ADMIN_PHONE must be 8 to 15 digits (optional leading +)');
  }
  if (
    password.length < 8 ||
    password.length > 72 ||
    !LETTER_REGEX.test(password) ||
    !DIGIT_REGEX.test(password)
  ) {
    errors.push('ADMIN_PASSWORD must be 8 to 72 characters with at least one letter and one digit');
  }
  if (!ALLOWED_ROLES.includes(role)) {
    errors.push(`ADMIN_ROLE must be one of: ${ALLOWED_ROLES.join(', ')}`);
  }

  if (errors.length > 0) {
    console.error('Invalid admin configuration:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  try {
    await connectDB();
    const passwordHash = await User.hashPassword(password);

    await User.findOneAndUpdate(
      { phone: rawPhone },
      {
        $set: {
          name,
          phone: rawPhone,
          passwordHash,
          role,
          isVerified: true,
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );

    console.log(`${role} ready: ${rawPhone}`);
  } catch (err) {
    console.error('Failed to create admin:', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}

createAdmin();
