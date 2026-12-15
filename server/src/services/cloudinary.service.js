import crypto from 'node:crypto';
import https from 'node:https';
import { config } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

let customCloudinaryTransport = null;
let customDestroyTransport = null;

export function setCloudinaryTransport(transportFn) {
  customCloudinaryTransport = typeof transportFn === 'function' ? transportFn : null;
}

export function setCloudinaryDestroyTransport(transportFn) {
  customDestroyTransport = typeof transportFn === 'function' ? transportFn : null;
}

export function isCloudinaryDestroyConfigured() {
  return Boolean(customDestroyTransport || (!config.isTest && config.cloudinary.enabled));
}

function parseDataUrl(imageDataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    String(imageDataUrl || '')
  );
  if (!match) {
    throw new AppError('Invalid image payload for Cloudinary upload', 400);
  }
  const mimeType = match[1];
  const ext = mimeType.split('/')[1] || 'jpg';
  return {
    mimeType,
    ext,
    buffer: Buffer.from(match[2], 'base64'),
  };
}

function buildSignedCloudinaryMultipart({
  apiKey,
  timestamp,
  folder,
  publicId,
  signature,
  mimeType,
  ext,
  imageBuffer,
}) {
  const boundary = `----TwinsCloudinary${crypto.randomBytes(12).toString('hex')}`;
  const chunks = [];

  const appendField = (name, val) => {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${val}\r\n`,
        'utf8'
      )
    );
  };

  appendField('api_key', apiKey);
  appendField('folder', folder);
  appendField('public_id', publicId);
  appendField('signature', signature);
  appendField('timestamp', String(timestamp));

  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="receipt.${ext}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8'
    )
  );
  chunks.push(imageBuffer);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));

  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    bodyBuffer: Buffer.concat(chunks),
  };
}

function postCloudinaryMultipart({ cloudName, contentType, bodyBuffer, timeoutMs = 15000 }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.cloudinary.com',
        port: 443,
        path: `/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        method: 'POST',
        family: 4, // Force IPv4 so Windows networks do not hang on IPv6
        headers: {
          'Content-Type': contentType,
          'Content-Length': bodyBuffer.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const parts = [];
        res.on('data', (c) => parts.push(c));
        res.on('end', () => {
          const text = Buffer.concat(parts).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            // Non-JSON response
          }

          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300 || !json?.secure_url) {
            const detail = json?.error?.message || `HTTP ${res.statusCode || 'ERR'}`;
            reject(new AppError(`Cloudinary upload failed: ${detail}`, 502));
            return;
          }

          resolve({
            imageUrl: json.secure_url,
            publicId: json.public_id,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new AppError('Cloudinary upload timed out', 504));
    });
    req.on('error', (err) => {
      reject(new AppError(`Cloudinary network error: ${err?.message || 'Request failed'}`, 502));
    });

    req.write(bodyBuffer);
    req.end();
  });
}

/**
 * Uploads a validated receipt image to Cloudinary using signed REST API.
 * Returns `{ imageUrl, publicId }`, or `null` if Cloudinary credentials are not yet configured.
 */
export async function uploadReceiptToCloudinary({ imageDataUrl, bookingCode }) {
  const folder = config.cloudinary.receiptsFolder || 'twins-club/receipts';

  if (customCloudinaryTransport) {
    return customCloudinaryTransport({ imageDataUrl, bookingCode, folder });
  }

  if (config.isTest || !config.cloudinary.enabled) {
    return null;
  }

  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  const { mimeType, ext, buffer } = parseDataUrl(imageDataUrl);
  const timestamp = Math.floor(Date.now() / 1000);
  const safeCode = String(bookingCode || 'receipt').replace(/[^A-Za-z0-9_-]/g, '');
  const publicId = `${safeCode}_${timestamp}_${crypto.randomBytes(3).toString('hex')}`;

  // Cloudinary SHA-1 signature requires alphabetical parameter ordering
  const stringToSign = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(stringToSign).digest('hex');

  const { contentType, bodyBuffer } = buildSignedCloudinaryMultipart({
    apiKey,
    timestamp,
    folder,
    publicId,
    signature,
    mimeType,
    ext,
    imageBuffer: buffer,
  });

  return postCloudinaryMultipart({
    cloudName,
    contentType,
    bodyBuffer,
  });
}

function postCloudinaryDestroy({ cloudName, params, timeoutMs = 12000 }) {
  const bodyBuffer = Buffer.from(new URLSearchParams(params).toString(), 'utf8');

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.cloudinary.com',
        port: 443,
        path: `/v1_1/${encodeURIComponent(cloudName)}/image/destroy`,
        method: 'POST',
        family: 4,
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': bodyBuffer.length,
        },
      },
      (res) => {
        const parts = [];
        res.on('data', (chunk) => parts.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(parts).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            // Non-JSON response
          }

          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            const detail = json?.error?.message || `HTTP ${res.statusCode || 'ERR'}`;
            reject(new AppError(`Cloudinary delete failed: ${detail}`, 502));
            return;
          }

          const result = String(json?.result || '');
          resolve({
            deleted: result === 'ok' || result === 'not found',
            result,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new AppError('Cloudinary delete timed out', 504));
    });
    req.on('error', (err) => {
      reject(new AppError(`Cloudinary network error: ${err?.message || 'Request failed'}`, 502));
    });

    req.write(bodyBuffer);
    req.end();
  });
}

/**
 * Deletes an uploaded receipt image from Cloudinary using its public_id.
 */
export async function deleteReceiptFromCloudinary(publicId) {
  const normalizedId = String(publicId || '').trim();
  if (!normalizedId) {
    return { deleted: false, result: 'missing_public_id' };
  }

  if (customDestroyTransport) {
    return customDestroyTransport({ publicId: normalizedId });
  }

  if (config.isTest || !config.cloudinary.enabled) {
    return { deleted: false, skipped: true, result: 'disabled' };
  }

  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  const timestamp = Math.floor(Date.now() / 1000);
  const stringToSign = `invalidate=true&public_id=${normalizedId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(stringToSign).digest('hex');

  return postCloudinaryDestroy({
    cloudName,
    params: {
      public_id: normalizedId,
      api_key: apiKey,
      timestamp: String(timestamp),
      signature,
      invalidate: 'true',
    },
  });
}
