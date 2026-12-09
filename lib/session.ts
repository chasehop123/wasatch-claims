import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Role = "dealer" | "rep" | "lead" | "am" | "finance";

export interface Me {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  dealerId: string | null;
}

/** The signed-in user and their role, read from the profiles table (never from the browser). */
export async function getMe(): Promise<Me | null> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: p } = await supabase
    .from("profiles")
    .select("full_name, role, dealer_id")
    .eq("user_id", auth.user.id)
    .single();
  if (!p) return null;
  return { id: auth.user.id, email: auth.user.email ?? "", fullName: p.full_name, role: p.role, dealerId: p.dealer_id };
}

export async function requireMe(): Promise<Me> {
  const me = await getMe();
  if (!me) redirect("/login");
  return me;
}

export const isStaff = (r: Role) => r === "rep" || r === "lead" || r === "am";
