import mongoose, { type ClientSession } from 'mongoose';
import { env } from '../config/env.js';

let transactionsSupported: boolean | null = null;

export async function connectDB(): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 8000,
  });

  try {
    const admin = conn.connection.db?.admin();
    const hello = await admin?.command({ hello: 1 });
    transactionsSupported = Boolean(hello?.setName || hello?.msg === 'isdbgrid');
    console.log(
      `[DB] Connected to MongoDB (${conn.connection.name}) | ReplicaSet Transactions: ${
        transactionsSupported ? `ENABLED (${hello?.setName ?? 'mongos'})` : 'STANDALONE FALLBACK'
      }`
    );
  } catch {
    transactionsSupported = false;
  }

  return conn;
}

/**
 * Runs work inside a real MongoDB ACID session transaction when connected to a replica set.
 * Falls back cleanly only if running on a standalone server without replica set enabled.
 */
export async function withDbTransaction<T>(
  work: (session: ClientSession | null) => Promise<T>
): Promise<T> {
  if (transactionsSupported === false) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('Transaction numbers are only allowed on a replica set member') ||
      msg.includes('does not support retryable writes')
    ) {
      transactionsSupported = false;
      console.warn('[DB] Standalone MongoDB detected; falling back to non-session execution.');
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export function sessionOpts(session: ClientSession | null): { session?: ClientSession } {
  return session ? { session } : {};
}
