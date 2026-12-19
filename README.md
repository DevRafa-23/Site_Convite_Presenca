# Convite Rafael & Daniella

Site de convite e confirmação de presença, feito com JavaScript, Vite e Supabase.

## Preparação

1. Instale uma versão recente do Node.js.
2. Copie `.env.example` para `.env` e preencha a URL e a chave **anon/public** do Supabase. Nunca coloque uma chave `service_role` no navegador.
3. No SQL Editor do Supabase, confira se as tabelas e os campos descritos no projeto já existem e execute `supabase/01_funcoes_e_seguranca.sql`.
4. Instale as dependências com `npm install` e inicie com `npm run dev`. O servidor local usa `http://localhost:3000`.
5. Abra `/admin` para acessar o painel. A conta precisa existir no Supabase Auth e seu `user_id` precisa estar em `admin_users`.
6. Convites usam endereço no formato `/?convite=TOKEN`. Preencha `disponibilizado_em` quando liberar cada link.
7. Para redefinir uma senha, em **Authentication → Users**, selecione a conta e envie o e-mail **Send password recovery**. Configure `http://localhost:3000/**` como URL de redirecionamento permitida em **Authentication → URL Configuration**. Ao abrir o link, a tela do site pedirá a nova senha e sua confirmação.

## Estrutura

## Publicar no Netlify

1. Envie o repositório ao GitHub sem incluir `.env` (o arquivo já está listado no `.gitignore`). Nunca envie uma chave `service_role` para o repositório nem para o navegador.
2. No Netlify, importe o repositório. `netlify.toml` já define `npm run build`, a pasta publicada `dist` e o redirecionamento das rotas do painel.
3. Em **Site configuration → Environment variables**, crie estas duas variáveis com os valores do mesmo projeto Supabase:

   ```text
   VITE_SUPABASE_URL=https://seu-projeto.supabase.co
   VITE_SUPABASE_ANON_KEY=sua-chave-publishable-ou-anon
   ```

   A chave anon/publishable vai para o JavaScript público do site; a proteção dos dados depende das políticas RLS e das funções RPC. Nunca use a chave `service_role`.
4. Faça o deploy. Se alterar as variáveis depois, faça um novo deploy para o Vite incorporá-las ao build.
5. Depois de obter o endereço Netlify, em **Supabase → Authentication → URL Configuration**, use esse endereço exato como **Site URL** e adicione-o à lista **Redirect URLs**. Mantenha `http://localhost:3000/**` na lista para redefinir senha durante o desenvolvimento local.
6. Para restringir o painel a você, desative novos cadastros em **Supabase → Authentication → Sign-in / Providers** e mantenha apenas seu UUID em `admin_users`. Os links exclusivos dos convidados continuarão acessíveis.

- `src/main.js`: convite, envio das respostas, contador e painel; as funções estão comentadas em português.
- `src/style.css`: visual responsivo inspirado na capa original.
- `vite.config.js`: porta local 3000, usada pelo retorno do e-mail de recuperação.
- `netlify.toml`: build, pasta publicada e redirecionamento das rotas.
- `supabase/01_funcoes_e_seguranca.sql`: políticas RLS e funções RPC para acesso público seguro e indicadores.
- `public/Convite.png`: capa fornecida; o Vite copia essa pasta para o build publicado.

O prazo é calculado a partir de `convites.disponibilizado_em` mais `configuracoes.prazo_confirmacao_horas` (360 horas como padrão). Cada confirmação usa uma transação PostgreSQL; se uma validação falhar, nenhuma resposta parcial fica salva.
