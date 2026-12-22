const SUPABASE_URL = 'https://hxmuzicvmbiplmukfjaw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_K8CujWaOQPXRjGE7EeTy8g_kJPhF8CX';

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: "kanban" },
});