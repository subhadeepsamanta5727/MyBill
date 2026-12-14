import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { createQuickPurchaseSchema } from '../shared/index.js';
import { signCloudinaryParams } from '../services/cloudinaryService.js';

describe('Cloudinary Signing & Quick Purchase Image Schema', () => {
  it('generates deterministic Cloudinary SHA-1 signature over sorted params', () => {
    const sigA = signCloudinaryParams(
      { timestamp: 1700000000, folder: 'mybill/purchases', emptyParam: '' },
      'test_secret'
    );
    const sigB = signCloudinaryParams(
      { folder: 'mybill/purchases', timestamp: 1700000000 },
      'test_secret'
    );
    const expected = crypto
      .createHash('sha1')
      .update('folder=mybill/purchases&timestamp=1700000000test_secret')
      .digest('hex');
    assert.equal(sigA, expected);
    assert.equal(sigB, expected);
  });

  it('allows optional billImageUrl and billImagePublicId on quick purchase', () => {
    const withoutPhoto = createQuickPurchaseSchema.parse({
      vendorName: 'Test Supplier',
      totalAmountPaise: 50000,
    });
    assert.equal(withoutPhoto.billImageUrl, undefined);

    const withPhoto = createQuickPurchaseSchema.parse({
      vendorName: 'Test Supplier',
      totalAmountPaise: 50000,
      billImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/bill.jpg',
      billImagePublicId: 'mybill/purchases/bill_123',
    });
    assert.equal(withPhoto.billImageUrl, 'https://res.cloudinary.com/demo/image/upload/v1/bill.jpg');
    assert.equal(withPhoto.billImagePublicId, 'mybill/purchases/bill_123');
  });
});
