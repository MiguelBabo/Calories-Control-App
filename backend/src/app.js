import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createUsersRouter } from './routes/users.js';
import { createFoodsRouter } from './routes/foods.js';
import { createMealsRouter } from './routes/meals.js';
import { createEntriesRouter } from './routes/entries.js';
import { createAiRouter } from './routes/ai.js';
import { createAdminFoodsRouter } from './routes/adminFoods.js';
import { createAdminFoodRepository } from './repositories/adminFoodRepository.js';
import { createAdminFoodService } from './services/adminFoodService.js';
import { createAdminFoodController } from './controllers/adminFoodController.js';
import { createPendingEntryService } from './services/pendingEntryService.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createFoodRepository } from './repositories/foodRepository.js';
import { createFoodService } from './services/foodService.js';
import { createAiFoodService } from './services/aiFoodService.js';
import { createFoodDictionary } from './services/foodDictionary.js';
import { createFoodController } from './controllers/foodController.js';
import { createMealController } from './controllers/mealController.js';
import { createEntryController } from './controllers/entryController.js';
import { createEntryRepository } from './repositories/entryRepository.js';
import { createEntryService } from './services/entryService.js';
import { createMealParserService } from './services/mealParserService.js';
import { createAuthService } from './services/authService.js';
import { createAuthController } from './controllers/authController.js';
import { createUserController } from './controllers/userController.js';
import { createRequireAuth } from './middlewares/auth.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';

const DEFAULT_LOGIN_RATE_LIMIT = { windowMs: 15 * 60 * 1000, limit: 10 };

// The app is built from injected dependencies so tests can swap them (database, Gemini...).
export function createApp({
  db,
  corsOrigin,
  auth,
  loginRateLimit = DEFAULT_LOGIN_RATE_LIMIT,
  trustProxy = false,
  gemini = null, // Gemini client; null disables AI lookups (503 AI_NOT_CONFIGURED)
  aiLookupsPerMinute = 6,
  timezone = 'America/Sao_Paulo', // decides what "today" is for the family
  pendingOptions = {}, // tuning of the retry of entries waiting for the AI (tests)
  now = () => new Date(), // injectable clock (tests)
}) {
  const app = express();

  // Behind Render/Railway the client IP comes in X-Forwarded-For (needed by the rate limiter).
  if (trustProxy) app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '50kb' }));

  const userRepository = createUserRepository(db);
  const authService = createAuthService({ userRepository, ...auth });
  const requireAuth = createRequireAuth(authService);

  app.use('/health', createHealthRouter(db));
  app.use(
    '/auth',
    createAuthRouter({
      controller: createAuthController(authService),
      requireAuth,
      loginRateLimit,
    }),
  );
  app.use(
    '/users',
    createUsersRouter({
      controller: createUserController({ authService, userRepository }),
      requireAuth,
    }),
  );

  const foodRepository = createFoodRepository(db);
  const foodDictionary = createFoodDictionary({ foodRepository });
  const aiFoodService = createAiFoodService({
    gemini,
    foodRepository,
    foodDictionary,
    perUserPerMinute: aiLookupsPerMinute,
    now,
  });
  const foodService = createFoodService({ foodRepository, aiFoodService, foodDictionary });
  app.use(
    '/foods',
    createFoodsRouter({ controller: createFoodController(foodService), requireAuth }),
  );

  app.use(
    '/admin/foods',
    createAdminFoodsRouter({
      controller: createAdminFoodController(
        createAdminFoodService({
          adminFoodRepository: createAdminFoodRepository(db),
          foodDictionary,
          now,
        }),
      ),
      requireAuth,
    }),
  );

  const mealParserService = createMealParserService({
    foodRepository,
    foodDictionary,
    aiFoodService,
  });
  app.use(
    '/meals',
    createMealsRouter({ controller: createMealController(mealParserService), requireAuth }),
  );

  const entryRepository = createEntryRepository(db);
  const entryService = createEntryService({
    entryRepository,
    foodRepository,
    foodDictionary,
    aiFoodService,
    timezone,
    now,
  });
  app.use(
    '/entries',
    createEntriesRouter({ controller: createEntryController(entryService), requireAuth }),
  );

  app.use('/ai', createAiRouter({ aiFoodService, requireAuth }));

  // Retries what is waiting for the AI. server.js puts it on a timer; tests call runOnce().
  app.locals.pendingEntryService = createPendingEntryService({
    entryRepository,
    mealParserService,
    aiFoodService,
    now,
    ...pendingOptions,
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
