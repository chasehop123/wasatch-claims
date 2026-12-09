-- Break the rules on purpose. Run after /api/setup has loaded the demo data.
-- Paste into the Supabase SQL editor and run: you get one row per attempt with what the database said.
-- Everything it changes is undone at the end, so your demo data stays clean.

create or replace function public.break_the_rules()
returns table (attempt text, database_said text)
language plpgsql as $$
declare
  a text[] := '{}';
  r text[] := '{}';
  rep  uuid;
  lead uuid;
  am1  uuid;
begin
  select user_id into rep  from public.profiles where role = 'rep' and full_name like 'Jordan%';
  select user_id into lead from public.profiles where role = 'lead' limit 1;
  select user_id into am1  from public.profiles where full_name like 'Alex%';

  begin -- everything inside this block is rolled back at the end
    insert into public.credits (claim_id, route, amount, created_by) values ('R-106', 'replacement', 1846, rep);
    a := array_append(a, '1. Rep sets up the $1,846 replacement credit on R-106');
    r := array_append(r, 'Allowed. Claim status is now: ' || (select status from public.claims where id = 'R-106'));

    begin
      insert into public.credits (claim_id, route, amount, created_by) values ('R-106', 'replacement', 1846, rep);
      a := array_append(a, '2. A second credit on the same order line'); r := array_append(r, 'NOT REFUSED');
    exception when others then
      a := array_append(a, '2. A second credit on the same order line'); r := array_append(r, sqlerrm);
    end;

    begin
      update public.credits set approved_by = rep where claim_id = 'R-106';
      a := array_append(a, '3. The rep approves the $1,846 credit'); r := array_append(r, 'NOT REFUSED');
    exception when others then
      a := array_append(a, '3. The rep approves the $1,846 credit'); r := array_append(r, sqlerrm);
    end;

    begin
      update public.credits set approved_by = lead where claim_id = 'R-106';
      a := array_append(a, '4. Sam (lead) approves the $1,846 credit'); r := array_append(r, 'NOT REFUSED');
    exception when others then
      a := array_append(a, '4. Sam (lead) approves the $1,846 credit'); r := array_append(r, sqlerrm);
    end;

    begin
      update public.claims set status = 'approved' where id = 'R-106';
      a := array_append(a, '5. Marking the claim approved by hand'); r := array_append(r, 'NOT REFUSED');
    exception when others then
      a := array_append(a, '5. Marking the claim approved by hand'); r := array_append(r, sqlerrm);
    end;

    update public.credits set approved_by = am1 where claim_id = 'R-106';
    a := array_append(a, '6. An account manager approves it');
    r := array_append(r, 'Allowed. Claim status is now: ' || (select status from public.claims where id = 'R-106'));

    begin
      update public.credits set amount = 5000 where claim_id = 'R-106';
      a := array_append(a, '7. Changing the amount after approval'); r := array_append(r, 'NOT REFUSED');
    exception when others then
      a := array_append(a, '7. Changing the amount after approval'); r := array_append(r, sqlerrm);
    end;

    raise exception 'undo';
  exception when others then
    if sqlerrm <> 'undo' then
      a := array_append(a, 'Setup problem'); r := array_append(r, sqlerrm);
    end if;
  end;

  return query select unnest(a), unnest(r);
end $$;

select * from public.break_the_rules();
