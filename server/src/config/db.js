import mongoose from 'mongoose';
import { config } from './env.js';

mongoose.set('strictQuery', true);

const STATE_MAP = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
});

let transactionsSupported = false;

export function getDbState() {
  return STATE_MAP[mongoose.connection.readyState] || 'disconnected';
}

export function supportsTransactions() {
  return transactionsSupported;
}

export async function connectDB() {
  const conn = await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });

  try {
    const hello = await conn.connection.db.admin().command({ hello: 1 });
    transactionsSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    transactionsSupported = false;
  }

  if (!config.isTest) {
    console.log(
      `MongoDB connected: ${conn.connection.host}/${conn.connection.name} (${
        transactionsSupported ? 'replica-set/transactions enabled' : 'standalone/atomic-index mode'
      })`
    );
  }
  return conn;
}

export async function disconnectDB() {
  transactionsSupported = false;
  await mongoose.disconnect();
}
