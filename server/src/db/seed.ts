import bcrypt from 'bcryptjs';
import { calcDiscountPercentFromMrpAndPrice } from '../shared/index.js';
import { connectDB } from './connect.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { Item } from '../models/Item.js';
import { Party } from '../models/Party.js';
import { User } from '../models/User.js';

export async function ensureSeeded(): Promise<void> {
  let profile = await BusinessProfile.findOne({ key: 'DEFAULT' });
  if (!profile) {
    profile = await BusinessProfile.create({
      key: 'DEFAULT',
      legalName: 'MyBill Business',
      tradeName: 'MyBill Store',
      gstin: '',
      stateCode: '27',
      address: '',
      phone: '',
      email: '',
      upiId: 'store@upi',
      upiPayeeName: 'MyBill Store',
      invoicePrefix: 'INV-',
      nextInvoiceSeq: 1,
      purchasePrefix: 'PUR-',
      nextPurchaseSeq: 1,
      estimatePrefix: 'EST-',
      nextEstimateSeq: 1,
      creditNotePrefix: 'CN-',
      nextCreditNoteSeq: 1,
      paymentInPrefix: 'RCPT-',
      nextPaymentInSeq: 1,
      paymentOutPrefix: 'PAY-',
      nextPaymentOutSeq: 1,
      expensePrefix: 'EXP-',
      nextExpenseSeq: 1,
    });
  }

  const walkInExists = await Party.exists({ name: /walk[\s-]*in/i });
  if (!walkInExists) {
    await Party.create({
      name: 'Walk-in Cash Customer',
      type: 'CUSTOMER',
      phone: '',
      address: '',
      gstin: '',
      stateCode: profile.stateCode || '27',
      openingBalancePaise: 0,
      currentBalancePaise: 0,
    });
  }

  const userCount = await User.countDocuments();
  if (userCount === 0) {
    const passHash = await bcrypt.hash('admin123', 10);
    await User.insertMany([
      {
        name: 'Aarav Sharma (Owner)',
        email: 'admin@mybill.in',
        passwordHash: passHash,
        role: 'ADMIN',
      },
      {
        name: 'Priya Nair (POS Counter)',
        email: 'cashier@mybill.in',
        passwordHash: passHash,
        role: 'CASHIER',
      },
      {
        name: 'Rohan Kulkarni (CA)',
        email: 'accountant@mybill.in',
        passwordHash: passHash,
        role: 'ACCOUNTANT',
      },
    ]);
  }

  const legacyItems = await Item.find({
    $or: [
      { saleDiscountPercent: { $exists: false } },
      { purchaseDiscountPercent: { $exists: false } },
    ],
  });
  for (const doc of legacyItems) {
    doc.saleDiscountPercent = calcDiscountPercentFromMrpAndPrice(doc.mrpPaise, doc.salePricePaise);
    doc.purchaseDiscountPercent = calcDiscountPercentFromMrpAndPrice(
      doc.mrpPaise,
      doc.purchasePricePaise
    );
    await doc.save();
  }
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  connectDB()
    .then(() => ensureSeeded())
    .then(() => {
      console.log('[Seed] Bootstrap completed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed Error]', err);
      process.exit(1);
    });
}
