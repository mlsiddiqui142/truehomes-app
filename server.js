require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const express = require('express');
const mongoose = require('mongoose');

const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(200);

const chatEvents = new EventEmitter();
chatEvents.setMaxListeners(200);

const platformEvents = new EventEmitter();
platformEvents.setMaxListeners(300);

function broadcastPlatformEvent(type, payload = {}) {
  platformEvents.emit('live', { type, ...payload, ts: Date.now() });
}

function formatPublicOrder(order) {
  const obj = typeof order.toObject === 'function' ? order.toObject() : { ...order };
  delete obj.customerName;
  delete obj.deliveryAddress;
  if (obj.customerPhone) {
    obj.customerPhone = String(obj.customerPhone).replace(/.(?=.{4})/g, '*');
  }
  return obj;
}

function broadcastOrderUpdate(order, eventType = 'order_updated') {
  if (!order || !order.orderCode) return;
  const value = typeof order.toObject === 'function' ? order.toObject() : { ...order };
  orderEvents.emit(order.orderCode, value);
  orderEvents.emit('admin-orders', value);
  broadcastPlatformEvent(eventType, { order: value });
  sendPushNotification(value).catch(() => { });
}

async function sendPushNotification(order) {
  try {
    if (!order || !order.userId) return;
    const user = await User.findById(order.userId).select('pushSubscription');
    if (!user || !user.pushSubscription) return;
    log('info', 'push_notification_dispatch', {
      orderCode: order.orderCode,
      status: order.status,
      userId: String(order.userId)
    });
  } catch (_) { }
}

const ORDER_TRANSITIONS = {
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: []
};

function canTransitionOrderStatus(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) return true;
  return (ORDER_TRANSITIONS[currentStatus] || []).includes(nextStatus);
}

function canAccessOwnedOrder(req, order) {
  if (!req.user) return false;
  if (req.user.role === 'admin') return true;
  return Boolean(order.userId && req.user.id === String(order.userId));
}

async function canTrackOrder(req, order) {
  if (!req.user) return false;
  if (req.user.role === 'admin') return true;
  if (order.userId && String(req.user.id) === String(order.userId)) return true;
  if (req.user.role === 'delivery_partner' && String(order.assignedPartnerId || '') === String(req.user.id)) return true;
  if (req.user.role === 'kitchen_owner') {
    // If user owns the restaurant of this order
    const rest = await Restaurant.findOne({ _id: order.restaurantId, ownerId: req.user.id }).select('_id');
    if (rest) return true;
  }
  return false;
}
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const Restaurant = require('./models/Restaurant');
const Order = require('./models/Order');
const User = require('./models/User');
const Review = require('./models/Review');
const RefreshSession = require('./models/RefreshSession');
const Coupon = require('./models/Coupon');
const Chat = require('./models/Chat');
const WalletTransaction = require('./models/WalletTransaction');
const AuditLog = require('./models/AuditLog');
const Notification = require('./models/Notification');
const OtpRecord = require('./models/OtpRecord');
const SupportTicket = require('./models/SupportTicket');
const createPlatformRouter = require('./routes/platformRoutes');

async function recordAudit(req, action, targetType = '', targetId = '', details = '') {
  try {
    await AuditLog.create({
      actorId: req.user?.id || null,
      actorEmail: req.user?.email || '',
      actorRole: req.user?.isRootAdmin ? 'root_admin' : (req.user?.role || 'system'),
      action,
      targetType,
      targetId: String(targetId || ''),
      details: String(details || '').slice(0, 500),
      ip: req.ip || ''
    });
  } catch (_) { }
}

async function pushPersistentNotification(userId, role, title, message, type = 'info', orderCode = '') {
  if (!userId) return;
  try {
    const created = await Notification.create({ userId, role, title, message, type, orderCode, read: false });
    broadcastPlatformEvent('notification', {
      userId: String(userId),
      role,
      notification: created
    });
  } catch (_) { }
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  log('fatal', 'JWT_SECRET must be set and be at least 32 characters long');
  process.exit(1);
}
if (!process.env.MONGO_URI) {
  log('fatal', 'MONGO_URI is required');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' &&
  Boolean(process.env.RAZORPAY_KEY_ID) !== Boolean(process.env.RAZORPAY_KEY_SECRET)) {
  log('fatal', 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must both be configured');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);

const apiMetrics = {
  requests: 0,
  errors: 0,
  paymentFailures: 0,
  statusConflicts: 0
};

function log(level, message, details = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...details
  };
  process.stdout.write(JSON.stringify(entry) + '\n');
}

app.use((req, res, next) => {
  const requestId = req.headers['x-request-id'] || crypto.randomUUID();
  req.requestId = String(requestId);
  res.setHeader('X-Request-ID', req.requestId);

  apiMetrics.requests++;
  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    if (res.statusCode >= 400) apiMetrics.errors++;
    if (res.statusCode === 409 && req.path.includes('/status')) apiMetrics.statusConflicts++;
    if (req.path.includes('/payments/') && res.statusCode >= 400) apiMetrics.paymentFailures++;

    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    log(res.statusCode >= 500 ? 'error' : 'info', 'http_request', {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100
    });
  });
  next();
});

app.post(
  '/api/payments/razorpay/webhook',
  express.raw({ type: 'application/json', limit: '10kb' }),
  async (req, res) => {
    try {
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      if (!keySecret) return res.status(503).json({ error: 'Payment webhook is not configured' });

      const signature = String(req.headers['x-razorpay-signature'] || '');
      const expected = crypto.createHmac('sha256', keySecret).update(req.body).digest('hex');
      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(expected, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(400).json({ error: 'Invalid webhook signature' });
      }

      const event = JSON.parse(req.body.toString('utf8'));
      if (event.event === 'payment.captured') {
        const payment = event.payload?.payment?.entity;
        if (!payment?.order_id || !payment?.id) return res.status(400).json({ error: 'Invalid webhook payload' });

        const order = await Order.findOne({ razorpayOrderId: payment.order_id });
        if (!order) return res.status(404).json({ error: 'Order not found' });

        if (payment.amount !== Math.round(order.grandTotal * 100) ||
          payment.currency !== 'INR') {
          return res.status(400).json({ error: 'Payment amount or currency mismatch' });
        }

        const alreadyUsed = await Order.findOne({
          _id: { $ne: order._id },
          razorpayPaymentId: payment.id
        });
        if (alreadyUsed) return res.status(409).json({ error: 'Payment ID already used by another order' });

        order.razorpayPaymentId = payment.id;
        order.paymentStatus = 'PAID';
        order.paymentVerifiedAt = new Date();
        await order.save();
        broadcastOrderUpdate(order);
      }

      return res.json({ received: true });
    } catch (err) {
      return res.status(500).json({ error: 'Webhook processing failed' });
    }
  }
);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.tailwindcss.com", "https://checkout.razorpay.com"], scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
        imgSrc: ["'self'", "data:", "https://images.unsplash.com", "https://plus.unsplash.com", "https://*.razorpay.com"],
        frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com", "https://www.openstreetmap.org"],
        connectSrc: ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"]
      }
    }
  })
);

app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => { if (req.body) mongoSanitize.sanitize(req.body); if (req.params) mongoSanitize.sanitize(req.params); if (req.query) mongoSanitize.sanitize(req.query); next(); });

app.get('/health', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ status: 'error', dependencies: { database: 'disconnected' } });
  }
  const paymentsConfigured = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  return res.status(200).json({
    status: 'ok',
    dependencies: {
      database: 'connected',
      payments: paymentsConfigured ? 'configured' : 'simulator'
    }
  });
});

app.get('/api/metrics', requireAuth, requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json(apiMetrics);
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.API_RATE_LIMIT_MAX) || (process.env.NODE_ENV === 'test' ? 10000 : 1200),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health' || req.path.endsWith('/stream') || req.method === 'OPTIONS',
  message: { error: 'Too many requests from this IP. Please try again later.' }
});
app.use('/api/', apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait 15 minutes and try again.' }
});

const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Order limit reached. Please wait a few minutes before placing another order.' }
});

const REACT_INDEX = path.join(__dirname, 'public', 'react', 'index.react.html');

app.get('/', (req, res) => {
  res.sendFile(REACT_INDEX);
});

app.use('/react/assets', express.static(path.join(__dirname, 'public', 'react', 'assets'), {
  maxAge: '30d',
  immutable: true
}));
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html') || filePath.endsWith('service-worker.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

const DUMMY_HASH = '$2a$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234';

function signUserToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      name: user.name,
      isRootAdmin: Boolean(user.isRootAdmin)
    },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '15m' }
  );
}

// Stored SHA-256 hash of the Root Admin secret keyword (never stored in plaintext in source)
const EXPECTED_ROOT_SECRET_HASH = (
  process.env.ROOT_ADMIN_SECRET_HASH ||
  (process.env.ROOT_ADMIN_SECRET
    ? crypto.createHash('sha256').update(process.env.ROOT_ADMIN_SECRET).digest('hex')
    : 'c68a25397c63a0487ee4508619853e36d19baadebc50dc77e77a8e9e2c5bace2')
).trim().toLowerCase();

function verifyRootAdminHashPassword(input) {
  if (typeof input !== 'string' || !input.trim()) return false;
  const trimmed = input.trim();
  const expectedBuf = Buffer.from(EXPECTED_ROOT_SECRET_HASH, 'utf8');
  const candidateFromPlain = Buffer.from(
    crypto.createHash('sha256').update(trimmed).digest('hex'),
    'utf8'
  );
  if (candidateFromPlain.length === expectedBuf.length && crypto.timingSafeEqual(candidateFromPlain, expectedBuf)) {
    return true;
  }
  const candidateDirectHash = Buffer.from(trimmed.toLowerCase(), 'utf8');
  if (candidateDirectHash.length === expectedBuf.length && crypto.timingSafeEqual(candidateDirectHash, expectedBuf)) {
    return true;
  }
  return false;
}

const REFRESH_COOKIE = 'truehomes_refresh';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of String(header).split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

function setRefreshCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/api/auth; Max-Age=${Math.floor(REFRESH_TTL_MS / 1000)}; SameSite=Strict${secure}`
  );
}

function clearRefreshCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE}=; HttpOnly; Path=/api/auth; Max-Age=0; SameSite=Strict${secure}`
  );
}

async function createRefreshSession(res, user) {
  const token = crypto.randomBytes(48).toString('base64url');
  await RefreshSession.create({
    userId: user._id,
    tokenHash: hashRefreshToken(token),
    familyId: crypto.randomUUID(),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS)
  });
  setRefreshCookie(res, token);
  return token;
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = {
      id: payload.sub,
      role: payload.role,
      name: payload.name,
      isRootAdmin: Boolean(payload.isRootAdmin)
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const payload = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
      req.user = {
        id: payload.sub,
        role: payload.role,
        name: payload.name,
        isRootAdmin: Boolean(payload.isRootAdmin)
      };
    } catch (_) { }
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required' });
  }
  return next();
}

async function requireRootAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Root Admin privileges required' });
  }
  if (req.user.isRootAdmin) return next();
  try {
    const dbUser = await User.findById(req.user.id).select('role isRootAdmin').lean();
    if (dbUser && dbUser.role === 'admin' && dbUser.isRootAdmin) {
      req.user.isRootAdmin = true;
      return next();
    }
    return res.status(403).json({ error: 'Root Admin privileges required' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to verify Root Admin access' });
  }
}

async function hasActiveTransaction(userId, role) {
  try {
    const activeOrderStatuses = ['PLACED', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'placed', 'confirmed', 'preparing', 'out_for_delivery'];
    const activePartnerStatuses = ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'confirmed', 'preparing', 'out_for_delivery'];
    if (role === 'customer') {
      const active = await Order.findOne({ userId, status: { $in: activeOrderStatuses } }).select('_id').lean();
      return Boolean(active);
    }
    if (role === 'delivery_partner') {
      const active = await Order.findOne({ assignedPartnerId: userId, status: { $in: activePartnerStatuses } }).select('_id').lean();
      return Boolean(active);
    }
    if (role === 'kitchen_owner') {
      const kitchens = await Restaurant.find({ ownerId: userId }).select('_id').lean();
      const kitchenIds = kitchens.map((k) => k._id);
      if (kitchenIds.length > 0) {
        const active = await Order.findOne({ restaurantId: { $in: kitchenIds }, status: { $in: activeOrderStatuses } }).select('_id').lean();
        return Boolean(active);
      }
    }
    return false;
  } catch (_) {
    return false;
  }
}

function requireDeliveryPartner(req, res, next) {
  if (!req.user || (req.user.role !== 'delivery_partner' && req.user.role !== 'admin')) {
    return res.status(403).json({ error: 'Delivery partner privileges required' });
  }
  if (req.user.role === 'admin') return next();

  User.findById(req.user.id).select('isApproved').then((partner) => {
    if (!partner || !partner.isApproved) {
      return res.status(403).json({ error: 'Delivery partner account is awaiting admin approval' });
    }
    return next();
  }).catch((err) => {
    log('error', 'delivery_partner_approval_check_failed', {
      requestId: req.requestId,
      error: err.message
    });
    return res.status(500).json({ error: 'Could not verify delivery partner access' });
  });
}

function requireKitchenOwner(req, res, next) {
  if (!req.user || (req.user.role !== 'kitchen_owner' && req.user.role !== 'admin')) {
    return res.status(403).json({ error: 'Kitchen owner privileges required' });
  }
  if (req.user.role === 'admin') return next();

  User.findById(req.user.id).select('isApproved').then((owner) => {
    if (!owner || !owner.isApproved) {
      return res.status(403).json({ error: 'Kitchen owner account is awaiting admin approval' });
    }
    return next();
  }).catch((err) => {
    log('error', 'kitchen_owner_approval_check_failed', {
      requestId: req.requestId,
      error: err.message
    });
    return res.status(500).json({ error: 'Could not verify kitchen owner access' });
  });
}

function escapeRegex(text) {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

const CUISINE_IMAGE_MAP = [
  { keywords: ['biryani', 'mughlai', 'kebab', 'awadhi', 'hyderabadi'], url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=800&q=80' },
  { keywords: ['pizza', 'italian', 'pasta', 'woodfired'], url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?w=800&q=80' },
  { keywords: ['burger', 'fast food', 'fries', 'smash', 'sandwich', 'wrap'], url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&q=80' },
  { keywords: ['south indian', 'dosa', 'idli', 'vada', 'uttapam', 'dakshin'], url: 'https://images.unsplash.com/photo-1630383249896-424e482df921?w=800&q=80' },
  { keywords: ['chinese', 'asian', 'noodles', 'hakka', 'momos', 'wok', 'dragon', 'manchurian'], url: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?w=800&q=80' },
  { keywords: ['thali', 'north indian', 'homestyle', 'paneer', 'dal', 'rasoi', 'curry', 'indian'], url: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=800&q=80' },
  { keywords: ['dessert', 'bakery', 'cake', 'pastry', 'waffle', 'ice cream', 'sweet', 'gulab'], url: 'https://images.unsplash.com/photo-1551024601-bec78aea704b?w=800&q=80' },
  { keywords: ['cafe', 'coffee', 'tea', 'chai', 'latte', 'shake', 'beverage'], url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=800&q=80' },
  { keywords: ['healthy', 'salad', 'bowl', 'keto', 'protein'], url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=800&q=80' }
];

function getCuisineImageUrl(cuisines, name = '') {
  const haystack = `${Array.isArray(cuisines) ? cuisines.join(' ') : String(cuisines || '')} ${String(name || '')}`.toLowerCase();
  for (const entry of CUISINE_IMAGE_MAP) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      return entry.url;
    }
  }
  return 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=800&q=80';
}

function sanitizeImageUrl(url, cuisines = '', name = '') {
  const fallback = getCuisineImageUrl(cuisines, name);
  if (typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  return /^https:\/\/[^\s]+$/i.test(trimmed) ? trimmed.slice(0, 500) : fallback;
}

function validateText(value, fieldName, minLength, maxLength) {
  if (typeof value !== 'string') return `${fieldName} is required`;
  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    return `${fieldName} must be between ${minLength} and ${maxLength} characters`;
  }
  return null;
}

function validateOrderPayload(body) {
  if (!body || typeof body !== 'object') return 'Invalid order payload';
  if (!mongoose.Types.ObjectId.isValid(body.restaurantId)) return 'Invalid restaurant ID';
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    return 'Order must contain between 1 and 50 menu items';
  }

  for (const item of body.items) {
    if (!mongoose.Types.ObjectId.isValid(item?.menuItemId)) return 'One or more menu items are invalid';
    const qty = Number(item.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) return 'Menu item quantity must be between 1 and 20';
  }

  const nameError = validateText(body.customerName, 'Customer name', 2, 60);
  if (nameError) return nameError;

  if (typeof body.customerPhone !== 'string' ||
    !/^[0-9+\s-]{10,15}$/.test(body.customerPhone.trim())) {
    return 'Please enter a valid customer phone number';
  }

  const addressError = validateText(body.deliveryAddress, 'Delivery address', 5, 200);
  if (addressError) return addressError;

  if (body.paymentMethod !== undefined &&
    !['RAZORPAY', 'COD'].includes(body.paymentMethod)) {
    return 'Invalid payment method';
  }

  if (body.tip !== undefined && body.tip !== null &&
    (!Number.isFinite(Number(body.tip)) || Number(body.tip) < 0 || Number(body.tip) > 500)) {
    return 'Rider tip must be between ₹0 and ₹500';
  }

  return null;
}

app.get('/api/auth/root-status', async (req, res) => {
  try {
    const existingRoot = await User.findOne({ isRootAdmin: true }).select('_id').lean();
    return res.json({ rootAdminRegistered: Boolean(existingRoot) });
  } catch (_) {
    return res.json({ rootAdminRegistered: false });
  }
});

app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : undefined;
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ error: 'Password must be between 8 and 72 characters' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    if (phone) {
      const existingPhone = await User.findOne({ phone }).select('_id').lean();
      if (existingPhone) {
        return res.status(409).json({ error: 'An account with this mobile number already exists' });
      }
    }

    const isTestAdminEmail =
      process.env.NODE_ENV === 'test' &&
      process.env.ADMIN_EMAIL &&
      email === process.env.ADMIN_EMAIL.trim().toLowerCase();

    const isConfiguredRootEmail =
      process.env.ROOT_ADMIN_EMAIL &&
      email === process.env.ROOT_ADMIN_EMAIL.trim().toLowerCase();

    const wantsRootRegistration =
      req.body.role === 'admin' && req.body.adminType === 'root';

    let assignedRole = 'customer';
    let isRootAdmin = false;
    let isApproved = true;

    if (wantsRootRegistration || isConfiguredRootEmail) {
      const existingRoot = await User.findOne({ isRootAdmin: true }).select('_id').lean();
      if (existingRoot) {
        return res.status(409).json({ error: 'Root Admin is already registered. Only one Root Admin is allowed.' });
      }
      if (!verifyRootAdminHashPassword(req.body.rootHashPassword)) {
        return res.status(403).json({ error: 'Valid Root Admin hash password is required to register as Root Admin' });
      }
      assignedRole = 'admin';
      isRootAdmin = true;
      isApproved = true;
    } else if (isTestAdminEmail) {
      assignedRole = 'admin';
      isRootAdmin = true;
      isApproved = true;
    } else if (req.body.role === 'admin') {
      assignedRole = 'admin';
      isRootAdmin = false;
      isApproved = false;
    } else if (req.body.role === 'delivery_partner') {
      assignedRole = 'delivery_partner';
      isApproved = false;
    } else if (req.body.role === 'kitchen_owner') {
      assignedRole = 'kitchen_owner';
      isApproved = false;
    } else {
      assignedRole = 'customer';
      isApproved = true;
    }

    const referralCode = 'TH' + crypto.randomBytes(3).toString('hex').toUpperCase();
    let referredBy = null;
    if (req.body.referralCode) {
      const referrer = await User.findOne({ referralCode: String(req.body.referralCode).trim().toUpperCase() });
      if (referrer) referredBy = referrer._id;
    }

    const verifiedOtpRecord = await OtpRecord.findOne({ email, purpose: 'register', verified: true }).select('_id').lean();
    if ((process.env.NODE_ENV === 'production' || process.env.REQUIRE_OTP_ON_REGISTER === 'true') &&
        !isRootAdmin &&
        !isTestAdminEmail &&
        !verifiedOtpRecord) {
      return res.status(403).json({ error: 'Please verify your email and mobile OTP before creating an account' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email,
      phone,
      passwordHash,
      role: assignedRole,
      isRootAdmin,
      isApproved,
      otpVerified: Boolean(verifiedOtpRecord || process.env.NODE_ENV !== 'production'),
      referralCode,
      referredBy
    });
    if (assignedRole === 'delivery_partner' && !isApproved) {
      return res.status(202).json({
        pendingApproval: true,
        message: 'Delivery partner application submitted. Admin approval is required before sign in.',
        user: { id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, isRootAdmin: false }
      });
    }
    if (assignedRole === 'kitchen_owner' && !isApproved) {
      return res.status(202).json({
        pendingApproval: true,
        message: 'Kitchen owner application submitted. Admin or Root Admin approval is required before sign in.',
        user: { id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, isRootAdmin: false }
      });
    }
    if (assignedRole === 'admin' && !isApproved) {
      return res.status(202).json({
        pendingApproval: true,
        message: 'Admin application submitted. Root Admin approval is required before sign in.',
        user: { id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, isRootAdmin: false }
      });
    }
    const token = signUserToken(user);
    await createRefreshSession(res, user);

    return res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isRootAdmin: Boolean(user.isRootAdmin)
      }
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    return res.status(400).json({ error: err.message || 'Registration failed' });
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password || password.length > 72) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    const isMatch = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

    if (!user || !isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (user.role === 'delivery_partner' && !user.isApproved) {
      return res.status(403).json({ error: 'Delivery partner account is awaiting admin approval' });
    }
    if (user.role === 'kitchen_owner' && !user.isApproved) {
      return res.status(403).json({ error: 'Kitchen owner account is awaiting admin approval' });
    }
    if (user.role === 'admin' && !user.isApproved && !user.isRootAdmin) {
      return res.status(403).json({ error: 'Admin account is awaiting Root Admin approval' });
    }
    if (typeof req.body.role === 'string' &&
      ['customer', 'admin', 'delivery_partner', 'kitchen_owner'].includes(req.body.role) &&
      req.body.role !== user.role) {
      return res.status(403).json({ error: 'Account does not match the selected login type' });
    }
    if (req.body.adminType === 'root' && !user.isRootAdmin) {
      return res.status(403).json({ error: 'This account does not have Root Admin privileges' });
    }
    if (user.isRootAdmin || req.body.adminType === 'root') {
      if (!verifyRootAdminHashPassword(req.body.rootHashPassword)) {
        return res.status(403).json({ error: 'Invalid or missing Root Admin hash password' });
      }
    }

    const token = signUserToken(user);
    await createRefreshSession(res, user);
    return res.status(200).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isRootAdmin: Boolean(user.isRootAdmin)
      }
    });
  } catch (err) {
    return res.status(500).json({ error: 'Authentication failed' });
  }
});

app.post('/api/auth/direct-login', authLimiter, async (req, res) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    if (!password) {
      return res.status(401).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (user.role === 'delivery_partner' && !user.isApproved) {
      return res.status(403).json({ error: 'Delivery partner account is awaiting admin approval' });
    }
    if (user.role === 'kitchen_owner' && !user.isApproved) {
      return res.status(403).json({ error: 'Kitchen owner account is awaiting admin approval' });
    }
    if (user.role === 'admin' && !user.isApproved && !user.isRootAdmin) {
      return res.status(403).json({ error: 'Admin account is awaiting Root Admin approval' });
    }
    if (user.isRootAdmin && !verifyRootAdminHashPassword(req.body.rootHashPassword)) {
      return res.status(403).json({ error: 'Invalid or missing Root Admin hash password' });
    }

    const token = signUserToken(user);
    await createRefreshSession(res, user);
    return res.status(200).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isRootAdmin: Boolean(user.isRootAdmin)
      }
    });
  } catch (err) {
    return res.status(500).json({ error: 'Direct login failed' });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    return res.json({
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar || '',
      bio: user.bio || '',
      dietaryPreference: user.dietaryPreference || 'all',
      dateOfBirth: user.dateOfBirth || '',
      gender: user.gender || 'prefer_not_to_say',
      role: user.role,
      isRootAdmin: Boolean(user.isRootAdmin),
      isApproved: user.isApproved !== false,
      walletBalance: user.walletBalance || 0,
      isAvailable: user.isAvailable !== false,
      addresses: user.addresses || []
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load profile' });
  }
});

// PATCH /api/user/profile — update profile details (photo, name, phone, bio, dietary preferences, dob, gender)
app.patch('/api/user/profile', requireAuth, async (req, res) => {
  try {
    const isBusy = await hasActiveTransaction(req.user.id, req.user.role);
    if (isBusy) {
      return res.status(400).json({ error: 'Cannot update profile while an active order or delivery transaction is in progress' });
    }

    const { name, phone, avatar, bio, dietaryPreference, dateOfBirth, gender } = req.body;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (typeof name === 'string' && name.trim().length >= 2) {
      user.name = name.trim().slice(0, 80);
    }
    if (typeof phone === 'string' && phone.trim().length >= 10) {
      user.phone = phone.trim().slice(0, 15);
    }
    if (typeof avatar === 'string') {
      user.avatar = avatar.trim().slice(0, 500);
    }
    if (typeof bio === 'string') {
      user.bio = bio.trim().slice(0, 160);
    }
    if (['all', 'veg_only', 'non_veg', 'vegan'].includes(dietaryPreference)) {
      user.dietaryPreference = dietaryPreference;
    }
    if (typeof dateOfBirth === 'string') {
      user.dateOfBirth = dateOfBirth.trim().slice(0, 30);
    }
    if (['prefer_not_to_say', 'female', 'male', 'other'].includes(gender)) {
      user.gender = gender;
    }
    await user.save();

    return res.json({
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar || '',
      bio: user.bio || '',
      dietaryPreference: user.dietaryPreference || 'all',
      dateOfBirth: user.dateOfBirth || '',
      gender: user.gender || 'prefer_not_to_say',
      role: user.role,
      isRootAdmin: Boolean(user.isRootAdmin),
      walletBalance: user.walletBalance || 0,
      isAvailable: user.isAvailable !== false,
      addresses: user.addresses || []
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update profile' });
  }
});

// POST /api/user/addresses — save a new address
app.post('/api/user/addresses', requireAuth, async (req, res) => {
  try {
    const isBusy = await hasActiveTransaction(req.user.id, req.user.role);
    if (isBusy) {
      return res.status(400).json({ error: 'Cannot modify addresses while an active order or delivery transaction is in progress' });
    }

    const { label = 'Home', address } = req.body;
    if (!address || typeof address !== 'string' || address.trim().length < 5) {
      return res.status(400).json({ error: 'Valid delivery address (5+ characters) is required' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    user.addresses = user.addresses || [];
    user.addresses.push({ label: String(label).trim().slice(0, 20), address: address.trim().slice(0, 200) });
    await user.save();

    return res.status(201).json({ addresses: user.addresses });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to save address' });
  }
});

// PUT /api/user/addresses/:addressId — update an existing saved address
app.put('/api/user/addresses/:addressId', requireAuth, async (req, res) => {
  try {
    const isBusy = await hasActiveTransaction(req.user.id, req.user.role);
    if (isBusy) {
      return res.status(400).json({ error: 'Cannot modify addresses while an active order or delivery transaction is in progress' });
    }

    const { label = 'Home', address } = req.body;
    if (!address || typeof address !== 'string' || address.trim().length < 5) {
      return res.status(400).json({ error: 'Valid delivery address (5+ characters) is required' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const addrItem = (user.addresses || []).find((a) => String(a._id) === String(req.params.addressId));
    if (!addrItem) {
      return res.status(404).json({ error: 'Address not found' });
    }

    addrItem.label = String(label).trim().slice(0, 20);
    addrItem.address = address.trim().slice(0, 200);
    await user.save();

    return res.json({ addresses: user.addresses });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update address' });
  }
});

// DELETE /api/user/addresses/:addressId — remove a saved address
app.delete('/api/user/addresses/:addressId', requireAuth, async (req, res) => {
  try {
    const isBusy = await hasActiveTransaction(req.user.id, req.user.role);
    if (isBusy) {
      return res.status(400).json({ error: 'Cannot modify addresses while an active order or delivery transaction is in progress' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const initialLength = (user.addresses || []).length;
    user.addresses = (user.addresses || []).filter(
      (a) => String(a._id) !== String(req.params.addressId)
    );

    if (user.addresses.length === initialLength) {
      return res.status(404).json({ error: 'Address not found' });
    }

    await user.save();
    return res.json({ addresses: user.addresses });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to remove address' });
  }
});

app.post('/api/auth/refresh', authLimiter, async (req, res) => {
  try {
    const token = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
    if (!token) {
      return res.status(401).json({ error: 'Refresh session required' });
    }

    const tokenHash = hashRefreshToken(token);
    const session = await RefreshSession.findOne({ tokenHash });
    if (session && session.revokedAt) {
      await RefreshSession.updateMany({ familyId: session.familyId }, { revokedAt: new Date() });
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Refresh session reuse detected' });
    }
    if (!session) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Refresh session invalid or expired' });
    }
    if (session.expiresAt <= new Date()) {
      await RefreshSession.updateMany({ familyId: session.familyId }, { revokedAt: new Date() });
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Refresh session invalid or expired' });
    }

    const user = await User.findById(session.userId);
    if (!user) {
      await RefreshSession.updateMany({ familyId: session.familyId }, { revokedAt: new Date() });
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Account unavailable' });
    }

    const revoked = await RefreshSession.updateOne(
      { _id: session._id, revokedAt: null },
      { revokedAt: new Date() }
    );
    if (revoked.modifiedCount !== 1) {
      await RefreshSession.updateMany({ familyId: session.familyId }, { revokedAt: new Date() });
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Refresh session reuse detected' });
    }

    const nextToken = crypto.randomBytes(48).toString('base64url');
    await RefreshSession.create({
      userId: user._id,
      tokenHash: hashRefreshToken(nextToken),
      familyId: session.familyId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS)
    });
    setRefreshCookie(res, nextToken);

    return res.json({
      token: signUserToken(user),
      user: { id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role }
    });
  } catch (err) {
    return res.status(500).json({ error: 'Could not refresh session' });
  }
});

app.post('/api/auth/logout', optionalAuth, async (req, res) => {
  const token = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
  if (token) {
    const session = await RefreshSession.findOne({ tokenHash: hashRefreshToken(token) });
    if (session) {
      await RefreshSession.updateMany({ familyId: session.familyId }, { revokedAt: new Date() });
    }
  }
  clearRefreshCookie(res);
  return res.json({ loggedOut: true });
});

app.get('/api/restaurants', async (req, res) => {
  try {
    const { search, veg, fast, sort } = req.query;
    const query = { isOpen: { $ne: false }, approvalStatus: { $nin: ['pending', 'rejected'] } };

    if (veg === 'true') query.isPureVeg = true;
    if (fast === 'true') query.deliveryTime = { $lte: 30 };
    if (search && typeof search === 'string') {
      const safeSearch = escapeRegex(search.slice(0, 50));
      query.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { cuisines: { $regex: safeSearch, $options: 'i' } },
        { 'menu.name': { $regex: safeSearch, $options: 'i' } }
      ];
    }

    const sortMap = { rating: { rating: -1 }, time: { deliveryTime: 1 }, costLow: { costForTwo: 1 } };
    const restaurants = await Restaurant.find(query).sort(sortMap[sort] || {}).lean();
    return res.json(restaurants);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch restaurants' });
  }
});

// GET /api/restaurants/:id — fetch a single restaurant by ID
app.get('/api/restaurants/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }
    const restaurant = await Restaurant.findById(req.params.id).lean();
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    return res.json(restaurant);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch restaurant' });
  }
});

app.post('/api/orders', orderLimiter, requireAuth, async (req, res) => {
  try {
    const { restaurantId, items, couponCode, tip = 0, paymentMethod, customerName, customerPhone, deliveryAddress } = req.body;

    const payloadError = validateOrderPayload(req.body);
    if (payloadError) return res.status(400).json({ error: payloadError });

    const restaurant = await Restaurant.findById(restaurantId);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    if (restaurant.isOpen === false) {
      return res.status(409).json({ error: 'This kitchen is currently closed and not accepting orders' });
    }

    let itemTotal = 0;
    const verifiedItems = [];

    for (const cartItem of items) {
      const dbItem = restaurant.menu.id(cartItem.menuItemId);
      const qty = Math.min(Math.max(parseInt(cartItem.qty, 10) || 1, 1), 20);
      if (!dbItem) return res.status(400).json({ error: 'One or more menu items are invalid' });
      if (dbItem.isAvailable === false) {
        return res.status(409).json({ error: `${dbItem.name} is currently out of stock` });
      }

      const customization = typeof cartItem.customization === 'string'
        ? cartItem.customization.trim().slice(0, 60)
        : '';

      itemTotal += dbItem.price * qty;
      verifiedItems.push({ menuItemId: dbItem._id, name: dbItem.name, qty, unitPrice: dbItem.price, ...(customization ? { customization } : {}) });
    }

    let discount = 0;
    let deliveryFee = itemTotal >= 299 ? 0 : 35;

    // Check dynamic coupons from DB or fallback to legacy presets
    const cleanCoupon = typeof couponCode === 'string' ? couponCode.trim().toUpperCase() : '';
    if (cleanCoupon) {
      const dbCoupon = await Coupon.findOne({
        code: cleanCoupon,
        isActive: true,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }]
      });

      if (dbCoupon) {
        if (itemTotal >= dbCoupon.minOrderValue) {
          if (dbCoupon.isFreeDelivery) {
            deliveryFee = 0;
          }
          if (dbCoupon.discountPercent > 0) {
            const calculated = Math.round((itemTotal * dbCoupon.discountPercent) / 100);
            discount = Math.min(calculated, dbCoupon.maxDiscount);
          }
        }
      } else if (cleanCoupon === 'TRUE50' && itemTotal >= 199) {
        discount = Math.min(Math.round(itemTotal * 0.5), 100);
      } else if (cleanCoupon === 'FREEDEL') {
        deliveryFee = 0;
      }
    }

    const safeTip = Math.min(Math.max(Number(tip) || 0, 0), 500);
    const tax = Math.round((itemTotal - discount) * 0.05);
    const calculatedGrandTotal = itemTotal - discount + deliveryFee + tax + safeTip;

    let walletAmountUsed = 0;
    if (req.user && req.body.walletAmountToUse) {
      const requestedWallet = Math.max(0, Math.round(Number(req.body.walletAmountToUse) || 0));
      if (requestedWallet > 0) {
        const userDoc = await User.findById(req.user.id);
        if (userDoc && (userDoc.walletBalance || 0) > 0) {
          walletAmountUsed = Math.min(requestedWallet, userDoc.walletBalance, calculatedGrandTotal);
          userDoc.walletBalance -= walletAmountUsed;
          await userDoc.save();
        }
      }
    }

    const grandTotal = Math.max(0, calculatedGrandTotal - walletAmountUsed);

    const orderCode = 'TH-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const isCod = paymentMethod === 'COD';
    const deliveryOtp = String(Math.floor(1000 + Math.random() * 9000));

    const cookingInstructions = typeof req.body.cookingInstructions === 'string'
      ? req.body.cookingInstructions.trim().slice(0, 200)
      : '';

    const validPrefs = ['HAND_TO_ME', 'LEAVE_AT_DOOR', 'CALL_ON_ARRIVAL'];
    const deliveryPreference = validPrefs.includes(req.body.deliveryPreference)
      ? req.body.deliveryPreference
      : 'HAND_TO_ME';
    const noCutlery = Boolean(req.body.noCutlery);
    const scheduledFor = typeof req.body.scheduledFor === 'string'
      ? req.body.scheduledFor.trim().slice(0, 60)
      : '';

    const rawDest = req.body.destinationLocation;
    const destLat = Number(rawDest?.latitude);
    const destLon = Number(rawDest?.longitude);
    const destinationLocation = (Number.isFinite(destLat) && destLat >= -90 && destLat <= 90 &&
      Number.isFinite(destLon) && destLon >= -180 && destLon <= 180)
      ? { latitude: destLat, longitude: destLon }
      : undefined;

    const kitchenLocation = (Number.isFinite(restaurant.latitude) && Number.isFinite(restaurant.longitude))
      ? { latitude: restaurant.latitude, longitude: restaurant.longitude }
      : undefined;

    const newOrder = await Order.create({
      orderCode,
      userId: req.user ? req.user.id : null,
      customerName,
      customerPhone,
      deliveryAddress,
      ...(destinationLocation ? { destinationLocation } : {}),
      ...(kitchenLocation ? { kitchenLocation } : {}),
      restaurantId: restaurant._id,
      restaurantName: restaurant.name,
      items: verifiedItems,
      itemTotal,
      deliveryFee,
      tax,
      discount,
      tip: safeTip,
      walletAmountUsed,
      grandTotal,
      paymentMethod: isCod ? 'COD' : 'RAZORPAY',
      paymentStatus: isCod ? 'COD' : 'PENDING',
      cookingInstructions,
      deliveryPreference,
      noCutlery,
      ...(scheduledFor ? { scheduledFor } : {}),
      deliveryOtp,
      statusHistory: [
        {
          previousStatus: null,
          currentStatus: 'CONFIRMED',
          updatedBy: req.user?.name || customerName,
          role: req.user?.role || 'customer',
          notes: 'Order placed and confirmed'
        }
      ]
    });

    if (walletAmountUsed > 0 && req.user) {
      await WalletTransaction.create({
        userId: req.user.id,
        type: 'SPEND',
        amount: walletAmountUsed,
        orderId: newOrder._id,
        orderCode: newOrder.orderCode,
        description: `Used ₹${walletAmountUsed} on order #${newOrder.orderCode}`
      });
    }

    broadcastOrderUpdate(newOrder);
    return res.status(201).json(newOrder);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not place order' });
  }
});

app.post('/api/payments/razorpay/order', orderLimiter, requireAuth, async (req, res) => {
  try {
    const { orderId, orderCode } = req.body;
    const order = mongoose.Types.ObjectId.isValid(orderId)
      ? await Order.findById(orderId)
      : await Order.findOne({ orderCode: String(orderCode || '').toUpperCase() });

    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!canAccessOwnedOrder(req, order)) {
      return res.status(403).json({ error: 'You can only initiate payment for your own order' });
    }

    const amountPaise = Math.max(Math.round(order.grandTotal * 100), 100);
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      if (process.env.NODE_ENV === 'production') {
        return res.status(503).json({ error: 'Payment processing is not configured' });
      }
      return res.json({
        mode: 'simulator',
        orderId: order._id,
        orderCode: order.orderCode,
        amount: amountPaise,
        currency: 'INR'
      });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: order.orderCode
      })
    });

    const rzpOrder = await rzpRes.json();
    if (!rzpRes.ok) {
      return res.status(502).json({ error: rzpOrder.error?.description || 'Failed to initiate Razorpay order' });
    }

    order.razorpayOrderId = rzpOrder.id;
    order.razorpayReceipt = rzpOrder.receipt || order.orderCode;
    await order.save();

    return res.json({
      mode: 'razorpay',
      keyId,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      orderId: order._id,
      orderCode: order.orderCode
    });
  } catch (err) {
    return res.status(500).json({ error: 'Payment initialization error' });
  }
});

app.post('/api/payments/razorpay/verify', orderLimiter, requireAuth, async (req, res) => {
  try {
    const { orderId, orderCode, razorpay_order_id, razorpay_payment_id, razorpay_signature, simulated } = req.body;

    const order = mongoose.Types.ObjectId.isValid(orderId)
      ? await Order.findById(orderId)
      : await Order.findOne({ orderCode: String(orderCode || '').toUpperCase() });

    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!canAccessOwnedOrder(req, order)) {
      return res.status(403).json({ error: 'You can only verify your own payment' });
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (keySecret && !simulated) {
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ error: 'Missing Razorpay payment signature fields' });
      }
      if (order.razorpayOrderId && order.razorpayOrderId !== razorpay_order_id) {
        return res.status(400).json({ error: 'Razorpay order ID mismatch' });
      }

      const alreadyUsed = await Order.findOne({
        _id: { $ne: order._id },
        razorpayPaymentId: razorpay_payment_id
      });
      if (alreadyUsed) {
        return res.status(409).json({ error: 'Payment ID already used by another order' });
      }

      const expectedSig = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      const sigBuf = Buffer.from(String(razorpay_signature), 'utf8');
      const expBuf = Buffer.from(expectedSig, 'utf8');

      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(400).json({ error: 'Invalid payment signature' });
      }

      const keyId = process.env.RAZORPAY_KEY_ID;
      if (keyId) {
        const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const paymentRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`, {
          headers: { Authorization: `Basic ${auth}` }
        });
        const payment = await paymentRes.json();
        if (!paymentRes.ok) {
          return res.status(502).json({ error: 'Could not verify payment with Razorpay' });
        }
        if (payment.order_id !== razorpay_order_id ||
          payment.amount !== Math.round(order.grandTotal * 100) ||
          payment.currency !== 'INR') {
          return res.status(400).json({ error: 'Razorpay payment does not match this order' });
        }
      }

      order.razorpayOrderId = razorpay_order_id;
      order.razorpayPaymentId = razorpay_payment_id;
    } else if (!keySecret && simulated && process.env.NODE_ENV !== 'production') {
      order.razorpayPaymentId = 'pay_sim_' + crypto.randomBytes(4).toString('hex');
    } else {
      return res.status(400).json({ error: 'Payment verification rejected' });
    }

    order.paymentStatus = 'PAID';
    order.paymentVerifiedAt = new Date();
    await order.save();
    broadcastOrderUpdate(order);

    return res.json({ verified: true, order });
  } catch (err) {
    return res.status(500).json({ error: 'Payment verification failed' });
  }
});

app.get('/api/orders/my', requireAuth, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(20).lean();
    return res.json(orders);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load order history' });
  }
});

app.get('/api/orders/:orderCode', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.orderCode).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const order = await Order.findOne({ orderCode: code }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!(await canTrackOrder(req, order))) {
      return res.status(403).json({ error: 'You do not have access to this order' });
    }

    return res.json(order);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve order' });
  }
});

app.get('/api/orders/:orderCode/stream', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.orderCode).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const order = await Order.findOne({ orderCode: code }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!(await canTrackOrder(req, order))) {
      return res.status(403).json({ error: 'You do not have access to this order' });
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(order)}\n\n`);

    const onUpdate = (updated) => {
      res.write(`data: ${JSON.stringify(updated)}\n\n`);
    };

    orderEvents.on(code, onUpdate);

    const ping = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(ping);
      orderEvents.off(code, onUpdate);
    });
  } catch (err) {
    return res.status(500).end();
  }
});

// POST /api/orders/:orderCode/cancel — Customer or Admin cancels an order (if CONFIRMED or PREPARING)
app.post('/api/orders/:orderCode/cancel', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.orderCode).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const order = await Order.findOne({ orderCode: code });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (!canAccessOwnedOrder(req, order)) {
      return res.status(403).json({ error: 'You do not have permission to cancel this order' });
    }

    if (!['CONFIRMED', 'PREPARING'].includes(order.status)) {
      return res.status(409).json({
        error: `Order cannot be cancelled in status ${order.status}. Only CONFIRMED or PREPARING orders can be cancelled.`
      });
    }

    const reason = typeof req.body.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 150)
      : 'Customer requested cancellation';

    const cancelled = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status },
      {
        $set: { status: 'CANCELLED', cancellationReason: reason, cancelledAt: new Date() },
        $unset: { deliveryLocation: 1 }
      },
      { new: true }
    );
    if (!cancelled) {
      return res.status(409).json({ error: 'Order status changed concurrently. Please retry.' });
    }

    let walletRefunded = 0;
    if (cancelled.walletAmountUsed > 0 && cancelled.userId) {
      const refundedUser = await User.findByIdAndUpdate(
        cancelled.userId,
        { $inc: { walletBalance: cancelled.walletAmountUsed } },
        { new: true }
      ).select('walletBalance');
      if (refundedUser) {
        walletRefunded = cancelled.walletAmountUsed;
        await WalletTransaction.create({
          userId: cancelled.userId,
          type: 'REFUND',
          amount: walletRefunded,
          orderId: cancelled._id,
          orderCode: cancelled.orderCode,
          description: `Wallet refund for cancelled order #${cancelled.orderCode}`
        });
      }
    }

    let gatewayRefund = 'not_applicable';
    if (cancelled.paymentStatus === 'PAID') {
      const canRefundViaRazorpay =
        cancelled.razorpayPaymentId &&
        !cancelled.razorpayPaymentId.startsWith('pay_sim_') &&
        process.env.RAZORPAY_KEY_ID &&
        process.env.RAZORPAY_KEY_SECRET;

      if (canRefundViaRazorpay) {
        try {
          const auth = Buffer.from(
            `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
          ).toString('base64');
          const refundRes = await fetch(
            `https://api.razorpay.com/v1/payments/${encodeURIComponent(cancelled.razorpayPaymentId)}/refund`,
            {
              method: 'POST',
              headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ amount: Math.round(cancelled.grandTotal * 100), speed: 'normal' })
            }
          );
          if (!refundRes.ok) throw new Error(`Razorpay refund failed with status ${refundRes.status}`);
          cancelled.paymentStatus = 'REFUNDED';
          gatewayRefund = 'refunded';
        } catch (refundErr) {
          log('error', 'order_refund_failed', {
            requestId: req.requestId,
            orderCode: cancelled.orderCode,
            error: refundErr.message
          });
          gatewayRefund = 'failed';
        }
      } else {
        // Simulated/manual payments have no gateway transaction to reverse
        cancelled.paymentStatus = 'REFUNDED';
        gatewayRefund = 'refunded';
      }
      await cancelled.save();
    }

    broadcastOrderUpdate(cancelled);
    return res.json({
      message: 'Order cancelled successfully',
      order: cancelled,
      walletRefunded,
      gatewayRefund
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to cancel order' });
  }
});

app.get('/api/admin/orders', requireAuth, requireAdmin, async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(50).lean();
    return res.json(orders);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load admin orders' });
  }
});

app.get('/api/admin/orders/stream', requireAuth, requireAdmin, async (req, res) => {
  let ready = false;
  let ping;
  const pendingUpdates = [];
  const send = (event) => {
    if (!res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  const onUpdate = (order) => {
    if (ready) send({ type: 'order', order });
    else pendingUpdates.push(order);
  };
  const onDeleted = (orderId) => {
    if (ready) send({ type: 'order_deleted', orderId: String(orderId) });
  };
  const cleanup = () => {
    clearInterval(ping);
    orderEvents.off('admin-orders', onUpdate);
    orderEvents.off('admin-orders-deleted', onDeleted);
  };

  orderEvents.on('admin-orders', onUpdate);
  orderEvents.on('admin-orders-deleted', onDeleted);
  res.once('close', cleanup);

  try {
    const orders = await Order.find().sort({ createdAt: -1 }).lean();
    if (res.destroyed) return cleanup();

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.flushHeaders?.();
    send({ type: 'snapshot', orders });
    ready = true;
    pendingUpdates.forEach((order) => send({ type: 'order', order }));

    ping = setInterval(() => {
      if (!res.destroyed) res.write(': ping\n\n');
    }, 20000);
  } catch (err) {
    cleanup();
    log('error', 'admin_order_stream_failed', {
      requestId: req.requestId,
      error: err.message
    });
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to open admin order stream' });
    }
    return res.end();
  }
});

async function handleOrderDelivered(order) {
  try {
    if (!order || !order.userId) return;
    const itemTotal = Number(order.itemTotal) || 0;
    const cashback = Math.max(1, Math.round(itemTotal * 0.05));

    await User.findByIdAndUpdate(order.userId, { $inc: { walletBalance: cashback } });
    await WalletTransaction.create({
      userId: order.userId,
      type: 'CASHBACK',
      amount: cashback,
      orderId: order._id,
      orderCode: order.orderCode,
      description: `5% Cashback on order #${order.orderCode}`
    });

    const customer = await User.findById(order.userId);
    if (customer && customer.referredBy) {
      const deliveredCount = await Order.countDocuments({ userId: customer._id, status: 'DELIVERED' });
      if (deliveredCount === 1) {
        const bonus = 100;
        await User.findByIdAndUpdate(customer.referredBy, { $inc: { walletBalance: bonus } });
        await WalletTransaction.create({
          userId: customer.referredBy,
          type: 'REFERRAL',
          amount: bonus,
          orderId: order._id,
          orderCode: order.orderCode,
          description: `₹100 Referral bonus for referring ${customer.name}`
        });
      }
    }
  } catch (err) {
    log('error', 'handle_order_delivered_failed', { error: err.message, orderCode: order?.orderCode });
  }
}

app.patch('/api/admin/orders/:id/status', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const allowedStatuses = ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
    const status = String(req.body.status || '').toUpperCase();

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid order status' });
    }

    const currentOrder = await Order.findById(req.params.id).select('status');
    if (!currentOrder) return res.status(404).json({ error: 'Order not found' });
    if (!canTransitionOrderStatus(currentOrder.status, status)) {
      return res.status(409).json({
        error: `Invalid status transition: ${currentOrder.status} -> ${status}`
      });
    }

    const update = {
      $set: { status },
      $push: {
        statusHistory: {
          previousStatus: currentOrder.status,
          currentStatus: status,
          updatedBy: req.user?.name || 'Admin',
          role: req.user?.isRootAdmin ? 'root_admin' : (req.user?.role || 'admin'),
          notes: `Status changed to ${status}`
        }
      }
    };
    if (status === 'DELIVERED') {
      update.$set.sealIntact = true;
      update.$unset = { deliveryLocation: 1 };
    }
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, status: currentOrder.status },
      update,
      { new: true }
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (status === 'DELIVERED') await handleOrderDelivered(order);
    broadcastOrderUpdate(order);

    return res.json(order);
  } catch (err) {
    return res.status(400).json({ error: 'Failed to update order status' });
  }
});

// PATCH /api/admin/orders/:id/cancel — Root Admin cancels any live order (with audit & refund)
app.patch('/api/admin/orders/:id/cancel', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (['DELIVERED', 'CANCELLED'].includes(order.status)) {
      return res.status(409).json({ error: `Order is already ${order.status}` });
    }

    const reason = typeof req.body.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 150)
      : 'Cancelled by Root Admin';

    const previousStatus = order.status;
    const updated = await Order.findByIdAndUpdate(
      order._id,
      {
        $set: {
          status: 'CANCELLED',
          cancellationReason: reason,
          cancelledAt: new Date(),
          paymentStatus: order.paymentStatus === 'PAID' ? 'REFUNDED' : order.paymentStatus
        },
        $unset: { deliveryLocation: 1 },
        $push: {
          statusHistory: {
            previousStatus,
            currentStatus: 'CANCELLED',
            updatedBy: req.user?.name || 'Root Admin',
            role: 'root_admin',
            notes: reason
          }
        }
      },
      { new: true }
    );

    if (order.walletAmountUsed > 0 && order.userId) {
      await User.findByIdAndUpdate(order.userId, { $inc: { walletBalance: order.walletAmountUsed } });
      await WalletTransaction.create({
        userId: order.userId,
        type: 'REFUND',
        amount: order.walletAmountUsed,
        orderId: order._id,
        orderCode: order.orderCode,
        description: `Refund for Root Admin cancelled order ${order.orderCode}`
      });
    }

    await recordAudit(req, 'ROOT_CANCEL_ORDER', 'Order', order._id, `Cancelled ${order.orderCode}: ${reason}`);
    if (order.userId) {
      await pushPersistentNotification(
        order.userId,
        'customer',
        `Order #${order.orderCode} Cancelled`,
        reason,
        'order',
        order.orderCode
      );
    }
    broadcastOrderUpdate(updated);
    return res.json({ message: `Order ${order.orderCode} cancelled.`, order: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to cancel order' });
  }
});

app.get('/api/admin/delivery-partners/pending', requireAuth, requireAdmin, async (req, res) => {
  try {
    const partners = await User.find({
      role: 'delivery_partner',
      isApproved: { $ne: true }
    }).select('name email phone createdAt').sort({ createdAt: 1 }).lean();
    return res.json(partners);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load delivery partner applications' });
  }
});

app.patch('/api/admin/delivery-partners/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid delivery partner ID' });
    }
    const partner = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'delivery_partner' },
      { isApproved: true },
      { new: true }
    ).select('name email phone role isApproved');
    if (!partner) return res.status(404).json({ error: 'Delivery partner application not found' });
    broadcastPlatformEvent('user_updated', { action: 'partner_approved', userId: String(partner._id) });
    return res.json(partner);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to approve delivery partner' });
  }
});

// GET /api/admin/kitchen-owners/pending — List pending Kitchen Owner applications (Normal Admin & Root Admin)
app.get('/api/admin/kitchen-owners/pending', requireAuth, requireAdmin, async (req, res) => {
  try {
    const owners = await User.find({
      role: 'kitchen_owner',
      isApproved: { $ne: true }
    }).select('name email phone createdAt').sort({ createdAt: 1 }).lean();
    return res.json(owners);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load kitchen owner applications' });
  }
});

// PATCH /api/admin/kitchen-owners/:id/approve — Approve a pending Kitchen Owner (Normal Admin & Root Admin)
app.patch('/api/admin/kitchen-owners/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid kitchen owner ID' });
    }
    const owner = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'kitchen_owner' },
      { isApproved: true },
      { new: true }
    ).select('name email phone role isApproved');
    if (!owner) return res.status(404).json({ error: 'Kitchen owner application not found' });
    broadcastPlatformEvent('user_updated', { action: 'kitchen_owner_approved', userId: String(owner._id) });
    return res.json(owner);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to approve kitchen owner' });
  }
});

// GET /api/admin/kitchens/pending — List self-onboarded kitchens awaiting admin approval
app.get('/api/admin/kitchens/pending', requireAuth, requireAdmin, async (req, res) => {
  try {
    const pendingKitchens = await Restaurant.find({ approvalStatus: 'pending' })
      .populate('ownerId', 'name email phone')
      .sort({ _id: -1 })
      .lean();
    return res.json(pendingKitchens);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load pending kitchens' });
  }
});

// PATCH /api/admin/kitchens/:restaurantId/approve — Approve a self-onboarded kitchen
app.patch('/api/admin/kitchens/:restaurantId/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.restaurantId)) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }
    const restaurant = await Restaurant.findByIdAndUpdate(
      req.params.restaurantId,
      { approvalStatus: 'approved', isOpen: true },
      { new: true }
    );
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });
    broadcastPlatformEvent('restaurant_updated', { action: 'approved', restaurantId: String(restaurant._id) });
    return res.json({ message: `Kitchen "${restaurant.name}" approved and live!`, restaurant });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to approve kitchen' });
  }
});

// PATCH /api/admin/kitchens/:restaurantId/reject — Reject a self-onboarded pending kitchen
app.patch('/api/admin/kitchens/:restaurantId/reject', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.restaurantId)) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }
    const restaurant = await Restaurant.findByIdAndUpdate(
      req.params.restaurantId,
      { approvalStatus: 'rejected', isOpen: false },
      { new: true }
    );
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });
    return res.json({ message: `Kitchen "${restaurant.name}" rejected.`, restaurant });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to reject kitchen' });
  }
});

// POST /api/admin/users — Admin & Root Admin directly create a Customer, Delivery Partner, or Kitchen Owner
app.post('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = String(req.body?.role || 'customer').toLowerCase();

    if (role === 'admin' || role === 'root_admin') {
      return res.status(403).json({ error: 'Use Root Admin Console to create administrator accounts' });
    }
    if (!['customer', 'delivery_partner', 'kitchen_owner'].includes(role)) {
      return res.status(400).json({ error: 'Role must be customer, delivery_partner, or kitchen_owner' });
    }
    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Valid email address is required' });
    }
    if (phone && !/^[0-9+\s()-]{10,18}$/.test(phone)) {
      return res.status(400).json({ error: 'Valid phone number is required' });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ error: 'Password must be between 8 and 72 characters' });
    }

    const existingEmail = await User.findOne({ email }).select('_id').lean();
    if (existingEmail) {
      return res.status(409).json({ error: 'Email is already registered' });
    }
    if (phone) {
      const existingPhone = await User.findOne({ phone }).select('_id').lean();
      if (existingPhone) {
        return res.status(409).json({ error: 'Phone number is already registered' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const created = await User.create({
      name,
      email,
      ...(phone ? { phone } : {}),
      passwordHash,
      role,
      isRootAdmin: false,
      isApproved: true,
      otpVerified: true,
      isAvailable: true
    });

    await recordAudit(req, 'ADMIN_CREATE_USER', 'User', created._id, `Created ${created.role}: ${created.email}`);
    broadcastPlatformEvent('user_updated', { action: 'created', userId: String(created._id), role: created.role });

    const safeUser = created.toObject();
    delete safeUser.passwordHash;
    return res.status(201).json({
      message: `${role.replace('_', ' ')} "${created.name}" created and approved!`,
      user: safeUser
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to create user' });
  }
});

// GET /api/admin/users — View all registered customers, delivery partners, and kitchen owners with full profile info
app.get('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { role } = req.query;
    const filter = {};
    if (role && ['customer', 'delivery_partner', 'kitchen_owner'].includes(role)) {
      filter.role = role;
    } else {
      filter.role = { $in: ['customer', 'delivery_partner', 'kitchen_owner'] };
    }
    const users = await User.find(filter)
      .select('-passwordHash')
      .sort({ createdAt: -1 })
      .lean();
    return res.json(users);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load users' });
  }
});

// PATCH /api/admin/users/:id/approve — Admin approves a customer, delivery partner, or kitchen owner
app.patch('/api/admin/users/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found' });
    if (targetUser.role === 'admin') {
      return res.status(403).json({ error: 'Only Root Admin can approve administrators' });
    }
    targetUser.isApproved = true;
    await targetUser.save();
    broadcastPlatformEvent('user_updated', { action: 'approved', userId: String(targetUser._id) });
    return res.json({ message: `${targetUser.name} (${targetUser.role}) has been approved`, user: targetUser });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to approve user' });
  }
});

// PATCH /api/admin/users/:id/status — Admin toggles active status for a user
app.patch('/api/admin/users/:id/status', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) return res.status(404).json({ error: 'User not found' });
    if (targetUser.role === 'admin' && !req.user.isRootAdmin) {
      return res.status(403).json({ error: 'Only Root Admin can modify administrator status' });
    }
    targetUser.isAvailable = req.body.isAvailable !== undefined ? Boolean(req.body.isAvailable) : !targetUser.isAvailable;
    await targetUser.save();
    broadcastPlatformEvent('user_updated', { action: 'status_toggled', userId: String(targetUser._id) });
    return res.json({ message: `Status updated for ${targetUser.name}`, user: targetUser });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update user status' });
  }
});

// GET /api/admin/admins — List all administrators with Root Admin and Normal Admin distinction
app.get('/api/admin/admins', requireAuth, requireAdmin, async (req, res) => {
  try {
    const admins = await User.find({ role: 'admin' })
      .select('-passwordHash')
      .sort({ isRootAdmin: -1, createdAt: 1 })
      .lean();
    return res.json({
      currentUserId: req.user.id,
      isRootAdmin: Boolean(req.user.isRootAdmin),
      admins
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load administrators' });
  }
});

// POST /api/admin/admins — Create a new Administrator directly (ROOT ADMIN ONLY)
app.post('/api/admin/admins', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : undefined;
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ error: 'Password must be between 8 and 72 characters' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      if (existingUser.role === 'admin') {
        return res.status(409).json({ error: 'User is already an administrator' });
      }
      existingUser.role = 'admin';
      existingUser.isApproved = true;
      existingUser.isRootAdmin = false;
      await existingUser.save();
      return res.status(200).json({ message: `${existingUser.name} promoted to Administrator by Root Admin`, admin: existingUser });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const newAdmin = await User.create({
      name,
      email,
      phone,
      passwordHash,
      role: 'admin',
      isRootAdmin: false,
      isApproved: true
    });
    broadcastPlatformEvent('user_updated', { action: 'admin_created', userId: String(newAdmin._id) });
    return res.status(201).json({ message: 'Administrator created successfully by Root Admin', admin: newAdmin });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to create administrator' });
  }
});

// PATCH /api/admin/admins/:id/approve — Approve a pending Administrator (ROOT ADMIN ONLY)
app.patch('/api/admin/admins/:id/approve', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid admin ID' });
    }
    const adminUser = await User.findById(req.params.id);
    if (!adminUser || adminUser.role !== 'admin') {
      return res.status(404).json({ error: 'Administrator not found' });
    }
    adminUser.isApproved = true;
    await adminUser.save();
    broadcastPlatformEvent('user_updated', { action: 'admin_approved', userId: String(adminUser._id) });
    return res.json({ message: `${adminUser.name} has been approved as Administrator by Root Admin`, admin: adminUser });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to approve administrator' });
  }
});

// PATCH /api/admin/admins/:id/revoke — Revoke / demote an Administrator (ROOT ADMIN ONLY)
app.patch('/api/admin/admins/:id/revoke', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid admin ID' });
    }
    const adminUser = await User.findById(req.params.id);
    if (!adminUser || adminUser.role !== 'admin') {
      return res.status(404).json({ error: 'Administrator not found' });
    }
    if (adminUser.isRootAdmin) {
      return res.status(403).json({ error: 'Cannot revoke Root Admin privileges' });
    }
    adminUser.role = 'customer';
    adminUser.isApproved = true;
    await adminUser.save();
    broadcastPlatformEvent('user_updated', { action: 'admin_revoked', userId: String(adminUser._id) });
    return res.json({ message: `${adminUser.name} admin privileges revoked`, user: adminUser });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to revoke administrator' });
  }
});

app.get('/api/delivery/orders/stream', requireAuth, requireDeliveryPartner, async (req, res) => {
  let ping;
  const send = (payload) => {
    if (!res.destroyed) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };
  const onOrder = (order) => {
    if (!order) return;
    const obj = typeof order.toObject === 'function' ? order.toObject() : { ...order };
    if (obj.status === 'PREPARING' && !obj.assignedPartnerId) {
      // Mask sensitive customer contact fields until claimed, while keeping order summary
      const { customerName, customerPhone, deliveryAddress, userId, ...safeSummary } = obj;
      send({ type: 'order_ready', order: safeSummary });
    } else if (String(obj.assignedPartnerId || '') === String(req.user.id)) {
      send({ type: 'order_assigned', order: obj });
    }
  };
  const cleanup = () => {
    clearInterval(ping);
    orderEvents.off('admin-orders', onOrder);
  };

  try {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    req.on('close', cleanup);
    orderEvents.on('admin-orders', onOrder);
    send({ type: 'connected', partnerId: req.user.id });
    ping = setInterval(() => {
      if (!res.destroyed) res.write(': ping\n\n');
    }, 20000);
  } catch (err) {
    cleanup();
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to open delivery stream' });
    }
    return res.end();
  }
});

app.get('/api/delivery/orders', requireAuth, requireDeliveryPartner, async (req, res) => {
  try {
    const orders = await Order.find({
      $or: [
        { status: 'PREPARING', assignedPartnerId: null },
        { assignedPartnerId: req.user.id }
      ]
    }).sort({ createdAt: -1 }).limit(40).lean();
    const visibleOrders = orders.map((order) => {
      const value = { ...order };
      if (req.user.role !== 'admin' &&
        String(value.assignedPartnerId || '') !== String(req.user.id)) {
        delete value.customerName;
        delete value.customerPhone;
        delete value.deliveryAddress;
        delete value.userId;
      }
      return value;
    });
    return res.json(visibleOrders);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch delivery orders' });
  }
});

// PATCH /api/delivery/availability — Rider toggles duty availability (online / offline)
app.patch('/api/delivery/availability', requireAuth, requireDeliveryPartner, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    user.isAvailable = req.body.isAvailable !== undefined ? Boolean(req.body.isAvailable) : !user.isAvailable;
    await user.save();

    return res.json({
      id: user._id,
      name: user.name,
      role: user.role,
      isAvailable: user.isAvailable
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update availability' });
  }
});

app.patch('/api/delivery/orders/:id/claim', requireAuth, requireDeliveryPartner, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const partner = await User.findById(req.user.id);
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found' });

    const currentOrder = await Order.findById(req.params.id);
    if (!currentOrder) return res.status(404).json({ error: 'Order not found' });
    if (currentOrder.status !== 'PREPARING') {
      return res.status(409).json({ error: 'Only orders being prepared can be claimed' });
    }
    if (currentOrder.assignedPartnerId &&
      currentOrder.assignedPartnerId.toString() !== req.user.id) {
      return res.status(409).json({ error: 'Order already claimed by another delivery partner' });
    }
    if (String(currentOrder.assignedPartnerId || '') === req.user.id) {
      return res.json(currentOrder);
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'PREPARING',
        assignedPartnerId: null
      },
      {
        assignedPartnerId: req.user.id,
        assignedPartnerName: partner.name,
        deliveryStage: 'ASSIGNED',
        $push: {
          statusHistory: {
            previousStatus: 'PREPARING',
            currentStatus: 'PREPARING',
            updatedBy: partner.name,
            role: 'delivery_partner',
            notes: `Delivery partner ${partner.name} assigned`
          }
        }
      },
      { new: true }
    );
    if (!order) return res.status(409).json({ error: 'Order was claimed by another delivery partner' });

    broadcastOrderUpdate(order);

    return res.json(order);
  } catch (err) {
    return res.status(400).json({ error: 'Failed to claim delivery order' });
  }
});

app.patch('/api/delivery/orders/:id/location', requireAuth, requireDeliveryPartner, async (req, res) => {
  try {
    if (req.user.role !== 'delivery_partner') {
      return res.status(403).json({ error: 'Only assigned delivery partners can share GPS location' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    const { latitude, longitude, speedKmh, heading, accuracyMeters, distanceKm, etaMinutes, milestone } = req.body;
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) ||
      latitude < -90 || latitude > 90 ||
      typeof longitude !== 'number' || !Number.isFinite(longitude) ||
      longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'Latitude or longitude is invalid' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (String(order.assignedPartnerId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'You must claim this order before sharing location' });
    }
    if (order.status !== 'OUT_FOR_DELIVERY') {
      return res.status(409).json({ error: 'GPS sharing is available only during an active delivery' });
    }

    const cleanSpeed = Number.isFinite(Number(speedKmh)) && Number(speedKmh) >= 0 ? Math.min(200, Math.round(Number(speedKmh) * 10) / 10) : null;
    const cleanHeading = Number.isFinite(Number(heading)) && Number(heading) >= 0 && Number(heading) <= 360 ? Math.round(Number(heading)) : null;
    const cleanAcc = Number.isFinite(Number(accuracyMeters)) && Number(accuracyMeters) >= 0 ? Math.round(Number(accuracyMeters)) : null;
    const cleanDist = Number.isFinite(Number(distanceKm)) && Number(distanceKm) >= 0 ? Math.round(Number(distanceKm) * 100) / 100 : null;
    const cleanEta = Number.isFinite(Number(etaMinutes)) && Number(etaMinutes) >= 0 ? Math.round(Number(etaMinutes)) : null;
    const validMilestones = ['REACHED_KITCHEN', 'PICKED_UP', 'ON_THE_WAY', 'NEAR_DESTINATION', 'AT_DOORSTEP'];
    const cleanMilestone = validMilestones.includes(milestone) ? milestone : (order.deliveryLocation?.milestone || null);

    order.deliveryLocation = {
      latitude,
      longitude,
      speedKmh: cleanSpeed,
      heading: cleanHeading,
      accuracyMeters: cleanAcc,
      distanceKm: cleanDist,
      etaMinutes: cleanEta,
      milestone: cleanMilestone,
      updatedAt: new Date()
    };
    const history = Array.isArray(order.deliveryLocationHistory) ? order.deliveryLocationHistory : [];
    history.push({ latitude, longitude, speedKmh: cleanSpeed, recordedAt: new Date() });
    order.deliveryLocationHistory = history.slice(-20);
    await order.save();
    broadcastOrderUpdate(order);
    return res.json(order);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update delivery location' });
  }
});

// PATCH /api/delivery/orders/:id/milestone — Delivery partner updates live delivery checkpoint
app.patch('/api/delivery/orders/:id/milestone', requireAuth, requireDeliveryPartner, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    const milestone = String(req.body.milestone || '').toUpperCase();
    const labels = {
      REACHED_KITCHEN: 'Delivery partner reached the kitchen',
      PICKED_UP: 'Order picked up from kitchen',
      ON_THE_WAY: 'Delivery partner is on the way',
      NEAR_DESTINATION: 'Delivery partner is nearing your destination',
      AT_DOORSTEP: 'Delivery partner has arrived at your doorstep'
    };
    if (!labels[milestone]) {
      return res.status(400).json({ error: 'Invalid delivery milestone' });
    }
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (req.user.role !== 'admin' && String(order.assignedPartnerId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'You must claim this order first' });
    }
    if (!['PREPARING', 'OUT_FOR_DELIVERY'].includes(order.status)) {
      return res.status(409).json({ error: 'Checkpoints are only available for active deliveries' });
    }

    order.deliveryStage = milestone;
    if (order.deliveryLocation && Number.isFinite(order.deliveryLocation.latitude)) {
      order.deliveryLocation.milestone = milestone;
      order.deliveryLocation.updatedAt = new Date();
    }
    order.statusHistory.push({
      previousStatus: order.status,
      currentStatus: order.status,
      updatedBy: req.user.name || 'Delivery Partner',
      role: 'delivery_partner',
      notes: labels[milestone]
    });
    await order.save();
    if (order.userId) {
      await pushPersistentNotification(
        order.userId,
        'customer',
        `Live Delivery Update #${order.orderCode}`,
        labels[milestone],
        'order',
        order.orderCode
      );
    }
    broadcastOrderUpdate(order);
    return res.json(order);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update delivery checkpoint' });
  }
});

app.delete('/api/delivery/orders/:id/location', requireAuth, requireDeliveryPartner, async (req, res) => {
  try {
    if (req.user.role !== 'delivery_partner') {
      return res.status(403).json({ error: 'Only assigned delivery partners can stop GPS sharing' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (String(order.assignedPartnerId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'You must claim this order before managing location sharing' });
    }
    if (order.status !== 'OUT_FOR_DELIVERY') {
      return res.status(409).json({ error: 'GPS sharing is available only during an active delivery' });
    }

    order.deliveryLocation = undefined;
    await order.save();
    broadcastOrderUpdate(order);
    return res.json(order);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to stop delivery location sharing' });
  }
});

app.patch('/api/delivery/orders/:id/status', requireAuth, requireDeliveryPartner, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (req.user.role !== 'admin' && String(order.assignedPartnerId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'You must claim this order before updating its status' });
    }

    const allowedStatuses = ['OUT_FOR_DELIVERY', 'DELIVERED'];
    const status = String(req.body.status || '').toUpperCase();

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid delivery status update. Allowed: OUT_FOR_DELIVERY, DELIVERED' });
    }

    if (status === 'DELIVERED' && order.deliveryOtp) {
      const providedOtp = String(req.body.otp || '').trim();
      if (providedOtp !== order.deliveryOtp) {
        return res.status(400).json({ error: 'A valid delivery verification OTP is required' });
      }
    }

    if (!canTransitionOrderStatus(order.status, status)) {
      return res.status(409).json({
        error: `Invalid status transition: ${order.status} -> ${status}`
      });
    }

    const update = {
      $set: { status },
      $push: {
        statusHistory: {
          previousStatus: order.status,
          currentStatus: status,
          updatedBy: req.user?.name || 'Delivery Partner',
          role: req.user?.role || 'delivery_partner',
          notes: `Status changed to ${status}`
        }
      }
    };
    if (status === 'DELIVERED') {
      update.$set.sealIntact = true;
      update.$unset = { deliveryLocation: 1 };
    }
    const updatedOrder = await Order.findOneAndUpdate(
      { _id: req.params.id, status: order.status },
      update,
      { new: true }
    );
    if (!updatedOrder) {
      return res.status(409).json({ error: 'Order status changed concurrently. Please retry.' });
    }

    if (status === 'DELIVERED') await handleOrderDelivered(updatedOrder);
    broadcastOrderUpdate(updatedOrder);

    return res.json(updatedOrder);
  } catch (err) {
    return res.status(400).json({ error: 'Failed to update delivery status' });
  }
});

app.post('/api/admin/restaurants', requireAuth, requireAdmin, async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    if (name.length < 2) {
      return res.status(400).json({ error: 'Restaurant name is required' });
    }

    const rawCuisines = Array.isArray(req.body.cuisines)
      ? req.body.cuisines
      : String(req.body.cuisines || 'North Indian').split(',');

    const cuisines = rawCuisines
      .map((c) => String(c).trim().slice(0, 30))
      .filter(Boolean)
      .slice(0, 8);

    const restaurant = await Restaurant.create({
      name,
      cuisines: cuisines.length ? cuisines : ['Homestyle'],
      rating: 4.3,
      deliveryTime: Math.min(Math.max(Number(req.body.deliveryTime) || 30, 10), 90),
      costForTwo: Math.min(Math.max(Number(req.body.costForTwo) || 300, 50), 5000),
      isPureVeg: Boolean(req.body.isPureVeg),
      offerText: typeof req.body.offerText === 'string' ? req.body.offerText.trim().slice(0, 40) : 'FLAT ₹100 OFF',
      location: typeof req.body.location === 'string' ? req.body.location.trim().slice(0, 80) : 'Indirapuram, Ghaziabad',
      fssai: typeof req.body.fssai === 'string' ? req.body.fssai.replace(/[^0-9]/g, '').slice(0, 14) : '12723055000999',
      image: sanitizeImageUrl(req.body.image, cuisines, name),
      menu: []
    });

    broadcastPlatformEvent('restaurant_updated', { action: 'created', restaurantId: String(restaurant._id) });
    return res.status(201).json(restaurant);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to add restaurant' });
  }
});

// DELETE /api/admin/restaurants/:id — Root Admin ONLY permanently deletes a restaurant
app.delete('/api/admin/restaurants/:id', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }
    const deleted = await Restaurant.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Restaurant not found' });
    await recordAudit(req, 'ROOT_DELETE_RESTAURANT', 'Restaurant', deleted._id, `Deleted "${deleted.name}"`);
    broadcastPlatformEvent('restaurant_updated', { action: 'deleted', restaurantId: String(deleted._id) });
    return res.json({ message: `Restaurant "${deleted.name}" deleted`, restaurantId: deleted._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete restaurant' });
  }
});

// DELETE /api/admin/users/:id — Root Admin ONLY permanently deletes a user AND all related data (never self)
app.delete('/api/admin/users/:id', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    if (String(req.params.id) === String(req.user.id)) {
      return res.status(400).json({ error: 'Root Admin cannot delete their own account' });
    }
    const deleted = await User.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'User not found' });

    await Promise.all([
      RefreshSession.deleteMany({ userId: deleted._id }),
      WalletTransaction.deleteMany({ userId: deleted._id }),
      Notification.deleteMany({ userId: deleted._id }),
      SupportTicket.deleteMany({ userId: deleted._id }),
      Review.deleteMany({ userId: deleted._id }),
      Order.deleteMany({ userId: deleted._id }),
      Restaurant.updateMany({ ownerId: deleted._id }, { $set: { ownerId: null } })
    ]);

    await recordAudit(req, 'ROOT_DELETE_USER', 'User', deleted._id, `Deleted ${deleted.email} (${deleted.role}) and all related data`);
    broadcastPlatformEvent('user_updated', { action: 'deleted', userId: String(deleted._id) });
    return res.json({ message: `User ${deleted.email} and all related data permanently deleted`, userId: deleted._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete user' });
  }
});

// DELETE /api/admin/restaurants/:id/menu/:dishId — Root Admin ONLY permanently deletes any dish
app.delete('/api/admin/restaurants/:id/menu/:dishId', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }
    const restaurant = await Restaurant.findById(req.params.id);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    const idx = restaurant.menu.findIndex((d) => String(d._id) === String(req.params.dishId));
    if (idx === -1) return res.status(404).json({ error: 'Dish not found' });
    const [removed] = restaurant.menu.splice(idx, 1);
    await restaurant.save();
    await recordAudit(req, 'ROOT_DELETE_MENU_ITEM', 'Restaurant', restaurant._id, `Deleted dish "${removed.name}" from "${restaurant.name}"`);
    broadcastPlatformEvent('restaurant_updated', { action: 'menu_updated', restaurantId: String(restaurant._id) });
    return res.json({ message: `Dish "${removed.name}" deleted`, menu: restaurant.menu });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete menu item' });
  }
});

// DELETE /api/admin/reviews/:id — Root Admin ONLY permanently deletes any review
app.delete('/api/admin/reviews/:id', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid review ID' });
    }
    const deleted = await Review.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Review not found' });
    await recordAudit(req, 'ROOT_DELETE_REVIEW', 'Review', deleted._id, `Deleted review for order ${deleted.orderCode}`);
    return res.json({ message: 'Review permanently deleted', reviewId: deleted._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete review' });
  }
});

// DELETE /api/admin/orders/:id — Root Admin ONLY permanently deletes an order
app.delete('/api/admin/orders/:id', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    const deleted = await Order.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Order not found' });
    await recordAudit(req, 'ROOT_DELETE_ORDER', 'Order', deleted._id, `Deleted order ${deleted.orderCode}`);
    orderEvents.emit('admin-orders-deleted', String(deleted._id));
    broadcastPlatformEvent('order_deleted', {
      orderId: String(deleted._id),
      orderCode: deleted.orderCode,
      userId: deleted.userId ? String(deleted.userId) : null,
      restaurantId: deleted.restaurantId ? String(deleted.restaurantId) : null,
      assignedPartnerId: deleted.assignedPartnerId ? String(deleted.assignedPartnerId) : null
    });
    return res.json({ message: `Order ${deleted.orderCode} permanently deleted`, orderId: deleted._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete order' });
  }
});

app.post('/api/admin/restaurants/:id/menu', requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }

    const restaurant = await Restaurant.findById(req.params.id);
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });

    const dishName = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const price = Number(req.body.price);

    if (dishName.length < 2 || !Number.isFinite(price) || price < 1 || price > 10000) {
      return res.status(400).json({ error: 'Valid dish name and price (₹1–₹10,000) are required' });
    }

    restaurant.menu.push({
      name: dishName,
      price: Math.round(price),
      category: typeof req.body.category === 'string' ? req.body.category.trim().slice(0, 40) || 'Mains' : 'Mains',
      isVeg: req.body.isVeg !== false,
      isBestseller: Boolean(req.body.isBestseller),
      description: typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 200) : ''
    });

    await restaurant.save();
    broadcastPlatformEvent('restaurant_updated', { action: 'created', restaurantId: String(restaurant._id) });
    return res.status(201).json(restaurant);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to add menu item' });
  }
});

// ─── Review Routes ─────────────────────────────────────────────────────────────

// POST /api/orders/:orderCode/review  — submit a review for a DELIVERED order
app.post('/api/orders/:orderCode/review', requireAuth, async (req, res) => {
  try {
    const { orderCode } = req.params;
    const { foodRating, deliveryRating, comment } = req.body;

    // Validate foodRating
    const fr = Number(foodRating);
    if (!Number.isInteger(fr) || fr < 1 || fr > 5) {
      return res.status(400).json({ error: 'foodRating must be an integer 1-5' });
    }
    if (deliveryRating !== undefined && deliveryRating !== null) {
      const dr = Number(deliveryRating);
      if (!Number.isInteger(dr) || dr < 1 || dr > 5) {
        return res.status(400).json({ error: 'deliveryRating must be an integer 1-5' });
      }
    }

    // Fetch order
    const order = await Order.findOne({ orderCode });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Only the customer who placed the order may review (admin exempt for seeding)
    if (req.user.role !== 'admin') {
      const ownerId = order.userId ? String(order.userId) : null;
      if (!ownerId || ownerId !== String(req.user.id)) {
        return res.status(403).json({ error: 'You can only review your own orders' });
      }
    }

    if (order.status !== 'DELIVERED') {
      return res.status(400).json({ error: 'You can only review a delivered order' });
    }

    // Duplicate guard (unique index on orderId catches this too)
    const existing = await Review.findOne({ orderId: order._id });
    if (existing) return res.status(409).json({ error: 'You have already reviewed this order' });

    // Create review
    const review = await Review.create({
      orderId: order._id,
      orderCode: order.orderCode,
      userId: req.user.id || null,
      restaurantId: order.restaurantId,
      deliveryPartnerId: order.assignedPartnerId || null,
      deliveryPartnerName: order.assignedPartnerName || '',
      foodRating: fr,
      deliveryRating: deliveryRating != null ? Number(deliveryRating) : null,
      comment: typeof comment === 'string' ? comment.trim().slice(0, 300) : '',
      reviewerName: req.user.name || 'Anonymous'
    });

    // Recalculate restaurant average rating
    const agg = await Review.aggregate([
      { $match: { restaurantId: order.restaurantId } },
      { $group: { _id: null, avg: { $avg: '$foodRating' }, count: { $sum: 1 } } }
    ]);
    if (agg.length > 0) {
      const newRating = Math.round(agg[0].avg * 10) / 10;
      await Restaurant.findByIdAndUpdate(order.restaurantId, {
        rating: newRating,
        reviewCount: agg[0].count
      });
    }

    // Broadcast review event so kitchen, rider, and admin get real-time notification
    orderEvents.emit('admin-orders', { type: 'review', orderCode: order.orderCode, review });

    return res.status(201).json(review);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'You have already reviewed this order' });
    return res.status(500).json({ error: err.message || 'Failed to submit review' });
  }
});

// GET /api/delivery/reviews — Delivery partner's received customer reviews and ratings
app.get('/api/delivery/reviews', requireAuth, async (req, res) => {
  try {
    if (req.user.role !== 'delivery_partner' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Delivery partner access required' });
    }
    const filter = req.user.role === 'delivery_partner' ? { deliveryPartnerId: req.user.id } : {};
    const reviews = await Review.find(filter)
      .sort({ createdAt: -1 })
      .limit(30)
      .populate('orderId', 'orderCode customerName deliveryAddress items grandTotal');
    return res.json(reviews);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch delivery reviews' });
  }
});

// GET /api/kitchen/my/reviews — Kitchen owner's received food reviews and customer feedback
app.get('/api/kitchen/my/reviews', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    let restaurant;
    if (req.user.role === 'admin' && req.query.restaurantId) {
      restaurant = await Restaurant.findById(req.query.restaurantId);
    } else {
      restaurant = await Restaurant.findOne({ ownerId: req.user.id });
      if (!restaurant && req.user.role === 'admin') {
        restaurant = await Restaurant.findOne();
      }
    }
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });

    const reviews = await Review.find({ restaurantId: restaurant._id })
      .sort({ createdAt: -1 })
      .limit(50);
    return res.json(reviews);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch kitchen reviews' });
  }
});

// GET /api/admin/reviews — Admin global view of all customer reviews
app.get('/api/admin/reviews', requireAuth, requireAdmin, async (req, res) => {
  try {
    const reviews = await Review.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('restaurantId', 'name location')
      .populate('deliveryPartnerId', 'name phone');
    return res.json(reviews);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch admin reviews' });
  }
});

// ─── Coupon Routes ────────────────────────────────────────────────────────────

// POST /api/coupons/validate — Validate a coupon against an itemTotal
app.post('/api/coupons/validate', optionalAuth, async (req, res) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    const itemTotal = Number(req.body.itemTotal) || 0;

    if (!code) return res.status(400).json({ error: 'Coupon code is required' });

    // 1. Check DB coupons
    const dbCoupon = await Coupon.findOne({
      code,
      isActive: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }]
    });

    if (dbCoupon) {
      if (itemTotal < dbCoupon.minOrderValue) {
        return res.status(400).json({
          error: `Minimum order value of ₹${dbCoupon.minOrderValue} required for ${code}`
        });
      }
      let discount = 0;
      if (dbCoupon.discountPercent > 0) {
        discount = Math.min(Math.round((itemTotal * dbCoupon.discountPercent) / 100), dbCoupon.maxDiscount);
      }
      return res.json({
        valid: true,
        code: dbCoupon.code,
        discount,
        isFreeDelivery: dbCoupon.isFreeDelivery,
        description: dbCoupon.description || `${dbCoupon.discountPercent}% OFF up to ₹${dbCoupon.maxDiscount}`
      });
    }

    // 2. Fallback presets
    if (code === 'TRUE50') {
      if (itemTotal < 199) return res.status(400).json({ error: 'Minimum order ₹199 required for TRUE50' });
      return res.json({
        valid: true,
        code: 'TRUE50',
        discount: Math.min(Math.round(itemTotal * 0.5), 100),
        isFreeDelivery: false,
        description: '50% OFF up to ₹100'
      });
    }

    if (code === 'FREEDEL') {
      return res.json({
        valid: true,
        code: 'FREEDEL',
        discount: 0,
        isFreeDelivery: true,
        description: 'Free Delivery'
      });
    }

    return res.status(404).json({ error: 'Invalid or expired coupon code' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to validate coupon' });
  }
});

// GET /api/coupons/active — Public list of active promotions
app.get('/api/coupons/active', async (req, res) => {
  try {
    const coupons = await Coupon.find({
      isActive: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }]
    }).select('code description discountPercent maxDiscount minOrderValue isFreeDelivery').lean();

    const defaultPromos = [
      { code: 'TRUE50', description: '50% OFF up to ₹100 on orders above ₹199', minOrderValue: 199, discountPercent: 50 },
      { code: 'FREEDEL', description: 'Free delivery on all homestyle orders', minOrderValue: 0, isFreeDelivery: true }
    ];

    return res.json([...defaultPromos, ...coupons]);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch active coupons' });
  }
});

// POST /api/admin/coupons — Admin creates a dynamic coupon
app.post('/api/admin/coupons', requireAuth, requireAdmin, async (req, res) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    const discountPercent = Number(req.body.discountPercent);
    const maxDiscount = Number(req.body.maxDiscount);
    const minOrderValue = Number(req.body.minOrderValue) || 0;
    const isFreeDelivery = Boolean(req.body.isFreeDelivery);
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';

    if (!code || code.length < 3) return res.status(400).json({ error: 'Valid code (3+ chars) required' });
    if (!isFreeDelivery && (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 100)) {
      return res.status(400).json({ error: 'discountPercent must be 1-100' });
    }

    const coupon = await Coupon.create({
      code,
      description,
      discountPercent: discountPercent || 0,
      maxDiscount: maxDiscount || 500,
      minOrderValue,
      isFreeDelivery,
      isActive: true
    });

    return res.status(201).json(coupon);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Coupon code already exists' });
    return res.status(400).json({ error: err.message || 'Failed to create coupon' });
  }
});

// DELETE /api/admin/coupons/:couponId — Root Admin ONLY permanently deletes a coupon
app.delete('/api/admin/coupons/:couponId', requireAuth, requireRootAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.couponId)) {
      return res.status(400).json({ error: 'Invalid coupon ID' });
    }
    const deleted = await Coupon.findByIdAndDelete(req.params.couponId);
    if (!deleted) return res.status(404).json({ error: 'Coupon not found' });
    await recordAudit(req, 'ROOT_DELETE_COUPON', 'Coupon', deleted._id, `Deleted coupon ${deleted.code}`);
    return res.json({ message: `Coupon ${deleted.code} deleted`, couponId: deleted._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete coupon' });
  }
});

// GET /api/restaurants/:id/reviews  — public, last 10 reviews
app.get('/api/restaurants/:id/reviews', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }
    const reviews = await Review.find({ restaurantId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('foodRating deliveryRating comment reviewerName createdAt');
    return res.json(reviews);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

// GET /api/admin/analytics — Admin & Kitchen performance insights
app.get('/api/admin/analytics', requireAuth, requireAdmin, async (req, res) => {
  try {
    const totalOrders = await Order.countDocuments();
    const deliveredOrders = await Order.countDocuments({ status: 'DELIVERED' });
    const cancelledOrders = await Order.countDocuments({ status: 'CANCELLED' });

    const revenueResult = await Order.aggregate([
      { $match: { status: 'DELIVERED' } },
      { $group: { _id: null, totalRevenue: { $sum: '$grandTotal' }, totalTips: { $sum: '$tip' } } }
    ]);
    const totalRevenue = revenueResult[0]?.totalRevenue || 0;
    const totalTips = revenueResult[0]?.totalTips || 0;

    const topItems = await Order.aggregate([
      { $match: { status: { $ne: 'CANCELLED' } } },
      { $unwind: '$items' },
      { $group: { _id: '$items.name', count: { $sum: '$items.qty' }, volume: { $sum: { $multiply: ['$items.qty', '$items.unitPrice'] } } } },
      { $sort: { count: -1 } },
      { $limit: 5 }
    ]);

    const activeKitchens = await Restaurant.countDocuments();

    return res.json({
      totalOrders,
      deliveredOrders,
      cancelledOrders,
      totalRevenue,
      totalTips,
      activeKitchens,
      topItems
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to compute analytics' });
  }
});

// ─── Kitchen Owner / Vendor Partner Portal Routes ──────────────────────────

// POST /api/kitchen/my — Approved Kitchen Owner self-onboards their own kitchen (pending admin approval)
app.post('/api/kitchen/my', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    const existing = await Restaurant.findOne({ ownerId: req.user.id });
    if (existing) {
      return res.status(409).json({ error: 'You already have a registered kitchen', restaurant: existing });
    }
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const location = typeof req.body.location === 'string' ? req.body.location.trim().slice(0, 120) : 'Indirapuram, Ghaziabad';
    const cuisines = Array.isArray(req.body.cuisines)
      ? req.body.cuisines.map((c) => String(c).trim()).filter(Boolean).slice(0, 8)
      : String(req.body.cuisines || 'Homestyle').split(',').map((c) => c.trim()).filter(Boolean).slice(0, 8);
    if (name.length < 2) {
      return res.status(400).json({ error: 'Kitchen name must be at least 2 characters' });
    }
    if (!cuisines.length) {
      return res.status(400).json({ error: 'At least one cuisine is required' });
    }
    const menu = [];
    if (req.body.firstDishName && Number(req.body.firstDishPrice) > 0) {
      menu.push({
        name: String(req.body.firstDishName).trim().slice(0, 80),
        price: Math.min(5000, Math.max(10, Number(req.body.firstDishPrice))),
        category: String(req.body.firstDishCategory || 'Mains').trim().slice(0, 40),
        isVeg: req.body.firstDishIsVeg !== false,
        isAvailable: true
      });
    }
    const restaurant = await Restaurant.create({
      name,
      cuisines,
      deliveryTime: Math.min(90, Math.max(10, Number(req.body.deliveryTime) || 30)),
      costForTwo: Math.min(5000, Math.max(50, Number(req.body.costForTwo) || 350)),
      location,
      image: sanitizeImageUrl(req.body.image, cuisines, name),
      isPureVeg: Boolean(req.body.isPureVeg),
      ownerId: req.user.id,
      approvalStatus: 'pending',
      isOpen: true,
      menu
    });
    return res.status(201).json({
      message: 'Kitchen submitted for Admin approval!',
      restaurant
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to submit kitchen' });
  }
});

// POST /api/kitchen/my/menu — Kitchen owner adds a dish to their own kitchen
app.post('/api/kitchen/my/menu', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    const restaurant = await Restaurant.findOne({ ownerId: req.user.id });
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });

    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const price = Number(req.body.price);
    if (name.length < 2 || !Number.isFinite(price) || price < 10 || price > 5000) {
      return res.status(400).json({ error: 'Valid dish name and price (₹10 - ₹5000) required' });
    }
    restaurant.menu.push({
      name,
      price,
      category: String(req.body.category || 'Mains').trim().slice(0, 40),
      isVeg: req.body.isVeg !== false,
      isBestseller: Boolean(req.body.isBestseller),
      description: String(req.body.description || '').trim().slice(0, 160),
      isAvailable: true
    });
    await restaurant.save();
    return res.status(201).json(restaurant.menu[restaurant.menu.length - 1]);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to add dish to menu' });
  }
});

// PATCH /api/kitchen/my/menu/:dishId — Kitchen owner edits a dish in their own kitchen
app.patch('/api/kitchen/my/menu/:dishId', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    const restaurant = await Restaurant.findOne({ ownerId: req.user.id });
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });
    const dish = restaurant.menu.find((d) => String(d._id) === String(req.params.dishId));
    if (!dish) return res.status(404).json({ error: 'Dish not found' });

    if (typeof req.body.name === 'string' && req.body.name.trim().length >= 2) {
      dish.name = req.body.name.trim().slice(0, 80);
    }
    if (req.body.price !== undefined) {
      const price = Number(req.body.price);
      if (!Number.isFinite(price) || price < 10 || price > 5000) {
        return res.status(400).json({ error: 'Price must be between ₹10 and ₹5000' });
      }
      dish.price = price;
    }
    if (typeof req.body.category === 'string' && req.body.category.trim()) {
      dish.category = req.body.category.trim().slice(0, 40);
    }
    if (typeof req.body.isVeg === 'boolean') {
      dish.isVeg = req.body.isVeg;
    }
    await restaurant.save();
    return res.json({ message: `Dish "${dish.name}" updated`, dish, menu: restaurant.menu });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update dish' });
  }
});

// DELETE /api/kitchen/my/menu/:dishId — Kitchen owner removes a dish from their own kitchen
app.delete('/api/kitchen/my/menu/:dishId', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    const restaurant = await Restaurant.findOne({ ownerId: req.user.id });
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });
    const dishIndex = restaurant.menu.findIndex((d) => String(d._id) === String(req.params.dishId));
    if (dishIndex === -1) return res.status(404).json({ error: 'Dish not found' });
    const [removed] = restaurant.menu.splice(dishIndex, 1);
    await restaurant.save();
    broadcastPlatformEvent('restaurant_updated', { action: 'menu_updated', restaurantId: String(restaurant._id) });
    return res.json({ message: `Dish "${removed.name}" deleted`, menu: restaurant.menu });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete dish' });
  }
});

// PATCH /api/kitchen/my/settings — Kitchen owner updates delivery time, costForTwo, location, offerText
app.patch('/api/kitchen/my/settings', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    const restaurant = await Restaurant.findOne({ ownerId: req.user.id });
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });

    if (req.body.deliveryTime !== undefined) {
      const dt = Number(req.body.deliveryTime);
      if (Number.isFinite(dt)) restaurant.deliveryTime = Math.min(90, Math.max(10, dt));
    }
    if (req.body.costForTwo !== undefined) {
      const cft = Number(req.body.costForTwo);
      if (Number.isFinite(cft)) restaurant.costForTwo = Math.min(5000, Math.max(50, cft));
    }
    if (typeof req.body.location === 'string' && req.body.location.trim()) {
      restaurant.location = req.body.location.trim().slice(0, 80);
    }
    if (typeof req.body.offerText === 'string') {
      restaurant.offerText = req.body.offerText.trim().slice(0, 40);
    }
    if (typeof req.body.image === 'string' && req.body.image.trim()) {
      restaurant.image = sanitizeImageUrl(req.body.image, restaurant.cuisines, restaurant.name);
    }
    await restaurant.save();
    broadcastPlatformEvent('restaurant_updated', { action: 'settings_updated', restaurantId: String(restaurant._id) });
    return res.json({ message: 'Kitchen settings updated!', restaurant });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update kitchen settings' });
  }
});

// GET /api/kitchen/my — Get the logged-in kitchen owner's restaurant
app.get('/api/kitchen/my', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    let restaurant;
    if (req.user.role === 'admin' && req.query.restaurantId) {
      restaurant = await Restaurant.findById(req.query.restaurantId);
    } else {
      restaurant = await Restaurant.findOne({ ownerId: req.user.id });
      if (!restaurant && req.user.role === 'admin') {
        restaurant = await Restaurant.findOne();
      }
    }
    if (!restaurant) {
      return res.status(404).json({ error: 'No kitchen assigned to this partner yet' });
    }
    return res.json(restaurant);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch kitchen data' });
  }
});

// PATCH /api/kitchen/my/toggle — Toggle kitchen open/closed status
app.patch('/api/kitchen/my/toggle', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    let restaurant;
    if (req.user.role === 'admin' && req.query.restaurantId) {
      restaurant = await Restaurant.findById(req.query.restaurantId);
    } else {
      restaurant = await Restaurant.findOne({ ownerId: req.user.id });
    }
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });

    restaurant.isOpen = req.body.isOpen !== undefined ? Boolean(req.body.isOpen) : !restaurant.isOpen;
    await restaurant.save();
    broadcastPlatformEvent('restaurant_updated', { action: 'toggled', restaurantId: String(restaurant._id) });
    return res.json({ id: restaurant._id, name: restaurant.name, isOpen: restaurant.isOpen });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to toggle kitchen status' });
  }
});

// PATCH /api/kitchen/my/menu/:itemId/toggle — Toggle dish availability
app.patch('/api/kitchen/my/menu/:itemId/toggle', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    let restaurant;
    if (req.user.role === 'admin' && req.query.restaurantId) {
      restaurant = await Restaurant.findById(req.query.restaurantId);
    } else {
      restaurant = await Restaurant.findOne({ ownerId: req.user.id });
    }
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });

    const item = restaurant.menu.id(req.params.itemId);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    item.isAvailable = req.body.isAvailable !== undefined ? Boolean(req.body.isAvailable) : !item.isAvailable;
    await restaurant.save();
    broadcastPlatformEvent('restaurant_updated', { action: 'menu_toggled', restaurantId: String(restaurant._id) });
    return res.json(item);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to toggle dish availability' });
  }
});

// GET /api/kitchen/my/orders/stream — Real-time SSE stream for Kitchen Owner incoming & updated orders
app.get('/api/kitchen/my/orders/stream', requireAuth, requireKitchenOwner, async (req, res) => {
  let ping;
  let kitchenIds = [];
  const send = (payload) => {
    if (!res.destroyed) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };
  const onOrder = (order) => {
    if (!order) return;
    if (kitchenIds.includes(String(order.restaurantId))) {
      send({ type: 'order', order });
    }
  };
  const cleanup = () => {
    clearInterval(ping);
    orderEvents.off('admin-orders', onOrder);
  };

  try {
    const kitchens = await Restaurant.find({ ownerId: req.user.id }).select('_id').lean();
    kitchenIds = kitchens.map((k) => String(k._id));

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    req.on('close', cleanup);
    orderEvents.on('admin-orders', onOrder);

    const initialOrders = kitchenIds.length
      ? await Order.find({ restaurantId: { $in: kitchenIds }, status: { $ne: 'CANCELLED' } })
        .sort({ createdAt: -1 })
        .limit(30)
      : [];
    send({ type: 'snapshot', orders: initialOrders });

    ping = setInterval(() => {
      if (!res.destroyed) res.write(': ping\n\n');
    }, 20000);
  } catch (err) {
    cleanup();
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to open kitchen order stream' });
    }
    return res.end();
  }
});

// PATCH /api/kitchen/my/orders/:id/approve — Kitchen Owner approves order and dispatches alert to Delivery Partners & Admins
app.patch('/api/kitchen/my/orders/:id/approve', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (req.user.role !== 'admin') {
      const restaurant = await Restaurant.findOne({ _id: order.restaurantId, ownerId: req.user.id }).select('_id').lean();
      if (!restaurant) {
        return res.status(403).json({ error: 'You do not own the kitchen for this order' });
      }
    }

    if (!['PLACED', 'CONFIRMED'].includes(order.status)) {
      return res.status(409).json({ error: `Order is already ${order.status}` });
    }

    const requestedPrep = Number(req.body?.prepMinutes);
    const prepMinutes = Number.isFinite(requestedPrep) ? Math.min(60, Math.max(5, Math.round(requestedPrep))) : 15;
    order.status = 'PREPARING';
    order.prepMinutes = prepMinutes;
    order.prepDeadline = new Date(Date.now() + prepMinutes * 60 * 1000);
    order.expectedDeliveryAt = new Date(Date.now() + (prepMinutes + 25) * 60 * 1000);
    order.sealVerified = true;
    await order.save();
    broadcastOrderUpdate(order);

    return res.json({
      message: `Order #${order.orderCode} approved by kitchen (${prepMinutes}m prep) and dispatched to delivery partners`,
      order
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to approve kitchen order' });
  }
});

// POST /api/orders/:orderCode/tip — Post-delivery rider tipping
app.post('/api/orders/:orderCode/tip', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.orderCode || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const amount = Math.round(Number(req.body?.amount) || 0);
    if (!Number.isFinite(amount) || amount < 5 || amount > 500) {
      return res.status(400).json({ error: 'Tip amount must be between ₹5 and ₹500' });
    }
    const order = await Order.findOne({ orderCode: code });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!canAccessOwnedOrder(req, order)) {
      return res.status(403).json({ error: 'You can only tip on your own order' });
    }
    if (order.status !== 'DELIVERED') {
      return res.status(409).json({ error: 'Post-delivery tip is available after delivery' });
    }

    order.tip = Math.min(500, (Number(order.tip) || 0) + amount);
    order.grandTotal = (Number(order.grandTotal) || 0) + amount;
    await order.save();

    if (order.assignedPartnerId) {
      await pushPersistentNotification(
        order.assignedPartnerId,
        'delivery_partner',
        `🎉 Tip Received on #${order.orderCode}!`,
        `Customer added a ₹${amount} post-delivery tip. Total tip: ₹${order.tip}`,
        'order',
        order.orderCode
      );
    }
    broadcastOrderUpdate(order);
    return res.json({ message: `Added ₹${amount} tip for your rider!`, order });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to add post-delivery tip' });
  }
});

// GET /api/kitchen/my/orders — Kitchen owner's live & incoming orders
app.get('/api/kitchen/my/orders', requireAuth, requireKitchenOwner, async (req, res) => {
  try {
    let restaurant;
    if (req.user.role === 'admin' && req.query.restaurantId) {
      restaurant = await Restaurant.findById(req.query.restaurantId).select('_id').lean();
    } else {
      restaurant = await Restaurant.findOne({ ownerId: req.user.id }).select('_id').lean();
    }
    if (!restaurant) return res.status(404).json({ error: 'Kitchen not found' });

    const orders = await Order.find({
      restaurantId: restaurant._id,
      status: { $ne: 'CANCELLED' }
    }).sort({ createdAt: -1 }).limit(30).lean();

    return res.json(orders);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch kitchen orders' });
  }
});

// POST /api/admin/kitchens/:restaurantId/assign-owner — Admin assigns owner
app.post('/api/admin/kitchens/:restaurantId/assign-owner', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { ownerId } = req.body;
    if (!mongoose.Types.ObjectId.isValid(ownerId)) {
      return res.status(400).json({ error: 'Valid ownerId required' });
    }
    const ownerUser = await User.findById(ownerId);
    if (!ownerUser) return res.status(404).json({ error: 'User not found' });

    const restaurant = await Restaurant.findByIdAndUpdate(
      req.params.restaurantId,
      { ownerId },
      { new: true }
    );
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    return res.json(restaurant);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to assign kitchen owner' });
  }
});

// ─── Live In-App Chat Routes ──────────────────────────────────────────────

async function canAccessOrderChat(req, orderCode) {
  const order = await Order.findOne({ orderCode });
  if (!order) return null;
  if (!req.user) return null;
  if (req.user.role === 'admin') return order;
  if (order.userId && String(order.userId) === req.user.id) return order;
  if (order.assignedPartnerId && String(order.assignedPartnerId) === req.user.id) return order;
  return null;
}

// GET /api/orders/:orderCode/chat — Retrieve chat message history
app.get('/api/orders/:orderCode/chat', requireAuth, async (req, res) => {
  try {
    const orderCode = String(req.params.orderCode || '').toUpperCase();
    const order = await canAccessOrderChat(req, orderCode);
    if (!order) return res.status(403).json({ error: 'Access denied to order chat' });

    let chat = await Chat.findOne({ orderCode });
    if (!chat) {
      chat = await Chat.create({ orderCode, messages: [] });
    }
    return res.json(chat.messages);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch chat history' });
  }
});

// POST /api/orders/:orderCode/chat — Send a chat message
app.post('/api/orders/:orderCode/chat', requireAuth, async (req, res) => {
  try {
    const orderCode = String(req.params.orderCode || '').toUpperCase();
    const order = await canAccessOrderChat(req, orderCode);
    if (!order) return res.status(403).json({ error: 'Access denied to order chat' });

    const text = typeof req.body.text === 'string' ? req.body.text.trim().slice(0, 500) : '';
    if (!text) return res.status(400).json({ error: 'Message text cannot be empty' });

    const message = {
      senderRole: req.user.role,
      senderId: req.user.id,
      senderName: req.user.name || req.user.role,
      text,
      sentAt: new Date()
    };

    let chat = await Chat.findOne({ orderCode });
    if (!chat) {
      chat = await Chat.create({ orderCode, messages: [message] });
    } else {
      chat.messages.push(message);
      await chat.save();
    }

    const latest = chat.messages[chat.messages.length - 1];
    chatEvents.emit(orderCode, latest);
    return res.status(201).json(latest);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to post chat message' });
  }
});

// GET /api/orders/:orderCode/chat/stream — Real-time SSE stream for chat
app.get('/api/orders/:orderCode/chat/stream', optionalAuth, async (req, res) => {
  const orderCode = String(req.params.orderCode || '').toUpperCase();
  if (!req.user && req.query.token) {
    try {
      const payload = jwt.verify(req.query.token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
      req.user = { id: payload.sub, role: payload.role, name: payload.name };
    } catch (_) { }
  }

  const order = await canAccessOrderChat(req, orderCode);
  if (!order) {
    return res.status(403).json({ error: 'Access denied to order chat stream' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  const onMessage = (msg) => {
    if (!res.destroyed) res.write(`data: ${JSON.stringify(msg)}\n\n`);
  };

  chatEvents.on(orderCode, onMessage);
  const ping = setInterval(() => {
    if (!res.destroyed) res.write(': ping\n\n');
  }, 20000);

  res.once('close', () => {
    clearInterval(ping);
    chatEvents.off(orderCode, onMessage);
  });
});

// ─── Customer Wallet & Referral Engine Routes ──────────────────────────────

// GET /api/user/wallet — Wallet balance & recent transactions
app.get('/api/user/wallet', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('walletBalance');
    if (!user) return res.status(404).json({ error: 'User not found' });

    const transactions = await WalletTransaction.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .limit(10);

    return res.json({
      balance: user.walletBalance || 0,
      transactions
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch wallet' });
  }
});

// GET /api/user/referral — Own referral code & count
app.get('/api/user/referral', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('referralCode name');
    if (!user) return res.status(404).json({ error: 'User not found' });

    let referralCode = user.referralCode;
    if (!referralCode) {
      referralCode = 'TH' + crypto.randomBytes(3).toString('hex').toUpperCase();
      user.referralCode = referralCode;
      await user.save();
    }

    const referralCount = await User.countDocuments({ referredBy: user._id });
    return res.json({
      referralCode,
      referralCount,
      rewardPerReferral: 100
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch referral data' });
  }
});

// ─── PWA Web Push Notification Routes ──────────────────────────────────────

// GET /api/push/vapid-public-key — Public VAPID key for browser subscription
app.get('/api/push/vapid-public-key', (req, res) => {
  return res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || '' });
});

// POST /api/user/push-subscribe — Store push subscription on user profile
app.post('/api/user/push-subscribe', requireAuth, async (req, res) => {
  try {
    const subscription = req.body.subscription;
    if (!subscription || typeof subscription !== 'object') {
      return res.status(400).json({ error: 'Valid subscription object required' });
    }

    await User.findByIdAndUpdate(req.user.id, { pushSubscription: subscription });
    return res.json({ success: true, message: 'Push subscription active' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to save push subscription' });
  }
});

// GET /api/live/stream — Universal real-time SSE stream for ALL roles (Admin, Root Admin, Kitchen Owner, Delivery Partner, Customer, Guest)
app.get('/api/live/stream', optionalAuth, async (req, res) => {
  if (!req.user && req.query.token) {
    try {
      const payload = jwt.verify(String(req.query.token), process.env.JWT_SECRET, { algorithms: ['HS256'] });
      req.user = { id: payload.sub, role: payload.role, name: payload.name, isRootAdmin: Boolean(payload.isRootAdmin) };
    } catch (_) { }
  }

  let ping;
  let ownerKitchenIds = [];
  const refreshOwnerKitchens = async () => {
    if (req.user?.role === 'kitchen_owner') {
      try {
        const kitchens = await Restaurant.find({ ownerId: req.user.id }).select('_id').lean();
        ownerKitchenIds = kitchens.map((k) => String(k._id));
      } catch (_) { }
    }
  };

  await refreshOwnerKitchens();

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders?.();

  const send = (payload) => {
    if (!res.destroyed) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  send({
    type: 'connected',
    role: req.user?.role || 'guest',
    isRootAdmin: Boolean(req.user?.isRootAdmin),
    userId: req.user?.id || null
  });

  const onLive = async (evt) => {
    if (!evt || res.destroyed) return;
    const role = req.user?.role || 'guest';
    const userId = req.user?.id ? String(req.user.id) : '';

    if (evt.type === 'restaurant_updated' || evt.type === 'ad_updated') {
      if (evt.type === 'restaurant_updated' && role === 'kitchen_owner') await refreshOwnerKitchens();
      return send(evt);
    }

    if (evt.type === 'order_created' || evt.type === 'order_updated') {
      const order = evt.order;
      if (!order) return;
      if (role === 'admin') {
        return send(evt);
      }
      if (role === 'customer' && order.userId && String(order.userId) === userId) {
        return send(evt);
      }
      if (role === 'kitchen_owner' && ownerKitchenIds.includes(String(order.restaurantId || ''))) {
        return send(evt);
      }
      if (role === 'delivery_partner') {
        if (order.status === 'PREPARING' && !order.assignedPartnerId) {
          const { customerName, customerPhone, deliveryAddress, userId: _uid, ...safeSummary } = order;
          return send({ ...evt, order: safeSummary, deliveryScope: 'open' });
        }
        if (String(order.assignedPartnerId || '') === userId) {
          return send({ ...evt, deliveryScope: 'assigned' });
        }
      }
      return;
    }

    if (evt.type === 'order_deleted') {
      if (role === 'admin') return send(evt);
      if (role === 'customer' && evt.userId && String(evt.userId) === userId) return send(evt);
      if (role === 'kitchen_owner' && evt.restaurantId && ownerKitchenIds.includes(String(evt.restaurantId))) return send(evt);
      if (role === 'delivery_partner' && (!evt.assignedPartnerId || String(evt.assignedPartnerId) === userId)) return send(evt);
      return;
    }

    if (evt.type === 'user_updated') {
      if (role === 'admin' || (userId && String(evt.userId || '') === userId)) {
        return send(evt);
      }
      return;
    }

    if (evt.type === 'support_updated') {
      if (role === 'admin' || (userId && String(evt.userId || '') === userId)) {
        return send(evt);
      }
      return;
    }

    if (evt.type === 'notification') {
      if (userId && String(evt.userId || '') === userId) {
        return send(evt);
      }
    }
  };

  platformEvents.on('live', onLive);
  ping = setInterval(() => {
    if (!res.destroyed) res.write(': ping\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(ping);
    platformEvents.off('live', onLive);
  });
});

app.use('/api', createPlatformRouter({
  requireAuth,
  requireAdmin,
  requireRootAdmin,
  recordAudit,
  pushPersistentNotification,
  sanitizeImageUrl,
  broadcastPlatformEvent,
  broadcastOrderUpdate
}));

app.use((req, res) => {
  res.sendFile(REACT_INDEX);
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const statusCode = err.statusCode || err.status || 500;
  if (statusCode >= 500) {
    log('error', 'unhandled_request_error', {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      error: err.message
    });
  }

  return res.status(statusCode).json({
    error: statusCode >= 500 ? 'Internal server error' : err.message,
    requestId: req.requestId
  });
});

const PORT = Number(process.env.PORT) || 5000;
let server;

async function ensureRootAdmin() {
  try {
    if (process.env.NODE_ENV === 'test') return;
    const rootName = process.env.ROOT_ADMIN_NAME || 'MOHD LARAIB SIDDIQUI';
    const rootEmail = (process.env.ROOT_ADMIN_EMAIL || 'mlaraib219@gmail.com').trim().toLowerCase();

    const existingEmail = await User.findOne({ email: rootEmail });
    if (existingEmail) {
      await User.updateMany(
        { isRootAdmin: true, email: { $ne: rootEmail } },
        { $set: { isRootAdmin: false } }
      );
      existingEmail.name = rootName;
      existingEmail.role = 'admin';
      existingEmail.isRootAdmin = true;
      existingEmail.isApproved = true;
      await existingEmail.save();
      log('info', 'Verified single Root Admin account', { email: rootEmail, name: rootName });
    } else {
      const existingRoot = await User.findOne({ isRootAdmin: true }).select('email').lean();
      if (!existingRoot) {
        log('info', 'No Root Admin registered yet; first Root Admin must register with Root Admin hash password');
      }
    }
  } catch (err) {
    log('error', 'ensureRootAdmin failed', { error: err.message });
  }
}

async function startServer() {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      maxPoolSize: 50,
      minPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000
    });
    log('info', 'MongoDB connected');
    await ensureRootAdmin();
    server = app.listen(PORT, () => {
      log('info', 'TrueHomes server started', { port: PORT });
    });
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;
  } catch (err) {
    log('fatal', 'Database connection failed', { error: err.message });
    process.exit(1);
  }
}

async function shutdown(signal) {
  log('info', 'Shutdown initiated', { signal });
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  log('info', 'Shutdown complete');
  process.exit(0);
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  log('error', 'Unhandled promise rejection', {
    error: reason instanceof Error ? reason.message : String(reason)
  });
});

startServer();