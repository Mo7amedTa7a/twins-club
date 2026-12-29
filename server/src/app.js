import dns from 'node:dns';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import mongoSanitize from 'express-mongo-sanitize';
import cookieParser from 'cookie-parser';
import { config } from './config/env.js';
import { connectDB } from './config/db.js';
import { AppError } from './utils/AppError.js';
import { globalLimiter } from './middlewares/rateLimiters.js';
import { notFound } from './middlewares/notFound.js';
import { errorHandler } from './middlewares/errorHandler.js';
import routes from './routes/index.js';

if (process.env.VERCEL) {
  dns.setDefaultResultOrder('ipv4first');
}

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'https://res.cloudinary.com'],
      },
    },
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.clientOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new AppError('Origin not allowed by CORS', 403));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-draft-token'],
    maxAge: 600,
  })
);

// Capture raw bytes for cryptographic webhook HMAC signature verification; allow larger payload ONLY on receipt upload
app.use((req, res, next) => {
  const isProofUpload =
    /^\/api\/(?:playstation\/)?bookings\/draft\/[^/]+\/submit-proof$/i.test(req.path);
  return express.json({
    limit: isProofUpload ? '3mb' : '10kb',
    verify: (innerReq, _res, buf) => {
      innerReq.rawBody = buf;
    },
  })(req, res, next);
});
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(cookieParser());
app.use(mongoSanitize());

app.get('/', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'Twins Club API',
    health: '/api/health',
  });
});

if (process.env.VERCEL) {
  app.use(async (req, res, next) => {
    if (!req.path.startsWith('/api')) return next();
    try {
      await connectDB();
      return next();
    } catch (err) {
      console.error('Serverless database connection error:', err?.message || err);
      return res.status(503).json({
        status: 'error',
        stage: 'database',
        message: `Database connection failed: ${
          err?.message || 'Check MONGO_URI and Atlas Network Access (0.0.0.0/0)'
        }`,
      });
    }
  });
}

app.use('/api', globalLimiter);
app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

export default app;
