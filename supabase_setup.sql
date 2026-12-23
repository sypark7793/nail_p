-- 새 Supabase 프로젝트 초기 설정. SQL Editor에서 한 번 실행한다.
-- Storage 화면에서 nail-fitting 비공개 버킷을 별도로 생성한다.
begin;

create table public.fitting_jobs (
    id uuid primary key default gen_random_uuid(),
    session_token_hash text not null,
    status text not null default 'pending'
        check (status in ('pending', 'processing', 'succeeded', 'failed')),
    source_path text not null,
    result_path text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint fitting_jobs_result_required
        check (status <> 'succeeded' or result_path is not null)
);

-- 작업 변경마다 수정 시각을 갱신한다.
create function public.set_fitting_jobs_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

create trigger fitting_jobs_set_updated_at
before update on public.fitting_jobs
for each row execute function public.set_fitting_jobs_updated_at();

alter table public.fitting_jobs enable row level security;
revoke all on table public.fitting_jobs from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.fitting_jobs to service_role;

-- 기존 허용 정책이 있어도 클라이언트 역할의 직접 접근을 이 버킷에서 차단한다.
-- USING은 기존 객체에, WITH CHECK는 입력하거나 바꾼 객체에 적용된다.
create policy nail_fitting_block_client_access
on storage.objects
as restrictive
for all
to anon, authenticated
using (bucket_id <> 'nail-fitting')
with check (bucket_id <> 'nail-fitting');

commit;
