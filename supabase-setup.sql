-- 건축기사 기출 풀이: Supabase 설정
-- Supabase 대시보드 > SQL Editor > New query 에 전체를 붙여 넣고 Run 을 누르세요. 한 번만 실행하면 됩니다.

-- 1) 회원 정보 (아이디, 승인 상태, 관리자 여부)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2) 회원별 공부 기록 (시험 기록, 오답노트, 넣은 문제 등)
create table if not exists public.user_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- 3) 관리자인지, 승인된 회원인지 확인하는 함수
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;
create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status = 'approved' from public.profiles where id = auth.uid()), false);
$$;

-- 4) 가입하면 회원 정보를 자동으로 만듦. 맨 처음 가입한 사람은 관리자로 바로 승인됨.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  perform pg_advisory_xact_lock(4242);
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, username, status, is_admin)
  values (
    new.id,
    lower(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))),
    case when first_user then 'approved' else 'pending' end,
    first_user
  );
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5) 회원은 관리자 여부와 승인 상태를 스스로 바꿀 수 없음 (관리자만 가능)
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'only admin';
  end if;
  if new.id = auth.uid() and (new.is_admin is distinct from old.is_admin or new.status is distinct from old.status) then
    raise exception 'cannot change own role';
  end if;
  new.username := old.username;
  return new;
end;
$$;
drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();

-- 6) 접근 규칙 (Row Level Security)
alter table public.profiles enable row level security;
alter table public.user_data enable row level security;

drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "user_data_own" on public.user_data;
create policy "user_data_own" on public.user_data
  for all using (user_id = auth.uid() and public.is_approved())
  with check (user_id = auth.uid() and public.is_approved());

grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.user_data to authenticated;
