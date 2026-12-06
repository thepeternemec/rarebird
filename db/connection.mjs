/** Same precedence as @rarebird/db: a linked Supabase database wins over the generic local connection. */
export function databaseUrl(environment = process.env) {
  return environment.SUPABASE_POSTGRES_URL || environment.DATABASE_URL;
}
