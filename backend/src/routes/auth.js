import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { validate } from '../middlewares/validate.js';
import { changePasswordSchema, loginSchema, registerSchema } from '../schemas/auth.js';

export function createAuthRouter({ controller, requireAuth, loginRateLimit }) {
  const router = Router();

  // Brute-force protection: counted per IP.
  const loginLimiter = rateLimit({
    windowMs: loginRateLimit.windowMs,
    limit: loginRateLimit.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many login attempts, try again later' },
    },
  });

  // Open sign-up (decision of the family): same per-IP limit as login, role always 'user'.
  const registerLimiter = rateLimit({
    windowMs: loginRateLimit.windowMs,
    limit: loginRateLimit.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts, try again later' },
    },
  });

  router.post('/login', loginLimiter, validate(loginSchema), controller.login);
  router.post('/register', registerLimiter, validate(registerSchema), controller.register);
  router.get('/me', requireAuth, controller.me);
  router.patch('/password', requireAuth, validate(changePasswordSchema), controller.changePassword);

  return router;
}
