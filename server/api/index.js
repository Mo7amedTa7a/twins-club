import dns from 'node:dns';

// Ensure IPv4 DNS resolution order on dual-stack serverless nodes
dns.setDefaultResultOrder('ipv4first');

let cachedApp = null;
let cachedConnectDB = null;

export default async function handler(req, res) {
  try {
    if (!cachedApp || !cachedConnectDB) {
      const [appMod, dbMod] = await Promise.all([
        import('../src/app.js'),
        import('../src/config/db.js'),
      ]);
      cachedApp = appMod.app;
      cachedConnectDB = dbMod.connectDB;
    }
  } catch (err) {
    console.error('Serverless bootstrap/config error:', err?.message || err);
    return res.status(500).json({
      status: 'error',
      stage: 'config',
      message: err?.message || 'Server configuration error on startup',
    });
  }

  try {
    await cachedConnectDB();
  } catch (err) {
    console.error('Serverless database connection error:', err?.message || err);
    return res.status(503).json({
      status: 'error',
      stage: 'database',
      message: `Database connection failed: ${err?.message || 'Check MONGO_URI and Atlas Network Access (0.0.0.0/0)'}`,
    });
  }

  return cachedApp(req, res);
}
