-- 건축기사 기출 풀이: 문제별 정답률 (전체 회원 합계)
-- Supabase 대시보드 > SQL Editor > New query 에 전체를 붙여 넣고 Run 을 누르세요. 한 번만 실행하면 됩니다.
-- 누가 풀었는지는 남기지 않고, 문제별로 "푼 횟수"와 "맞힌 횟수"만 더합니다.

create table if not exists public.q_stats (
  qid text primary key,
  n integer not null default 0,
  ok integer not null default 0
);
alter table public.q_stats enable row level security;

drop policy if exists "q_stats: 승인 회원 조회" on public.q_stats;
create policy "q_stats: 승인 회원 조회" on public.q_stats for select using (public.is_approved());
grant select on public.q_stats to authenticated;

-- 채점할 때 한 번에 기록: items = [{"id":"문제ID","ok":true}, ...]
create or replace function public.record_answers(items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare it jsonb;
begin
  if not public.is_approved() then raise exception '승인된 회원만 기록할 수 있습니다'; end if;
  if jsonb_array_length(items) > 200 then raise exception '한 번에 200문항까지'; end if;
  for it in select * from jsonb_array_elements(items) loop
    insert into public.q_stats (qid, n, ok)
    values (left(it->>'id', 80), 1, case when (it->>'ok')::boolean then 1 else 0 end)
    on conflict (qid) do update set n = q_stats.n + 1, ok = q_stats.ok + excluded.ok;
  end loop;
end;
$$;
revoke all on function public.record_answers(jsonb) from public, anon;
grant execute on function public.record_answers(jsonb) to authenticated;
