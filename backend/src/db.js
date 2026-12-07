import knex from 'knex';
import pg from 'pg';
import knexConfig from '../knexfile.js';
import { env } from './config/env.js';

// Calendar dates stay plain strings (see utils/dates.js): a JS Date would shift the day by time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export const db = knex(knexConfig[env.NODE_ENV]);
