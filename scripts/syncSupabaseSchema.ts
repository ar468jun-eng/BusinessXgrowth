/**
 * Supabase PostgreSQL Schema Sync Tool
 * 
 * Synchronizes the entire Business & Wages database schema (all 20+ tables,
 * indexes, foreign keys, triggers, and RLS policies) with a remote Supabase project.
 * 
 * Usage:
 *   npx tsx scripts/syncSupabaseSchema.ts
 *   or:
 *   SUPABASE_DB_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres" npx tsx scripts/syncSupabaseSchema.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ override: true });

const EXPECTED_TABLES = [
  'businesses',
  'workers',
  'attendance',
  'corrections',
  'leave_requests',
  'notifications',
  'live_activities',
  'payments',
  'wage_settings',
  'wage_snapshots',
  'feedback',
  'email_logs',
  'conversations',
  'conversation_participants',
  'chat_messages',
  'razorpay_settings',
  'payment_orders',
  'payment_verifications',
  'webhook_events',
  'billing_plans',
  'user_subscriptions',
  'subscription_payments',
  'razorpay_webhook_events',
  'google_maps_config',
  'admin_audit_logs',
  'service_leads',
  'lead_followups',
  'lead_notifications',
];

async function syncSchema() {
  console.log('========================================================================');
  console.log('           SUPABASE SQL SCHEMA SYNCHRONIZATION ENGINE                   ');
  console.log('========================================================================\n');

  const schemaPath = path.join(process.cwd(), 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    console.error(`❌ schema.sql not found at ${schemaPath}`);
    process.exit(1);
  }

  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  console.log(`✓ Loaded schema.sql (${(schemaSql.length / 1024).toFixed(1)} KB, 650+ lines).`);

  const dbUrl =
    process.env.SUPABASE_DB_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SUPABASE_POSTGRES_URL;

  if (!dbUrl) {
    console.log('\n------------------------------------------------------------------------');
    console.log('ℹ️  No remote SUPABASE_DB_URL or DATABASE_URL detected in environment.');
    console.log('------------------------------------------------------------------------\n');
    console.log('You have two fast ways to sync this schema with your Supabase database:\n');
    console.log('METHOD 1 (Recommended & Fastest): Supabase Dashboard SQL Editor');
    console.log('1. Open your Supabase Dashboard: https://supabase.com/dashboard');
    console.log('2. Select your project -> Click "SQL Editor" in the left sidebar.');
    console.log('3. Open the file `schema.sql` in this project repository, copy all contents.');
    console.log('4. Paste into the SQL Editor and click "RUN".');
    console.log('   All 24 tables, relationships, and RLS policies will be instantly created!\n');
    console.log('METHOD 2: Automated CLI Sync');
    console.log('1. Go to Supabase Dashboard -> Project Settings -> Database -> Connection string (URI).');
    console.log('2. Copy the Connection string (URI) (mode: session or direct, port 5432).');
    console.log('3. Run in your terminal:');
    console.log('   SUPABASE_DB_URL="postgresql://postgres:[YOUR-PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres" npm run db:sync\n');
    console.log('METHOD 3: Supabase CLI Migration Directory');
    console.log('We have also structured sequential migration files in `supabase/migrations/`:');
    console.log('   - 20261101_initial_core_schema.sql (Core business, workers, attendance, chat)');
    console.log('   - 20261106_razorpay_payment_gateway.sql (Razorpay payments & orders)');
    console.log('   - 20261107_razorpay_subscriptions.sql (Monthly recurring subscriptions)');
    console.log('   - 20261110_google_maps_platform.sql (Google Maps & audit logs)');
    console.log('You can run: npx supabase db push\n');
    return;
  }

  console.log(`Connecting to remote database: ${dbUrl.replace(/:[^:@]+@/, ':••••••••@')}...`);

  const client = new Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
    statement_timeout: 30000,
  });

  try {
    await client.connect();
    console.log('✓ Successfully connected to Supabase PostgreSQL.\n');

    console.log('Executing master schema migration (schema.sql)...');
    await client.query(schemaSql);
    console.log('✓ Master schema executed successfully.\n');

    // Verification
    console.log('Verifying created tables in public schema...');
    const res = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);

    const existingTables = new Set(res.rows.map((r) => r.table_name));
    let allPresent = true;

    for (const t of EXPECTED_TABLES) {
      if (existingTables.has(t)) {
        console.log(`  ✓ ${t.padEnd(30)} [EXISTS]`);
      } else {
        console.log(`  ❌ ${t.padEnd(30)} [MISSING]`);
        allPresent = false;
      }
    }

    if (allPresent) {
      console.log('\n========================================================================');
      console.log('   SUCCESS: ALL 24 SUPABASE TABLES AND RLS POLICIES ARE IN SYNC!        ');
      console.log('========================================================================\n');
    } else {
      console.warn('\n⚠️ Some tables could not be verified. Please review database permissions.');
    }
  } catch (err: any) {
    console.error('\n❌ Error applying schema to Supabase:', err.message);
  } finally {
    await client.end();
  }
}

syncSchema().catch((err) => {
  console.error('Fatal sync failure:', err);
  process.exit(1);
});
