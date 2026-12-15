import { z } from 'zod';

export const isoDateTimeSchema = z.string().min(10);
export const uuidSchema = z.string().min(8).max(128);
export const monthKeySchema = z.string().regex(/^\d{4}-\d{2}$/, 'Format bulan harus YYYY-MM');

export const baseEntityFields = {
  id: uuidSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  deletedAt: isoDateTimeSchema.nullable().default(null),
};

export const walletTypeSchema = z.enum(['cash', 'bank', 'ewallet', 'credit', 'savings']);
export type WalletType = z.infer<typeof walletTypeSchema>;

export const walletSchema = z.object({
  ...baseEntityFields,
  name: z.string().trim().min(1).max(80),
  type: walletTypeSchema,
  initialBalance: z.number().int(),
  currency: z.string().trim().min(3).max(6).default('IDR'),
  includeInTotal: z.boolean().default(true),
  isArchived: z.boolean().default(false),
  icon: z.string().trim().min(1).max(40).default('wallet'),
  sortOrder: z.number().int().default(0),
});
export type Wallet = z.infer<typeof walletSchema>;

export const categoryTypeSchema = z.enum(['income', 'expense']);
export type CategoryType = z.infer<typeof categoryTypeSchema>;

export const categorySchema = z.object({
  ...baseEntityFields,
  name: z.string().trim().min(1).max(60),
  type: categoryTypeSchema,
  icon: z.string().trim().min(1).max(40).default('tag'),
  isDefault: z.boolean().default(false),
});
export type Category = z.infer<typeof categorySchema>;

export const transactionTypeSchema = z.enum(['income', 'expense', 'transfer']);
export type TransactionType = z.infer<typeof transactionTypeSchema>;

export const transactionSchema = z.object({
  ...baseEntityFields,
  type: transactionTypeSchema,
  amount: z.number().int().positive(),
  walletId: uuidSchema,
  toWalletId: uuidSchema.nullable().default(null),
  adminFee: z.number().int().min(0).default(0),
  categoryId: uuidSchema.nullable().default(null),
  note: z.string().trim().max(240).default(''),
  occurredAt: isoDateTimeSchema,
  source: z.enum(['manual', 'voice', 'receipt', 'adjustment', 'savings', 'debt']).default('manual'),
});
export type Transaction = z.infer<typeof transactionSchema>;

export const budgetSchema = z.object({
  ...baseEntityFields,
  categoryId: uuidSchema,
  monthKey: monthKeySchema,
  limitAmount: z.number().int().positive(),
});
export type Budget = z.infer<typeof budgetSchema>;

export const savingsGoalStatusSchema = z.enum(['active', 'completed', 'archived']);
export type SavingsGoalStatus = z.infer<typeof savingsGoalStatusSchema>;

export const savingsGoalSchema = z.object({
  ...baseEntityFields,
  name: z.string().trim().min(1).max(80),
  targetAmount: z.number().int().positive(),
  currentAmount: z.number().int().min(0).default(0),
  targetDate: z.string().nullable().default(null),
  walletId: uuidSchema.nullable().default(null),
  icon: z.string().trim().min(1).max(40).default('target'),
  status: savingsGoalStatusSchema.default('active'),
});
export type SavingsGoal = z.infer<typeof savingsGoalSchema>;

export const debtTypeSchema = z.enum(['payable', 'receivable']);
export type DebtType = z.infer<typeof debtTypeSchema>;

export const debtStatusSchema = z.enum(['open', 'settled']);
export type DebtStatus = z.infer<typeof debtStatusSchema>;

export const debtSchema = z.object({
  ...baseEntityFields,
  type: debtTypeSchema,
  personName: z.string().trim().min(1).max(80),
  totalAmount: z.number().int().positive(),
  paidAmount: z.number().int().min(0).default(0),
  dueDate: z.string().nullable().default(null),
  note: z.string().trim().max(240).default(''),
  status: debtStatusSchema.default('open'),
});
export type Debt = z.infer<typeof debtSchema>;

export const debtPaymentSchema = z.object({
  ...baseEntityFields,
  debtId: uuidSchema,
  amount: z.number().int().positive(),
  paidAt: isoDateTimeSchema,
  walletId: uuidSchema.nullable().default(null),
  transactionId: uuidSchema.nullable().default(null),
  note: z.string().trim().max(200).default(''),
});
export type DebtPayment = z.infer<typeof debtPaymentSchema>;

export interface DefaultCategorySeed {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
}

export const DEFAULT_CATEGORIES: DefaultCategorySeed[] = [
  // Pengeluaran
  { id: 'cat-exp-food', name: 'Makan & Minum', type: 'expense', icon: 'utensils' },
  { id: 'cat-exp-transport', name: 'Transportasi', type: 'expense', icon: 'car' },
  { id: 'cat-exp-shopping', name: 'Belanja', type: 'expense', icon: 'shopping-bag' },
  { id: 'cat-exp-bills', name: 'Tagihan & Utilitas', type: 'expense', icon: 'receipt' },
  { id: 'cat-exp-health', name: 'Kesehatan', type: 'expense', icon: 'heart-pulse' },
  { id: 'cat-exp-leisure', name: 'Hiburan', type: 'expense', icon: 'film' },
  { id: 'cat-exp-education', name: 'Pendidikan', type: 'expense', icon: 'graduation-cap' },
  { id: 'cat-exp-family', name: 'Keluarga & Sosial', type: 'expense', icon: 'users' },
  { id: 'cat-exp-housing', name: 'Rumah & Kos', type: 'expense', icon: 'home' },
  { id: 'cat-exp-other', name: 'Pengeluaran Lainnya', type: 'expense', icon: 'circle-ellipsis' },
  // Pemasukan
  { id: 'cat-inc-salary', name: 'Gaji', type: 'income', icon: 'briefcase' },
  { id: 'cat-inc-bonus', name: 'Bonus & THR', type: 'income', icon: 'award' },
  { id: 'cat-inc-business', name: 'Usaha & Freelance', type: 'income', icon: 'store' },
  { id: 'cat-inc-invest', name: 'Investasi & Dividen', type: 'income', icon: 'trending-up' },
  { id: 'cat-inc-gift', name: 'Hadiah & Cashback', type: 'income', icon: 'gift' },
  { id: 'cat-inc-other', name: 'Pemasukan Lainnya', type: 'income', icon: 'plus-circle' },
];
