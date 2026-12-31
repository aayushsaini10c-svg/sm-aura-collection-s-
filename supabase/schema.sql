-- =============================================================================
-- SM Aura Collection's — Supabase Backend Schema & Row Level Security (RLS)
-- Project ID: uhfhmjzoctmowrgylckv
--
-- How to apply:
-- 1. Open https://supabase.com/dashboard/project/uhfhmjzoctmowrgylckv/sql/new
-- 2. Paste this entire file and click "Run".
-- =============================================================================

-- Required for gen_random_uuid() on older Postgres versions (already enabled on Supabase)
create extension if not exists pgcrypto;

-- 1. Customer Profiles Table (synced when users sign up / sign in via Firebase Auth)
create table if not exists public.customer_profiles (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text not null unique check (char_length(firebase_uid) between 1 and 128),
  full_name text not null check (char_length(full_name) between 1 and 80),
  email text not null check (
    char_length(email) between 3 and 120
    and email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  ),
  phone text not null default '' check (
    char_length(phone) <= 20
    and phone ~ '^[0-9+\-\s]{0,20}$'
  ),
  auth_provider text not null check (auth_provider in ('password', 'google')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Styling Appointments Table (written whenever a user submits the booking form)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  booking_code text not null unique check (char_length(booking_code) between 4 and 32),
  owner_uid text not null check (char_length(owner_uid) between 1 and 128),
  user_email text not null check (
    char_length(user_email) between 3 and 120
    and user_email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  ),
  customer_name text not null check (char_length(customer_name) between 1 and 80),
  phone text not null check (
    char_length(phone) between 7 and 20
    and phone ~ '^[0-9+\-\s]{7,20}$'
  ),
  appointment_type text not null check (
    appointment_type in (
      'In-Store Styling (New Delhi)',
      'Video Styling Call',
      'Bridal / Wedding Gifting',
      'Bulk / Corporate Gifting'
    )
  ),
  appointment_date date not null,
  time_slot text not null check (
    time_slot in (
      '11:00 AM',
      '12:30 PM',
      '02:00 PM',
      '03:30 PM',
      '05:00 PM',
      '06:30 PM'
    )
  ),
  notes text not null default '' check (char_length(notes) <= 500),
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helpful indexes for filtering bookings in the Supabase Table Editor
create index if not exists idx_appointments_owner_uid
  on public.appointments (owner_uid);
create index if not exists idx_appointments_date
  on public.appointments (appointment_date desc);

-- =============================================================================
-- Row Level Security (RLS)
--
-- Using the publishable client key, the browser is strictly allowed to INSERT
-- validated customer profiles and appointment bookings. Public SELECT / UPDATE /
-- DELETE are intentionally disabled so visitors cannot read other customers'
-- emails or phone numbers.
--
-- View & manage all bookings securely inside:
--   Supabase Dashboard -> Table Editor -> appointments
--
-- Optional: If you later configure Firebase as a Third-Party Auth provider in
-- Supabase (Authentication -> Sign In / Providers -> Third-Party Auth -> Firebase),
-- you can add SELECT/UPDATE policies using: (auth.jwt() ->> 'sub') = owner_uid
-- =============================================================================

alter table public.customer_profiles enable row level security;
alter table public.appointments enable row level security;

-- Drop old policies safely if re-running this script
drop policy if exists "Allow validated profile insert" on public.customer_profiles;
drop policy if exists "Allow validated appointment insert" on public.appointments;

-- Allow creating a validated customer profile row (duplicates are rejected by UNIQUE constraint)
create policy "Allow validated profile insert"
  on public.customer_profiles
  for insert
  to anon, authenticated
  with check (
    char_length(firebase_uid) between 1 and 128
    and char_length(full_name) between 1 and 80
    and email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
    and auth_provider in ('password', 'google')
  );

-- Allow submitting a validated confirmed appointment row
create policy "Allow validated appointment insert"
  on public.appointments
  for insert
  to anon, authenticated
  with check (
    status = 'confirmed'
    and char_length(booking_code) between 4 and 32
    and char_length(owner_uid) between 1 and 128
    and user_email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
    and char_length(customer_name) between 1 and 80
    and phone ~ '^[0-9+\-\s]{7,20}$'
    and appointment_type in (
      'In-Store Styling (New Delhi)',
      'Video Styling Call',
      'Bridal / Wedding Gifting',
      'Bulk / Corporate Gifting'
    )
    and time_slot in (
      '11:00 AM',
      '12:30 PM',
      '02:00 PM',
      '03:30 PM',
      '05:00 PM',
      '06:30 PM'
    )
    and char_length(notes) <= 500
  );
