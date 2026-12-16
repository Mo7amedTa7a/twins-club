import dns from 'node:dns';
import { app } from '../src/app.js';
import { connectDB } from '../src/config/db.js';

// Ensure IPv4 DNS resolution order on dual-stack serverless nodes
dns.setDefaultResultOrder('ipv4first');

export default async function handler(req, res) {
  await connectDB();
  return app(req, res);
}
