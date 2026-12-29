const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const nodemailer = require('nodemailer');
const mongoose = require('mongoose');

const User = require('../models/User');
const Restaurant = require('../models/Restaurant');
const Order = require('../models/Order');
const Review = require('../models/Review');
const AuditLog = require('../models/AuditLog');
const SupportTicket = require('../models/SupportTicket');
const Notification = require('../models/Notification');
const OtpRecord = require('../models/OtpRecord');
const WalletTransaction = require('../models/WalletTransaction');
const BrandAd = require('../models/BrandAd');

const RESTAURANT_TEMPLATES = [
  {
    id: 'indian',
    name: 'Indian Restaurant',
    cuisines: ['North Indian', 'Biryani', 'Tandoor'],
    deliveryTime: 32,
    costForTwo: 450,
    offerText: 'FLAT ₹100 OFF',
    menu: [
      { name: 'Paneer Butter Masala', price: 249, category: 'Mains', isVeg: true, isBestseller: true, description: 'Creamy tomato gravy with soft paneer cubes' },
      { name: 'Dal Makhani', price: 219, category: 'Mains', isVeg: true, isBestseller: true, description: 'Slow-cooked black lentils in butter & cream' },
      { name: 'Garlic Naan', price: 59, category: 'Breads', isVeg: true, isBestseller: false, description: 'Tandoor-baked flatbread with roasted garlic' }
    ]
  },
  {
    id: 'fast-food',
    name: 'Fast Food Restaurant',
    cuisines: ['Burgers', 'Wraps', 'Fries'],
    deliveryTime: 22,
    costForTwo: 300,
    offerText: 'COMBO DEALS',
    menu: [
      { name: 'Crispy Veg Smash Burger', price: 149, category: 'Burgers', isVeg: true, isBestseller: true, description: 'Double crispy patty with chipotle mayo' },
      { name: 'Peri Peri Loaded Fries', price: 119, category: 'Sides', isVeg: true, isBestseller: true, description: 'Golden fries tossed in peri-peri spice' }
    ]
  },
  {
    id: 'pizza',
    name: 'Pizza Restaurant',
    cuisines: ['Pizza', 'Italian', 'Pasta'],
    deliveryTime: 28,
    costForTwo: 500,
    offerText: '20% OFF',
    menu: [
      { name: 'Margherita Woodfired Pizza', price: 249, category: 'Pizzas', isVeg: true, isBestseller: true, description: 'San Marzano tomato, fresh basil & mozzarella' },
      { name: 'Farmhouse Feast Pizza', price: 329, category: 'Pizzas', isVeg: true, isBestseller: false, description: 'Bell peppers, olives, sweet corn & mushrooms' }
    ]
  },
  {
    id: 'chinese',
    name: 'Chinese Restaurant',
    cuisines: ['Chinese', 'Asian', 'Noodles'],
    deliveryTime: 26,
    costForTwo: 380,
    offerText: 'FREE SPRING ROLLS',
    menu: [
      { name: 'Veg Hakka Noodles', price: 189, category: 'Noodles', isVeg: true, isBestseller: true, description: 'Wok-tossed noodles with crisp seasonal veggies' },
      { name: 'Crispy Chilli Paneer', price: 229, category: 'Starters', isVeg: true, isBestseller: true, description: 'Cottage cheese tossed in spicy soy-chilli glaze' }
    ]
  },
  {
    id: 'south-indian',
    name: 'South Indian Restaurant',
    cuisines: ['South Indian', 'Dosa', 'Idli'],
    deliveryTime: 24,
    costForTwo: 260,
    offerText: 'FRESH FILTER COFFEE',
    menu: [
      { name: 'Masala Dosa', price: 139, category: 'Dosa', isVeg: true, isBestseller: true, description: 'Crispy crepe with spiced potato filling & chutneys' },
      { name: 'Steamed Idli Sambar (3 pcs)', price: 99, category: 'Breakfast', isVeg: true, isBestseller: false, description: 'Fluffy rice cakes with piping hot sambar' }
    ]
  },
  {
    id: 'cafe',
    name: 'Cafe',
    cuisines: ['Cafe', 'Coffee', 'Sandwiches'],
    deliveryTime: 20,
    costForTwo: 350,
    offerText: 'BREW & BITE',
    menu: [
      { name: 'Iced Caramel Latte', price: 159, category: 'Beverages', isVeg: true, isBestseller: true, description: 'Double espresso over chilled milk & caramel' },
      { name: 'Grilled Pesto Panini', price: 189, category: 'Sandwiches', isVeg: true, isBestseller: false, description: 'Toasted sourdough with basil pesto & mozzarella' }
    ]
  },
  {
    id: 'bakery',
    name: 'Bakery',
    cuisines: ['Bakery', 'Cakes', 'Pastries'],
    deliveryTime: 25,
    costForTwo: 320,
    offerText: 'FRESHLY BAKED',
    menu: [
      { name: 'Belgian Chocolate Truffle Pastry', price: 149, category: 'Pastries', isVeg: true, isBestseller: true, description: 'Rich dark chocolate ganache sponge' },
      { name: 'Butter Croissant (2 pcs)', price: 139, category: 'Viennoiserie', isVeg: true, isBestseller: false, description: 'Flaky French-style butter croissants' }
    ]
  },
  {
    id: 'dessert',
    name: 'Dessert Shop',
    cuisines: ['Desserts', 'Ice Cream', 'Waffles'],
    deliveryTime: 20,
    costForTwo: 280,
    offerText: 'SWEET TREAT',
    menu: [
      { name: 'Triple Chocolate Waffle', price: 179, category: 'Waffles', isVeg: true, isBestseller: true, description: 'Warm Belgian waffle drizzled with three chocolates' },
      { name: 'Gulab Jamun Tub (4 pcs)', price: 119, category: 'Indian Sweets', isVeg: true, isBestseller: false, description: 'Warm cardamom-scented khoya dumplings' }
    ]
  },
  {
    id: 'cloud-kitchen',
    name: 'Cloud Kitchen',
    cuisines: ['Thalis', 'Homestyle', 'Healthy'],
    deliveryTime: 28,
    costForTwo: 300,
    offerText: 'HOME STYLE',
    menu: [
      { name: 'Homestyle Comfort Thali', price: 199, category: 'Thalis', isVeg: true, isBestseller: true, description: 'Dal, seasonal sabzi, 3 phulkas, rice & raita' },
      { name: 'Rajma Chawal Bowl', price: 159, category: 'Bowls', isVeg: true, isBestseller: true, description: 'Slow-simmered kidney beans over steamed basmati' }
    ]
  },
  {
    id: 'custom',
    name: 'Custom Restaurant',
    cuisines: ['Homestyle'],
    deliveryTime: 30,
    costForTwo: 350,
    offerText: 'SPECIAL OFFER',
    menu: []
  }
];

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

function isValidStrictPhone(phone) {
  const cleaned = String(phone || '').replace(/[\s()-]/g, '');
  return /^(?:\+91)?[6-9]\d{9}$/.test(cleaned) || /^\+[1-9]\d{7,14}$/.test(cleaned);
}

async function hasValidEmailMx(email) {
  const domain = String(email.split('@')[1] || '').toLowerCase();
  if (!domain) return false;
  if (process.env.NODE_ENV === 'test' && (domain === 'example.com' || domain === 'truehomes.test')) {
    return true;
  }
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 3000))
    ]);
    return Array.isArray(records) && records.length > 0;
  } catch (_) {
    return false;
  }
}

async function dispatchEmailOtp(email, otp) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return false;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: 'TrueHomes Verification OTP',
    text: `Your TrueHomes verification OTP is ${otp}. Valid for 5 minutes.`
  });
  return true;
}

async function dispatchSmsOtp(phone, otp) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;
  if (!sid || !token || !from || !phone) return false;
  const cleaned = String(phone).replace(/[\s()-]/g, '');
  const to = cleaned.startsWith('+') ? cleaned : `+91${cleaned}`;
  const body = new URLSearchParams({
    To: to,
    From: from,
    Body: `Your TrueHomes verification OTP is ${otp}. Valid for 5 minutes.`
  });
  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  return res.ok;
}

module.exports = function createPlatformRouter({
  requireAuth,
  requireAdmin,
  requireRootAdmin,
  recordAudit,
  pushPersistentNotification,
  sanitizeImageUrl,
  broadcastPlatformEvent = () => {},
  broadcastOrderUpdate = () => {}
}) {
  const router = express.Router();

  // ── 1. Root Admin Advanced Analytics (100% real DB records) ──
  router.get('/root/analytics', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      const [users, restaurants, orders, tickets] = await Promise.all([
        User.find().select('role isApproved isSuspended createdAt').lean(),
        Restaurant.find().select('name approvalStatus isOpen rating reviewCount').lean(),
        Order.find().select('userId restaurantId restaurantName grandTotal status paymentStatus paymentMethod createdAt').lean(),
        SupportTicket.find().select('userId category status restaurantId assignedPartnerId createdAt resolvedAt').lean()
      ]);

      const totalUsers = users.length;
      const totalAdmins = users.filter((u) => u.role === 'admin').length;
      const totalKitchenOwners = users.filter((u) => u.role === 'kitchen_owner').length;
      const totalCustomers = users.filter((u) => u.role === 'customer').length;
      const totalDeliveryPartners = users.filter((u) => u.role === 'delivery_partner').length;
      const activeUsers = users.filter((u) => u.isApproved && !u.isSuspended).length;
      const inactiveUsers = totalUsers - activeUsers;

      const totalKitchens = restaurants.length;
      const totalOrders = orders.length;
      const completedOrders = orders.filter((o) => o.status === 'DELIVERED').length;
      const cancelledOrders = orders.filter((o) => o.status === 'CANCELLED').length;
      const pendingOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
      const activeDeliveries = orders.filter((o) => o.status === 'OUT_FOR_DELIVERY').length;
      const totalRevenue = orders
        .filter((o) => o.status !== 'CANCELLED')
        .reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0);

      // Customer activity: ordered vs never ordered
      const orderedUserIds = new Set(orders.filter((o) => o.userId).map((o) => String(o.userId)));
      const customersWhoOrdered = users.filter((u) => u.role === 'customer' && orderedUserIds.has(String(u._id))).length;
      const customersNeverOrdered = Math.max(0, totalCustomers - customersWhoOrdered);

      // Daily order & revenue trends (last 7 days)
      const dayBuckets = {};
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        dayBuckets[d] = { date: d, orders: 0, revenue: 0 };
      }
      for (const o of orders) {
        const d = o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 10) : null;
        if (d && dayBuckets[d]) {
          dayBuckets[d].orders += 1;
          if (o.status !== 'CANCELLED') dayBuckets[d].revenue += Number(o.grandTotal) || 0;
        }
      }

      // Kitchen performance
      const kitchenPerfMap = {};
      for (const o of orders) {
        const name = o.restaurantName || 'Unknown';
        if (!kitchenPerfMap[name]) kitchenPerfMap[name] = { name, orders: 0, revenue: 0 };
        kitchenPerfMap[name].orders += 1;
        if (o.status !== 'CANCELLED') kitchenPerfMap[name].revenue += Number(o.grandTotal) || 0;
      }

      // Order status distribution
      const statusCounts = {};
      for (const o of orders) {
        statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
      }

      // Pain point breakdown & resolution analytics
      const painPointCounts = {};
      const userTicketCounts = {};
      let resolvedTotalMinutes = 0;
      let resolvedWithTimeCount = 0;
      let pendingComplaints = 0;
      let resolvedComplaints = 0;
      let escalatedComplaints = 0;
      let kitchenComplaints = 0;
      let deliveryComplaints = 0;

      for (const t of tickets) {
        painPointCounts[t.category] = (painPointCounts[t.category] || 0) + 1;
        if (t.userId) userTicketCounts[String(t.userId)] = (userTicketCounts[String(t.userId)] || 0) + 1;
        if (t.status === 'RESOLVED') {
          resolvedComplaints += 1;
          if (t.resolvedAt && t.createdAt) {
            resolvedTotalMinutes += Math.max(1, (new Date(t.resolvedAt) - new Date(t.createdAt)) / 60000);
            resolvedWithTimeCount += 1;
          }
        } else if (t.status === 'ESCALATED') {
          escalatedComplaints += 1;
          pendingComplaints += 1;
        } else {
          pendingComplaints += 1;
        }
        if (t.restaurantId || ['Food Quality Issues', 'Missing Items', 'Incorrect Order', 'Restaurant Unavailability'].includes(t.category)) {
          kitchenComplaints += 1;
        }
        if (t.assignedPartnerId || ['Late Delivery', 'Delivery Partner Communication'].includes(t.category)) {
          deliveryComplaints += 1;
        }
      }

      const sortedPainPoints = Object.entries(painPointCounts)
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count);
      const repeatComplaints = Object.values(userTicketCounts).filter((c) => c > 1).length;
      const avgResolutionMinutes = resolvedWithTimeCount ? Math.round(resolvedTotalMinutes / resolvedWithTimeCount) : 0;

      return res.json({
        overview: {
          totalUsers,
          totalAdmins,
          totalKitchenOwners,
          totalCustomers,
          totalDeliveryPartners,
          activeUsers,
          inactiveUsers,
          totalKitchens,
          totalOrders,
          completedOrders,
          pendingOrders,
          cancelledOrders,
          totalRevenue,
          activeDeliveries
        },
        charts: {
          userDistribution: [
            { label: 'Customers', value: totalCustomers },
            { label: 'Kitchen Owners', value: totalKitchenOwners },
            { label: 'Delivery Partners', value: totalDeliveryPartners },
            { label: 'Admins', value: totalAdmins }
          ],
          dailyTrends: Object.values(dayBuckets),
          kitchenPerformance: Object.values(kitchenPerfMap).sort((a, b) => b.revenue - a.revenue).slice(0, 8),
          deliveryPerformance: {
            completed: completedOrders,
            pending: pendingOrders,
            cancelled: cancelledOrders
          },
          customerActivity: {
            ordered: customersWhoOrdered,
            neverOrdered: customersNeverOrdered
          },
          orderStatusDistribution: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
          painPoints: sortedPainPoints,
          painPointSummary: {
            total: tickets.length,
            pending: pendingComplaints,
            resolved: resolvedComplaints,
            escalated: escalatedComplaints,
            avgResolutionMinutes,
            repeatComplaints,
            kitchenComplaints,
            deliveryComplaints,
            mostFrequentCategory: sortedPainPoints[0]?.category || 'None'
          }
        }
      });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to compute root analytics' });
    }
  });

  // ── 2. Root Admin Paginated & Filterable Records ──
  router.get('/root/records', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      const entity = String(req.query.entity || 'customers');
      const search = String(req.query.search || '').trim();
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(50, Math.max(5, Number(req.query.limit) || 15));
      const skip = (page - 1) * limit;
      const rx = search ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;

      if (['admins', 'kitchen_owners', 'customers', 'delivery_partners'].includes(entity)) {
        const roleMap = {
          admins: 'admin',
          kitchen_owners: 'kitchen_owner',
          customers: 'customer',
          delivery_partners: 'delivery_partner'
        };
        const q = { role: roleMap[entity] };
        if (rx) q.$or = [{ name: rx }, { email: rx }, { phone: rx }];
        const [items, total] = await Promise.all([
          User.find(q).select('-passwordHash').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
          User.countDocuments(q)
        ]);
        return res.json({ items, total, page, totalPages: Math.ceil(total / limit) || 1 });
      }

      if (entity === 'restaurants') {
        const q = rx ? { $or: [{ name: rx }, { location: rx }] } : {};
        const [items, total] = await Promise.all([
          Restaurant.find(q).sort({ _id: -1 }).skip(skip).limit(limit).lean(),
          Restaurant.countDocuments(q)
        ]);
        return res.json({ items, total, page, totalPages: Math.ceil(total / limit) || 1 });
      }

      if (entity === 'orders' || entity === 'payments') {
        const q = rx ? { $or: [{ orderCode: rx }, { customerName: rx }, { restaurantName: rx }] } : {};
        if (entity === 'payments') q.paymentMethod = { $exists: true };
        const [items, total] = await Promise.all([
          Order.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
          Order.countDocuments(q)
        ]);
        return res.json({ items, total, page, totalPages: Math.ceil(total / limit) || 1 });
      }

      return res.status(400).json({ error: 'Unknown entity type' });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load records' });
    }
  });

  // ── 3. Root Admin Restaurant Templates & Kitchen Creation ──
  router.get('/root/restaurant-templates', requireAuth, requireRootAdmin, (req, res) => {
    return res.json(RESTAURANT_TEMPLATES);
  });

  router.post('/root/kitchens', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
      if (name.length < 2) return res.status(400).json({ error: 'Kitchen name required (min 2 chars)' });

      const tpl = RESTAURANT_TEMPLATES.find((t) => t.id === req.body.templateId);
      const rawCuisines = Array.isArray(req.body.cuisines)
        ? req.body.cuisines
        : String(req.body.cuisines || (tpl ? tpl.cuisines.join(',') : 'Homestyle')).split(',');
      const cuisines = rawCuisines.map((c) => String(c).trim()).filter(Boolean).slice(0, 8);

      const menu = Array.isArray(req.body.menu) && req.body.menu.length
        ? req.body.menu
        : (tpl ? tpl.menu : []);

      const restaurant = await Restaurant.create({
        name,
        cuisines: cuisines.length ? cuisines : ['Homestyle'],
        deliveryTime: Math.min(90, Math.max(10, Number(req.body.deliveryTime) || tpl?.deliveryTime || 30)),
        costForTwo: Math.min(5000, Math.max(50, Number(req.body.costForTwo) || tpl?.costForTwo || 350)),
        location: String(req.body.location || 'Indirapuram, Ghaziabad').trim().slice(0, 80),
        offerText: String(req.body.offerText || tpl?.offerText || 'FLAT ₹100 OFF').trim().slice(0, 40),
        image: sanitizeImageUrl(req.body.image, cuisines, name),
        approvalStatus: 'approved',
        isOpen: req.body.isOpen !== false,
        menu
      });

      await recordAudit(req, 'ROOT_CREATE_KITCHEN', 'Restaurant', restaurant._id, `Created "${restaurant.name}" via template "${req.body.templateId || 'custom'}"`);
      broadcastPlatformEvent('restaurant_updated', { action: 'created_from_template', restaurantId: String(restaurant._id) });
      return res.status(201).json(restaurant);
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Failed to create kitchen' });
    }
  });

  // ── 4. Root Admin Audit Logs ──
  router.get('/admin/audit-logs', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
      return res.json(logs);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load audit logs' });
    }
  });

  router.delete('/admin/audit-logs/:id', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid audit log ID' });
      const deleted = await AuditLog.findByIdAndDelete(req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Audit log not found' });
      return res.json({ message: 'Audit log entry deleted', id: deleted._id });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete audit log' });
    }
  });

  // ── 5. Automatic Live Order Tracking (No Manual Code Required!) ──
  router.get('/orders/my/active-tracking', requireAuth, async (req, res) => {
    try {
      let order = await Order.findOne({
        userId: req.user.id,
        status: { $nin: ['DELIVERED', 'CANCELLED'] }
      }).sort({ createdAt: -1 }).lean();

      if (!order) {
        order = await Order.findOne({ userId: req.user.id }).sort({ createdAt: -1 }).lean();
      }
      if (!order) {
        return res.status(404).json({ error: 'No orders found for your account yet' });
      }
      const restaurant = await Restaurant.findById(order.restaurantId).select('name location').lean();
      return res.json({
        ...order,
        restaurantLocation: restaurant?.location || 'Kitchen Location'
      });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load automatic live tracking' });
    }
  });

  // ── 6. Customer Support & Pain Point Analysis ──
  router.post('/support/tickets', requireAuth, async (req, res) => {
    try {
      const category = String(req.body.category || '').trim();
      const subject = String(req.body.subject || '').trim().slice(0, 120);
      const description = String(req.body.description || '').trim().slice(0, 1000);
      if (!SupportTicket.PAIN_POINT_CATEGORIES.includes(category)) {
        return res.status(400).json({ error: 'Please choose a valid issue category' });
      }
      if (subject.length < 3 || description.length < 5) {
        return res.status(400).json({ error: 'Subject and detailed description are required' });
      }
      const orderCodeClean = String(req.body.orderCode || '').trim().toUpperCase();
      let linkedOrder = null;
      if (orderCodeClean) {
        linkedOrder = await Order.findOne({ orderCode: orderCodeClean }).select('restaurantId assignedPartnerId').lean();
      }
      let screenshotUrl = sanitizeImageUrl(req.body.screenshotUrl);
      if (typeof req.body.screenshotData === 'string' && req.body.screenshotData) {
        const match = req.body.screenshotData.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
        if (!match) return res.status(400).json({ error: 'Valid PNG, JPEG, or WebP screenshot required' });
        const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
        const buf = Buffer.from(match[2], 'base64');
        if (buf.length > 1024 * 1024) return res.status(400).json({ error: 'Screenshot must be under 1 MB' });
        const dir = path.join(__dirname, '..', 'public', 'uploads', 'support');
        fs.mkdirSync(dir, { recursive: true });
        const fname = `ticket_${req.user.id}_${Date.now()}.${ext}`;
        fs.writeFileSync(path.join(dir, fname), buf);
        screenshotUrl = `/uploads/support/${fname}`;
      }
      const ticketCode = 'SUP-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      const ticket = await SupportTicket.create({
        ticketCode,
        userId: req.user.id,
        customerName: req.user.name || 'Customer',
        customerEmail: req.user.email || '',
        orderCode: orderCodeClean,
        restaurantId: linkedOrder?.restaurantId || null,
        assignedPartnerId: linkedOrder?.assignedPartnerId || null,
        category,
        subject,
        description,
        screenshotUrl,
        requestType: ['complaint', 'cancellation', 'refund', 'appeal', 'general'].includes(req.body.requestType) ? req.body.requestType : 'complaint',
        messages: [{ senderRole: req.user.role, senderName: req.user.name || 'Customer', text: description }]
      });
      return res.status(201).json(ticket);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to create support ticket' });
    }
  });

  router.get('/support/tickets/my', requireAuth, async (req, res) => {
    try {
      const tickets = await SupportTicket.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(30).lean();
      return res.json(tickets);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load support tickets' });
    }
  });

  router.post('/support/tickets/:id/messages', requireAuth, async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid ticket ID' });
      const text = String(req.body.text || '').trim().slice(0, 600);
      if (!text) return res.status(400).json({ error: 'Message text required' });

      const ticket = await SupportTicket.findById(req.params.id);
      if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
      if (req.user.role !== 'admin' && String(ticket.userId) !== String(req.user.id)) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      ticket.messages.push({ senderRole: req.user.role, senderName: req.user.name || req.user.role, text });
      if (req.user.role === 'admin' && ticket.status === 'OPEN') ticket.status = 'IN_PROGRESS';
      await ticket.save();
      return res.json(ticket);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to send ticket reply' });
    }
  });

  router.get('/admin/support/tickets', requireAuth, requireAdmin, async (req, res) => {
    try {
      const q = {};
      if (req.query.status && req.query.status !== 'ALL') q.status = req.query.status;
      if (req.query.category && req.query.category !== 'ALL') q.category = req.query.category;
      const days = Number(req.query.days);
      if (Number.isFinite(days) && days > 0) {
        q.createdAt = { $gte: new Date(Date.now() - days * 86400000) };
      }
      const tickets = await SupportTicket.find(q).sort({ createdAt: -1 }).limit(100).lean();
      return res.json(tickets);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load support tickets' });
    }
  });

  router.patch('/admin/support/tickets/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid ticket ID' });
      const status = String(req.body.status || '').toUpperCase();
      if (!['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ESCALATED'].includes(status)) {
        return res.status(400).json({ error: 'Invalid ticket status' });
      }
      const update = { status };
      if (status === 'RESOLVED') update.resolvedAt = new Date();
      const ticket = await SupportTicket.findByIdAndUpdate(req.params.id, update, { new: true });
      if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
      await pushPersistentNotification(
        ticket.userId,
        'customer',
        `Support Ticket ${ticket.ticketCode} Updated`,
        `Your ticket "${ticket.subject}" is now ${status}.`,
        'support',
        ticket.orderCode
      );
      await recordAudit(req, 'UPDATE_SUPPORT_TICKET', 'SupportTicket', ticket._id, `Status set to ${status}`);
      return res.json(ticket);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to update support ticket' });
    }
  });

  router.post('/admin/support/tickets/:id/instant-refund', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid ticket ID' });
      const ticket = await SupportTicket.findById(req.params.id);
      if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

      let amount = Math.round(Number(req.body?.amount) || 0);
      let linkedOrder = null;
      if (ticket.orderCode) {
        linkedOrder = await Order.findOne({ orderCode: ticket.orderCode });
        if (!amount && linkedOrder) {
          amount = Math.round(Number(linkedOrder.grandTotal) || 0);
        }
      }
      if (!Number.isFinite(amount) || amount < 1 || amount > 10000) {
        return res.status(400).json({ error: 'Valid refund amount (₹1–₹10,000) is required' });
      }

      await User.findByIdAndUpdate(ticket.userId, { $inc: { walletBalance: amount } });
      await WalletTransaction.create({
        userId: ticket.userId,
        type: 'REFUND',
        amount,
        orderId: linkedOrder?._id || null,
        orderCode: ticket.orderCode || '',
        description: `Instant wallet refund for ticket ${ticket.ticketCode}`
      });

      if (linkedOrder && linkedOrder.paymentStatus !== 'REFUNDED') {
        linkedOrder.paymentStatus = 'REFUNDED';
        await linkedOrder.save();
        broadcastOrderUpdate(linkedOrder);
      }

      ticket.status = 'RESOLVED';
      ticket.refundAmount = amount;
      ticket.resolvedAt = new Date();
      ticket.messages.push({
        senderRole: req.user.isRootAdmin ? 'root_admin' : 'admin',
        senderName: req.user.name || 'Support',
        text: `Instant wallet refund of ₹${amount} credited to your TrueHomes Wallet.`
      });
      await ticket.save();

      await pushPersistentNotification(
        ticket.userId,
        'customer',
        `💸 Instant Refund ₹${amount} Credited`,
        `Your support ticket ${ticket.ticketCode} has been resolved with ₹${amount} added to your wallet.`,
        'refund',
        ticket.orderCode
      );
      await recordAudit(req, 'INSTANT_WALLET_REFUND', 'SupportTicket', ticket._id, `Refunded ₹${amount} for ${ticket.ticketCode}`);
      return res.json({ message: `₹${amount} instant wallet refund credited`, ticket });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to process instant refund' });
    }
  });

  router.delete('/admin/support/tickets/:id', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid ticket ID' });
      const deleted = await SupportTicket.findByIdAndDelete(req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Ticket not found' });
      await recordAudit(req, 'ROOT_DELETE_TICKET', 'SupportTicket', deleted._id, `Deleted support ticket ${deleted.ticketCode}`);
      broadcastPlatformEvent('support_updated', { action: 'deleted', ticketId: String(deleted._id), userId: String(deleted.userId || '') });
      return res.json({ message: `Support ticket ${deleted.ticketCode} deleted`, ticketId: deleted._id });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete support ticket' });
    }
  });

  // ── 7. Persistent Notifications (Count Resets to 0 on Read) ──
  router.get('/notifications/my', requireAuth, async (req, res) => {
    try {
      const items = await Notification.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(30).lean();
      const unreadCount = items.filter((n) => !n.read).length;
      return res.json({ notifications: items, unreadCount });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load notifications' });
    }
  });

  router.patch('/notifications/read-all', requireAuth, async (req, res) => {
    try {
      await Notification.updateMany({ userId: req.user.id, read: false }, { $set: { read: true } });
      return res.json({ unreadCount: 0, success: true });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to mark notifications read' });
    }
  });

  router.delete('/notifications/clear', requireAuth, async (req, res) => {
    try {
      await Notification.deleteMany({ userId: req.user.id });
      return res.json({ unreadCount: 0, notifications: [] });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to clear notifications' });
    }
  });

  // ── 8. OTP Verification System (Hashed OTPs, 5m Expiry, 30s Cooldown, Max 5 Attempts) ──
  router.post('/auth/otp/send', async (req, res) => {
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      const phone = String(req.body.phone || '').trim();
      const purpose = req.body.purpose === 'first_login' ? 'first_login' : 'register';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Valid email address required' });
      }
      if (!(await hasValidEmailMx(email))) {
        return res.status(400).json({ error: 'Email domain cannot receive mail (no valid MX records found)' });
      }
      if (phone && !isValidStrictPhone(phone)) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number or E.164 international number' });
      }
      if (purpose === 'register') {
        const existingEmail = await User.findOne({ email }).select('_id').lean();
        if (existingEmail) return res.status(409).json({ error: 'Email is already registered' });
        if (phone) {
          const existingPhone = await User.findOne({ phone }).select('_id').lean();
          if (existingPhone) return res.status(409).json({ error: 'Mobile number is already registered' });
        }
      }

      const recent = await OtpRecord.findOne({ email, purpose }).sort({ createdAt: -1 }).lean();
      if (recent && recent.resendAfter && new Date(recent.resendAfter) > new Date()) {
        return res.status(429).json({ error: 'Please wait 30 seconds before requesting another OTP' });
      }

      const emailOtp = String(Math.floor(100000 + Math.random() * 900000));
      const phoneOtp = String(Math.floor(100000 + Math.random() * 900000));

      await OtpRecord.create({
        email,
        phone,
        emailOtpHash: hashOtp(emailOtp),
        phoneOtpHash: hashOtp(phoneOtp),
        purpose,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        resendAfter: new Date(Date.now() + 30 * 1000)
      });

      let emailSentLive = false;
      let smsSentLive = false;
      try { emailSentLive = await dispatchEmailOtp(email, emailOtp); } catch (_) {}
      try { smsSentLive = await dispatchSmsOtp(phone, phoneOtp); } catch (_) {}

      const response = {
        message: 'OTP sent to email and mobile number',
        expiresInSeconds: 300,
        delivery: { email: emailSentLive ? 'smtp' : 'preview', sms: smsSentLive ? 'twilio' : 'preview' }
      };
      if (!emailSentLive && !smsSentLive && process.env.NODE_ENV !== 'production') {
        response.devOtpPreview = { emailOtp, phoneOtp };
      } else if (!emailSentLive && !smsSentLive && !process.env.SMTP_HOST && !process.env.TWILIO_ACCOUNT_SID) {
        response.devOtpPreview = { emailOtp, phoneOtp };
      }
      return res.json(response);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to generate OTP' });
    }
  });

  router.post('/auth/otp/verify', async (req, res) => {
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      const emailOtp = String(req.body.emailOtp || '').trim();
      const phoneOtp = String(req.body.phoneOtp || '').trim();
      const purpose = req.body.purpose === 'first_login' ? 'first_login' : 'register';

      const record = await OtpRecord.findOne({ email, purpose, verified: false }).sort({ createdAt: -1 });
      if (!record) return res.status(400).json({ error: 'No pending OTP found. Please request a new OTP.' });
      if (new Date(record.expiresAt) < new Date()) return res.status(400).json({ error: 'OTP expired. Please request a new one.' });
      if (record.attempts >= 5) return res.status(429).json({ error: 'Too many invalid OTP attempts. Request a new OTP.' });

      record.attempts += 1;
      const emailValid = hashOtp(emailOtp) === record.emailOtpHash;
      const phoneValid = !record.phoneOtpHash || !phoneOtp || hashOtp(phoneOtp) === record.phoneOtpHash;
      if (!emailValid || !phoneValid) {
        await record.save();
        return res.status(400).json({ error: 'Invalid OTP code' });
      }

      record.verified = true;
      await record.save();
      await User.updateOne({ email }, { $set: { otpVerified: true } });
      return res.json({ verified: true, message: 'Email and mobile OTP verified successfully' });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to verify OTP' });
    }
  });

  // ── 9. Profile Image Upload (All Roles) ──
  router.post('/user/avatar', requireAuth, async (req, res) => {
    try {
      const dataUrl = String(req.body.imageData || '');
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return res.status(400).json({ error: 'Valid PNG, JPEG, or WebP image required' });
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 1024 * 1024) {
        return res.status(400).json({ error: 'Image size must be under 1 MB' });
      }
      const dir = path.join(__dirname, '..', 'public', 'uploads', 'avatars');
      fs.mkdirSync(dir, { recursive: true });
      const filename = `avatar_${req.user.id}_${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(dir, filename), buffer);
      const avatarUrl = `/uploads/avatars/${filename}`;
      await User.findByIdAndUpdate(req.user.id, { avatar: avatarUrl });
      return res.json({ avatar: avatarUrl, message: 'Profile photo updated!' });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to upload profile photo' });
    }
  });

  router.delete('/user/avatar', requireAuth, async (req, res) => {
    try {
      await User.findByIdAndUpdate(req.user.id, { avatar: '' });
      return res.json({ avatar: '', message: 'Profile photo removed' });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to remove profile photo' });
    }
  });

  // ── 10. Root Admin Production Readiness Status (No Secrets Exposed) ──
  router.get('/root/system-readiness', requireAuth, requireRootAdmin, (req, res) => {
    return res.json({
      nodeEnv: process.env.NODE_ENV || 'development',
      database: mongoose.connection.readyState === 1,
      emailOtp: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
      smsOtp: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER),
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      webPush: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
      rootSecret: Boolean(process.env.ROOT_ADMIN_SECRET_HASH)
    });
  });

  // ── 11. Root Admin Bulk Delete (Select Multiple / Select All) ──
  router.post('/root/bulk-delete', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      const entity = String(req.body?.entity || '').toLowerCase();
      const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const validIds = [...new Set(rawIds.map(String))].filter((id) => mongoose.Types.ObjectId.isValid(id)).slice(0, 100);
      if (!validIds.length) {
        return res.status(400).json({ error: 'Select at least one valid record to delete' });
      }

      let deletedCount = 0;
      let deletedIds = [];

      if (['users', 'admins', 'customers', 'kitchen_owners', 'delivery_partners'].includes(entity)) {
        const targets = await User.find({
          _id: { $in: validIds, $ne: req.user.id },
          isRootAdmin: { $ne: true }
        }).select('_id').lean();
        deletedIds = targets.map((t) => String(t._id));
        if (deletedIds.length) {
          const objIds = deletedIds.map((id) => new mongoose.Types.ObjectId(id));
          await User.deleteMany({ _id: { $in: objIds } });
          await Promise.all([
            WalletTransaction.deleteMany({ userId: { $in: objIds } }),
            Notification.deleteMany({ userId: { $in: objIds } }),
            SupportTicket.deleteMany({ userId: { $in: objIds } }),
            Review.deleteMany({ userId: { $in: objIds } }),
            Order.deleteMany({ userId: { $in: objIds } }),
            Restaurant.updateMany({ ownerId: { $in: objIds } }, { $set: { ownerId: null } })
          ]);
          deletedCount = deletedIds.length;
          broadcastPlatformEvent('user_updated', { action: 'bulk_deleted', count: deletedCount });
        }
      } else if (['orders', 'payments'].includes(entity)) {
        const targets = await Order.find({ _id: { $in: validIds } }).select('_id orderCode userId restaurantId assignedPartnerId').lean();
        deletedIds = targets.map((t) => String(t._id));
        if (deletedIds.length) {
          await Order.deleteMany({ _id: { $in: deletedIds } });
          deletedCount = deletedIds.length;
          targets.forEach((t) => {
            broadcastPlatformEvent('order_deleted', {
              orderId: String(t._id),
              orderCode: t.orderCode,
              userId: t.userId ? String(t.userId) : null,
              restaurantId: t.restaurantId ? String(t.restaurantId) : null,
              assignedPartnerId: t.assignedPartnerId ? String(t.assignedPartnerId) : null
            });
          });
        }
      } else if (entity === 'restaurants') {
        const targets = await Restaurant.find({ _id: { $in: validIds } }).select('_id').lean();
        deletedIds = targets.map((t) => String(t._id));
        if (deletedIds.length) {
          await Restaurant.deleteMany({ _id: { $in: deletedIds } });
          deletedCount = deletedIds.length;
          broadcastPlatformEvent('restaurant_updated', { action: 'bulk_deleted', count: deletedCount });
        }
      } else if (entity === 'tickets') {
        const targets = await SupportTicket.find({ _id: { $in: validIds } }).select('_id').lean();
        deletedIds = targets.map((t) => String(t._id));
        if (deletedIds.length) {
          await SupportTicket.deleteMany({ _id: { $in: deletedIds } });
          deletedCount = deletedIds.length;
          broadcastPlatformEvent('support_updated', { action: 'bulk_deleted', count: deletedCount });
        }
      } else if (entity === 'audit_logs') {
        const result = await AuditLog.deleteMany({ _id: { $in: validIds } });
        deletedCount = result.deletedCount || 0;
        deletedIds = validIds;
      } else {
        return res.status(400).json({ error: 'Unsupported bulk delete entity' });
      }

      await recordAudit(req, 'ROOT_BULK_DELETE', entity, deletedIds.join(',').slice(0, 120), `Bulk deleted ${deletedCount} ${entity} records`);
      return res.json({
        message: `Permanently deleted ${deletedCount} ${entity.replace('_', ' ')} record(s)`,
        deletedCount,
        entity,
        deletedIds
      });
    } catch (err) {
      return res.status(500).json({ error: 'Bulk delete failed' });
    }
  });

  // ── 12. Brand Advertising & Sponsored Placements ──
  const sanitizeAdUrl = (raw) => {
    const val = String(raw || '').trim();
    if (!val) return '';
    try {
      const parsed = new URL(val);
      if (['http:', 'https:'].includes(parsed.protocol)) return val.slice(0, 300);
    } catch (_) { }
    return '';
  };

  const VALID_PLACEMENTS = ['HERO_BANNER', 'FEED_SPONSORED', 'CART_UPSELL', 'SEARCH_SPONSORED', 'TRACKER_JOURNEY', 'DEAL_OF_THE_DAY'];
  const VALID_DAYPARTS = ['ALL', 'LUNCH', 'DINNER'];
  const parseKeywords = (raw) => {
    const arr = Array.isArray(raw) ? raw : String(raw || '').split(',');
    return arr.map((k) => String(k).trim().toLowerCase().slice(0, 30)).filter(Boolean).slice(0, 10);
  };

  router.get('/ads/active', async (req, res) => {
    try {
      const filter = { status: 'ACTIVE' };
      if (req.query.placement && VALID_PLACEMENTS.includes(String(req.query.placement))) {
        filter.placement = String(req.query.placement);
      }
      const ads = await BrandAd.find(filter).sort({ createdAt: -1 }).limit(20).lean();
      return res.json(ads);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load active brand ads' });
    }
  });

  router.post('/ads/inquire', async (req, res) => {
    try {
      const brandName = String(req.body?.brandName || '').trim().slice(0, 80);
      const title = String(req.body?.title || '').trim().slice(0, 120);
      const description = String(req.body?.description || '').trim().slice(0, 240);
      const advertiserName = String(req.body?.advertiserName || '').trim().slice(0, 80);
      const advertiserEmail = String(req.body?.advertiserEmail || '').trim().toLowerCase().slice(0, 120);
      const advertiserPhone = String(req.body?.advertiserPhone || '').trim().slice(0, 20);
      const placement = VALID_PLACEMENTS.includes(req.body?.placement)
        ? req.body.placement
        : 'FEED_SPONSORED';
      const daypart = VALID_DAYPARTS.includes(req.body?.daypart) ? req.body.daypart : 'ALL';
      const targetKeywords = parseKeywords(req.body?.targetKeywords);
      const budgetInr = Math.min(10000000, Math.max(500, Number(req.body?.budgetInr) || 5000));

      if (brandName.length < 2 || title.length < 4) {
        return res.status(400).json({ error: 'Brand name and campaign headline are required' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(advertiserEmail)) {
        return res.status(400).json({ error: 'Valid contact email is required' });
      }

      const ad = await BrandAd.create({
        brandName,
        title,
        description,
        imageUrl: sanitizeImageUrl(req.body?.imageUrl),
        ctaText: String(req.body?.ctaText || 'Explore Offer').trim().slice(0, 30) || 'Explore Offer',
        targetUrl: sanitizeAdUrl(req.body?.targetUrl),
        promoCode: String(req.body?.promoCode || '').trim().toUpperCase().slice(0, 30),
        placement,
        daypart,
        targetKeywords,
        budgetInr,
        status: 'PENDING',
        advertiserName: advertiserName || brandName,
        advertiserEmail,
        advertiserPhone
      });

      broadcastPlatformEvent('ad_updated', { action: 'submitted', adId: String(ad._id) });
      return res.status(201).json({
        message: 'Campaign submitted! Our Admin team will review and activate it shortly.',
        ad
      });
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Could not submit brand ad inquiry' });
    }
  });

  router.post('/ads/:id/track', async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid ad ID' });
      }
      const ev = req.body?.event === 'click' ? 'clicks' : 'impressions';
      const updated = await BrandAd.findByIdAndUpdate(
        req.params.id,
        { $inc: { [ev]: 1 } },
        { new: true }
      ).select('impressions clicks').lean();
      if (!updated) return res.status(404).json({ error: 'Ad not found' });
      return res.json(updated);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to track ad event' });
    }
  });

  router.get('/admin/ads', requireAuth, requireAdmin, async (req, res) => {
    try {
      const ads = await BrandAd.find().sort({ createdAt: -1 }).lean();
      return res.json(ads);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to load brand ads' });
    }
  });

  router.post('/admin/ads', requireAuth, requireAdmin, async (req, res) => {
    try {
      const brandName = String(req.body?.brandName || '').trim().slice(0, 80);
      const title = String(req.body?.title || '').trim().slice(0, 120);
      if (brandName.length < 2 || title.length < 4) {
        return res.status(400).json({ error: 'Brand name and headline are required' });
      }
      const placement = VALID_PLACEMENTS.includes(req.body?.placement)
        ? req.body.placement
        : 'FEED_SPONSORED';
      const daypart = VALID_DAYPARTS.includes(req.body?.daypart) ? req.body.daypart : 'ALL';
      const targetKeywords = parseKeywords(req.body?.targetKeywords);
      const status = ['PENDING', 'ACTIVE', 'PAUSED', 'REJECTED'].includes(req.body?.status)
        ? req.body.status
        : 'ACTIVE';

      const ad = await BrandAd.create({
        brandName,
        title,
        description: String(req.body?.description || '').trim().slice(0, 240),
        imageUrl: sanitizeImageUrl(req.body?.imageUrl),
        ctaText: String(req.body?.ctaText || 'Explore Offer').trim().slice(0, 30) || 'Explore Offer',
        targetUrl: sanitizeAdUrl(req.body?.targetUrl),
        promoCode: String(req.body?.promoCode || '').trim().toUpperCase().slice(0, 30),
        placement,
        daypart,
        targetKeywords,
        budgetInr: Math.min(10000000, Math.max(0, Number(req.body?.budgetInr) || 5000)),
        status,
        advertiserName: String(req.body?.advertiserName || req.user.name || 'Admin').trim().slice(0, 80),
        advertiserEmail: String(req.body?.advertiserEmail || req.user.email || '').trim().toLowerCase().slice(0, 120),
        submittedByUserId: req.user.id
      });
      await recordAudit(req, 'CREATE_BRAND_AD', 'BrandAd', ad._id, `Created "${ad.brandName}" (${ad.placement})`);
      broadcastPlatformEvent('ad_updated', { action: 'created', adId: String(ad._id) });
      return res.status(201).json(ad);
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Failed to create brand ad' });
    }
  });

  router.patch('/admin/ads/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid ad ID' });
      }
      const update = {};
      if (['PENDING', 'ACTIVE', 'PAUSED', 'REJECTED'].includes(req.body?.status)) {
        update.status = req.body.status;
      }
      if (VALID_PLACEMENTS.includes(req.body?.placement)) {
        update.placement = req.body.placement;
      }
      if (VALID_DAYPARTS.includes(req.body?.daypart)) {
        update.daypart = req.body.daypart;
      }
      if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 4) {
        update.title = req.body.title.trim().slice(0, 120);
      }
      const updated = await BrandAd.findByIdAndUpdate(req.params.id, update, { new: true });
      if (!updated) return res.status(404).json({ error: 'Brand ad not found' });
      await recordAudit(req, 'UPDATE_BRAND_AD', 'BrandAd', updated._id, `Updated "${updated.brandName}" status=${updated.status}`);
      broadcastPlatformEvent('ad_updated', { action: 'updated', adId: String(updated._id) });
      return res.json(updated);
    } catch (err) {
      return res.status(500).json({ error: 'Failed to update brand ad' });
    }
  });

  router.delete('/admin/ads/:id', requireAuth, requireRootAdmin, async (req, res) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ error: 'Invalid ad ID' });
      }
      const deleted = await BrandAd.findByIdAndDelete(req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Brand ad not found' });
      await recordAudit(req, 'ROOT_DELETE_BRAND_AD', 'BrandAd', deleted._id, `Deleted brand ad "${deleted.brandName}"`);
      broadcastPlatformEvent('ad_updated', { action: 'deleted', adId: String(deleted._id) });
      return res.json({ message: `Brand ad "${deleted.brandName}" deleted`, adId: deleted._id });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to delete brand ad' });
    }
  });

  return router;
};
