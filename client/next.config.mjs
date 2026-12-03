import { config } from "dotenv";
config({ path: '../server/.env.local' });
config({ path: '.env' });
config({ path: '../.env' });
// The API address and Supabase keys are baked into the web app when it is BUILT. A production build without them
// would silently point at http://localhost:4000, so stop the build with a clear message instead.
if (process.env.NODE_ENV === 'production' && process.env.npm_lifecycle_event === 'build') {
  const missing = ['NEXT_PUBLIC_API_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Set ${missing.join(', ')} in the hosting dashboard before building the web app (they are read at build time).`);
}
/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ['@projx/shared'],
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
    NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS: process.env.NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS || 'true',
  },
};
