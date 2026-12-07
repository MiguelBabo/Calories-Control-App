import { AppError } from './errorHandler.js';

export function createRequireAuth(authService) {
  return async (req, _res, next) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');

    if (scheme !== 'Bearer' || !token) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    req.user = await authService.authenticate(token);
    next();
  };
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user.role)) {
      throw new AppError('You do not have permission to do this', 403, 'FORBIDDEN');
    }
    next();
  };
}
