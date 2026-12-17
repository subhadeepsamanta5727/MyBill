import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDB } from '../db/connect.js';
import { ensureSeeded } from '../db/seed.js';
import { Item } from '../models/Item.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { StockLedger } from '../models/StockLedger.js';
import {
  createInvoiceTransactional,
  createQuickPurchaseTransactional,
  createQuickSaleTransactional,
  convertEstimateToSaleInvoice,
} from '../services/invoiceService.js';
import { createPaymentTransactional } from '../services/paymentService.js';
import {
  buildPartyLedgerReport,
  getDayBookReport,
  getItemProfitReport,
} from '../services/reportService.js';
import { Expense } from '../models/Expense.js';

describe('Transactional Invoice & Ledger Integration', () => {
  before(async () => {
    env.mongodbUri = 'mongodb://127.0.0.1:27017/mybill_test';
    await connectDB();
    await mongoose.connection.dropDatabase();
    await ensureSeeded();

    await Item.create({
      name: 'A4 Copier Paper 75GSM Ream',
      sku: 'PAP-A4-75',
      barcode: '890100100102',
      hsnCode: '4802',
      gstRate: 18,
      taxInclusive: false,
      baseUnit: 'PCS',
      secondaryUnit: 'BOX',
      conversionFactor: 5,
      salePricePaise: 26500,
      purchasePricePaise: 21000,
      mrpPaise: 32000,
      saleDiscountPercent: 17.19,
      purchaseDiscountPercent: 34.38,
      currentStockBase: 45,
      lowStockThresholdBase: 10,
    });

    await Party.create({
      name: 'Deccan Office Supplies LLP',
      type: 'CUSTOMER',
      phone: '9823012345',
      email: 'accounts@deccanoffice.in',
      address: '18 FC Road, Shivajinagar, Pune',
      gstin: '27AABCD4455E1Z1',
      stateCode: '27',
      openingBalancePaise: 0,
      currentBalancePaise: 0,
    });

    await Expense.insertMany([
      {
        expenseNumber: 'EXP-00001',
        expenseDate: new Date(),
        category: 'RENT',
        title: 'Storefront Monthly Rent',
        vendorName: 'MG Road Properties',
        amountPaise: 1800000,
        gstPaise: 0,
        paymentMode: 'BANK_TRANSFER',
        referenceNo: 'NEFT99881122',
        notes: 'Test rent expense',
      },
      {
        expenseNumber: 'EXP-00002',
        expenseDate: new Date(),
        category: 'ELECTRICITY',
        title: 'Electricity Bill',
        vendorName: 'MSEDCL',
        amountPaise: 345000,
        gstPaise: 0,
        paymentMode: 'UPI',
        referenceNo: 'UPI77665544',
        notes: 'Test electricity expense',
      },
      {
        expenseNumber: 'EXP-00003',
        expenseDate: new Date(),
        category: 'TRANSPORT',
        title: 'Delivery Freight',
        vendorName: 'Local Tempo',
        amountPaise: 85000,
        gstPaise: 0,
        paymentMode: 'CASH',
        referenceNo: '',
        notes: 'Test transport expense',
      },
    ]);
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('creates sale invoice, updates dual-unit stock, appends ledgers, and handles payment allocation', async () => {

    const item = await Item.findOne({ sku: 'PAP-A4-75' });
    const party = await Party.findOne({ name: /Deccan Office/ });
    assert.ok(item && party);

    const stockBefore = item.currentStockBase;
    const balanceBefore = party.currentBalancePaise;

    // Create SALE with secondary unit (1 BOX = 5 PCS)
    const inv = await createInvoiceTransactional({
      invoiceType: 'SALE',
      partyId: party._id.toString(),
      placeOfSupplyStateCode: '27',
      lines: [
        {
          itemId: item._id.toString(),
          unitUsed: 'SECONDARY',
          enteredQty: 1,
          unitPricePaise: item.salePricePaise * item.conversionFactor,
          discountPaise: 0,
        },
      ],
      paidPaise: 0,
      paymentMode: 'CREDIT',
      paymentRef: '',
      enableRoundOff: true,
      notes: 'Automated integration test bill',
    });

    assert.ok(inv.invoiceNumber.length <= 16);
    assert.equal(inv.isIntraState, true);
    assert.equal(inv.totalIgstPaise, 0);
    assert.ok(inv.totalCgstPaise + inv.totalSgstPaise === inv.totalTaxPaise);

    const itemAfter = await Item.findById(item._id);
    const partyAfter = await Party.findById(party._id);
    assert.equal(itemAfter!.currentStockBase, stockBefore - item.conversionFactor);
    assert.equal(partyAfter!.currentBalancePaise, balanceBefore + inv.grandTotalPaise);

    const stockEntry = await StockLedger.findOne({ refId: inv._id });
    assert.ok(stockEntry);
    assert.equal(stockEntry.baseQtyDelta, -item.conversionFactor);

    const partyEntry = await PartyLedger.findOne({ refId: inv._id });
    assert.ok(partyEntry);
    assert.equal(partyEntry.debitPaise, inv.grandTotalPaise);

    // Allocate payment against invoice
    const pay = await createPaymentTransactional({
      direction: 'IN',
      partyId: party._id.toString(),
      amountPaise: inv.grandTotalPaise,
      discountPaise: 0,
      mode: 'UPI',
      referenceNo: 'TESTUPI001',
      notes: 'Full payment test',
      allocations: [{ invoiceId: inv._id.toString(), allocatedPaise: inv.grandTotalPaise }],
    });

    assert.ok(pay.paymentNumber.startsWith('RCPT-'));
    const partyPaid = await Party.findById(party._id);
    assert.equal(partyPaid!.currentBalancePaise, balanceBefore);

    // Test Estimate creation + conversion does NOT alter stock until converted
    const est = await createInvoiceTransactional({
      invoiceType: 'ESTIMATE',
      partyId: party._id.toString(),
      placeOfSupplyStateCode: '27',
      lines: [
        {
          itemId: item._id.toString(),
          unitUsed: 'BASE',
          enteredQty: 2,
          unitPricePaise: item.salePricePaise,
          discountPaise: 0,
        },
      ],
      paidPaise: 0,
      paymentMode: 'CREDIT',
      paymentRef: '',
      enableRoundOff: true,
      notes: 'Test estimate',
    });

    const itemAfterEst = await Item.findById(item._id);
    assert.equal(itemAfterEst!.currentStockBase, stockBefore - item.conversionFactor);

    const converted = await convertEstimateToSaleInvoice(est._id.toString());
    assert.equal(converted.invoiceType, 'SALE');
    const itemAfterConv = await Item.findById(item._id);
    assert.equal(itemAfterConv!.currentStockBase, stockBefore - item.conversionFactor - 2);

    // Allocate payment + settlement discount against converted sale invoice
    const discPaise = Math.min(500, converted.grandTotalPaise);
    const paidPartPaise = converted.grandTotalPaise - discPaise;
    const payWithDisc = await createPaymentTransactional({
      direction: 'IN',
      partyId: party._id.toString(),
      amountPaise: paidPartPaise,
      discountPaise: discPaise,
      mode: 'CASH',
      referenceNo: 'CASH-DISC-1',
      notes: 'Paid with settlement discount',
      allocations: [
        { invoiceId: converted._id.toString(), allocatedPaise: converted.grandTotalPaise },
      ],
    });
    assert.equal(payWithDisc.amountPaise, paidPartPaise);
    assert.equal(payWithDisc.discountPaise, discPaise);
    const partyAfterDisc = await Party.findById(party._id);
    assert.equal(partyAfterDisc!.currentBalancePaise, balanceBefore);
    const discLedgerEntry = await PartyLedger.findOne({
      refId: payWithDisc._id,
      refType: 'DISCOUNT',
    });
    assert.ok(discLedgerEntry);
    assert.equal(discLedgerEntry.creditPaise, discPaise);

    // Verify Expenses appear in Day Book totals
    const expCount = await Expense.countDocuments();
    assert.ok(expCount >= 3);
    const dayBook = await getDayBookReport();
    assert.ok(dayBook.totals.expensesPaise > 0);

    // Quick Sale calculator flow: 100 + 300 + 500 = 900 Cash for Walk-in Customer
    const quick = await createQuickSaleTransactional({
      lines: [
        { amountPaise: 10000, qty: 1 },
        { amountPaise: 30000, qty: 1 },
        { amountPaise: 50000, qty: 1 },
      ],
      billDiscountPaise: 0,
      paymentMode: 'CASH',
      paymentRef: '',
      notes: '',
    });
    assert.equal(quick.isQuickSale, true);
    assert.equal(quick.grandTotalPaise, 90000);
    assert.equal(quick.paymentStatus, 'PAID');
    assert.equal(quick.lines.map((l) => l.itemName).join(','), 'Item 1,Item 2,Item 3');

    // Quick Sale Qty × Rate + Discount flow: 10*5 (50) + 40*2 (80) = 130 - 10 discount = 120
    const quickDiscounted = await createQuickSaleTransactional({
      lines: [
        { amountPaise: 5000, qty: 10 },
        { amountPaise: 8000, qty: 40 },
      ],
      billDiscountPaise: 1000,
      paymentMode: 'CASH',
      paymentRef: '',
      notes: '',
    });
    assert.equal(quickDiscounted.subTotalTaxablePaise, 13000);
    assert.equal(quickDiscounted.billDiscountPaise, 1000);
    assert.equal(quickDiscounted.grandTotalPaise, 12000);
    assert.equal(quickDiscounted.lines[0].enteredQty, 10);
    assert.equal(quickDiscounted.lines[0].unitPricePaise, 500);
    assert.equal(quickDiscounted.lines[1].enteredQty, 40);
    assert.equal(quickDiscounted.lines[1].unitPricePaise, 200);

    // Quick Sale partial payment with balance due requires non-walk-in customer
    await assert.rejects(
      () =>
        createQuickSaleTransactional({
          lines: [{ amountPaise: 12000, qty: 1 }],
          billDiscountPaise: 0,
          paidPaise: 10000,
          paymentMode: 'CASH',
          paymentRef: '',
          notes: '',
        }),
      /customer/i
    );

    const quickDueCustomer = await createQuickSaleTransactional({
      partyId: party._id.toString(),
      lines: [{ amountPaise: 12000, qty: 1 }],
      billDiscountPaise: 0,
      paidPaise: 10000,
      paymentMode: 'CASH',
      paymentRef: '',
      notes: '',
    });
    assert.equal(quickDueCustomer.paidPaise, 10000);
    assert.equal(quickDueCustomer.balanceDuePaise, 2000);
    assert.equal(quickDueCustomer.paymentStatus, 'PARTIAL');
    assert.equal(quickDueCustomer.customerSnapshot.name, party.name);

    // Quick Purchase flow: vendor name, total 1500, paid 1000, balance 500
    const quickPur = await createQuickPurchaseTransactional({
      vendorName: 'Wholesale Test Vendor',
      vendorBillNo: 'VND-99',
      totalAmountPaise: 150000,
      paidPaise: 100000,
      paymentMode: 'UPI',
      paymentRef: 'UTR12345',
      notes: 'Quick stock purchase',
    });
    assert.equal(quickPur.invoiceType, 'PURCHASE');
    assert.equal(quickPur.grandTotalPaise, 150000);
    assert.equal(quickPur.paidPaise, 100000);
    assert.equal(quickPur.balanceDuePaise, 50000);
    assert.equal(quickPur.paymentStatus, 'PARTIAL');
    assert.equal(quickPur.customerSnapshot.name, 'Wholesale Test Vendor');

    const itemProfitAfterQuick = await getItemProfitReport();
    assert.ok(itemProfitAfterQuick.rows.length >= 1);

    const finalDayBook = await getDayBookReport();
    assert.equal(
      finalDayBook.totals.cashInHandPaise,
      finalDayBook.totals.moneyInPaise -
        finalDayBook.totals.moneyOutPaise -
        finalDayBook.totals.expensesPaise
    );
    assert.ok(finalDayBook.totals.payableDuePaise >= 50000);

    // Verify party ledger Opening + Total Debit - Total Credit === Closing invariant
    const seededOpeningParty = await Party.create({
      name: 'Opening Ledger Test Customer',
      type: 'CUSTOMER',
      stateCode: '27',
      openingBalancePaise: 50000,
      currentBalancePaise: 50000,
    });
    await PartyLedger.create({
      partyId: seededOpeningParty._id,
      partyName: seededOpeningParty.name,
      refType: 'OPENING',
      refId: seededOpeningParty._id,
      refNumber: 'OPENING',
      debitPaise: 50000,
      creditPaise: 0,
      balanceAfterPaise: 50000,
      note: 'Opening balance',
    });
    await createQuickSaleTransactional({
      partyId: seededOpeningParty._id.toString(),
      lines: [{ qty: 1, unitPricePaise: 25000, amountPaise: 25000 }],
      billDiscountPaise: 0,
      paidPaise: 10000,
      paymentMode: 'CASH',
      paymentRef: '',
      notes: '',
    });

    const stmt = await buildPartyLedgerReport(seededOpeningParty._id.toString());
    assert.ok(stmt);
    assert.equal(stmt.summary.openingBalancePaise, 50000);
    assert.equal(stmt.summary.totalDebitPaise, 25000);
    assert.equal(stmt.summary.totalCreditPaise, 10000);
    assert.equal(stmt.summary.closingBalancePaise, 65000);
    assert.equal(
      stmt.summary.openingBalancePaise +
        stmt.summary.totalDebitPaise -
        stmt.summary.totalCreditPaise,
      stmt.summary.closingBalancePaise
    );

    // Non-GST Sale Bill (gstEnabled: false): 0% GST charged even on 18% GST item
    const nonGstSale = await createInvoiceTransactional({
      invoiceType: 'SALE',
      partyId: party._id.toString(),
      placeOfSupplyStateCode: '27',
      lines: [
        {
          itemId: item._id.toString(),
          unitUsed: 'BASE',
          enteredQty: 2,
          unitPricePaise: item.salePricePaise,
          discountPaise: 0,
        },
      ],
      paidPaise: item.salePricePaise * 2,
      paymentMode: 'CASH',
      paymentRef: '',
      enableRoundOff: false,
      gstEnabled: false,
      notes: 'Non-GST sale test',
    });
    assert.equal(nonGstSale.gstEnabled, false);
    assert.equal(nonGstSale.totalTaxPaise, 0);
    assert.equal(nonGstSale.totalCgstPaise, 0);
    assert.equal(nonGstSale.totalSgstPaise, 0);
    assert.equal(nonGstSale.totalIgstPaise, 0);
    assert.equal(nonGstSale.grandTotalPaise, item.salePricePaise * 2);
  });
});
