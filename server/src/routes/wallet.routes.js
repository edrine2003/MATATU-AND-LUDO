const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requireAuth } = require('../utils/auth');

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const wallet = await prisma.wallet.findUnique({
    where: { userId: req.user.id },
    include: { transactions: { orderBy: { createdAt: 'desc' }, take: 20 } },
  });
  if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
  res.json({
    wallet: {
      demoBalance: wallet.demoBalance,
      transactions: wallet.transactions,
    },
  });
});

// Demo top-up
const topupSchema = z.object({
  amount: z.number().positive().max(10000),
});

router.post('/topup', requireAuth, async (req, res) => {
  const parsed = topupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid amount' });

  const wallet = await prisma.wallet.update({
    where: { userId: req.user.id },
    data: {
      demoBalance: { increment: parsed.data.amount },
      transactions: {
        create: {
          type: 'credit',
          amount: parsed.data.amount,
          description: 'Demo top-up',
        },
      },
    },
  });

  res.json({ demoBalance: wallet.demoBalance });
});

module.exports = router;
