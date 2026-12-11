import { getDbState } from '../config/db.js';

export function getHealth(_req, res) {
  const db = getDbState();
  const isConnected = db === 'connected';

  res.status(isConnected ? 200 : 503).json({
    status: isConnected ? 'ok' : 'degraded',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    db,
  });
}
