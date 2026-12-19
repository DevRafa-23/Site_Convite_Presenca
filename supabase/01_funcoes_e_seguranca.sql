-- Convite Rafael & Daniella
-- Rode este arquivo no SQL Editor do Supabase depois de criar as tabelas descritas no projeto.
-- O script não cria usuários nem grava chaves secretas.

-- Confirma que somente usuários cadastrados em admin_users recebem acesso às tabelas.
alter table public.admin_users enable row level security;
alter table public.convites enable row level security;
alter table public.convidados enable row level security;
alter table public.confirmacoes enable row level security;
alter table public.configuracoes enable row level security;

-- Mantém um link único por família e uma única resposta por pessoa.
create unique index if not exists convites_token_unico on public.convites (token);
create unique index if not exists confirmacoes_uma_por_convidado on public.confirmacoes (convidado_id);

-- Remove as políticas permissivas antigas com estes nomes, para permitir reaplicar o script.
drop policy if exists "admin gerencia convites" on public.convites;
drop policy if exists "admin gerencia convidados" on public.convidados;
drop policy if exists "admin gerencia confirmacoes" on public.confirmacoes;
drop policy if exists "admin consulta configuracoes" on public.configuracoes;
drop policy if exists "admin consulta proprio acesso" on public.admin_users;

-- Permite ao próprio admin autenticado verificar que sua conta está autorizada.
create policy "admin consulta proprio acesso" on public.admin_users for select to authenticated
  using (user_id = auth.uid());

-- Admins podem consultar e editar os grupos, convidados, respostas e configurações.
create policy "admin gerencia convites" on public.convites for all to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
create policy "admin gerencia convidados" on public.convidados for all to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
create policy "admin gerencia confirmacoes" on public.confirmacoes for all to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
create policy "admin consulta configuracoes" on public.configuracoes for select to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

-- Retira acesso direto das chaves públicas. Convidados só usam as funções RPC abaixo.
revoke all on public.convites, public.convidados, public.confirmacoes, public.configuracoes from anon;
revoke all on public.admin_users from anon;
grant select on public.admin_users to authenticated;
grant select, insert, update, delete on public.convites, public.convidados, public.confirmacoes to authenticated;
grant select on public.configuracoes to authenticated;

-- Busca informações de um único convite pelo link exclusivo, sem revelar outros grupos.
create or replace function public.obter_convite_publico(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_convite public.convites%rowtype;
  v_prazo_horas integer;
  v_prazo_final timestamptz;
  v_pessoas jsonb;
  v_config jsonb;
begin
  select * into v_convite from public.convites where token = p_token and ativo = true;
  if not found then return jsonb_build_object('erro', 'Convite indisponível'); end if;

  select coalesce((select prazo_confirmacao_horas from public.configuracoes limit 1), 360)
    into v_prazo_horas;
  v_prazo_final := v_convite.disponibilizado_em + make_interval(hours => v_prazo_horas);

  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome) order by g.criado_em), '[]'::jsonb)
    into v_pessoas from public.convidados g where g.convite_id = v_convite.id;
  select to_jsonb(c) into v_config from (select nome_noivo, nome_noiva, data_casamento, horario_casamento
    from public.configuracoes limit 1) c;

  return jsonb_build_object(
    'convite', jsonb_build_object('id', v_convite.id, 'nome_grupo', v_convite.nome_grupo,
      'confirmado_em', v_convite.confirmado_em),
    'convidados', v_pessoas, 'prazo_final', v_prazo_final, 'configuracoes', v_config
  );
end;
$$;

-- Salva todas as respostas de uma vez. Qualquer erro desfaz a operação inteira.
create or replace function public.finalizar_confirmacao_publica(p_token text, p_respostas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_convite public.convites%rowtype;
  v_total integer;
  v_horas integer;
  v_prazo timestamptz;
  v_item jsonb;
  v_id uuid;
  v_resposta text;
begin
  -- O lock impede duas finalizações concorrentes para o mesmo convite.
  select * into v_convite from public.convites where token = p_token and ativo = true for update;
  if not found then raise exception 'Convite indisponível'; end if;
  if v_convite.confirmado_em is not null then raise exception 'Este convite já foi confirmado'; end if;
  if v_convite.disponibilizado_em is null then raise exception 'Este convite ainda não foi disponibilizado'; end if;
  select coalesce((select prazo_confirmacao_horas from public.configuracoes limit 1), 360) into v_horas;
  v_prazo := v_convite.disponibilizado_em + make_interval(hours => v_horas);
  if now() > v_prazo then raise exception 'O prazo para confirmação terminou'; end if;
  if jsonb_typeof(p_respostas) <> 'array' then raise exception 'Respostas inválidas'; end if;

  select count(*) into v_total from public.convidados where convite_id = v_convite.id;
  if v_total = 0 or jsonb_array_length(p_respostas) <> v_total then
    raise exception 'É necessário responder por todas as pessoas';
  end if;

  -- Valida cada pessoa e grava resposta sem permitir duplicatas nem pessoas de outro grupo.
  for v_item in select value from jsonb_array_elements(p_respostas) loop
    v_id := (v_item->>'convidado_id')::uuid;
    v_resposta := upper(v_item->>'resposta');
    if v_resposta not in ('SIM', 'NAO') then raise exception 'Resposta inválida'; end if;
    if not exists (select 1 from public.convidados where id = v_id and convite_id = v_convite.id) then
      raise exception 'Pessoa não pertence a este convite';
    end if;
    insert into public.confirmacoes (convidado_id, resposta, respondido_em)
      values (v_id, v_resposta, now());
  end loop;

  update public.convites set confirmado_em = now() where id = v_convite.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Entrega os quatro totais ao painel somente para administradores autenticados.
create or replace function public.resumo_admin()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_total integer; v_sim integer; v_nao integer;
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Acesso administrativo necessário';
  end if;
  select count(*) into v_total from public.convidados;
  select count(*) filter (where resposta = 'SIM'), count(*) filter (where resposta = 'NAO')
    into v_sim, v_nao from public.confirmacoes;
  return jsonb_build_object('total', v_total, 'sim', v_sim, 'nao', v_nao,
    'pendentes', v_total - v_sim - v_nao);
end;
$$;

-- Funções públicas recebem apenas token e respostas. Administradores recebem o resumo com sessão válida.
revoke all on function public.obter_convite_publico(text) from public;
revoke all on function public.finalizar_confirmacao_publica(text, jsonb) from public;
revoke all on function public.resumo_admin() from public;
grant execute on function public.obter_convite_publico(text) to anon, authenticated;
grant execute on function public.finalizar_confirmacao_publica(text, jsonb) to anon, authenticated;
grant execute on function public.resumo_admin() to authenticated;
