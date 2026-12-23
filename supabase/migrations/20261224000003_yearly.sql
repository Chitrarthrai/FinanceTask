-- Repeats once a year. On its own because Postgres can't use a new enum value in
-- the transaction that adds it.
alter type public.repeat_kind add value if not exists 'yearly';
