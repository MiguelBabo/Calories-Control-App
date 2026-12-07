import { seedFoods } from './lib/buildFoodRows.js';

// Populates the global foods table. Safe to re-run (idempotent, never overwrites admin edits).
export async function seed(knex) {
  const result = await seedFoods(knex);
  console.log(
    `Foods: ${result.foodsInserted} inserted of ${result.foodsTotal}, ${result.metadataUpdated} metadata synced | ` +
      `Aliases: ${result.aliasesInserted} inserted of ${result.aliasesTotal}`,
  );
}
