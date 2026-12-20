import { z } from 'zod';
export const registerSchema = z.object({ email: z.string().email(), password: z.string().min(8) });
export const loginSchema = registerSchema;
export const transferSchema = z.object({ fromAccountId: z.string().uuid(), toAccountId: z.string().uuid(), amount: z.number().positive().finite(), category: z.string().trim().min(1).max(40).default('transfer'), description: z.string().trim().max(200).optional() }).refine(x => x.fromAccountId !== x.toAccountId, { message: 'Accounts must be different' });
export const depositSchema = z.object({ amount: z.number().positive().finite(), description: z.string().trim().max(200).optional() });
export function parse<T>(schema: z.ZodSchema<T>, value: unknown) { const result = schema.safeParse(value); if (!result.success) { const error = new Error(result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ')); (error as any).status = 400; throw error; } return result.data; }
