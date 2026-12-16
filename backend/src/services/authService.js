import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { AppError } from '../middlewares/errorHandler.js';

const PG_UNIQUE_VIOLATION = '23505';

export function createAuthService({ userRepository, jwtSecret, jwtExpiresIn, bcryptRounds }) {
  // Compared against when the e-mail does not exist, so response time does not reveal
  // whether an account exists.
  const dummyHash = bcrypt.hashSync('timing-equalizer', bcryptRounds);

  const invalidCredentials = () =>
    new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  const invalidToken = () => new AppError('Invalid or expired token', 401, 'INVALID_TOKEN');
  const emailTaken = () => new AppError('E-mail already registered', 409, 'EMAIL_TAKEN');

  function signToken(user) {
    return jwt.sign({ role: user.role }, jwtSecret, {
      subject: user.id,
      expiresIn: jwtExpiresIn,
      algorithm: 'HS256',
    });
  }

  function toPublic({ id, name, email, role, created_at }) {
    return { id, name, email, role, created_at };
  }

  return {
    async login(email, password) {
      const user = await userRepository.findByEmailWithHash(email);
      const passwordMatches = await bcrypt.compare(password, user?.password_hash ?? dummyHash);

      if (!user || !passwordMatches) throw invalidCredentials();

      // Transparent upgrade: if the stored hash is weaker than the configured cost (e.g. created
      // with a lower BCRYPT_ROUNDS), re-hash now, while we have the plaintext password.
      if (bcrypt.getRounds(user.password_hash) < bcryptRounds) {
        const upgradedHash = await bcrypt.hash(password, bcryptRounds);
        await userRepository.updatePasswordHash(user.id, upgradedHash);
      }

      return { token: signToken(user), user: toPublic(user) };
    },

    // Resolves the token to the CURRENT database user, so removed users or role changes
    // take effect immediately instead of when the token expires.
    async authenticate(token) {
      let payload;
      try {
        payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      } catch {
        throw invalidToken();
      }

      const user = await userRepository.findById(payload.sub);
      if (!user) throw invalidToken();
      return user;
    },

    async createUser({ name, email, password, role = 'user' }) {
      if (await userRepository.emailExists(email)) throw emailTaken();

      const passwordHash = await bcrypt.hash(password, bcryptRounds);
      try {
        return await userRepository.create({ name, email, passwordHash, role });
      } catch (err) {
        if (err.code === PG_UNIQUE_VIOLATION) throw emailTaken();
        throw err;
      }
    },

    // Public sign-up: always a regular user, then logs in right away.
    async register({ name, email, password }) {
      const user = await this.createUser({ name, email, password, role: 'user' });
      return { token: signToken(user), user: toPublic(user) };
    },

    async changePassword(userId, currentPassword, newPassword) {
      const user = await userRepository.findByIdWithHash(userId);
      const matches = user && (await bcrypt.compare(currentPassword, user.password_hash));
      if (!matches) throw new AppError('Current password is incorrect', 400, 'WRONG_PASSWORD');

      const passwordHash = await bcrypt.hash(newPassword, bcryptRounds);
      await userRepository.updatePasswordHash(userId, passwordHash);
    },
  };
}
