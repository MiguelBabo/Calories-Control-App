import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email().max(255));

// bcrypt only uses the first 72 BYTES; longer passwords would be silently truncated.
const newPassword = z
  .string()
  .min(8, 'Password must have at least 8 characters')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Password is too long (max 72 bytes)');

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email,
  password: newPassword,
  role: z.enum(['user', 'admin']).default('user'),
});

// Public sign-up: no `role` field. Zod strips unknown keys, so a client cannot ask for admin.
export const registerSchema = createUserSchema.omit({ role: true });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword,
});
