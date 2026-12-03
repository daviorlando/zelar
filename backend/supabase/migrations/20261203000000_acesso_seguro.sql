-- Acesso ao painel: senha obrigatória antes de ver dados, sessões derrubáveis e limite no login.

/*
 * Quem entrou por link de convite ou de nova senha (ou recebeu senha temporária) fica com
 * app_metadata.trocar_senha até escolher a própria senha. Antes disso o RLS não devolve
 * empresa nenhuma: não basta o painel redirecionar, porque ações e chamadas diretas à API
 * passam ao lado das páginas. app_metadata só o servidor escreve.
 *
 * O token também precisa ser de uma sessão que ainda existe: encerrar_sessoes (senha nova,
 * link de nova senha) vale na hora, sem esperar o token de acesso vencer (até 1 hora).
 */
create or replace function public.current_company_id() returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.company_id
  from public.app_user u
  join public.company c on c.id = u.company_id
  join auth.users conta on conta.id = u.user_id
  where u.user_id = auth.uid() and u.role = 'manager' and c.active
    and (conta.banned_until is null or conta.banned_until <= now())
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'trocar_senha', 'false') <> 'true'
    and exists (select 1 from auth.sessions s where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid);
$$;

/*
 * Derruba todas as sessões de uma conta (o token de renovação deixa de valer). Usada ao
 * gerar nova senha, desativar um gestor ou mandar link de nova senha. Só a chave secreta.
 */
create function public.encerrar_sessoes(conta uuid) returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.sessions where user_id = conta;
$$;
revoke execute on function public.encerrar_sessoes(uuid) from public, anon, authenticated;
grant execute on function public.encerrar_sessoes(uuid) to service_role;

/*
 * Limite de tentativas no login e no "esqueci a senha", no mesmo molde da ativação de celular.
 * A chave é um HMAC de IP + e-mail (feito no servidor): uma pessoa errando não trava as outras.
 */
create table public.login_attempt (
  id bigint generated always as identity primary key,
  chave text not null,
  created_at timestamptz not null default now()
);
create index login_attempt_chave on public.login_attempt (chave, created_at);
alter table public.login_attempt enable row level security;
revoke all on public.login_attempt from anon, authenticated;

create function public.reservar_tentativa_de_login(chave text)
returns table (id bigint, tentativas integer)
language plpgsql
set search_path = public
as $$
declare
  nova bigint;
begin
  perform pg_advisory_xact_lock(hashtext('login_attempt:' || chave));
  delete from public.login_attempt a where a.created_at < now() - interval '1 day';
  insert into public.login_attempt (chave) values (reservar_tentativa_de_login.chave) returning login_attempt.id into nova;
  return query
    select nova, count(*)::integer from public.login_attempt a
    where a.chave = reservar_tentativa_de_login.chave and a.created_at > now() - interval '15 minutes';
end;
$$;
revoke execute on function public.reservar_tentativa_de_login(text) from public, anon, authenticated;
grant execute on function public.reservar_tentativa_de_login(text) to service_role;
