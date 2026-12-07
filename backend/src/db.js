import knex from 'knex';
import knexConfig from '../knexfile.js';
import { env } from './config/env.js';

export const db = knex(knexConfig[env.NODE_ENV]);
