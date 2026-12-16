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
let pendingConnectPromise = null;

export function getDbState() {
  return STATE_MAP[mongoose.connection.readyState] || 'disconnected';
}

export function supportsTransactions() {
  return transactionsSupported;
}

export async function connectDB() {
  // Reuse warm pooled connection in serverless runtimes like Vercel
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (pendingConnectPromise) {
    return pendingConnectPromise;
  }

  pendingConnectPromise = (async () => {
    const conn = await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: process.env.VERCEL ? 5000 : 10000,
      maxPoolSize: 10,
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
  })().finally(() => {
    pendingConnectPromise = null;
  });

  return pendingConnectPromise;
}

export async function disconnectDB() {
  pendingConnectPromise = null;
  transactionsSupported = false;
  await mongoose.disconnect();
}
