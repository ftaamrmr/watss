-- Existing accounts and saved deals retain their currency.
alter table public.accounts alter column default_currency set default 'SAR';
