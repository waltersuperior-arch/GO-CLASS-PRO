-- GO CLASS v0.5 · Esquema Multi-Tenant para Supabase (Free Tier)
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase.

-- 1. Tabla principal sincronizada con el adaptador PWA (snapshot por tenant_id)
create table if not exists public.goclass_tenant_state (
  tenant_id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Habilitar Realtime para Dirección y Docentes (WebSockets filtrados por tenant_id)
alter publication supabase_realtime add table public.goclass_tenant_state;

-- Seguridad RLS (ajusta las políticas según tu flujo de Supabase Auth / Edge Functions)
alter table public.goclass_tenant_state enable row level security;

-- Lectura pública (para Estudiantes y Veyon) y escritura solo para usuarios autenticados con Google
drop policy if exists "tenant_state_read" on public.goclass_tenant_state;
create policy "tenant_state_read"
  on public.goclass_tenant_state for select
  using (true);

drop policy if exists "tenant_state_upsert" on public.goclass_tenant_state;
create policy "tenant_state_upsert"
  on public.goclass_tenant_state for insert
  with check (auth.role() = 'authenticated');

drop policy if exists "tenant_state_update" on public.goclass_tenant_state;
create policy "tenant_state_update"
  on public.goclass_tenant_state for update
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- 2. Tablas normalizadas opcionales para escalamiento futuro y auditoría SQL directa
create table if not exists public.institutions (
  tenant_id text primary key,
  school_name text not null,
  primary_color text default '#1d4ed8',
  accent_color text default '#0ea5e9',
  oauth_domain text default 'colegio.edu.gt',
  created_at timestamptz default now()
);

create table if not exists public.students (
  id text primary key,
  tenant_id text not null references public.institutions(tenant_id) on delete cascade,
  full_name text not null,
  grade text not null,
  section text not null,
  qr_payload text not null,
  guardian_phone text default '',
  email text default '',
  health_status text default 'Sin observaciones',
  performance_score integer default 100,
  created_at timestamptz default now()
);

create index if not exists idx_students_tenant on public.students(tenant_id);
