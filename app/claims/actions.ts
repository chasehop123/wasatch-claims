"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireMe, isStaff } from "@/lib/session";
import { getLine, routeFor, statusForRoute } from "@/lib/claims";
import type { Reason } from "@/lib/route";

const DAMAGE: Reason[] = ["transit_damage", "retail_box_crushed"];

function photosFrom(formData: FormData): File[] {
  return formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
}

async function savePhotos(claimId: string, files: File[]) {
  const supabase = await createClient();
  for (const file of files) {
    const path = `${claimId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const up = await supabase.storage.from("claim-photos").upload(path, file, { contentType: file.type });
    if (up.error) throw new Error("Photo upload failed: " + up.error.message);
    const ins = await supabase.from("claim_photos").insert({ claim_id: claimId, path });
    if (ins.error) throw new Error(ins.error.message);
  }
}

export async function createClaim(formData: FormData) {
  const me = await requireMe();
  const supabase = await createClient();
  const back = (msg: string) => redirect("/claims/new?error=" + encodeURIComponent(msg));

  const lineId = Number(formData.get("order_line_id"));
  const qty = Number(formData.get("qty"));
  const reason = String(formData.get("reason")) as Reason;
  const cartonRaw = String(formData.get("carton_damaged") ?? "");
  const carton_damaged = cartonRaw === "yes" ? true : cartonRaw === "no" ? false : null;
  const description = String(formData.get("description") ?? "").trim();
  const photos = photosFrom(formData);

  if (!lineId) back("Pick the order line this claim is about.");
  if (!qty || qty < 1) back("Enter how many items the claim is for.");
  if (!reason) back("Pick a reason.");
  // Feature 1: dealers can't send a damage claim without photos.
  if (me.role === "dealer" && DAMAGE.includes(reason) && photos.length === 0) {
    back("Damage claims need at least one photo. Add photos and send again.");
  }

  const line = await getLine(supabase, lineId);
  if (!line) back("That order line wasn't found.");

  const route = routeFor(line!, { reason, qty, carton_damaged }, photos.length);

  // Flag a possible duplicate (same order line already claimed) at intake.
  const { data: earlier } = await supabase.from("claims").select("id").eq("order_line_id", lineId);
  const dupNote = earlier && earlier.length ? `Possible duplicate of ${earlier.map((c) => c.id).join(", ")}. ` : "";

  const { data: claim, error } = await supabase
    .from("claims")
    .insert({
      dealer_id: line!.orders.dealer_id,
      order_line_id: lineId,
      qty,
      reason,
      carton_damaged,
      description,
      suggested_route: route.route,
      route_reason: dupNote + route.why,
      status: dupNote ? "needs_lead" : statusForRoute(route.route),
    })
    .select("id")
    .single();
  if (error || !claim) back(error?.message ?? "Claim could not be saved.");

  try {
    await savePhotos(claim!.id, photos);
  } catch (e) {
    redirect(`/claims/${claim!.id}?error=` + encodeURIComponent((e as Error).message));
  }
  redirect(`/claims/${claim!.id}?ok=` + encodeURIComponent(isStaff(me.role) ? "Claim saved." : "Claim sent. We'll be in touch."));
}

export async function addPhotos(formData: FormData) {
  await requireMe();
  const claimId = String(formData.get("claim_id"));
  const photos = photosFrom(formData);
  try {
    if (photos.length === 0) throw new Error("Choose at least one photo.");
    await savePhotos(claimId, photos);
  } catch (e) {
    redirect(`/claims/${claimId}?error=` + encodeURIComponent((e as Error).message));
  }
  revalidatePath(`/claims/${claimId}`);
  redirect(`/claims/${claimId}?ok=Photos+added.`);
}

export async function createCredit(formData: FormData) {
  const me = await requireMe();
  const supabase = await createClient();
  const claimId = String(formData.get("claim_id"));
  const approveNow = formData.get("approve_now") === "on";
  const { error } = await supabase.from("credits").insert({
    claim_id: claimId,
    route: String(formData.get("route")),
    amount: Number(formData.get("amount")),
    approved_by: approveNow ? me.id : null,
  });
  // Whatever the database says (duplicate line, over $500, wrong role) goes straight back to the screen.
  if (error) redirect(`/claims/${claimId}?error=` + encodeURIComponent("The database refused: " + error.message));
  revalidatePath("/");
  redirect(`/claims/${claimId}?ok=Credit+saved.`);
}

export async function approveCredit(formData: FormData) {
  const me = await requireMe();
  const supabase = await createClient();
  const claimId = String(formData.get("claim_id"));
  const from = String(formData.get("from") ?? `/claims/${claimId}`);
  const { data, error } = await supabase
    .from("credits")
    .update({ approved_by: me.id })
    .eq("claim_id", claimId)
    .is("approved_by", null)
    .select("id");
  const sep = from.includes("?") ? "&" : "?";
  if (error) redirect(from + sep + "error=" + encodeURIComponent("The database refused: " + error.message));
  if (!data?.length) redirect(from + sep + "error=" + encodeURIComponent("Nothing to approve (or you can't approve it)."));
  revalidatePath("/");
  redirect(from + sep + "ok=" + encodeURIComponent(`Credit for ${claimId} approved.`));
}

export async function setStatus(formData: FormData) {
  await requireMe();
  const supabase = await createClient();
  const claimId = String(formData.get("claim_id"));
  const status = String(formData.get("status"));
  const { data, error } = await supabase.from("claims").update({ status }).eq("id", claimId).select("id");
  if (error) redirect(`/claims/${claimId}?error=` + encodeURIComponent("The database refused: " + error.message));
  if (!data?.length) redirect(`/claims/${claimId}?error=` + encodeURIComponent("You can't change this claim."));
  revalidatePath("/");
  redirect(`/claims/${claimId}?ok=Status+updated.`);
}
