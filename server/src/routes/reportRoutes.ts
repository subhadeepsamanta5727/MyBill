import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  getDashboardSummary,
  getDayBookReport,
  getGstReport,
  getItemProfitReport,
  getPartyStatementReport,
  getStockSummaryReport,
} from '../services/reportService.js';

export const reportRouter = Router();

reportRouter.get('/dashboard', requireAuth, async (_req, res, next) => {
  try {
    res.json(await getDashboardSummary());
  } catch (err) {
    next(err);
  }
});

function readReportDateParams(query: Record<string, unknown>) {
  const from = typeof query.from === 'string' && query.from.trim() ? query.from.trim() : undefined;
  const to = typeof query.to === 'string' && query.to.trim() ? query.to.trim() : undefined;
  const tzRaw = typeof query.tzOffset === 'string' ? Number(query.tzOffset) : undefined;
  const tzOffsetMinutes =
    tzRaw !== undefined && Number.isFinite(tzRaw) && Math.abs(tzRaw) <= 840 ? tzRaw : undefined;
  return { from, to, tzOffsetMinutes };
}

reportRouter.get('/day-book', requireAuth, async (req, res, next) => {
  try {
    const { from, to, tzOffsetMinutes } = readReportDateParams(req.query as Record<string, unknown>);
    res.json(await getDayBookReport(from, to, tzOffsetMinutes));
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/party-statement/:partyId', requireAuth, async (req, res, next) => {
  try {
    const { from, to, tzOffsetMinutes } = readReportDateParams(req.query as Record<string, unknown>);
    const report = await getPartyStatementReport(
      String(req.params.partyId),
      from,
      to,
      tzOffsetMinutes
    );
    if (!report) throw new AppError(404, 'Party not found');
    res.json(report);
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/stock-summary', requireAuth, async (_req, res, next) => {
  try {
    res.json(await getStockSummaryReport());
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/item-profit', requireAuth, async (req, res, next) => {
  try {
    const { from, to, tzOffsetMinutes } = readReportDateParams(req.query as Record<string, unknown>);
    res.json(await getItemProfitReport(from, to, tzOffsetMinutes));
  } catch (err) {
    next(err);
  }
});

reportRouter.get('/gst', requireAuth, async (req, res, next) => {
  try {
    const { from, to, tzOffsetMinutes } = readReportDateParams(req.query as Record<string, unknown>);
    res.json(await getGstReport(from, to, tzOffsetMinutes));
  } catch (err) {
    next(err);
  }
});
