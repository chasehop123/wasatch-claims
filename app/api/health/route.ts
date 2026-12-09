import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Health check for the uptime monitor: 200 when the app and database answer, 503 when they don't.
export async function GET() {
  const started = Date.now();
  try {
    const { count, error } = await createAdminClient().from("products").select("sku", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return Response.json({ status: "ok", database: "up", products: count, ms: Date.now() - started });
  } catch (e) {
    return Response.json({ status: "down", error: (e as Error).message }, { status: 503 });
  }
}
