-- Wasatch Provisions dealer claims: schema, rules and roles.
-- Paste this whole file into the Supabase SQL editor and run it once.
-- The rules live HERE, in the database, so no app bug, agent or MCP client can get around them.

create type public.app_role as enum ('dealer', 'rep', 'lead', 'am', 'finance');

-- ---------- Records ----------

create table public.dealers (
  id    text primary key,
  name  text not null,
  email text
);

create table public.profiles (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role      public.app_role not null,
  dealer_id text references public.dealers (id),
  constraint dealer_role_needs_dealer check ((role = 'dealer') = (dealer_id is not null))
);

create table public.products (
  sku          text primary key,
  name         text not null,
  unit_price   numeric(10, 2) not null check (unit_price >= 0),
  is_seasonal  boolean not null default false,
  season_end   date,
  -- 'unknown' means nobody has confirmed whether it is safety-rated: the route engine sends those to the lead
  safety_rated text not null default 'no' check (safety_rated in ('yes', 'no', 'unknown'))
);

-- Loaded from the overnight portal export
create table public.orders (
  order_no     text primary key,
  dealer_id    text not null references public.dealers (id),
  invoiced_on  date not null,
  delivered_on date
);

create table public.order_lines (
  id         bigint generated always as identity primary key,
  order_no   text not null references public.orders (order_no),
  line_no    int not null,
  sku        text not null references public.products (sku),
  qty        int not null check (qty > 0),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  unique (order_no, line_no)
);

create sequence public.claim_seq start 200;

create table public.claims (
  id              text primary key default ('R-' || nextval('public.claim_seq')),
  dealer_id       text not null references public.dealers (id),
  order_line_id   bigint not null references public.order_lines (id),
  qty             int not null check (qty > 0),
  reason          text not null check (reason in
                    ('transit_damage', 'retail_box_crushed', 'unopened_return',
                     'opened_return', 'defect', 'lost_delivery', 'other')),
  carton_damaged  boolean,
  reported_on     date not null default current_date,
  description     text not null default '',
  status          text not null default 'new' check (status in
                    ('new', 'needs_info', 'needs_lead', 'awaiting_am', 'approved', 'denied', 'closed')),
  suggested_route text,
  route_reason    text,
  final_route     text,
  created_by      uuid references auth.users (id),
  created_at      timestamptz not null default now()
);

create table public.claim_photos (
  id          bigint generated always as identity primary key,
  claim_id    text not null references public.claims (id),
  path        text not null,
  uploaded_by uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

create table public.credits (
  id            bigint generated always as identity primary key,
  claim_id      text not null references public.claims (id),
  order_line_id bigint not null references public.order_lines (id),
  route         text not null check (route in ('packaging_credit', 'replacement', 'return')),
  amount        numeric(10, 2) not null check (amount > 0),
  created_by    uuid not null references public.profiles (user_id),
  created_at    timestamptz not null default now(),
  approved_by   uuid references public.profiles (user_id),
  approved_at   timestamptz,
  -- THE RULE: an order line can be credited only once, however the claim came in.
  constraint one_credit_per_order_line unique (order_line_id)
);

-- ---------- Who am I? (read from the database, never from the client) ----------

create function public.my_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where user_id = auth.uid()
$$;

create function public.my_dealer() returns text
language sql stable security definer set search_path = public as $$
  select dealer_id from public.profiles where user_id = auth.uid()
$$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('rep', 'lead', 'am'), false)
$$;

-- Helpers that look across tables without tripping row-level security on each other.
create function public.claim_dealer(p_claim_id text) returns text
language sql stable security definer set search_path = public as $$
  select dealer_id from public.claims where id = p_claim_id
$$;

create function public.claim_has_approved_credit(p_claim_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.credits where claim_id = p_claim_id and approved_by is not null)
$$;

-- ---------- Rule: claims must match the dealer's own order ----------

create function public.enforce_claim_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  line_dealer text;
  line_qty    int;
begin
  select o.dealer_id, l.qty into line_dealer, line_qty
  from public.order_lines l join public.orders o on o.order_no = l.order_no
  where l.id = new.order_line_id;

  if line_dealer is null then
    raise exception 'Order line % not found', new.order_line_id;
  end if;
  if line_dealer <> new.dealer_id then
    raise exception 'That order line belongs to a different dealer' using errcode = '42501';
  end if;
  if new.qty > line_qty then
    raise exception 'Claim quantity % is more than the % on the order line', new.qty, line_qty;
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    -- Dealers can file a claim, but never decide its outcome.
    if public.my_role() = 'dealer' then
      if new.status not in ('new', 'needs_info', 'needs_lead') then
        new.status := 'new';
      end if;
      new.final_route := null;
    end if;
  end if;

  -- 'approved' and 'awaiting_am' can only come from a real credit, so the status can be trusted.
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved')
     and not public.claim_has_approved_credit(new.id) then
    raise exception 'A claim is approved only when its credit is approved';
  end if;
  if new.status = 'awaiting_am' and (tg_op = 'INSERT' or old.status <> 'awaiting_am')
     and not exists (select 1 from public.credits where claim_id = new.id and approved_by is null and amount > 500) then
    raise exception 'A claim waits on an account manager only when it has an unapproved credit over $500';
  end if;
  return new;
end $$;

create trigger claims_rules before insert or update on public.claims
for each row execute function public.enforce_claim_rules();

-- ---------- Rule: who can create and approve credits ----------

create function public.enforce_credit_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  creator_role  public.app_role;
  approver_role public.app_role;
begin
  -- The order line always comes from the claim, so a client cannot dodge the unique rule.
  select order_line_id into new.order_line_id from public.claims where id = new.claim_id;
  if new.order_line_id is null then
    raise exception 'Claim % not found', new.claim_id;
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    select role into creator_role from public.profiles where user_id = new.created_by;
    if creator_role is null or creator_role not in ('rep', 'lead', 'am') then
      raise exception 'Only reps, the lead and account managers can create credits' using errcode = '42501';
    end if;
  else
    new.created_by := old.created_by;
    if old.approved_by is not null and
       (new.amount <> old.amount or new.route <> old.route or new.approved_by is distinct from old.approved_by) then
      raise exception 'An approved credit cannot be changed' using errcode = '42501';
    end if;
  end if;

  if new.approved_by is not null and (tg_op = 'INSERT' or old.approved_by is null) then
    if auth.uid() is not null and new.approved_by <> auth.uid() then
      raise exception 'You can only approve as yourself' using errcode = '42501';
    end if;
    select role into approver_role from public.profiles where user_id = new.approved_by;
    if approver_role is null or approver_role not in ('rep', 'lead', 'am') then
      raise exception 'This role cannot approve credits' using errcode = '42501';
    end if;
    if new.amount > 500 and approver_role <> 'am' then
      raise exception 'Credit of $% is over $500 and needs an account manager to approve it', new.amount
        using errcode = '42501';
    end if;
    if approver_role = 'am' and new.approved_by = new.created_by then
      raise exception 'An account manager cannot approve a credit they created' using errcode = '42501';
    end if;
    new.approved_at := now();
  end if;
  return new;
end $$;

create trigger credits_rules before insert or update on public.credits
for each row execute function public.enforce_credit_rules();

-- Keep the claim status in step with its credit, so the status can be trusted.
create function public.sync_claim_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.claims
  set final_route = new.route,
      status = case
        when new.approved_by is not null then 'approved'
        when new.amount > 500 then 'awaiting_am'
        else status
      end
  where id = new.claim_id;
  return new;
end $$;

create trigger credits_sync_status after insert or update on public.credits
for each row execute function public.sync_claim_status();

-- ---------- Roles: row-level security ----------

alter table public.dealers      enable row level security;
alter table public.profiles     enable row level security;
alter table public.products     enable row level security;
alter table public.orders       enable row level security;
alter table public.order_lines  enable row level security;
alter table public.claims       enable row level security;
alter table public.claim_photos enable row level security;
alter table public.credits      enable row level security;

create policy dealers_read on public.dealers for select to authenticated
  using (public.is_staff() or public.my_role() = 'finance' or id = public.my_dealer());

create policy profiles_read on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_staff() or public.my_role() = 'finance');

create policy products_read on public.products for select to authenticated using (true);

create policy orders_read on public.orders for select to authenticated
  using (public.is_staff() or dealer_id = public.my_dealer());

create policy order_lines_read on public.order_lines for select to authenticated
  using (public.is_staff() or exists (
    select 1 from public.orders o where o.order_no = order_lines.order_no and o.dealer_id = public.my_dealer()));

-- Claims: dealers see and file only their own; staff see all; finance sees claims with an approved credit.
create policy claims_read on public.claims for select to authenticated
  using (public.is_staff()
         or dealer_id = public.my_dealer()
         or (public.my_role() = 'finance' and public.claim_has_approved_credit(id)));

create policy claims_insert on public.claims for insert to authenticated
  with check (public.is_staff() or (public.my_role() = 'dealer' and dealer_id = public.my_dealer()));

create policy claims_update on public.claims for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy photos_read on public.claim_photos for select to authenticated
  using (public.is_staff() or public.claim_dealer(claim_id) = public.my_dealer());

create policy photos_insert on public.claim_photos for insert to authenticated
  with check (public.is_staff() or public.claim_dealer(claim_id) = public.my_dealer());

-- Credits: staff create and approve (the trigger enforces the $500 rule); finance reads approved only.
create policy credits_read on public.credits for select to authenticated
  using (public.is_staff()
         or (public.my_role() = 'finance' and approved_by is not null)
         or public.claim_dealer(claim_id) = public.my_dealer());

create policy credits_insert on public.credits for insert to authenticated
  with check (public.is_staff());

create policy credits_update on public.credits for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- No delete policies anywhere: nobody can delete a claim, photo or credit.

revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
