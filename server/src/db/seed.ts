import bcrypt from 'bcryptjs';
import { calcDiscountPercentFromMrpAndPrice } from '../shared/index.js';
import { connectDB } from './connect.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { Expense } from '../models/Expense.js';
import { Invoice } from '../models/Invoice.js';
import { Item } from '../models/Item.js';
import { Party } from '../models/Party.js';
import { StockLedger } from '../models/StockLedger.js';
import { User } from '../models/User.js';
import { createInvoiceTransactional } from '../services/invoiceService.js';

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

export async function seedDemoData(): Promise<void> {
  await ensureSeeded();

  const itemCount = await Item.countDocuments();
  if (itemCount === 0) {
    const seedItems = [
      {
        name: 'Basmati Rice Premium 1kg',
        sku: 'RICE-001',
        barcode: '890100100101',
        hsnCode: '1006',
        gstRate: 5,
        taxInclusive: true,
        baseUnit: 'PCS',
        secondaryUnit: 'BAG',
        conversionFactor: 10,
        salePricePaise: 14500, // ₹145.00
        purchasePricePaise: 11200,
        mrpPaise: 16000,
        currentStockBase: 85,
        lowStockThresholdBase: 15,
      },
      {
        name: 'A4 Copier Paper 75GSM Ream',
        sku: 'PAP-A4-75',
        barcode: '890100100102',
        hsnCode: '4802',
        gstRate: 18,
        taxInclusive: false,
        baseUnit: 'PCS',
        secondaryUnit: 'BOX',
        conversionFactor: 5,
        salePricePaise: 26500, // ₹265.00 + GST
        purchasePricePaise: 21000,
        mrpPaise: 32000,
        currentStockBase: 40,
        lowStockThresholdBase: 10,
      },
      {
        name: 'Wireless Barcode Scanner 2D',
        sku: 'ELEC-SCAN2D',
        barcode: '890100100103',
        hsnCode: '8471',
        gstRate: 18,
        taxInclusive: false,
        baseUnit: 'PCS',
        secondaryUnit: 'CTN',
        conversionFactor: 4,
        salePricePaise: 249900, // ₹2,499.00
        purchasePricePaise: 185000,
        mrpPaise: 299900,
        currentStockBase: 4, // intentionally low stock!
        lowStockThresholdBase: 5,
      },
      {
        name: 'Copper Armoured Cable 2.5mm',
        sku: 'CAB-CU-25',
        barcode: '890100100104',
        hsnCode: '8544',
        gstRate: 18,
        taxInclusive: false,
        baseUnit: 'MTR',
        secondaryUnit: 'ROLL',
        conversionFactor: 90,
        salePricePaise: 4200, // ₹42.00 / mtr
        purchasePricePaise: 3100,
        mrpPaise: 4800,
        currentStockBase: 360,
        lowStockThresholdBase: 90,
      },
      {
        name: 'Fresh Organic Toor Dal',
        sku: 'DAL-TOOR-1K',
        barcode: '890100100105',
        hsnCode: '0713',
        gstRate: 0,
        taxInclusive: true,
        baseUnit: 'KG',
        secondaryUnit: 'BAG',
        conversionFactor: 25,
        salePricePaise: 16800, // ₹168.00 / kg
        purchasePricePaise: 13800,
        mrpPaise: 18000,
        currentStockBase: 120,
        lowStockThresholdBase: 25,
      },
      {
        name: 'Luxury Aerated Cola Crate',
        sku: 'BEV-LUX-40',
        barcode: '890100100106',
        hsnCode: '2202',
        gstRate: 40,
        taxInclusive: true,
        baseUnit: 'PCS',
        secondaryUnit: 'CRATE',
        conversionFactor: 24,
        salePricePaise: 4500, // ₹45.00
        purchasePricePaise: 3200,
        mrpPaise: 4500,
        currentStockBase: 18, // low stock!
        lowStockThresholdBase: 24,
      },
      {
        name: 'Thermal Billing Roll 80mm',
        sku: 'POS-ROLL80',
        barcode: '890100100107',
        hsnCode: '4811',
        gstRate: 18,
        taxInclusive: false,
        baseUnit: 'PCS',
        secondaryUnit: 'PACK',
        conversionFactor: 10,
        salePricePaise: 5500, // ₹55.00
        purchasePricePaise: 3800,
        mrpPaise: 7000,
        currentStockBase: 70,
        lowStockThresholdBase: 15,
      },
    ];

    const insertedItems = await Item.insertMany(
      seedItems.map((it) => ({
        ...it,
        saleDiscountPercent: calcDiscountPercentFromMrpAndPrice(it.mrpPaise, it.salePricePaise),
        purchaseDiscountPercent: calcDiscountPercentFromMrpAndPrice(
          it.mrpPaise,
          it.purchasePricePaise
        ),
      }))
    );
    await StockLedger.insertMany(
      insertedItems.map((it) => ({
        itemId: it._id,
        itemName: it.name,
        sku: it.sku,
        refType: 'OPENING',
        refId: it._id,
        refNumber: 'OPENING',
        baseQtyDelta: it.currentStockBase,
        balanceAfterBase: it.currentStockBase,
        unitCostPaise: it.purchasePricePaise,
        note: 'Initial seeded stock',
      }))
    );
  }

  const nonWalkInPartyCount = await Party.countDocuments({ name: { $not: /walk[\s-]*in/i } });
  if (nonWalkInPartyCount === 0) {
    await Party.insertMany([
      {
        name: 'Deccan Office Supplies LLP',
        type: 'CUSTOMER',
        phone: '9823012345',
        email: 'accounts@deccanoffice.in',
        address: '18 FC Road, Shivajinagar, Pune',
        gstin: '27AABCD4455E1Z1',
        stateCode: '27', // Intra-state (MH)
        openingBalancePaise: 0,
        currentBalancePaise: 0,
      },
      {
        name: 'Bengaluru Tech Retail Pvt Ltd',
        type: 'BOTH',
        phone: '9900112233',
        email: 'gst@blutechretail.in',
        address: '100 Feet Road, Indiranagar, Bengaluru',
        gstin: '29AABCB7788K1Z9',
        stateCode: '29', // Inter-state (KA) -> IGST!
        openingBalancePaise: 0,
        currentBalancePaise: 0,
      },
      {
        name: 'Sahyadri Wholesale Traders',
        type: 'SUPPLIER',
        phone: '9765400011',
        email: 'dispatch@sahyadriwholesale.in',
        address: 'Market Yard, Gultekdi, Pune',
        gstin: '27AABCS9911H1Z3',
        stateCode: '27',
        openingBalancePaise: 0,
        currentBalancePaise: 0,
      },
    ]);
  }

  const invoiceCount = await Invoice.countDocuments();
  if (invoiceCount === 0) {
    const items = await Item.find().lean();
    const parties = await Party.find().lean();
    const deccan = parties.find((p) => p.name.includes('Deccan'));
    const blr = parties.find((p) => p.name.includes('Bengaluru'));
    const supplier = parties.find((p) => p.name.includes('Sahyadri'));

    const paper = items.find((i) => i.sku === 'PAP-A4-75');
    const scanner = items.find((i) => i.sku === 'ELEC-SCAN2D');
    const rice = items.find((i) => i.sku === 'RICE-001');
    const roll = items.find((i) => i.sku === 'POS-ROLL80');

    // Only seed sample invoices when the matching demo parties and items exist.
    if (deccan && blr && supplier && paper && scanner && rice && roll) {
      // 1. Purchase Bill from supplier
      await createInvoiceTransactional({
        invoiceType: 'PURCHASE',
        partyId: supplier._id.toString(),
        placeOfSupplyStateCode: '27',
        lines: [
          {
            itemId: paper._id.toString(),
            unitUsed: 'SECONDARY',
            enteredQty: 3, // 3 BOX = 15 PCS
            unitPricePaise: 21000 * 5,
            discountPaise: 0,
          },
        ],
        paidPaise: 0,
        paymentMode: 'CREDIT',
        paymentRef: '',
        enableRoundOff: true,
        notes: 'Seeded purchase inward stock',
      });

      // 2. Intra-state B2B Sale Invoice (partially paid via UPI)
      await createInvoiceTransactional({
        invoiceType: 'SALE',
        partyId: deccan._id.toString(),
        placeOfSupplyStateCode: '27',
        lines: [
          {
            itemId: paper._id.toString(),
            unitUsed: 'SECONDARY',
            enteredQty: 2, // 2 BOX = 10 PCS
            unitPricePaise: 26500 * 5,
            discountPaise: 0,
          },
          {
            itemId: roll._id.toString(),
            unitUsed: 'SECONDARY',
            enteredQty: 1, // 1 PACK = 10 PCS
            unitPricePaise: 5500 * 10,
            discountPaise: 0,
          },
        ],
        paidPaise: 200000, // ₹2,000 paid via UPI
        paymentMode: 'UPI',
        paymentRef: 'UPI4192837465',
        enableRoundOff: true,
        notes: 'Monthly stationery supply',
      });

      // 3. Inter-state IGST Sale Invoice (Unpaid)
      await createInvoiceTransactional({
        invoiceType: 'SALE',
        partyId: blr._id.toString(),
        placeOfSupplyStateCode: '29',
        lines: [
          {
            itemId: scanner._id.toString(),
            unitUsed: 'BASE',
            enteredQty: 2,
            unitPricePaise: 249900,
            discountPaise: 0,
          },
        ],
        paidPaise: 0,
        paymentMode: 'CREDIT',
        paymentRef: '',
        enableRoundOff: true,
        notes: 'Inter-state dispatch via BlueDart',
      });

      // 4. Open Estimate ready to convert to invoice
      await createInvoiceTransactional({
        invoiceType: 'ESTIMATE',
        partyId: deccan._id.toString(),
        placeOfSupplyStateCode: '27',
        lines: [
          {
            itemId: rice._id.toString(),
            unitUsed: 'SECONDARY',
            enteredQty: 2, // 2 BAG = 20 PCS
            unitPricePaise: 14500 * 10,
            discountPaise: 5000,
          },
        ],
        paidPaise: 0,
        paymentMode: 'CREDIT',
        paymentRef: '',
        enableRoundOff: true,
        notes: 'Quotation for pantry restock',
      });
    }
  }

  const expenseCount = await Expense.countDocuments();
  if (expenseCount === 0) {
    await Expense.insertMany([
      {
        expenseNumber: 'EXP-00001',
        expenseDate: new Date(),
        category: 'RENT',
        title: 'Storefront Monthly Rent',
        vendorName: 'MG Road Properties',
        amountPaise: 1800000, // ₹18,000.00
        gstPaise: 0,
        paymentMode: 'BANK_TRANSFER',
        referenceNo: 'NEFT99881122',
        notes: 'Monthly showroom lease',
      },
      {
        expenseNumber: 'EXP-00002',
        expenseDate: new Date(),
        category: 'ELECTRICITY',
        title: 'MSEDCL Electricity Bill',
        vendorName: 'MSEDCL Pune',
        amountPaise: 345000, // ₹3,450.00
        gstPaise: 0,
        paymentMode: 'UPI',
        referenceNo: 'UPI77665544',
        notes: 'Shop meter billing',
      },
      {
        expenseNumber: 'EXP-00003',
        expenseDate: new Date(),
        category: 'TRANSPORT',
        title: 'Local Tempo Delivery Freight',
        vendorName: 'Shree Ganesh Tempo',
        amountPaise: 85000, // ₹850.00
        gstPaise: 0,
        paymentMode: 'CASH',
        referenceNo: '',
        notes: 'Market Yard inward pickup',
      },
    ]);
    await BusinessProfile.updateOne(
      { key: 'DEFAULT', nextExpenseSeq: { $lt: 4 } },
      { $set: { expensePrefix: 'EXP-', nextExpenseSeq: 4 } }
    );
  }
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  const withDemo = process.argv.includes('--demo');
  connectDB()
    .then(() => (withDemo ? seedDemoData() : ensureSeeded()))
    .then(() => {
      console.log('[Seed] Database seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed Error]', err);
      process.exit(1);
    });
}
