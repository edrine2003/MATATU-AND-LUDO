const express = require('express');
const prisma   = require('../db');
const { requireAuth } = require('../utils/auth');

const router = express.Router();

// Get the VAPID public key so the client can subscribe
router.get('/vapid-key', (_req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

// Save a push subscription for the authenticated user
router.post('/subscribe', requireAuth, async (req, res) => {
  const { endpoint, keys } = req.body;
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return res.status(400).json({ error: 'Invalid subscription object' });
  }

  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { p256dh: keys.p256dh, auth: keys.auth, userId: req.user.id },
    create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, userId: req.user.id },
  });

  res.json({ success: true });
});

// Remove a subscription (user unsubscribing)
router.post('/unsubscribe', requireAuth, async (req, res) => {
  const { endpoint } = req.body;
  if (!endpoint) return res.status(400).json({ error: 'endpoint required' });

  await prisma.pushSubscription.deleteMany({
    where: { endpoint, userId: req.user.id },
  });

  res.json({ success: true });
});

// Test: send a push notification to yourself
router.post('/test', requireAuth, async (req, res) => {
  const { pushToUser } = require('../utils/push');
  await pushToUser(req.user.id, {
    title: '🎮 PlayZone Test Notification',
    body:  'Push notifications are working!',
    data:  { url: '/dashboard' },
  });
  res.json({ success: true });
});

module.exports = router;
