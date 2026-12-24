import mongoose from 'mongoose';
import { HttpError } from '../utils/http.js';

// Do not silently fall back to non-atomic writes on standalone MongoDB.
export async function assetTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => fn(session));
  } catch (error) {
    if (error?.code === 20 && /transaction/i.test(error.message))
      throw new HttpError(503, 'Local MongoDB requires a replica set for safe asset changes. Configure the staging database as a replica set and retry.');
    throw error;
  } finally {
    await session.endSession();
  }
}
