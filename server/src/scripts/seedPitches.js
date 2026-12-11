import { connectDB, disconnectDB } from '../config/db.js';
import { Pitch } from '../models/Pitch.js';

const DEFAULT_PITCHES = [
  {
    name: 'Pitch 1',
    slug: 'pitch-1',
    type: '5v5',
    surface: 'Artificial Turf',
    description: '5-a-side floodlit artificial turf pitch',
    openHour: 8,
    closeHour: 26, // 08:00 AM through 02:00 AM next day
    nightStartHour: 18, // 06:00 PM peak/night start
    dayPricePerHour: 250,
    nightPricePerHour: 350,
    depositType: 'PERCENTAGE',
    depositValue: 50,
    currency: 'EGP',
    maxBookingHours: 4,
    isActive: true,
    sortOrder: 1,
  },
  {
    name: 'Pitch 2',
    slug: 'pitch-2',
    type: '5v5',
    surface: 'Artificial Turf',
    description: '5-a-side floodlit artificial turf pitch',
    openHour: 8,
    closeHour: 26, // 08:00 AM through 02:00 AM next day
    nightStartHour: 18,
    dayPricePerHour: 350,
    nightPricePerHour: 450,
    depositType: 'PERCENTAGE',
    depositValue: 50,
    currency: 'EGP',
    maxBookingHours: 4,
    isActive: true,
    sortOrder: 2,
  },
];

async function seedPitches() {
  try {
    await connectDB();

    for (const pitchData of DEFAULT_PITCHES) {
      const result = await Pitch.findOneAndUpdate(
        { slug: pitchData.slug },
        { $setOnInsert: pitchData },
        { upsert: true, returnDocument: 'after', runValidators: true }
      );
      console.log(`Pitch ready: ${result.name} (${result.type}) - id: ${result.id}`);
    }
  } catch (err) {
    console.error('Failed to seed pitches:', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}

seedPitches();
