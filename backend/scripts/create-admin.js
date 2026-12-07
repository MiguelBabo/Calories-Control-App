// Creates the first admin (registration is closed, so there is no public sign-up).
//
// Interactive:      npm run create-admin -w backend
// Non-interactive:  ADMIN_NAME=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run create-admin -w backend
//
// Prefer the interactive mode: the password is typed hidden and never lands in shell history.
import readline from 'node:readline/promises';
import { ZodError } from 'zod';
import { env } from '../src/config/env.js';
import { db } from '../src/db.js';
import { createUserRepository } from '../src/repositories/userRepository.js';
import { createAuthService } from '../src/services/authService.js';
import { createUserSchema } from '../src/schemas/auth.js';

function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('No TTY available. Set ADMIN_PASSWORD to run non-interactively.'));
      return;
    }

    process.stdout.write(question);
    let password = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');

    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(password);
          return;
        }
        if (char === '\u0003') process.exit(130); // Ctrl+C
        if (char === '\u007f' || char === '\b') password = password.slice(0, -1);
        else password += char;
      }
    };
    process.stdin.on('data', onData);
  });
}

async function main() {
  let { ADMIN_NAME: name, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;

  if (!name || !email) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    name ||= await rl.question('Name: ');
    email ||= await rl.question('E-mail: ');
    rl.close();
  }
  password ||= await askHidden('Password (min. 8 chars): ');

  const input = createUserSchema.parse({ name, email, password, role: 'admin' });

  const authService = createAuthService({
    userRepository: createUserRepository(db),
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN,
    bcryptRounds: env.BCRYPT_ROUNDS,
  });

  const user = await authService.createUser(input);
  console.log(`Admin created: ${user.email} (${user.id})`);
}

main()
  .catch((err) => {
    const message =
      err instanceof ZodError ? err.issues.map((i) => i.message).join('; ') : err.message;
    console.error(`Failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
