import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Express, Request, Response } from 'express';
import multer from 'multer';
import {
  calculateCertifiedCopyFee,
  type DeliveryMode,
  type PaymentMethod,
  type ProcessingTier,
} from './src/lib/pricing.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL = 'vatsalrishabh00@gmail.com';
const RAW_TOKEN_SOURCE =
  process.env.PAYMENT_HMAC_SECRET?.trim() ||
  process.env.RAZORPAY_KEY_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');
const PAYMENT_HMAC_SECRET = crypto
  .createHmac('sha256', RAW_TOKEN_SOURCE)
  .update('dcd-chamber-order-token-v1')
  .digest('hex');

function getRazorpayCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  if (!keyId || !keySecret) {
    return null;
  }
  return { keyId, keySecret };
}

function razorpayBasicAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;
}

function normalizePaymentMethod(rawMethod: unknown): PaymentMethod {
  if (rawMethod === 'upi') return 'upi';
  if (rawMethod === 'card') return 'card';
  if (rawMethod === 'netbanking') return 'netbanking';
  return 'netbanking';
}

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfigRaw = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'))
  : {};
const FIREBASE_API_KEY: string = firebaseConfigRaw.apiKey || '';
const FIREBASE_PROJECT_ID: string = firebaseConfigRaw.projectId || '';
const FIRESTORE_DATABASE_ID: string = firebaseConfigRaw.firestoreDatabaseId || '(default)';

const UPLOAD_ROOT = process.env.VERCEL
  ? path.join(os.tmpdir(), 'dcd-chamber-uploads')
  : path.resolve(__dirname, 'uploads');
const EVIDENCE_DIR = path.resolve(UPLOAD_ROOT, 'evidence');
const EVIDENCE_META_DIR = path.resolve(UPLOAD_ROOT, 'evidence_meta');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(EVIDENCE_META_DIR, { recursive: true });

interface VerifiedAuthUser {
  localId: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  idToken: string;
}

interface PendingPaymentOrder {
  orderId: string;
  ownerId: string;
  amountInr: number;
  pageCount: number;
  processingTier: ProcessingTier;
  deliveryMode: DeliveryMode;
  createdAtMs: number;
}

const pendingOrders = new Map<string, PendingPaymentOrder>();

async function verifyFirebaseIdToken(req: Request): Promise<VerifiedAuthUser | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096 || !FIREBASE_API_KEY) {
    return null;
  }

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const user = payload.users?.[0];
    if (!user?.localId || !user.email || user.emailVerified !== true) {
      return null;
    }
    return {
      localId: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      displayName: user.displayName,
      idToken,
    };
  } catch {
    return null;
  }
}

async function verifyStenographerAccess(user: VerifiedAuthUser): Promise<boolean> {
  if (!user.emailVerified || !FIREBASE_PROJECT_ID) return false;
  const staffId = user.email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  if (!staffId) return false;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID,
    )}/databases/${encodeURIComponent(
      FIRESTORE_DATABASE_ID,
    )}/documents/chamber_staff/${encodeURIComponent(staffId)}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${user.idToken}`,
      },
    });
    if (!res.ok) return false;
    const docData = (await res.json()) as {
      fields?: {
        active?: { booleanValue?: boolean };
        role?: { stringValue?: string };
      };
    };
    return (
      docData.fields?.active?.booleanValue === true &&
      docData.fields?.role?.stringValue === 'stenographer'
    );
  } catch {
    return false;
  }
}

const ALLOWED_MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

function matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return (
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04
    );
  }
  return false;
}

function resolveConfinedPath(baseDir: string, fileName: string): string | null {
  const safeName = path.basename(fileName);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
    files: 1,
  },
});

function signOrderToken(order: PendingPaymentOrder): string {
  const payloadB64 = Buffer.from(JSON.stringify(order), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', PAYMENT_HMAC_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyOrderToken(token: unknown): PendingPaymentOrder | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', PAYMENT_HMAC_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as PendingPaymentOrder;
    if (!parsed?.orderId || !parsed?.ownerId || typeof parsed.amountInr !== 'number') {
      return null;
    }
    if (Date.now() - (parsed.createdAtMs || 0) > 60 * 60 * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function createApp(): Promise<Express> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // SEO: robots.txt and XML sitemap for multi-page routes
  app.get('/robots.txt', (req: Request, res: Response) => {
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`,
    );
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const routes = [
      { path: '/', priority: '1.0', freq: 'weekly' },
      { path: '/certified-copies', priority: '0.95', freq: 'daily' },
      { path: '/track-status', priority: '0.90', freq: 'daily' },
      { path: '/practice', priority: '0.90', freq: 'weekly' },
      { path: '/workspace', priority: '0.88', freq: 'daily' },
      { path: '/evidence-vault', priority: '0.85', freq: 'weekly' },
      { path: '/chamber', priority: '0.85', freq: 'monthly' },
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes
      .map(
        (r) =>
          `  <url>\n    <loc>${baseUrl}${r.path}</loc>\n    <changefreq>${r.freq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`,
      )
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  // Healthcheck
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'dcd-high-court-chamber' });
  });

  // 1. Razorpay Payment Gateway — Create Authoritative Order
  app.post('/api/payments/create-order', async (req: Request, res: Response) => {
    const user = await verifyFirebaseIdToken(req);
    if (!user) {
      res.status(401).json({ error: 'Verified sign-in is required before initiating payment.' });
      return;
    }

    const creds = getRazorpayCredentials();
    if (!creds) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        error:
          'Razorpay payment gateway is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your server environment secrets.',
      });
      return;
    }

    const { pageCount, processingTier, deliveryMode, includePriorityScan, caseNumber } =
      req.body as {
        pageCount?: unknown;
        processingTier?: unknown;
        deliveryMode?: unknown;
        includePriorityScan?: unknown;
        caseNumber?: unknown;
      };

    const parsedPages = Number(pageCount);
    if (!Number.isInteger(parsedPages) || parsedPages < 1 || parsedPages > 500) {
      res.status(400).json({ error: 'Page count must be an integer between 1 and 500.' });
      return;
    }
    if (processingTier !== 'standard' && processingTier !== 'urgent') {
      res.status(400).json({ error: 'Invalid processing tier.' });
      return;
    }
    if (deliveryMode !== 'post' && deliveryMode !== 'pickup') {
      res.status(400).json({ error: 'Invalid delivery mode.' });
      return;
    }

    const breakdown = calculateCertifiedCopyFee(
      parsedPages,
      processingTier as ProcessingTier,
      deliveryMode as DeliveryMode,
      Boolean(includePriorityScan),
    );

    const amountPaise = Math.round(breakdown.totalAmount * 100);
    const receipt = `ahc_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`.slice(
      0,
      40,
    );
    const safeCaseRef =
      typeof caseNumber === 'string' ? caseNumber.trim().slice(0, 80) : 'Certified Copy';

    try {
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: razorpayBasicAuthHeader(creds.keyId, creds.keySecret),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            ownerId: user.localId,
            caseNumber: safeCaseRef,
            pageCount: String(breakdown.pageCount),
            processingTier: breakdown.processingTier,
            deliveryMode: breakdown.deliveryMode,
          },
        }),
      });

      const rzpData = (await rzpRes.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string; code?: string };
      };

      if (!rzpRes.ok || !rzpData.id) {
        res.status(502).json({
          error: rzpData.error?.description || 'Unable to create Razorpay order. Please try again.',
        });
        return;
      }

      const orderRecord: PendingPaymentOrder = {
        orderId: rzpData.id,
        ownerId: user.localId,
        amountInr: breakdown.totalAmount,
        pageCount: breakdown.pageCount,
        processingTier: breakdown.processingTier,
        deliveryMode: breakdown.deliveryMode,
        createdAtMs: Date.now(),
      };
      pendingOrders.set(rzpData.id, orderRecord);
      const orderToken = signOrderToken(orderRecord);

      res.json({
        provider: 'razorpay',
        keyId: creds.keyId,
        orderId: rzpData.id,
        amountPaise,
        currency: 'INR',
        orderToken,
        breakdown,
      });
    } catch {
      res.status(502).json({
        error: 'Unable to reach Razorpay order service. Please retry in a moment.',
      });
    }
  });

  // 2. Razorpay Payment Gateway — Verify Signature & Payment Capture
  app.post('/api/payments/verify', async (req: Request, res: Response) => {
    const user = await verifyFirebaseIdToken(req);
    if (!user) {
      res.status(401).json({ error: 'Verified sign-in is required to verify payment.' });
      return;
    }

    const creds = getRazorpayCredentials();
    if (!creds) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        error: 'Razorpay payment gateway is not configured on the server.',
      });
      return;
    }

    const {
      orderId,
      orderToken,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body as {
      orderId?: unknown;
      orderToken?: unknown;
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
    };

    const rzpOrderId =
      typeof razorpay_order_id === 'string'
        ? razorpay_order_id.trim()
        : typeof orderId === 'string'
          ? orderId.trim()
          : '';
    const rzpPaymentId =
      typeof razorpay_payment_id === 'string' ? razorpay_payment_id.trim() : '';
    const rzpSignature =
      typeof razorpay_signature === 'string' ? razorpay_signature.trim().toLowerCase() : '';

    if (!/^order_[A-Za-z0-9]{6,40}$/.test(rzpOrderId)) {
      res.status(400).json({ error: 'Invalid Razorpay order ID.' });
      return;
    }
    if (!/^pay_[A-Za-z0-9]{6,40}$/.test(rzpPaymentId)) {
      res.status(400).json({ error: 'Invalid Razorpay payment ID.' });
      return;
    }
    if (!/^[a-f0-9]{64}$/.test(rzpSignature)) {
      res.status(400).json({ error: 'Invalid Razorpay payment signature.' });
      return;
    }

    const order =
      pendingOrders.get(rzpOrderId) ??
      (() => {
        const verified = verifyOrderToken(orderToken);
        return verified && verified.orderId === rzpOrderId ? verified : null;
      })();

    if (!order) {
      res.status(404).json({ error: 'Payment order not found or expired.' });
      return;
    }
    if (order.ownerId !== user.localId) {
      res.status(403).json({ error: 'Order ownership mismatch.' });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha256', creds.keySecret)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest('hex')
      .toLowerCase();

    if (
      rzpSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(
        Buffer.from(rzpSignature, 'utf8'),
        Buffer.from(expectedSignature, 'utf8'),
      )
    ) {
      res.status(400).json({ error: 'Razorpay signature verification failed.' });
      return;
    }

    try {
      const paymentRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(rzpPaymentId)}`,
        {
          headers: {
            Authorization: razorpayBasicAuthHeader(creds.keyId, creds.keySecret),
          },
        },
      );
      const paymentData = (await paymentRes.json()) as {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
        error?: { description?: string };
      };

      const expectedPaise = Math.round(order.amountInr * 100);
      if (
        !paymentRes.ok ||
        paymentData.id !== rzpPaymentId ||
        paymentData.order_id !== rzpOrderId ||
        paymentData.amount !== expectedPaise ||
        paymentData.currency !== 'INR'
      ) {
        res.status(400).json({
          error:
            paymentData.error?.description ||
            'Razorpay payment details did not match the order total.',
        });
        return;
      }

      if (paymentData.status === 'authorized') {
        const captureRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(rzpPaymentId)}/capture`,
          {
            method: 'POST',
            headers: {
              Authorization: razorpayBasicAuthHeader(creds.keyId, creds.keySecret),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ amount: expectedPaise, currency: 'INR' }),
          },
        );
        if (!captureRes.ok) {
          res.status(402).json({ error: 'Authorized payment could not be captured by Razorpay.' });
          return;
        }
      } else if (paymentData.status !== 'captured') {
        res.status(402).json({
          error: `Payment is in "${paymentData.status || 'unknown'}" state and was not completed.`,
        });
        return;
      }

      pendingOrders.delete(rzpOrderId);

      res.json({
        verified: true,
        orderId: rzpOrderId,
        paymentId: rzpPaymentId,
        paymentMethod: normalizePaymentMethod(paymentData.method),
        amountInr: order.amountInr,
        paymentSignature: rzpSignature,
        verifiedAt: new Date().toISOString(),
      });
    } catch {
      res.status(502).json({
        error: 'Unable to confirm payment status with Razorpay. Please contact the chamber if debited.',
      });
    }
  });

  // 3. Secure Case Evidence Document Upload
  app.post(
    '/api/evidence/upload',
    upload.single('file'),
    async (req: Request, res: Response) => {
      const user = await verifyFirebaseIdToken(req);
      if (!user) {
        res.status(401).json({ error: 'Verified sign-in is required to upload case evidence.' });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a document file to upload.' });
        return;
      }

      const ext = ALLOWED_MIME_EXTENSIONS[file.mimetype];
      if (!ext) {
        res.status(400).json({
          error: 'Unsupported file type. Allowed formats: PDF, JPG, PNG, and DOCX.',
        });
        return;
      }

      if (!matchesMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          error: 'File contents do not match the declared document format.',
        });
        return;
      }

      const sha256Hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
      const storageKey = `evd_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;

      const targetFilePath = resolveConfinedPath(EVIDENCE_DIR, storageKey);
      const targetMetaPath = resolveConfinedPath(EVIDENCE_META_DIR, `${storageKey}.json`);
      if (!targetFilePath || !targetMetaPath) {
        res.status(400).json({ error: 'Invalid storage destination.' });
        return;
      }

      const sanitizedOriginalName = path
        .basename(file.originalname || `document${ext}`)
        .replace(/[^a-zA-Z0-9._\-\s]/g, '_')
        .slice(0, 180);

      fs.writeFileSync(targetFilePath, file.buffer);
      fs.writeFileSync(
        targetMetaPath,
        JSON.stringify({
          ownerUid: user.localId,
          ownerEmail: user.email,
          originalFileName: sanitizedOriginalName,
          mimeType: file.mimetype,
          fileSizeBytes: file.size,
          sha256Hash,
          uploadedAt: new Date().toISOString(),
        }),
      );

      res.json({
        storageKey,
        sha256Hash,
        originalFileName: sanitizedOriginalName,
        mimeType: file.mimetype,
        fileSizeBytes: file.size,
      });
    },
  );

  // 4. Authenticated Evidence File Download (Owner or Verified Chamber Admin only)
  app.get('/api/evidence/file/:storageKey', async (req: Request, res: Response) => {
    const user = await verifyFirebaseIdToken(req);
    if (!user) {
      res.status(401).json({ error: 'Verified sign-in is required to download evidence.' });
      return;
    }

    const rawKey = String(req.params.storageKey || '');
    if (!/^[a-zA-Z0-9_.\-]+$/.test(rawKey) || rawKey.length > 120) {
      res.status(400).json({ error: 'Invalid evidence key.' });
      return;
    }

    const filePath = resolveConfinedPath(EVIDENCE_DIR, rawKey);
    const metaPath = resolveConfinedPath(EVIDENCE_META_DIR, `${rawKey}.json`);
    if (!filePath || !metaPath || !fs.existsSync(filePath) || !fs.existsSync(metaPath)) {
      res.status(404).json({ error: 'Evidence file not found on chamber vault.' });
      return;
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
      ownerUid: string;
      originalFileName: string;
      mimeType: string;
    };

    const isOwner = meta.ownerUid === user.localId;
    const isAdmin = user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() && user.emailVerified;
    const isSteno = !isOwner && !isAdmin ? await verifyStenographerAccess(user) : false;
    if (!isOwner && !isAdmin && !isSteno) {
      res.status(403).json({ error: 'Access denied to this evidence file.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${meta.originalFileName.replace(/"/g, '')}"`,
    );
    fs.createReadStream(filePath).pipe(res);
  });

  // Multer & Express error handler
  app.use((err: unknown, _req: Request, res: Response, _next: unknown) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: `Upload limit exceeded: ${err.message}` });
      return;
    }
    res.status(500).json({ error: 'Internal chamber server error.' });
  });

  if (!process.env.VERCEL) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

if (!process.env.VERCEL) {
  createApp().then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Chamber portal running on http://0.0.0.0:${PORT}`);
    });
  });
}
