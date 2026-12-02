import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Next.js reads .env.local; load it for the Prisma CLI too (then .env as a fallback)
config({ path: ".env.local" });
config();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // migrations need a direct (non-pooled) connection; the app itself uses DATABASE_URL
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
    // only needed for local `prisma migrate dev` against the prisma dev server
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
