import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { QrCode } from 'lucide-react-native';
import {
  amountInWordsINR,
  buildUpiUri,
  formatINR,
  getStateName,
  type PrintFormat,
} from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, InvoiceRecord } from '../types/api';

interface Props {
  invoice: InvoiceRecord;
  profile?: BusinessProfileDto;
  format: PrintFormat;
  canCollectUpi?: boolean;
  onPressCollectUpi?: () => void;
}

function normalizeHex(raw?: string): string {
  return raw && /^#[0-9a-fA-F]{6}$/.test(raw.trim()) ? raw.trim() : '#dc2626';
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHex(hex).slice(1);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('en-IN')} ${d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function InvoicePreviewCard({
  invoice,
  profile,
  format,
  canCollectUpi = false,
  onPressCollectUpi,
}: Props) {
  const normalTheme = profile?.normalTheme ?? 'CRIMSON_CLASSIC';
  const thermalTheme = profile?.thermalTheme ?? 'THERMAL_80MM_STD';
  const accent = normalizeHex(profile?.invoiceColor);
  const showLineGst = profile?.showLineGst ?? true;
  const showQrOnPrint = profile?.showQrOnPrint ?? true;
  const showTermsOnPrint = profile?.showTermsOnPrint ?? true;
  const footerNote =
    profile?.invoiceFooterNote ??
    'Thank you for your business! Goods once sold are subject to store terms.';

  const isNonGstBill = invoice.gstEnabled === false;
  const showTaxBreakdown = !invoice.isQuickSale && !isNonGstBill;
  const effectiveShowLineGst = showTaxBreakdown && showLineGst;

  const seller = {
    tradeName: invoice.sellerSnapshot?.tradeName || profile?.tradeName || 'MyBill',
    legalName: invoice.sellerSnapshot?.legalName || profile?.legalName || '',
    gstin: invoice.sellerSnapshot?.gstin ?? profile?.gstin ?? '',
    stateCode: invoice.sellerSnapshot?.stateCode || profile?.stateCode || '27',
    address: invoice.sellerSnapshot?.address ?? profile?.address ?? '',
    phone: invoice.sellerSnapshot?.phone ?? profile?.phone ?? '',
    upiId: invoice.sellerSnapshot?.upiId ?? profile?.upiId ?? '',
    upiPayeeName: invoice.sellerSnapshot?.upiPayeeName ?? profile?.upiPayeeName ?? '',
    logoDataUrl: invoice.sellerSnapshot?.logoDataUrl || profile?.logoDataUrl || '',
    signatureDataUrl: invoice.sellerSnapshot?.signatureDataUrl || profile?.signatureDataUrl || '',
  };

  const qrAmountPaise =
    invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise;
  const upiUri =
    qrAmountPaise > 0 && seller.upiId
      ? buildUpiUri({
          upiId: seller.upiId,
          payeeName: seller.upiPayeeName || seller.tradeName,
          amountPaise: qrAmountPaise,
          invoiceNumber: invoice.invoiceNumber,
        })
      : '';
  const showQr =
    showQrOnPrint &&
    Boolean(upiUri) &&
    qrAmountPaise > 0 &&
    invoice.invoiceType !== 'ESTIMATE' &&
    invoice.invoiceType !== 'PURCHASE';

  const docTitle =
    invoice.invoiceType === 'SALE'
      ? isNonGstBill
        ? 'BILL OF SUPPLY'
        : 'TAX INVOICE'
      : invoice.invoiceType === 'PURCHASE'
        ? 'PURCHASE BILL'
        : invoice.invoiceType === 'ESTIMATE'
          ? 'ESTIMATE / QUOTATION'
          : 'CREDIT NOTE';

  const formattedDate = formatDateTime(invoice.invoiceDate);

  // THERMAL RECEIPT PREVIEW (matches Web InvoicePrintDocument Thermal)
  if (format === 'THERMAL') {
    const is58mm = thermalTheme === 'THERMAL_58MM_MINI';
    const isCompact = thermalTheme === 'THERMAL_80MM_COMPACT';
    const mono = 'monospace';
    return (
      <View style={styles.thermalOuter}>
        <View style={[styles.thermalCard, { width: is58mm ? 236 : 304 }]}>
          <View style={styles.thermalSecCenter}>
            {Boolean(seller.logoDataUrl) && !isCompact && (
              <Image source={{ uri: seller.logoDataUrl }} style={styles.thermalLogo} resizeMode="contain" />
            )}
            <Text style={[styles.thermalBrand, { fontFamily: mono, fontSize: is58mm ? 13 : 15 }]}>
              {seller.tradeName}
            </Text>
            {!isCompact && Boolean(seller.address) && (
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>{seller.address}</Text>
            )}
            {!isCompact && Boolean(seller.phone) && (
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Ph: {seller.phone}</Text>
            )}
            {Boolean(seller.gstin) && (
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>GSTIN: {seller.gstin}</Text>
            )}
            <Text style={[styles.thermalDocTitle, { fontFamily: mono }]}>{docTitle}</Text>
          </View>

          <View style={styles.thermalSec}>
            <View style={styles.rowBetween}>
              <Text style={[styles.thermalBold, { fontFamily: mono }]}>{invoice.invoiceNumber}</Text>
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>{formattedDate}</Text>
            </View>
            {Boolean(invoice.challanNumber) && (
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Challan: {invoice.challanNumber}</Text>
            )}
            <Text style={[styles.thermalMeta, { fontFamily: mono }]} numberOfLines={1}>
              Party: {invoice.customerSnapshot.name}
            </Text>
            <View style={styles.rowBetween}>
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Mode: {invoice.paymentMode}</Text>
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>{invoice.paymentStatus}</Text>
            </View>
          </View>

          <View style={styles.thermalSec}>
            <View style={styles.rowBetween}>
              <Text style={[styles.thermalBold, { fontFamily: mono }]}>Item</Text>
              <Text style={[styles.thermalBold, { fontFamily: mono }]}>Amt</Text>
            </View>
            {invoice.lines.map((l, idx) => {
              const lineDisc = l.discountAppliedPaise ?? l.discountPaise ?? 0;
              return (
                <View key={`${l.itemId}-${idx}`} style={{ marginTop: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.thermalBold, { fontFamily: mono, flex: 1, paddingRight: 6 }]}>
                      {l.itemName}
                    </Text>
                    <Text style={[styles.thermalBold, { fontFamily: mono }]}>
                      {formatINR(l.lineTotalPaise)}
                    </Text>
                  </View>
                  {Boolean(l.serialNumber) && (
                    <Text style={[styles.thermalMeta, { fontFamily: mono, fontWeight: '700' }]}>
                      S/N: {l.serialNumber}
                    </Text>
                  )}
                  <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                    {invoice.isQuickSale
                      ? `${l.enteredQty} × ${formatINR(l.unitPricePaise)}`
                      : `${l.enteredQty} ${l.unitLabel} × ${formatINR(l.unitPricePaise)}${
                          isNonGstBill ? '' : ` (${l.gstRate}%)`
                        }`}
                    {lineDisc > 0 ? ` • Disc -${formatINR(lineDisc)}` : ''}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={styles.thermalSec}>
            {invoice.isQuickSale || isNonGstBill ? (
              <>
                <View style={styles.rowBetween}>
                  <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Total Items:</Text>
                  <Text style={[styles.thermalMeta, { fontFamily: mono }]}>{invoice.lines.length}</Text>
                </View>
                {invoice.billDiscountPaise > 0 && (
                  <View style={styles.rowBetween}>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Total Amt:</Text>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                      {formatINR(invoice.subTotalTaxablePaise)}
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <>
                <View style={styles.rowBetween}>
                  <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Taxable:</Text>
                  <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                    {formatINR(invoice.subTotalTaxablePaise)}
                  </Text>
                </View>
                {invoice.isIntraState ? (
                  <>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.thermalMeta, { fontFamily: mono }]}>CGST:</Text>
                      <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                        {formatINR(invoice.totalCgstPaise)}
                      </Text>
                    </View>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.thermalMeta, { fontFamily: mono }]}>SGST:</Text>
                      <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                        {formatINR(invoice.totalSgstPaise)}
                      </Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.rowBetween}>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>IGST:</Text>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                      {formatINR(invoice.totalIgstPaise)}
                    </Text>
                  </View>
                )}
              </>
            )}

            {invoice.billDiscountPaise > 0 && (
              <View style={styles.rowBetween}>
                <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Bill Disc:</Text>
                <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                  -{formatINR(invoice.billDiscountPaise)}
                </Text>
              </View>
            )}
            {invoice.shippingPaise > 0 && (
              <View style={styles.rowBetween}>
                <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                  {invoice.shippingLabel || 'Shipping'}:
                </Text>
                <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                  +{formatINR(invoice.shippingPaise)}
                </Text>
              </View>
            )}
            {(invoice.extraCharges ?? []).length > 0
              ? (invoice.extraCharges ?? []).map((c, idx) => (
                  <View key={`${c.label}-${idx}`} style={styles.rowBetween}>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>{c.label}:</Text>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                      +{formatINR(c.amountPaise)}
                    </Text>
                  </View>
                ))
              : invoice.otherChargesPaise > 0 && (
                  <View style={styles.rowBetween}>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Other Chg:</Text>
                    <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                      +{formatINR(invoice.otherChargesPaise)}
                    </Text>
                  </View>
                )}
            <View style={styles.rowBetween}>
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Round Off:</Text>
              <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                {formatINR(invoice.roundOffPaise ?? 0, true)}
              </Text>
            </View>
            <View style={[styles.rowBetween, styles.thermalGrandRow]}>
              <Text style={[styles.thermalGrandText, { fontFamily: mono }]}>TOTAL:</Text>
              <Text style={[styles.thermalGrandText, { fontFamily: mono }]}>
                {formatINR(invoice.grandTotalPaise)}
              </Text>
            </View>
            {invoice.invoiceType !== 'ESTIMATE' && (
              <View style={[styles.rowBetween, { marginTop: 3 }]}>
                <Text style={[styles.thermalMeta, { fontFamily: mono }]}>Paid / Due:</Text>
                <Text style={[styles.thermalMeta, { fontFamily: mono }]}>
                  {formatINR(invoice.paidPaise)} / {formatINR(invoice.balanceDuePaise)}
                </Text>
              </View>
            )}
          </View>

          {showQr && Boolean(upiUri) && (
            <TouchableOpacity
              disabled={!canCollectUpi || !onPressCollectUpi}
              onPress={onPressCollectUpi}
              activeOpacity={0.85}
              style={styles.thermalQrBox}
            >
              <Text style={[styles.thermalBold, { fontFamily: mono, marginBottom: 6 }]}>
                SCAN TO PAY VIA UPI
              </Text>
              <QRCode value={upiUri} size={is58mm ? 84 : 104} />
              <Text style={[styles.thermalMeta, { fontFamily: mono, marginTop: 4 }]}>{seller.upiId}</Text>
            </TouchableOpacity>
          )}

          {showTermsOnPrint && (
            <Text style={[styles.thermalFooter, { fontFamily: mono }]}>
              {footerNote || 'Thank you! Visit Again.'}
            </Text>
          )}
        </View>
      </View>
    );
  }

  // NORMAL (A4) PREVIEW (matches Web InvoicePrintDocument A4 themes)
  const isCrimson = normalTheme === 'CRIMSON_CLASSIC';
  const isGrid = normalTheme === 'GST_GRID_PRO';
  const outerBorderColor = isGrid ? '#262626' : isCrimson ? hexToRgba(accent, 0.3) : '#e5e5e5';
  const boxBorderColor = isGrid ? '#262626' : isCrimson ? hexToRgba(accent, 0.2) : '#e5e5e5';
  const boxBg = isGrid ? '#fafafa' : isCrimson ? hexToRgba(accent, 0.05) : '#fafafa';
  const thBg = isCrimson ? accent : isGrid ? '#171717' : '#f5f5f5';
  const thText = isCrimson || isGrid ? '#ffffff' : '#171717';
  const tableMinWidth = invoice.isQuickSale
    ? 340
    : effectiveShowLineGst
      ? 490
      : showTaxBreakdown
        ? 430
        : 370;

  return (
    <View
      style={[
        styles.a4Sheet,
        {
          borderColor: outerBorderColor,
          borderWidth: isGrid ? 2 : 1,
        },
      ]}
    >
      {/* Header */}
      <View
        style={[
          styles.a4Head,
          {
            borderBottomColor: isGrid ? '#262626' : isCrimson ? accent : '#d4d4d4',
            borderBottomWidth: isGrid || isCrimson ? 2 : 1,
          },
        ]}
      >
        <View style={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          {Boolean(seller.logoDataUrl) && (
            <Image source={{ uri: seller.logoDataUrl }} style={styles.a4Logo} resizeMode="contain" />
          )}
          <View style={{ flex: 1 }}>
            <Text style={[styles.a4Brand, { color: isCrimson ? accent : '#171717' }]}>
              {seller.tradeName}
            </Text>
            {Boolean(seller.legalName) && (
              <Text style={styles.a4Legal}>{seller.legalName}</Text>
            )}
            {Boolean(seller.address) && <Text style={styles.a4Meta}>{seller.address}</Text>}
            <Text style={styles.a4Meta}>
              GSTIN: {seller.gstin || 'UNREGISTERED'} • State: {seller.stateCode} (
              {getStateName(seller.stateCode)})
            </Text>
            {Boolean(seller.phone) && <Text style={styles.a4Meta}>Ph: {seller.phone}</Text>}
          </View>
        </View>

        <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
          <View
            style={[
              styles.docBadge,
              {
                backgroundColor: isGrid ? '#171717' : accent,
                borderRadius: isGrid ? 0 : 4,
              },
            ]}
          >
            <Text style={styles.docBadgeText}>{docTitle}</Text>
          </View>
          <Text style={styles.a4InvNo}>{invoice.invoiceNumber}</Text>
          <Text style={styles.a4Meta}>{formattedDate}</Text>
          {Boolean(invoice.challanNumber) && (
            <Text style={styles.a4Meta}>Challan: {invoice.challanNumber}</Text>
          )}
          {!isNonGstBill && (
            <Text style={[styles.a4GstMode, { color: isCrimson ? accent : '#404040' }]}>
              {invoice.isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
            </Text>
          )}
        </View>
      </View>

      {/* Bill To & Place of Supply */}
      <View
        style={[
          styles.partyCard,
          {
            borderColor: boxBorderColor,
            backgroundColor: boxBg,
            borderRadius: isGrid ? 0 : 8,
          },
        ]}
      >
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={[styles.cap, { color: isCrimson ? accent : '#737373' }]}>BILL TO</Text>
          <Text style={styles.partyName}>{invoice.customerSnapshot.name}</Text>
          {Boolean(invoice.customerSnapshot.address) && (
            <Text style={styles.a4Meta}>{invoice.customerSnapshot.address}</Text>
          )}
          {(Boolean(invoice.customerSnapshot.phone) || Boolean(invoice.customerSnapshot.gstin)) && (
            <Text style={styles.a4Meta}>
              {invoice.customerSnapshot.phone ? `Ph: ${invoice.customerSnapshot.phone}` : ''}
              {invoice.customerSnapshot.phone && invoice.customerSnapshot.gstin ? ' | ' : ''}
              {invoice.customerSnapshot.gstin ? `GSTIN: ${invoice.customerSnapshot.gstin}` : ''}
            </Text>
          )}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.cap, { color: isCrimson ? accent : '#737373' }]}>
            PLACE OF SUPPLY
          </Text>
          <Text style={styles.posVal}>
            {invoice.placeOfSupplyStateCode} — {getStateName(invoice.placeOfSupplyStateCode)}
          </Text>
          <Text style={styles.a4Meta}>
            Status: <Text style={{ fontWeight: '800', color: '#171717' }}>{invoice.paymentStatus}</Text> (
            {invoice.paymentMode.replace('_', ' ')})
          </Text>
        </View>
      </View>

      {/* Line Items Table (horizontally scrollable on narrow screens) */}
      <ScrollView horizontal showsHorizontalScrollIndicator style={{ marginTop: 10 }}>
        <View style={{ minWidth: tableMinWidth, width: '100%' }}>
          <View
            style={[
              styles.tRow,
              {
                backgroundColor: thBg,
                borderColor: isGrid ? '#262626' : isCrimson ? accent : '#d4d4d4',
                borderWidth: 1,
              },
            ]}
          >
            <Text style={[styles.th, { width: 24, color: thText }]}>#</Text>
            <Text style={[styles.th, { flex: 1, minWidth: 130, color: thText }]}>
              {invoice.isQuickSale ? 'Item' : 'Item & HSN'}
            </Text>
            <Text style={[styles.th, styles.numCol, { width: 58, color: thText }]}>Qty</Text>
            <Text style={[styles.th, styles.numCol, { width: 68, color: thText }]}>Rate</Text>
            {showTaxBreakdown && (
              <Text style={[styles.th, styles.numCol, { width: 70, color: thText }]}>Taxable</Text>
            )}
            {effectiveShowLineGst && (
              <Text style={[styles.th, styles.numCol, { width: 74, color: thText }]}>GST</Text>
            )}
            <Text style={[styles.th, styles.numCol, { width: 76, color: thText }]}>
              {invoice.isQuickSale ? 'Amount' : 'Total'}
            </Text>
          </View>

          {invoice.lines.map((l, idx) => {
            const lineDisc = l.discountAppliedPaise ?? l.discountPaise ?? 0;
            const lineTax = l.totalTaxPaise ?? l.cgstPaise + l.sgstPaise + l.igstPaise;
            return (
              <View
                key={`${l.itemId}-${idx}`}
                style={[
                  styles.tRow,
                  {
                    borderBottomWidth: 1,
                    borderBottomColor: isGrid ? '#262626' : '#e5e5e5',
                    borderLeftWidth: isGrid || isCrimson ? 1 : 0,
                    borderRightWidth: isGrid || isCrimson ? 1 : 0,
                    borderLeftColor: isGrid ? '#262626' : '#e5e5e5',
                    borderRightColor: isGrid ? '#262626' : '#e5e5e5',
                  },
                ]}
              >
                <Text style={[styles.td, { width: 24 }]}>{idx + 1}</Text>
                <View style={{ flex: 1, minWidth: 130, paddingHorizontal: 4 }}>
                  <Text style={styles.tdBold}>{l.itemName}</Text>
                  {!invoice.isQuickSale && Boolean(l.serialNumber) && (
                    <Text style={styles.snText}>S/N: {l.serialNumber}</Text>
                  )}
                  {!invoice.isQuickSale && (
                    <Text style={styles.tdSub}>
                      HSN: {l.hsnCode || '-'}
                      {effectiveShowLineGst
                        ? ` • ${l.gstRate}% ${l.taxInclusive ? '(Incl.)' : '(Excl.)'}`
                        : ''}
                      {lineDisc > 0 ? ` • Disc -${formatINR(lineDisc)}` : ''}
                    </Text>
                  )}
                </View>
                <Text style={[styles.td, styles.numCol, { width: 58 }]}>
                  {invoice.isQuickSale ? String(l.enteredQty) : `${l.enteredQty} ${l.unitLabel}`}
                </Text>
                <Text style={[styles.td, styles.numCol, { width: 68 }]}>
                  {formatINR(l.unitPricePaise)}
                </Text>
                {showTaxBreakdown && (
                  <Text style={[styles.td, styles.numCol, { width: 70 }]}>
                    {formatINR(l.taxableValuePaise)}
                  </Text>
                )}
                {effectiveShowLineGst && (
                  <View style={{ width: 74, alignItems: 'flex-end', paddingHorizontal: 4 }}>
                    <Text style={styles.td}>{formatINR(lineTax)}</Text>
                    <Text style={styles.tdSub}>
                      {invoice.isIntraState
                        ? `C:${formatINR(l.cgstPaise)} S:${formatINR(l.sgstPaise)}`
                        : `I:${formatINR(l.igstPaise)}`}
                    </Text>
                  </View>
                )}
                <Text style={[styles.tdBold, styles.numCol, { width: 76 }]}>
                  {formatINR(l.lineTotalPaise)}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Summary & Totals */}
      <View
        style={[
          styles.summaryCard,
          {
            borderColor: boxBorderColor,
            backgroundColor: boxBg,
            borderRadius: isGrid ? 0 : 8,
          },
        ]}
      >
        {invoice.isQuickSale || isNonGstBill ? (
          <>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Total Items</Text>
              <Text style={styles.sumVal}>{invoice.lines.length}</Text>
            </View>
            {invoice.billDiscountPaise > 0 && (
              <View style={styles.sumRow}>
                <Text style={styles.sumLabel}>Total Amount</Text>
                <Text style={styles.sumVal}>{formatINR(invoice.subTotalTaxablePaise)}</Text>
              </View>
            )}
          </>
        ) : (
          <>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Taxable Value</Text>
              <Text style={styles.sumVal}>{formatINR(invoice.subTotalTaxablePaise)}</Text>
            </View>
            {invoice.isIntraState ? (
              <>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>CGST</Text>
                  <Text style={styles.sumVal}>{formatINR(invoice.totalCgstPaise)}</Text>
                </View>
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>SGST</Text>
                  <Text style={styles.sumVal}>{formatINR(invoice.totalSgstPaise)}</Text>
                </View>
              </>
            ) : (
              <View style={styles.sumRow}>
                <Text style={styles.sumLabel}>IGST</Text>
                <Text style={styles.sumVal}>{formatINR(invoice.totalIgstPaise)}</Text>
              </View>
            )}
          </>
        )}

        {invoice.billDiscountPaise > 0 && (
          <View style={styles.sumRow}>
            <Text style={[styles.sumLabel, { color: '#047857' }]}>Bill Discount</Text>
            <Text style={[styles.sumVal, { color: '#047857' }]}>
              -{formatINR(invoice.billDiscountPaise)}
            </Text>
          </View>
        )}
        {invoice.shippingPaise > 0 && (
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>{invoice.shippingLabel || 'Shipping Charges'}</Text>
            <Text style={styles.sumVal}>+{formatINR(invoice.shippingPaise)}</Text>
          </View>
        )}
        {(invoice.extraCharges ?? []).length > 0
          ? (invoice.extraCharges ?? []).map((c, idx) => (
              <View key={`${c.label}-${idx}`} style={styles.sumRow}>
                <Text style={styles.sumLabel}>{c.label}</Text>
                <Text style={styles.sumVal}>+{formatINR(c.amountPaise)}</Text>
              </View>
            ))
          : invoice.otherChargesPaise > 0 && (
              <View style={styles.sumRow}>
                <Text style={styles.sumLabel}>Other Charges</Text>
                <Text style={styles.sumVal}>+{formatINR(invoice.otherChargesPaise)}</Text>
              </View>
            )}
        <View style={styles.sumRow}>
          <Text style={styles.sumLabel}>Round Off</Text>
          <Text style={styles.sumVal}>{formatINR(invoice.roundOffPaise ?? 0, true)}</Text>
        </View>

        <View
          style={[
            styles.grandRow,
            { borderTopColor: isGrid ? '#262626' : hexToRgba(accent, 0.35) },
          ]}
        >
          <Text style={[styles.grandLabel, { color: isGrid ? '#171717' : accent }]}>Grand Total</Text>
          <Text style={[styles.grandVal, { color: isGrid ? '#171717' : accent }]}>
            {formatINR(invoice.grandTotalPaise)}
          </Text>
        </View>

        {invoice.invoiceType !== 'ESTIMATE' && (
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>Paid / Balance</Text>
            <Text style={styles.sumVal}>
              {formatINR(invoice.paidPaise)} / {formatINR(invoice.balanceDuePaise)}
            </Text>
          </View>
        )}

        <View style={styles.wordsBox}>
          <Text style={[styles.cap, { color: isCrimson ? accent : '#737373' }]}>
            AMOUNT IN WORDS
          </Text>
          <Text style={styles.wordsVal}>{amountInWordsINR(invoice.grandTotalPaise)}</Text>
        </View>
      </View>

      {/* UPI QR */}
      {showQr && Boolean(upiUri) ? (
        <TouchableOpacity
          disabled={!canCollectUpi || !onPressCollectUpi}
          onPress={onPressCollectUpi}
          activeOpacity={0.85}
          style={styles.qrRow}
        >
          <QRCode value={upiUri} size={86} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.cap, { color: isCrimson ? accent : '#737373' }]}>
              SCAN TO PAY VIA UPI
            </Text>
            <Text style={styles.qrAmount}>{formatINR(qrAmountPaise)}</Text>
            <Text style={styles.a4Meta}>{seller.upiId}</Text>
            {canCollectUpi && (
              <Text style={[styles.a4Meta, { color: accent, fontWeight: '700', marginTop: 2 }]}>
                Tap QR to mark Paid
              </Text>
            )}
          </View>
        </TouchableOpacity>
      ) : canCollectUpi && onPressCollectUpi ? (
        <TouchableOpacity
          onPress={onPressCollectUpi}
          style={[styles.qrRow, { borderStyle: 'dashed', justifyContent: 'center' }]}
        >
          <QrCode size={18} color={accent} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: accent }}>
            Collect Balance via UPI QR
          </Text>
        </TouchableOpacity>
      ) : null}

      {/* Notes / Terms & Signatures */}
      {(showTermsOnPrint || Boolean(invoice.notes) || Boolean(seller.signatureDataUrl) || Boolean(invoice.customerSignatureDataUrl)) && (
        <View style={styles.footerSec}>
          <Text style={styles.a4Meta}>
            <Text style={{ fontWeight: '700', color: '#171717' }}>Notes / Terms: </Text>
            {invoice.notes || footerNote}
          </Text>
          <View style={styles.sigRow}>
            <View style={styles.sigBox}>
              {Boolean(invoice.customerSignatureDataUrl) && (
                <Image
                  source={{ uri: invoice.customerSignatureDataUrl }}
                  style={styles.sigImg}
                  resizeMode="contain"
                />
              )}
              <View style={styles.sigLine}>
                <Text style={styles.sigLbl}>Customer Signature</Text>
              </View>
            </View>
            <View style={[styles.sigBox, { alignItems: 'flex-end' }]}>
              {Boolean(seller.signatureDataUrl) && (
                <Image
                  source={{ uri: seller.signatureDataUrl }}
                  style={styles.sigImg}
                  resizeMode="contain"
                />
              )}
              <View style={[styles.sigLine, { alignItems: 'flex-end' }]}>
                <Text style={[styles.sigLbl, { fontWeight: '700', color: '#171717' }]}>
                  For {seller.tradeName}
                </Text>
                <Text style={styles.sigLbl}>Authorised Signatory</Text>
              </View>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 },
  // Thermal
  thermalOuter: { alignItems: 'center', paddingVertical: 4 },
  thermalCard: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d4d4d4',
    padding: 12,
  },
  thermalSecCenter: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#171717',
    paddingBottom: 8,
  },
  thermalSec: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#171717',
    paddingVertical: 6,
  },
  thermalLogo: { width: 96, height: 34, marginBottom: 4 },
  thermalBrand: { fontWeight: '700', color: '#000', textAlign: 'center' },
  thermalMeta: { fontSize: 10, color: '#000' },
  thermalBold: { fontSize: 10.5, fontWeight: '700', color: '#000' },
  thermalDocTitle: { fontSize: 11, fontWeight: '700', color: '#000', marginTop: 4 },
  thermalGrandRow: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#000',
    paddingTop: 5,
    marginTop: 5,
  },
  thermalGrandText: { fontSize: 12.5, fontWeight: '700', color: '#000' },
  thermalQrBox: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#171717',
    paddingVertical: 8,
  },
  thermalFooter: { fontSize: 9.5, color: '#000', textAlign: 'center', paddingTop: 6 },
  // A4
  a4Sheet: {
    backgroundColor: '#fff',
    padding: 12,
  },
  a4Head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 10,
  },
  a4Logo: {
    width: 44,
    height: 44,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e5e5e5',
  },
  a4Brand: { fontSize: 15, fontWeight: '800' },
  a4Legal: { fontSize: 10.5, fontWeight: '600', color: '#525252', marginTop: 1 },
  a4Meta: { fontSize: 10, color: '#525252', marginTop: 2 },
  docBadge: { paddingHorizontal: 8, paddingVertical: 3 },
  docBadgeText: { color: '#fff', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  a4InvNo: { fontSize: 13, fontWeight: '700', color: '#171717', marginTop: 4 },
  a4GstMode: { fontSize: 9.5, fontWeight: '700', marginTop: 2 },
  partyCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    padding: 10,
    borderWidth: 1,
  },
  cap: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  partyName: { fontSize: 12.5, fontWeight: '700', color: '#171717', marginTop: 2 },
  posVal: { fontSize: 10.5, fontWeight: '700', color: '#171717', marginTop: 2 },
  tRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, paddingHorizontal: 4 },
  th: { fontSize: 10, fontWeight: '700', paddingHorizontal: 4 },
  td: { fontSize: 10, color: '#171717', paddingHorizontal: 4 },
  tdBold: { fontSize: 10.5, fontWeight: '700', color: '#171717' },
  tdSub: { fontSize: 9, color: '#737373', marginTop: 1 },
  snText: { fontSize: 9.5, fontWeight: '800', color: '#171717', marginTop: 1 },
  numCol: { textAlign: 'right' },
  summaryCard: {
    marginTop: 12,
    padding: 10,
    borderWidth: 1,
    gap: 4,
  },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { fontSize: 10.5, color: '#525252' },
  sumVal: { fontSize: 10.5, fontWeight: '700', color: '#171717' },
  grandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 6,
    marginTop: 4,
  },
  grandLabel: { fontSize: 13, fontWeight: '800' },
  grandVal: { fontSize: 14, fontWeight: '800' },
  wordsBox: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#e5e5e5',
  },
  wordsVal: { fontSize: 10.5, fontWeight: '700', color: '#171717', marginTop: 2 },
  qrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e5e5e5',
    backgroundColor: '#fff',
  },
  qrAmount: { fontSize: 14, fontWeight: '800', color: '#171717', marginTop: 2 },
  footerSec: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e5e5e5',
    paddingTop: 8,
  },
  sigRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 10,
  },
  sigBox: { flex: 1 },
  sigImg: { width: 110, height: 34, marginBottom: 3 },
  sigLine: { borderTopWidth: 1, borderTopColor: '#a3a3a3', paddingTop: 3, width: '100%' },
  sigLbl: { fontSize: 9.5, color: '#525252' },
});
