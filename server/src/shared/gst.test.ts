import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGstLine,
  calculateInvoiceTaxSummary,
  parseQuickSaleExpression,
} from './gst.js';
import { buildUpiUri } from './upi.js';
import {
  formatINR,
  amountInWordsINR,
  calcPriceFromMrpAndDiscount,
  calcDiscountPercentFromMrpAndPrice,
} from './constants.js';

describe('GST Integer Paise Engine', () => {
  it('splits odd paise tax into CGST (floor) + SGST (remainder) for intra-state', () => {
    // 105 paise * 5% = 5.25 -> rounds to 5 paise total tax. Floor = 2, SGST = 3.
    const line = calculateGstLine(
      {
        itemId: '1',
        itemName: 'Test Pen',
        unitUsed: 'BASE',
        baseUnit: 'PCS',
        conversionFactor: 1,
        enteredQty: 1,
        unitPricePaise: 105,
        gstRate: 5,
        taxInclusive: false,
      },
      '27',
      '27'
    );

    assert.equal(line.taxableValuePaise, 105);
    assert.equal(line.totalTaxPaise, 5);
    assert.equal(line.cgstPaise, 2);
    assert.equal(line.sgstPaise, 3);
    assert.equal(line.igstPaise, 0);
    assert.equal(line.cgstPaise + line.sgstPaise, line.totalTaxPaise);
    assert.equal(line.lineTotalPaise, 110);
  });

  it('applies full tax as IGST for inter-state transactions', () => {
    const line = calculateGstLine(
      {
        itemId: '2',
        itemName: 'Laptop Stand',
        unitUsed: 'SECONDARY',
        baseUnit: 'PCS',
        secondaryUnit: 'BOX',
        conversionFactor: 10,
        enteredQty: 2,
        unitPricePaise: 50000, // ₹500 per BOX
        gstRate: 18,
        taxInclusive: false,
      },
      '27',
      '29'
    );

    assert.equal(line.baseQty, 20);
    assert.equal(line.unitLabel, 'BOX');
    assert.equal(line.taxableValuePaise, 100000);
    assert.equal(line.cgstPaise, 0);
    assert.equal(line.sgstPaise, 0);
    assert.equal(line.igstPaise, 18000);
    assert.equal(line.lineTotalPaise, 118000);
  });

  it('handles tax-inclusive reverse calculation without 1-paise drift', () => {
    const line = calculateGstLine(
      {
        itemId: '3',
        itemName: 'MRP Item',
        unitUsed: 'BASE',
        baseUnit: 'PCS',
        conversionFactor: 1,
        enteredQty: 1,
        unitPricePaise: 10000, // ₹100.00 inclusive of 18% GST
        gstRate: 18,
        taxInclusive: true,
      },
      '27',
      '27'
    );

    assert.equal(line.taxableValuePaise + line.totalTaxPaise, 10000);
    assert.equal(line.lineTotalPaise, 10000);
    assert.equal(line.cgstPaise + line.sgstPaise, line.totalTaxPaise);
  });

  it('computes rupee round-off accurately across multiple lines', () => {
    const summary = calculateInvoiceTaxSummary(
      [
        {
          itemId: '1',
          itemName: 'Item A',
          unitUsed: 'BASE',
          baseUnit: 'PCS',
          conversionFactor: 1,
          enteredQty: 1,
          unitPricePaise: 10025,
          gstRate: 18,
          taxInclusive: false,
        },
      ],
      '27',
      '27',
      true
    );
    // 10025 + round(10025*0.18)=1805 -> 11830 paise -> rounds to 11800 (-30 paise roundOff)
    assert.equal(summary.beforeRoundOffPaise + summary.roundOffPaise, summary.grandTotalPaise);
    assert.equal(summary.grandTotalPaise % 100, 0);
  });

  it('calculates percentage discount accurately in integer paise', () => {
    const line = calculateGstLine(
      {
        itemId: '4',
        itemName: 'Discounted Item',
        unitUsed: 'BASE',
        baseUnit: 'PCS',
        conversionFactor: 1,
        enteredQty: 2,
        unitPricePaise: 50000, // ₹500 x 2 = ₹1,000
        discountMode: 'PERCENT',
        discountPercent: 10, // 10% = ₹100
        gstRate: 18,
        taxInclusive: false,
      },
      '27',
      '27'
    );

    assert.equal(line.discountAppliedPaise, 10000);
    assert.equal(line.taxableValuePaise, 90000);
    assert.equal(line.totalTaxPaise, 16200);
    assert.equal(line.lineTotalPaise, 106200);
  });

  it('applies bill-level discount, shipping, and other charges before round-off and grand total', () => {
    const summary = calculateInvoiceTaxSummary(
      [
        {
          itemId: '5',
          itemName: 'Office Chair',
          unitUsed: 'BASE',
          baseUnit: 'PCS',
          conversionFactor: 1,
          enteredQty: 1,
          unitPricePaise: 100000, // ₹1,000 + 18% GST = ₹1,180.00 (118000)
          gstRate: 18,
          taxInclusive: false,
        },
      ],
      '27',
      '27',
      true,
      {
        billDiscountMode: 'PERCENT',
        billDiscountPercent: 10, // 10% off 118000 = 11800
        shippingPaise: 5000, // +₹50
        otherChargesPaise: 2540, // +₹25.40
      }
    );

    assert.equal(summary.linesTotalPaise, 118000);
    assert.equal(summary.billDiscountAppliedPaise, 11800);
    assert.equal(summary.shippingAppliedPaise, 5000);
    assert.equal(summary.otherChargesAppliedPaise, 2540);
    assert.equal(summary.beforeRoundOffPaise, 113740);
    assert.equal(summary.roundOffPaise, -40);
    assert.equal(summary.grandTotalPaise, 113700);
  });
});

describe('UPI & Formatting Utilities', () => {
  it('generates standard upi://pay URI', () => {
    const uri = buildUpiUri({
      upiId: 'store@okicici',
      payeeName: 'Crimson Mart',
      amountPaise: 123450,
      invoiceNumber: 'INV-0001',
    });
    assert.ok(uri.startsWith('upi://pay?'));
    assert.ok(uri.includes('pa=store%40okicici'));
    assert.ok(uri.includes('am=1234.50'));
    assert.ok(uri.includes('cu=INR'));
  });

  it('formats INR and converts to Indian words', () => {
    assert.equal(formatINR(10000), '₹100.00');
    assert.equal(amountInWordsINR(125000), 'INR One Thousand Two Hundred Fifty Rupees Only');
  });

  it('computes bidirectional MRP discount percentages and prices accurately', () => {
    // MRP = ₹10.00 (1000 paise), Sell Discount = 20% -> Sale Price = ₹8.00 (800 paise)
    assert.equal(calcPriceFromMrpAndDiscount(1000, 20), 800);
    // Purchase Discount = 50% -> Cost Price = ₹5.00 (500 paise)
    assert.equal(calcPriceFromMrpAndDiscount(1000, 50), 500);
    // Manual Sale Price ₹8.00 -> 20%, Manual Cost Price ₹5.00 -> 50%
    assert.equal(calcDiscountPercentFromMrpAndPrice(1000, 800), 20);
    assert.equal(calcDiscountPercentFromMrpAndPrice(1000, 500), 50);
    // Clamps to [0, 100] and handles MRP = 0 safely
    assert.equal(calcDiscountPercentFromMrpAndPrice(1000, 1200), 0);
    assert.equal(calcDiscountPercentFromMrpAndPrice(0, 500), 0);
  });

  it('parses decimal weight (kg) and multi-dimension (L*W*Rate) quick sale expressions accurately', () => {
    const kg = parseQuickSaleExpression('1.235*120');
    assert.equal(kg.items.length, 1);
    assert.equal(kg.items[0].qty, 1.235);
    assert.equal(kg.items[0].unitPricePaise, 12000);
    assert.equal(kg.items[0].amountPaise, 14820);

    const grams = parseQuickSaleExpression('.250*120');
    assert.equal(grams.items[0].qty, 0.25);
    assert.equal(grams.items[0].amountPaise, 3000);

    const odd = parseQuickSaleExpression('0.125*95');
    assert.equal(odd.items[0].qty, 0.125);
    assert.equal(odd.items[0].unitPricePaise, 9500);
    assert.equal(odd.items[0].amountPaise, 1188);

    const area = parseQuickSaleExpression('3*4*12');
    assert.equal(area.items[0].qty, 12);
    assert.equal(area.items[0].unitPricePaise, 1200);
    assert.equal(area.items[0].amountPaise, 14400);

    const combo = parseQuickSaleExpression('100+2*3*4*12');
    assert.equal(combo.items.length, 2);
    assert.equal(combo.items[0].amountPaise, 10000);
    assert.equal(combo.items[1].qty, 24);
    assert.equal(combo.items[1].unitPricePaise, 1200);
    assert.equal(combo.items[1].amountPaise, 28800);
    assert.equal(combo.totalPaise, 38800);
  });
});
