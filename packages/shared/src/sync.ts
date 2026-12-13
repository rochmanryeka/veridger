import { z } from 'zod';
import {
  budgetSchema,
  categorySchema,
  debtPaymentSchema,
  debtSchema,
  savingsGoalSchema,
  transactionSchema,
  uuidSchema,
  walletSchema,
} from './schemas.js';

export const syncEntityTypeSchema = z.enum([
  'wallets',
  'categories',
  'transactions',
  'budgets',
  'savingsGoals',
  'debts',
  'debtPayments',
]);
export type SyncEntityType = z.infer<typeof syncEntityTypeSchema>;

export const syncActionSchema = z.enum(['upsert', 'delete']);
export type SyncAction = z.infer<typeof syncActionSchema>;

export const syncOperationSchema = z.object({
  operationId: uuidSchema,
  entityType: syncEntityTypeSchema,
  entityId: uuidSchema,
  action: syncActionSchema,
  clientTimestamp: z.string().min(10),
  payload: z.record(z.unknown()),
});
export type SyncOperation = z.infer<typeof syncOperationSchema>;

export const syncPushRequestSchema = z.object({
  deviceId: z.string().trim().min(4).max(128),
  operations: z.array(syncOperationSchema).min(1).max(100),
});
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

export const syncOperationResultSchema = z.object({
  operationId: uuidSchema,
  entityType: syncEntityTypeSchema,
  entityId: uuidSchema,
  status: z.enum(['accepted', 'duplicate', 'conflict', 'rejected']),
  serverSeq: z.number().int().min(0),
  reason: z.string().optional(),
});
export type SyncOperationResult = z.infer<typeof syncOperationResultSchema>;

export const syncPushResponseSchema = z.object({
  serverTime: z.string(),
  latestCursor: z.number().int().min(0),
  results: z.array(syncOperationResultSchema),
});
export type SyncPushResponse = z.infer<typeof syncPushResponseSchema>;

export const syncPullChangesSchema = z.object({
  wallets: z.array(walletSchema),
  categories: z.array(categorySchema),
  transactions: z.array(transactionSchema),
  budgets: z.array(budgetSchema),
  savingsGoals: z.array(savingsGoalSchema),
  debts: z.array(debtSchema),
  debtPayments: z.array(debtPaymentSchema),
});
export type SyncPullChanges = z.infer<typeof syncPullChangesSchema>;

export const syncPullResponseSchema = z.object({
  serverTime: z.string(),
  nextCursor: z.number().int().min(0),
  hasMore: z.boolean(),
  changes: syncPullChangesSchema,
});
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;

export const syncStatusResponseSchema = z.object({
  latestCursor: z.number().int().min(0),
  counts: z.object({
    wallets: z.number().int().min(0),
    categories: z.number().int().min(0),
    transactions: z.number().int().min(0),
    budgets: z.number().int().min(0),
    savingsGoals: z.number().int().min(0),
    debts: z.number().int().min(0),
    debtPayments: z.number().int().min(0),
  }),
});
export type SyncStatusResponse = z.infer<typeof syncStatusResponseSchema>;

export const userProfileSchema = z.object({
  id: uuidSchema,
  email: z.string().email(),
  name: z.string(),
  avatarUrl: z.string().nullable().default(null),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const authSessionResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresInSeconds: z.number().int().positive(),
  user: userProfileSchema,
});
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;
