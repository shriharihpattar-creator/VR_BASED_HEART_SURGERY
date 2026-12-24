// Runs before anything reads browser storage: upgrade stored settings to the current schema.
import { migrate } from './storage';

migrate();
