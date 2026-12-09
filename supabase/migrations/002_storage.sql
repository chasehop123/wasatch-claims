-- Private bucket for claim photos. Run after 001_schema.sql.
insert into storage.buckets (id, name, public)
values ('claim-photos', 'claim-photos', false)
on conflict (id) do nothing;

-- Signed-in users can upload into the bucket (the app files each photo under its claim).
create policy "claim photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'claim-photos');

-- A photo can be read only by someone who can see its claim (claim_photos has row-level security).
create policy "claim photos read" on storage.objects for select to authenticated
  using (bucket_id = 'claim-photos'
         and exists (select 1 from public.claim_photos p where p.path = storage.objects.name));
