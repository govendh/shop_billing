import mongoose from 'mongoose';
import { AppError } from './validation.js';

const MAX_TX_RETRIES = 8;

function isRetryableTxError(err) {
  if (!err) return false;
  if (err.isAppError) return false;
  if (err.code === 11000 || err.code === 112) return true;
  const labels = err.errorLabels || err.result?.errorLabels;
  if (
    Array.isArray(labels) &&
    (labels.includes('TransientTransactionError') ||
      labels.includes('UnknownTransactionCommitResult'))
  ) {
    return true;
  }
  return false;
}

function isReplicaSetRequiredError(err) {
  return (
    err?.code === 20 ||
    (typeof err?.message === 'string' &&
      err.message.includes('Transaction numbers are only allowed on a replica set'))
  );
}

export async function runWithTransactionRetry(workFn) {
  let attempt = 0;

  while (true) {
    attempt += 1;
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await workFn(session);
      });
      return result;
    } catch (err) {
      if (isReplicaSetRequiredError(err)) {
        throw new AppError(
          500,
          'MongoDB transactions require a replica set (use MongoDB Atlas or a local single-node replica set).'
        );
      }
      if (isRetryableTxError(err) && attempt < MAX_TX_RETRIES) {
        const delayMs = 15 + Math.floor(Math.random() * 35);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }
}
