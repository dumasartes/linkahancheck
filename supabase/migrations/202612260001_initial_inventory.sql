create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);

create table public.room_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  phase text not null check (phase in ('reference', 'checkout')),
  angle smallint not null check (angle between 1 and 3),
  storage_path text not null,
  updated_at timestamptz not null default now(),
  unique (room_id, phase, angle)
);

create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  angle smallint not null check (angle between 1 and 3),
  status text not null check (status in ('possible_missing', 'no_obvious_difference', 'uncertain')),
  missing_items jsonb not null default '[]'::jsonb,
  notes text not null default '',
  confidence text not null check (confidence in ('low', 'medium', 'high')),
  review_status text not null default 'pending'
    check (review_status in ('pending', 'confirmed_missing', 'not_confirmed', 'reviewed_no_difference')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (room_id, angle)
);

alter table public.rooms enable row level security;
alter table public.room_photos enable row level security;
alter table public.analyses enable row level security;

create policy "Users manage their own rooms"
  on public.rooms for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage their own room photos"
  on public.room_photos for all
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.rooms r
      where r.id = room_photos.room_id and r.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.rooms r
      where r.id = room_photos.room_id and r.user_id = auth.uid()
    )
  );

create policy "Users manage their own analyses"
  on public.analyses for all
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.rooms r
      where r.id = analyses.room_id and r.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.rooms r
      where r.id = analyses.room_id and r.user_id = auth.uid()
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('linkahan-photos', 'linkahan-photos', false, 8388608, array['image/jpeg'])
on conflict (id) do nothing;

create policy "Users read their own inventory photos"
  on storage.objects for select
  using (bucket_id = 'linkahan-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users upload their own inventory photos"
  on storage.objects for insert
  with check (bucket_id = 'linkahan-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users update their own inventory photos"
  on storage.objects for update
  using (bucket_id = 'linkahan-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'linkahan-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users delete their own inventory photos"
  on storage.objects for delete
  using (bucket_id = 'linkahan-photos' and (storage.foldername(name))[1] = auth.uid()::text);
