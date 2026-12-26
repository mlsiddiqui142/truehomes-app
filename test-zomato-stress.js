'use strict';
require('dotenv').config();
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const User = require('./models/User');
const Restaurant = require('./models/Restaurant');
const Order = require('./models/Order');
const SupportTicket = require('./models/SupportTicket');
const Review = require('./models/Review');
const Notification = require('./models/Notification');
const WalletTransaction = require('./models/WalletTransaction');
const AuditLog = require('./models/AuditLog');

const PORT = process.env.STRESS_TEST_PORT || '5101';
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PWD = 'StressTest@2026!';
const runId = Date.now();

let serverProc;

async function waitForServer(retries = 50) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(`${BASE_URL}/health`);
      if (r.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Stress server did not start on port ${PORT}`);
}

async function api(path, opts = {}, token = '', ip = '10.99.0.1') {
  const headers = {
    'Content-Type': 'application/json',
    'X-Forwarded-For': ip,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.headers || {})
  };
  const res = await fetch(`${BASE_URL}${path}`, { ...opts, headers });
  const body = await res.json().catch(() => ({}));
  return { res, body };
}

async function main() {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║  TrueHomes 10-10-10 Zomato/Swiggy Stress & Conflict Suite    ║');
  console.log('╚══════════════════════════════════════════════════════════════╝\n');

  await mongoose.connect(process.env.MONGO_URI);

  serverProc = spawn('node', ['server.js'], {
    cwd: __dirname,
    env: {
      ...process.env,
      PORT,
      NODE_ENV: 'test',
      API_RATE_LIMIT_MAX: '50000'
    },
    stdio: 'pipe'
  });

  await waitForServer();

  // Provision Root Admin token for approvals & root analytics
  let rootAdmin = await User.findOne({ isRootAdmin: true });
  if (!rootAdmin) {
    rootAdmin = await User.create({
      name: 'Stress Root Admin',
      email: `stress_root_${runId}@truehomes.test`,
      phone: `+91 9000000099`,
      passwordHash: 'placeholder',
      role: 'admin',
      isRootAdmin: true,
      isApproved: true
    });
  }
  const rootToken = jwt.sign(
    { sub: String(rootAdmin._id), role: 'admin', isRootAdmin: true, name: rootAdmin.name, email: rootAdmin.email },
    process.env.JWT_SECRET,
    { expiresIn: '1h', algorithm: 'HS256' }
  );

  const customers = [];
  const kitchens = [];
  const riders = [];
  const createdOrders = [];
  const createdTickets = [];

  try {
    // ─── 1. Register 10 Customers, 10 Kitchen Owners, 10 Delivery Partners ───
    console.log('1. Registering 10 Customers, 10 Kitchen Owners, 10 Delivery Partners...');
    for (let i = 0; i < 10; i++) {
      const ip = `10.99.1.${i + 1}`;
      // Customer
      const cEmail = `stress_cust_${runId}_${i}@truehomes.test`;
      const cPhone = `+91 91${String(runId).slice(-4)}${String(1000 + i)}`;
      const cReg = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: `Customer ${i + 1}`, email: cEmail, phone: cPhone, password: PWD, role: 'customer' })
      }, '', ip);
      assert.equal(cReg.res.status, 201, `Customer ${i + 1} reg failed: ${JSON.stringify(cReg.body)}`);
      customers.push({ ...cReg.body.user, token: cReg.body.token });

      // Kitchen Owner
      const kEmail = `stress_kitchen_${runId}_${i}@truehomes.test`;
      const kPhone = `+91 92${String(runId).slice(-4)}${String(1000 + i)}`;
      const kReg = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: `Kitchen Owner ${i + 1}`, email: kEmail, phone: kPhone, password: PWD, role: 'kitchen_owner' })
      }, '', ip);
      assert.equal(kReg.res.status, 202, `Kitchen ${i + 1} reg failed: ${JSON.stringify(kReg.body)}`);
      const kApprove = await api(`/api/admin/kitchen-owners/${kReg.body.user.id}/approve`, { method: 'PATCH' }, rootToken, ip);
      assert.equal(kApprove.res.status, 200);
      const kLogin = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: kEmail, password: PWD })
      }, '', ip);
      assert.equal(kLogin.res.status, 200);

      // Self-onboard Kitchen + Approve Kitchen
      const kOnboard = await api('/api/kitchen/my', {
        method: 'POST',
        body: JSON.stringify({
          name: `Stress Kitchen #${i + 1}`,
          cuisines: ['North Indian', 'Biryani'],
          location: `Sector ${i + 1}, Indirapuram`,
          deliveryTime: 25,
          costForTwo: 350,
          firstDishName: `Special Thali #${i + 1}`,
          firstDishPrice: 220 + i * 10
        })
      }, kLogin.body.token, ip);
      assert.equal(kOnboard.res.status, 201, `Kitchen onboard failed: ${JSON.stringify(kOnboard.body)}`);
      const kLive = await api(`/api/admin/kitchens/${kOnboard.body.restaurant._id}/approve`, { method: 'PATCH' }, rootToken, ip);
      assert.equal(kLive.res.status, 200);
      kitchens.push({
        ownerId: kReg.body.user.id,
        token: kLogin.body.token,
        restaurant: kLive.body.restaurant
      });

      // Delivery Partner
      const rEmail = `stress_rider_${runId}_${i}@truehomes.test`;
      const rPhone = `+91 93${String(runId).slice(-4)}${String(1000 + i)}`;
      const rReg = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: `Delivery Boy ${i + 1}`, email: rEmail, phone: rPhone, password: PWD, role: 'delivery_partner' })
      }, '', ip);
      assert.equal(rReg.res.status, 202, `Rider ${i + 1} reg failed: ${JSON.stringify(rReg.body)}`);
      const rApprove = await api(`/api/admin/delivery-partners/${rReg.body.user.id}/approve`, { method: 'PATCH' }, rootToken, ip);
      assert.equal(rApprove.res.status, 200);
      const rLogin = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: rEmail, password: PWD })
      }, '', ip);
      assert.equal(rLogin.res.status, 200);
      riders.push({ ...rLogin.body.user, token: rLogin.body.token });
    }
    console.log('   ✔ 10 Customers, 10 Kitchens, 10 Delivery Partners registered & approved.');

    // ─── 2. Place 10 Orders (5 COD, 5 RAZORPAY) + Test Payment Success & Payment Failure ───
    console.log('2. Placing 10 orders (COD + Razorpay) & testing payment completed vs failed...');
    for (let i = 0; i < 10; i++) {
      const cust = customers[i];
      const rest = kitchens[i].restaurant;
      const dish = rest.menu[0];
      const isCod = i % 2 === 0;
      const oRes = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: rest._id,
          items: [{ menuItemId: dish._id, qty: 2 }],
          paymentMethod: isCod ? 'COD' : 'RAZORPAY',
          customerName: cust.name,
          customerPhone: cust.phone,
          deliveryAddress: `Flat ${101 + i}, Indirapuram`,
          destinationLocation: { latitude: 28.6327 + i * 0.001, longitude: 77.3653 + i * 0.001 }
        })
      }, cust.token, `10.99.2.${i + 1}`);
      assert.equal(oRes.res.status, 201);
      let ord = oRes.body;

      if (!isCod) {
        // Test Payment Failed (forged signature -> 400)
        const failPay = await api('/api/payments/razorpay/verify', {
          method: 'POST',
          body: JSON.stringify({
            orderId: ord._id,
            razorpay_order_id: 'order_fail_sim',
            razorpay_payment_id: 'pay_fail_sim',
            razorpay_signature: 'bad_sig_000'
          })
        }, cust.token, `10.99.2.${i + 1}`);
        assert.equal(failPay.res.status, 400);

        // Now complete legitimate simulated payment
        const initPay = await api('/api/payments/razorpay/order', {
          method: 'POST',
          body: JSON.stringify({ orderId: ord._id })
        }, cust.token, `10.99.2.${i + 1}`);
        assert.equal(initPay.res.status, 200);
        const okPay = await api('/api/payments/razorpay/verify', {
          method: 'POST',
          body: JSON.stringify({ orderId: ord._id, simulated: true })
        }, cust.token, `10.99.2.${i + 1}`);
        assert.equal(okPay.res.status, 200);
        assert.equal(okPay.body.order.paymentStatus, 'PAID');
        ord = okPay.body.order;
      } else {
        assert.equal(ord.paymentStatus, 'COD');
      }
      createdOrders.push(ord);
    }
    console.log('   ✔ 10 orders placed (5 COD, 5 Razorpay PAID; forged payment rejected 400).');

    // ─── 3. Kitchens Approve Orders + Conflict Race on Order #0 ───
    console.log('3. Kitchens approving orders & running 10-rider concurrent claim race...');
    for (let i = 0; i < 10; i++) {
      const appRes = await api(`/api/kitchen/my/orders/${createdOrders[i]._id}/approve`, { method: 'PATCH' }, kitchens[i].token, `10.99.3.${i + 1}`);
      assert.equal(appRes.res.status, 200);
      assert.equal(appRes.body.order.status, 'PREPARING');
    }

    // All 10 riders race to claim order 0 simultaneously!
    const raceResults = await Promise.all(
      riders.map((r, idx) =>
        api(`/api/delivery/orders/${createdOrders[0]._id}/claim`, { method: 'PATCH' }, r.token, `10.99.4.${idx + 1}`)
      )
    );
    const winners = raceResults.filter((r) => r.res.status === 200);
    const conflicts = raceResults.filter((r) => r.res.status === 409);
    assert.equal(winners.length, 1, 'Exactly 1 rider must win the race');
    assert.equal(conflicts.length, 9, 'The other 9 riders must receive 409 Conflict');
    const order0WinnerId = String(winners[0].body.assignedPartnerId);
    const order0Winner = riders.find((r) => String(r.id) === order0WinnerId);
    const remainingRiders = riders.filter((r) => String(r.id) !== order0WinnerId);

    const assignedRiders = [order0Winner];
    for (let i = 1; i < 10; i++) {
      const r = remainingRiders[i - 1];
      const cl = await api(`/api/delivery/orders/${createdOrders[i]._id}/claim`, { method: 'PATCH' }, r.token, `10.99.4.${i + 10}`);
      assert.equal(cl.res.status, 200);
      assignedRiders.push(r);
    }
    console.log('   ✔ 10-rider race resolved cleanly (1 winner 200, 9 conflicts 409) & all 10 orders claimed.');

    // ─── 4. Tracking Conflicts, GPS Telemetry, Deliveries Completed & Cancelled ───
    console.log('4. Testing tracking conflicts, GPS telemetry, 6 deliveries completed & 4 cancelled...');
    // Wrong rider tries to update order 0
    const intruder = remainingRiders[0];
    const wrongStatus = await api(`/api/delivery/orders/${createdOrders[0]._id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'OUT_FOR_DELIVERY' })
    }, intruder.token, '10.99.5.1');
    assert.equal(wrongStatus.res.status, 403);

    // Invalid jump PREPARING -> DELIVERED rejected (409 Conflict)
    const invalidJump = await api(`/api/delivery/orders/${createdOrders[0]._id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'DELIVERED', otp: createdOrders[0].deliveryOtp })
    }, assignedRiders[0].token, '10.99.5.2');
    assert.equal(invalidJump.res.status, 409);

    // Complete orders 0..5 (6 orders)
    for (let i = 0; i < 6; i++) {
      const ord = createdOrders[i];
      const rider = assignedRiders[i];
      const ip = `10.99.6.${i + 1}`;

      const ms1 = await api(`/api/delivery/orders/${ord._id}/milestone`, {
        method: 'PATCH',
        body: JSON.stringify({ milestone: 'REACHED_KITCHEN' })
      }, rider.token, ip);
      assert.equal(ms1.res.status, 200);

      const outRes = await api(`/api/delivery/orders/${ord._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'OUT_FOR_DELIVERY' })
      }, rider.token, ip);
      assert.equal(outRes.res.status, 200);

      const gpsRes = await api(`/api/delivery/orders/${ord._id}/location`, {
        method: 'PATCH',
        body: JSON.stringify({
          latitude: 28.633 + i * 0.001,
          longitude: 77.366 + i * 0.001,
          speedKmh: 24,
          etaMinutes: 3,
          milestone: 'NEAR_DESTINATION'
        })
      }, rider.token, ip);
      assert.equal(gpsRes.res.status, 200);

      // Wrong OTP rejected (400)
      const badOtp = await api(`/api/delivery/orders/${ord._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'DELIVERED', otp: '0000' })
      }, rider.token, ip);
      assert.equal(badOtp.res.status, 400);

      // Correct OTP succeeds
      const deliv = await api(`/api/delivery/orders/${ord._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'DELIVERED', otp: ord.deliveryOtp })
      }, rider.token, ip);
      assert.equal(deliv.res.status, 200);
      assert.equal(deliv.body.status, 'DELIVERED');

      // Cannot cancel already delivered order (409)
      const cancelDelivered = await api(`/api/orders/${ord.orderCode}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Too late' })
      }, customers[i].token, ip);
      assert.equal(cancelDelivered.res.status, 409);

      // Customer submits rating/review
      const rev = await api(`/api/orders/${ord.orderCode}/review`, {
        method: 'POST',
        body: JSON.stringify({ foodRating: 5, deliveryRating: 5, comment: `Fast delivery #${i + 1}` })
      }, customers[i].token, ip);
      assert.equal(rev.res.status, 201);
    }

    // Cancel orders 6..7 by Customer (before OUT_FOR_DELIVERY), double-cancel -> 409
    for (let i = 6; i < 8; i++) {
      const ord = createdOrders[i];
      const ip = `10.99.7.${i + 1}`;
      const c1 = await api(`/api/orders/${ord.orderCode}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Changed my mind' })
      }, customers[i].token, ip);
      assert.equal(c1.res.status, 200);
      const c2 = await api(`/api/orders/${ord.orderCode}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Retry cancel' })
      }, customers[i].token, ip);
      assert.equal(c2.res.status, 409);
    }

    // Cancel orders 8..9 by Root Admin
    for (let i = 8; i < 10; i++) {
      const ord = createdOrders[i];
      const rc = await api(`/api/admin/orders/${ord._id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: 'Root Admin cancelled test order' })
      }, rootToken, `10.99.8.${i + 1}`);
      assert.equal(rc.res.status, 200);
    }
    console.log('   ✔ 6 deliveries completed (+OTP +GPS +reviews), 4 cancelled, all tracking conflicts blocked.');

    // ─── 5. All 10 Customer Pain Points & Resolution Analytics ───
    console.log('5. Testing all 10 Zomato/Swiggy customer pain points & Root Admin analytics...');
    const categories = SupportTicket.PAIN_POINT_CATEGORIES;
    for (let i = 0; i < 10; i++) {
      const tRes = await api('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category: categories[i],
          subject: `Stress Issue: ${categories[i]}`,
          description: `Automated pain point simulation for ${categories[i]} on order ${createdOrders[i].orderCode}`,
          orderCode: createdOrders[i].orderCode
        })
      }, customers[i].token, `10.99.9.${i + 1}`);
      assert.equal(tRes.res.status, 201);
      createdTickets.push(tRes.body);

      if (i < 5) {
        const resTicket = await api(`/api/admin/support/tickets/${tRes.body._id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'RESOLVED' })
        }, rootToken, `10.99.9.${i + 20}`);
        assert.equal(resTicket.res.status, 200);
      }
    }

    const analyticsRes = await api('/api/root/analytics', {}, rootToken, '10.99.10.1');
    assert.equal(analyticsRes.res.status, 200);
    assert.ok(analyticsRes.body.overview.totalOrders >= 10);
    assert.ok(analyticsRes.body.charts.painPoints.length >= 10);
    assert.ok(analyticsRes.body.charts.painPointSummary.resolved >= 5);
    console.log('   ✔ All 10 pain-point categories logged, 5 resolved, Root Analytics verified.');

    console.log('\n╔══════════════════════════════════════════════════════════════╗');
    console.log('║  10-10-10 STRESS & CONFLICT SIMULATION: 100% PASSED ✅       ║');
    console.log('╚══════════════════════════════════════════════════════════════╝\n');
  } finally {
    // ─── 6. Clean Teardown ───
    console.log('Cleaning up 30 test accounts, 10 test kitchens, orders, tickets & logs...');
    const custIds = customers.map((c) => c.id);
    const ownerIds = kitchens.map((k) => k.ownerId);
    const riderIds = riders.map((r) => r.id);
    const allUserIds = [...custIds, ...ownerIds, ...riderIds];
    const restIds = kitchens.map((k) => k.restaurant._id);
    const ordIds = createdOrders.map((o) => o._id);
    const ordCodes = createdOrders.map((o) => o.orderCode);
    const ticketIds = createdTickets.map((t) => t._id);

    await Promise.all([
      Order.deleteMany({ _id: { $in: ordIds } }),
      Restaurant.deleteMany({ _id: { $in: restIds } }),
      SupportTicket.deleteMany({ _id: { $in: ticketIds } }),
      Review.deleteMany({ orderCode: { $in: ordCodes } }),
      Notification.deleteMany({ $or: [{ userId: { $in: allUserIds } }, { orderCode: { $in: ordCodes } }] }),
      WalletTransaction.deleteMany({ userId: { $in: allUserIds } }),
      AuditLog.deleteMany({ targetId: { $in: [...ordIds.map(String), ...restIds.map(String), ...ticketIds.map(String)] } }),
      User.deleteMany({ _id: { $in: allUserIds } })
    ]);

    if (serverProc && !serverProc.killed) serverProc.kill();
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Stress simulation failed:', err);
  if (serverProc && !serverProc.killed) serverProc.kill();
  process.exit(1);
});
