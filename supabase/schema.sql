-- =====================================================================
--  FATEH POS — skema pangkalan data Supabase
--  Cara guna: Supabase Dashboard → SQL Editor → New query →
--  tampal SEMUA isi fail ini → tekan RUN (sekali sahaja).
-- =====================================================================

-- ---------- 1. JADUAL ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  staff_code  text unique not null,
  name        text not null,
  role        text not null default 'staff' check (role in ('admin','staff')),
  perms       jsonb not null default '{}'::jsonb,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.stock_items (
  id          text primary key,
  name        text not null,
  unit        text not null default 'unit',
  low_level   numeric not null default 0,
  manual      boolean not null default false,   -- true = tak ditolak automatik bila jual
  is_chicken  boolean not null default false,   -- true = borang belian guna ekor × potongan
  sort        int not null default 0,
  deleted     boolean not null default false,
  updated_at  timestamptz not null default now()
);

create table if not exists public.menu_items (
  id          text primary key,
  type        text not null default 'main' check (type in ('main','addon')),
  name        text not null,
  descr       text default '',
  price       numeric not null default 0,
  stock_item  text references public.stock_items(id),
  stock_qty   numeric not null default 0,       -- berapa unit stok ditolak setiap 1 jualan
  sort        int not null default 0,
  deleted     boolean not null default false,
  updated_at  timestamptz not null default now()
);

create table if not exists public.orders (
  id            text primary key,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  staff_id      uuid not null references public.profiles(id),
  staff_name    text,
  staff_code    text,
  device        text,
  type          text,             -- COD / Pickup Sendiri / Walk-in
  cust_name     text,
  phone         text,
  lines         jsonb not null default '[]'::jsonb,
  food          numeric not null default 0,
  cod           numeric not null default 0,
  pay           text,             -- Tunai / QR
  paid          numeric not null default 0,
  status        text not null default 'baru' check (status in ('baru','proses','siap','batal')),
  cancel_reason text,
  edited_by     text
);

create table if not exists public.purchases (
  id          text primary key,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  date        date not null default current_date,
  staff_id    uuid not null references public.profiles(id),
  staff_name  text,
  item_id     text references public.stock_items(id),   -- null = Lain-lain (tiada stok)
  name        text not null,
  qty         numeric not null default 0,              -- unit stok yang masuk (ayam: ketul)
  unit        text,
  ekor        numeric,
  potong      numeric,
  price       numeric not null default 0,
  shop        text,
  deleted     boolean not null default false
);

create table if not exists public.stock_moves (
  id          text primary key,
  created_at  timestamptz not null default now(),
  staff_id    uuid not null references public.profiles(id),
  staff_name  text,
  item_id     text not null references public.stock_items(id),
  qty         numeric not null,   -- + masuk, - keluar
  cost        numeric not null default 0,  -- kos belian (untuk kiraan kos purata)
  reason      text not null check (reason in ('belian','jual','wastage','kira','batal','edit','padam')),
  ref_id      text,
  note        text
);

create table if not exists public.activity_log (
  id          text primary key,
  created_at  timestamptz not null default now(),
  staff_id    uuid not null references public.profiles(id),
  staff_name  text,
  staff_code  text,
  device      text,
  action      text not null,
  detail      text
);

create table if not exists public.settings (
  key         text primary key,
  value       jsonb,
  updated_at  timestamptz not null default now()
);

create index if not exists orders_updated_idx on public.orders(updated_at);
create index if not exists purchases_updated_idx on public.purchases(updated_at);
create index if not exists moves_created_idx on public.stock_moves(created_at);
create index if not exists log_created_idx on public.activity_log(created_at);

-- ---------- 2. FUNGSI KEBENARAN ----------
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active and role = 'admin');
$$;

create or replace function public.has_perm(k text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active
                and (role = 'admin' or coalesce((perms->>k)::boolean, false)));
$$;

-- Kawal apa staff boleh ubah pada order
create or replace function public.orders_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    -- (upsert pada order sedia ada lalu laluan UPDATE di bawah, jadi dibenarkan di sini)
    if new.staff_id <> auth.uid() and not exists (select 1 from public.orders o where o.id = new.id) then
      raise exception 'Order mesti atas nama staff sendiri';
    end if;
    return new;
  end if;
  -- UPDATE
  if (old.lines is distinct from new.lines or old.food <> new.food or old.cod <> new.cod
      or old.cust_name is distinct from new.cust_name or old.phone is distinct from new.phone
      or old.type is distinct from new.type) and not public.has_perm('edit') then
    raise exception 'Tiada akses edit order';
  end if;
  if new.status = 'batal' and old.status <> 'batal' and not public.has_perm('batal') then
    raise exception 'Tiada akses batal order';
  end if;
  if old.status = 'batal' and new.status <> 'batal' then
    raise exception 'Order yang dibatal tak boleh dibuka semula';
  end if;
  new.staff_id := old.staff_id;  -- pemilik asal order tak boleh ditukar
  new.created_at := old.created_at;
  return new;
end $$;

drop trigger if exists orders_guard_trg on public.orders;
create trigger orders_guard_trg before insert or update on public.orders
  for each row execute function public.orders_guard();

-- Baki stok & kos purata (dikira dari semua pergerakan stok)
create or replace view public.stock_balance with (security_invoker = true) as
  select item_id,
         sum(qty) as qty,
         case when sum(case when reason = 'belian' and qty > 0 then qty else 0 end) > 0
              then sum(case when reason = 'belian' and qty > 0 then cost else 0 end)
                 / sum(case when reason = 'belian' and qty > 0 then qty else 0 end)
              else 0 end as avg_cost
  from public.stock_moves group by item_id;

-- ---------- 3. ROW LEVEL SECURITY ----------
alter table public.profiles     enable row level security;
alter table public.stock_items  enable row level security;
alter table public.menu_items   enable row level security;
alter table public.orders       enable row level security;
alter table public.purchases    enable row level security;
alter table public.stock_moves  enable row level security;
alter table public.activity_log enable row level security;
alter table public.settings     enable row level security;

drop policy if exists p_profiles_sel on public.profiles;
create policy p_profiles_sel on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists p_profiles_upd on public.profiles;
create policy p_profiles_upd on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists p_items_sel on public.stock_items;
create policy p_items_sel on public.stock_items for select to authenticated using (public.is_active());
drop policy if exists p_items_ins on public.stock_items;
create policy p_items_ins on public.stock_items for insert to authenticated with check (public.is_admin());
drop policy if exists p_items_upd on public.stock_items;
create policy p_items_upd on public.stock_items for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists p_menu_sel on public.menu_items;
create policy p_menu_sel on public.menu_items for select to authenticated using (public.is_active());
drop policy if exists p_menu_ins on public.menu_items;
create policy p_menu_ins on public.menu_items for insert to authenticated with check (public.has_perm('menu'));
drop policy if exists p_menu_upd on public.menu_items;
create policy p_menu_upd on public.menu_items for update to authenticated using (public.has_perm('menu')) with check (public.has_perm('menu'));

drop policy if exists p_orders_sel on public.orders;
create policy p_orders_sel on public.orders for select to authenticated
  using (public.is_active() and (staff_id = auth.uid() or public.has_perm('order') or public.has_perm('ring_all')));
drop policy if exists p_orders_ins on public.orders;
create policy p_orders_ins on public.orders for insert to authenticated with check (public.is_active());
drop policy if exists p_orders_upd on public.orders;
create policy p_orders_upd on public.orders for update to authenticated
  using (public.is_active() and (staff_id = auth.uid() or public.has_perm('order')))
  with check (public.is_active());

drop policy if exists p_buy_sel on public.purchases;
create policy p_buy_sel on public.purchases for select to authenticated
  using (public.has_perm('beli') or public.has_perm('ring_all'));
drop policy if exists p_buy_ins on public.purchases;
create policy p_buy_ins on public.purchases for insert to authenticated with check (public.has_perm('beli'));
drop policy if exists p_buy_upd on public.purchases;
create policy p_buy_upd on public.purchases for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists p_moves_sel on public.stock_moves;
create policy p_moves_sel on public.stock_moves for select to authenticated using (public.is_active());
drop policy if exists p_moves_ins on public.stock_moves;
create policy p_moves_ins on public.stock_moves for insert to authenticated with check (
  public.is_active() and staff_id = auth.uid() and (
    reason in ('jual','batal','edit')
    or (reason = 'belian'  and public.has_perm('beli'))
    or (reason = 'wastage' and public.has_perm('wastage'))
    or (reason = 'kira'    and public.has_perm('kira'))
    or (reason = 'padam'   and public.is_admin())
  ));

drop policy if exists p_log_sel on public.activity_log;
create policy p_log_sel on public.activity_log for select to authenticated using (public.is_admin());
drop policy if exists p_log_ins on public.activity_log;
create policy p_log_ins on public.activity_log for insert to authenticated
  with check (public.is_active() and staff_id = auth.uid());

drop policy if exists p_set_sel on public.settings;
create policy p_set_sel on public.settings for select to authenticated using (public.is_active());
drop policy if exists p_set_ins on public.settings;
create policy p_set_ins on public.settings for insert to authenticated
  with check (public.is_admin() or (key = 'qr' and public.has_perm('qr')));
drop policy if exists p_set_upd on public.settings;
create policy p_set_upd on public.settings for update to authenticated
  using (public.is_admin() or (key = 'qr' and public.has_perm('qr')))
  with check (public.is_admin() or (key = 'qr' and public.has_perm('qr')));

grant select on public.stock_balance to authenticated;

-- ---------- 4. DATA AWAL (bahan stok & menu) ----------
insert into public.stock_items (id,name,unit,low_level,manual,is_chicken,sort) values
  ('ayam','Ayam (siap potong)','ketul',20,false,true,1),
  ('lutut','Lutut ayam','keping',10,false,false,2),
  ('kaki','Kaki ayam','ketul',10,false,false,3),
  ('chop','Chicken chop','keping',5,false,false,4),
  ('tepung','Tepung bancuh','pek',2,true,false,5),
  ('minyak','Minyak masak','botol',1,true,false,6)
on conflict (id) do nothing;

insert into public.menu_items (id,type,name,descr,price,stock_item,stock_qty,sort) values
  ('m1','main','Set Ayam Crispy','2 ketul ayam + Garlic Sos + Kentang',8.00,'ayam',2,1),
  ('m2','main','Lutut Ayam Crispy','Lutut Ayam + Garlic Sos + Sos Cili',5.90,'lutut',1,2),
  ('m3','main','Set Kaki Ayam Crispy','Kaki ayam + Garlic Sos + Sos Cili + Salad',10.00,'kaki',1,3),
  ('m4','main','Set Nasi + Chicken Chop Crispy','Chicken chop + Nasi + Garlic Sos + Sos Cili + Salad',11.90,'chop',1,4),
  ('m5','main','Set Chicken Chop Crispy','Chicken Chop + Garlic Sos + Sos Cili + Kentang + Salad',11.90,'chop',1,5),
  ('a1','addon','Garlic Sos','',1.00,null,0,1),
  ('a2','addon','Sos Cili','',0.50,null,0,2),
  ('a3','addon','Kentang','',2.50,null,0,3),
  ('a4','addon','Salad','',1.50,null,0,4),
  ('a5','addon','Nasi','',2.00,null,0,5),
  ('a6','addon','Ayam (1 ketul)','',3.50,'ayam',1,6)
on conflict (id) do nothing;

insert into public.settings (key,value) values ('shop','{"name":"Fateh Crispy Station"}')
on conflict (key) do nothing;
