import { Pool, types } from 'pg';

types.setTypeParser(1082, (value) => value);

export function makePool(connectionString: string): Pool {
  return new Pool({ connectionString, max: 10 });
}
