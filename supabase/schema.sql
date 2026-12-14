-- Teste de Gestão de Franquias: tabela onde o servidor guarda os dados no Supabase.
-- Rode uma vez em: Supabase → seu projeto → SQL Editor → New query → cole tudo → Run.

create table if not exists public.franquias_estado (
  id           text primary key,          -- "atual" (versão em uso) ou "dia_AAAA-MM-DD" (cópia do dia)
  dados        text not null,             -- banco inteiro comprimido e criptografado (AES-256-GCM)
  versao       bigint not null default 1, -- impede que duas gravações simultâneas se sobrescrevam
  last_updated text,
  gravado_em   timestamptz not null default now()
);

-- Segurança: RLS ligado e nenhuma política. Assim, as chaves públicas (anon/publishable) não leem
-- nem gravam nada; só o servidor, com a chave service_role (secreta), acessa a tabela.
alter table public.franquias_estado enable row level security;
revoke all on public.franquias_estado from anon, authenticated;

-- Opcional: apagar cópias diárias com mais de 90 dias (rode quando quiser economizar espaço).
-- delete from public.franquias_estado where id like 'dia_%' and gravado_em < now() - interval '90 days';
