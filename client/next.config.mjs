import { config } from "dotenv";
config({ path: '../server/.env.local' });
config({ path: '.env' });
config({ path: '../.env' });
/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ['@projx/shared'],
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
  },
};
