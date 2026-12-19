import { createClient } from '@supabase/supabase-js'
import './style.css'

// A chave anon é pública por definição. O acesso real é protegido por RLS no banco.
const supabaseConfigurado = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
// Só cria o cliente quando as variáveis foram incluídas no build.
const supabase = supabaseConfigurado
  ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
  : null
const app = document.querySelector('#app')
const params = new URLSearchParams(location.search)
const token = params.get('convite')
let emRecuperacao = params.get('type') === 'recovery' || new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery' || location.pathname === '/redefinir-senha'

// Escapa nomes recebidos do banco antes de exibi-los como HTML.
function escapar(texto = '') {
  return String(texto).replace(/[&<>"']/g, caractere => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caractere])
}

// Mostra erros de forma amigável sem expor detalhes técnicos ao convidado.
function aviso(mensagem, erro = false) {
  const elemento = document.querySelector('#aviso')
  if (!elemento) return
  elemento.textContent = mensagem
  elemento.className = erro ? 'aviso erro' : 'aviso'
}

// Exibe a tela de troca de senha depois que o Supabase valida o link enviado por e-mail.
function mostrarTelaRecuperacao() {
  emRecuperacao = true
  app.innerHTML = `<main class="painel">
    <p class="sobretitulo">Acesso administrativo</p><h1>Redefinir senha</h1>
    <form id="form-recuperacao" class="login">
      <label>Nova senha<input name="senha" type="password" minlength="6" autocomplete="new-password" required></label>
      <label>Confirmar nova senha<input name="confirmacao" type="password" minlength="6" autocomplete="new-password" required></label>
      <button class="botao">Alterar senha</button><p id="aviso" class="aviso" role="status"></p>
    </form></main>`
  document.querySelector('#form-recuperacao').addEventListener('submit', async evento => {
    evento.preventDefault()
    const campos = new FormData(evento.currentTarget)
    const senha = campos.get('senha')
    if (senha !== campos.get('confirmacao')) return aviso('As senhas não conferem.', true)
    const botao = evento.currentTarget.querySelector('button')
    botao.disabled = true
    const { error } = await supabase.auth.updateUser({ password: senha })
    if (error) {
      botao.disabled = false
      return aviso(`Não foi possível alterar a senha: ${error.message}`, true)
    }
    aviso('Senha alterada. Redirecionando para o painel…')
    await supabase.auth.signOut()
    setTimeout(() => { location.href = '/admin' }, 1200)
  })
}

// O evento PASSWORD_RECOVERY é enviado pelo Supabase quando o link de redefinição é validado.
if (supabase) {
  supabase.auth.onAuthStateChange(evento => {
    if (evento === 'PASSWORD_RECOVERY') mostrarTelaRecuperacao()
  })
}

// Abre a página de confirmação com uma virada animada.
function virarPagina() {
  document.querySelector('.livro')?.classList.add('aberto')
  document.querySelector('#respostas')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

// Calcula e atualiza a contagem regressiva até a data limite definida no banco.
function iniciarContagem(prazo) {
  const saida = document.querySelector('#contador')
  if (!saida || !prazo) return
  const atualizar = () => {
    const restante = new Date(prazo).getTime() - Date.now()
    if (restante <= 0) {
      saida.textContent = 'O prazo para confirmação terminou.'
      document.querySelectorAll('input, #enviar').forEach(el => { el.disabled = true })
      return
    }
    const horas = Math.floor(restante / 3600000)
    const dias = Math.floor(horas / 24)
    saida.textContent = `Restam ${dias} dias e ${horas % 24} horas para confirmar.`
  }
  atualizar()
  setInterval(atualizar, 60000)
}

// Carrega apenas o grupo correspondente ao token por meio da função RPC pública.
async function carregarConvite() {
  if (!token) {
    app.innerHTML = `<main class="mensagem"><h1>Convite Rafael & Daniella</h1><p>Use o link exclusivo recebido para confirmar presença.</p></main>`
    return
  }
  const { data, error } = await supabase.rpc('obter_convite_publico', { p_token: token })
  if (error || !data?.convite) {
    app.innerHTML = `<main class="mensagem"><h1>Convite indisponível</h1><p>Confira o link ou fale com os noivos.</p></main>`
    return
  }
  const { convite, convidados, prazo_final, configuracoes } = data
  app.innerHTML = `
    <main class="livro">
      <section class="capa" aria-label="Convite de casamento">
        <img src="/Convite.png" alt="Convite de casamento de Rafael e Daniella" />
        <button class="botao" id="abrir">Confirmar presença <span aria-hidden="true">→</span></button>
      </section>
      <section class="pagina" id="respostas">
        <p class="sobretitulo">Com carinho, esperamos por você</p>
        <h1>Confirmação de presença</h1>
        <p class="grupo">${escapar(convite.nome_grupo)}</p>
        <p id="contador" class="contador"></p>
        <form id="formulario">
          <div class="lista">${convidados.map(pessoa => `
            <fieldset class="pessoa" data-id="${escapar(pessoa.id)}">
              <legend>${escapar(pessoa.nome)}</legend>
              <label><input type="radio" name="p-${escapar(pessoa.id)}" value="SIM"> Sim, vou</label>
              <label><input type="radio" name="p-${escapar(pessoa.id)}" value="NAO"> Não poderei ir</label>
            </fieldset>`).join('')}</div>
          <button class="botao" id="enviar" type="submit">Finalizar confirmação</button>
          <p id="aviso" class="aviso" role="status"></p>
        </form>
        <p class="rodape">27 de novembro de 2027 · Cuiabá, MT</p>
      </section>
    </main>`
  document.querySelector('#abrir').addEventListener('click', virarPagina)
  iniciarContagem(prazo_final)
  const jaConfirmou = Boolean(convite.confirmado_em)
  if (jaConfirmou) {
    document.querySelector('#formulario').innerHTML = '<p class="sucesso">Este convite já foi confirmado. Agradecemos sua resposta!</p>'
  } else {
    document.querySelector('#formulario').addEventListener('submit', finalizarConfirmacao)
  }
}

// Valida se todos responderam e envia tudo junto para a função transacional do banco.
async function finalizarConfirmacao(evento) {
  evento.preventDefault()
  const pessoas = [...document.querySelectorAll('.pessoa')]
  const respostas = pessoas.map(pessoa => ({
    convidado_id: pessoa.dataset.id,
    resposta: pessoa.querySelector('input:checked')?.value,
  }))
  if (respostas.some(item => !item.resposta)) {
    aviso('Selecione uma resposta para cada pessoa antes de finalizar.', true)
    return
  }
  const botao = document.querySelector('#enviar')
  botao.disabled = true
  aviso('Salvando sua confirmação…')
  const { error } = await supabase.rpc('finalizar_confirmacao_publica', { p_token: token, p_respostas: respostas })
  if (error) {
    botao.disabled = false
    aviso(error.message.includes('prazo') ? 'O prazo para confirmar terminou.' : 'Não foi possível salvar. Verifique o prazo ou contate os noivos.', true)
    return
  }
  document.querySelector('#formulario').innerHTML = '<p class="sucesso">Confirmação registrada. Agradecemos sua resposta!</p>'
}

// Painel administrativo: exige sessão autenticada e associação na tabela admin_users.
async function carregarPainel() {
  const { data: { session } } = await supabase.auth.getSession()
  app.innerHTML = `<main class="painel"><header><p class="sobretitulo">Rafael & Daniella</p><h1>Painel administrativo</h1></header>
    <form id="login" class="login"><label>E-mail<input name="email" type="email" required></label><label>Senha<input name="password" type="password" required></label><button class="botao">Entrar</button><p id="aviso" class="aviso"></p></form>
    <section id="conteudo-painel" hidden></section></main>`
  document.querySelector('#login').addEventListener('submit', async evento => {
    evento.preventDefault()
    const form = new FormData(evento.currentTarget)
    const { error } = await supabase.auth.signInWithPassword({ email: form.get('email'), password: form.get('password') })
    if (error) return aviso('Não foi possível entrar. Confira e-mail e senha.', true)
    await mostrarDashboard()
  })
  if (session) await mostrarDashboard()
}

// Busca os quatro indicadores e permite encerrar a sessão administrativa.
async function mostrarDashboard() {
  const { data, error } = await supabase.rpc('resumo_admin')
  if (error) return aviso('Acesso negado ou não foi possível carregar os dados.', true)
  document.querySelector('#login').hidden = true
  const painel = document.querySelector('#conteudo-painel')
  painel.hidden = false
  painel.innerHTML = `<div class="indicadores">${[
    ['Convidados cadastrados', data.total], ['Confirmaram presença', data.sim],
    ['Não irão', data.nao], ['Sem resposta', data.pendentes],
  ].map(([rotulo, numero]) => `<article><span>${escapar(rotulo)}</span><strong>${numero}</strong></article>`).join('')}</div>
    <section class="gerenciar"><h2>Famílias e grupos</h2>
      <form id="novo-grupo" class="linha-form"><input name="nome" placeholder="Ex.: Família Silva" aria-label="Nome da família ou grupo" required><button class="botao">Criar convite</button></form>
      <p id="admin-aviso" class="aviso" role="status"></p>
      <div id="presencas-resumo"></div>
      <div id="lista-grupos"></div>
    </section><button class="botao secundario" id="sair">Sair</button>`
  await listarGrupos()
  document.querySelector('#novo-grupo').addEventListener('submit', async evento => {
    evento.preventDefault()
    // Guarda o formulário antes do await, pois currentTarget deixa de existir após o evento.
    const formulario = evento.currentTarget
    const nome = new FormData(formulario).get('nome').trim()
    const novoToken = crypto.randomUUID()
    const botao = formulario.querySelector('button')
    botao.disabled = true
    adminAviso('Criando convite…')
    const { data: criado, error: erroCriacao } = await supabase.from('convites')
      .insert({ nome_grupo: nome, token: novoToken, ativo: true, disponibilizado_em: new Date().toISOString() })
      .select('id').single()
    if (erroCriacao) {
      botao.disabled = false
      return adminAviso(`Não foi possível criar: ${erroCriacao.message}`, true)
    }
    formulario.reset()
    adminAviso(`Convite “${nome}” criado. O link já está ativo.`)
    // Atualiza indicadores e lista sem desmontar o formulário atual.
    await atualizarIndicadores()
    await listarGrupos()
    botao.disabled = false
  })
  document.querySelector('#sair').addEventListener('click', async () => { await supabase.auth.signOut(); location.reload() })
}

// Atualiza os totais do painel depois de uma mudança administrativa.
async function atualizarIndicadores() {
  const { data, error } = await supabase.rpc('resumo_admin')
  if (error || !data) return
  const area = document.querySelector('.indicadores')
  if (!area) return
  area.innerHTML = [
    ['Convidados cadastrados', data.total], ['Confirmaram presença', data.sim],
    ['Não irão', data.nao], ['Sem resposta', data.pendentes],
  ].map(([rotulo, numero]) => `<article><span>${escapar(rotulo)}</span><strong>${numero}</strong></article>`).join('')
}

// Mostra mensagens de sucesso ou erro perto do formulário de criação.
function adminAviso(mensagem, erro = false) {
  const elemento = document.querySelector('#admin-aviso')
  if (!elemento) return
  elemento.textContent = mensagem
  elemento.className = erro ? 'aviso erro' : 'aviso'
}

// Lista os convites e respostas para o administrador conferir e atualizar cadastros.
async function listarGrupos() {
  const area = document.querySelector('#lista-grupos')
  // Consultas separadas deixam explícito de qual tabela vêm as respostas individuais.
  const [convites, convidados, confirmacoes] = await Promise.all([
    supabase.from('convites').select('id,nome_grupo,token,ativo,disponibilizado_em').order('criado_em'),
    supabase.from('convidados').select('id,convite_id,nome').order('criado_em'),
    supabase.from('confirmacoes').select('id,convidado_id,resposta,respondido_em'),
  ])
  const erroConsulta = convites.error || convidados.error || confirmacoes.error
  if (erroConsulta) {
    area.innerHTML = `<p class="erro-consulta">Não foi possível carregar a lista de presenças: ${escapar(erroConsulta.message)}</p>`
    return
  }
  const respostasPorPessoa = new Map((confirmacoes.data || []).map(resposta => [String(resposta.convidado_id), resposta]))
  const pessoasPorConvite = new Map()
  ;(convidados.data || []).forEach(pessoa => {
    const conviteId = String(pessoa.convite_id)
    if (!pessoasPorConvite.has(conviteId)) pessoasPorConvite.set(conviteId, [])
    pessoasPorConvite.get(conviteId).push({
      ...pessoa,
      confirmacoes: respostasPorPessoa.has(String(pessoa.id)) ? [respostasPorPessoa.get(String(pessoa.id))] : [],
    })
  })
  const data = (convites.data || []).map(grupo => ({
    ...grupo,
    convidados: pessoasPorConvite.get(String(grupo.id)) || [],
  }))
  const categorias = { SIM: [], NAO: [], Pendente: [] }
  data.forEach(grupo => (grupo.convidados || []).forEach(pessoa => {
    const resposta = String(pessoa.confirmacoes?.[0]?.resposta || 'Pendente').toUpperCase()
    categorias[resposta === 'SIM' ? 'SIM' : resposta === 'NAO' ? 'NAO' : 'Pendente'].push({ nome: pessoa.nome, grupo: grupo.nome_grupo })
  }))
  const resumo = document.querySelector('#presencas-resumo')
  resumo.innerHTML = `<div class="listas-presenca">${[
    ['SIM', 'Vão comparecer', categorias.SIM], ['NAO', 'Não poderão ir', categorias.NAO], ['Pendente', 'Aguardando resposta', categorias.Pendente],
  ].map(([chave, titulo, pessoas]) => `<section class="lista-presenca status-${chave.toLowerCase()}">
    <h3>${escapar(titulo)} <span>${pessoas.length}</span></h3>
    ${pessoas.length ? `<ul>${pessoas.map(p => `<li><strong>${escapar(p.nome)}</strong><small>${escapar(p.grupo)}</small></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma pessoa nesta lista.</p>'}
  </section>`).join('')}</div>`
  area.innerHTML = data.map(grupo => `<article class="grupo-admin" data-grupo="${escapar(grupo.id)}">
    <div class="grupo-topo"><div><h3>${escapar(grupo.nome_grupo)}</h3><a href="/?convite=${encodeURIComponent(grupo.token)}" target="_blank" rel="noreferrer">Abrir convite</a> · <button class="texto" data-acao="copiar">Copiar link</button></div>
      <label class="status"><input type="checkbox" data-acao="ativo" ${grupo.ativo ? 'checked' : ''}> Link ativo</label></div>
    <form class="linha-form editar-grupo"><input name="nome" value="${escapar(grupo.nome_grupo)}" required><button class="botao pequeno">Salvar nome</button></form>
    <form class="linha-form adicionar-pessoa"><input name="nome" placeholder="Nome do integrante" required><button class="botao pequeno">Adicionar integrante</button></form>
    <ul>${(grupo.convidados || []).map(pessoa => { const resposta = String(pessoa.confirmacoes?.[0]?.resposta || 'Pendente').toUpperCase(); return `<li><span class="pessoa-admin"><strong>${escapar(pessoa.nome)}</strong><small class="tag-resposta tag-${resposta.toLowerCase()}">${escapar(resposta)}</small></span>
      <div class="acoes"><button class="texto" data-acao="renomear" data-pessoa="${escapar(pessoa.id)}" data-nome="${escapar(pessoa.nome)}">Editar</button>
      <button class="texto perigo" data-acao="remover" data-pessoa="${escapar(pessoa.id)}">Remover</button>
      ${pessoa.confirmacoes?.length ? `<select data-acao="resposta" data-pessoa="${escapar(pessoa.id)}"><option value="SIM" ${resposta === 'SIM' ? 'selected' : ''}>SIM</option><option value="NAO" ${resposta === 'NAO' ? 'selected' : ''}>NAO</option></select>` : ''}</div></li>` }).join('')}</ul>
  </article>`).join('') || '<p>Nenhum convite cadastrado.</p>'
  area.querySelectorAll('.grupo-admin').forEach(card => {
    const id = card.dataset.grupo
    card.querySelector('[data-acao="copiar"]').onclick = async () => { const url = new URL(card.querySelector('a').getAttribute('href'), location.origin).href; await navigator.clipboard.writeText(url); adminAviso(`Link de “${card.querySelector('h3').textContent}” copiado.`) }
    card.querySelector('[data-acao="ativo"]').onchange = async e => { const { error } = await supabase.from('convites').update({ ativo: e.target.checked }).eq('id', id); if (error) { e.target.checked = !e.target.checked; adminAviso(`Não foi possível alterar o link: ${error.message}`, true) } }
    card.querySelector('.editar-grupo').onsubmit = async e => { e.preventDefault(); const nome = new FormData(e.currentTarget).get('nome').trim(); const { error } = await supabase.from('convites').update({ nome_grupo: nome }).eq('id', id); if (error) adminAviso(`Não foi possível atualizar o nome: ${error.message}`, true); else { adminAviso('Nome do grupo atualizado.'); await listarGrupos() } }
    card.querySelector('.adicionar-pessoa').onsubmit = async e => { e.preventDefault(); const nome = new FormData(e.currentTarget).get('nome').trim(); const { error } = await supabase.from('convidados').insert({ convite_id: id, nome }); if (error) adminAviso(`Não foi possível adicionar: ${error.message}`, true); else { adminAviso(`${nome} adicionado(a) ao convite.`); await atualizarIndicadores(); await listarGrupos() } }
    card.querySelectorAll('[data-acao="renomear"]').forEach(btn => btn.onclick = async () => { const nome = prompt('Nome da pessoa:', btn.dataset.nome); if (!nome?.trim()) return; const { error } = await supabase.from('convidados').update({ nome: nome.trim() }).eq('id', btn.dataset.pessoa); if (error) adminAviso(`Não foi possível editar: ${error.message}`, true); else { adminAviso('Nome atualizado.'); await listarGrupos() } })
    card.querySelectorAll('[data-acao="remover"]').forEach(btn => btn.onclick = async () => { if (!confirm('Remover esta pessoa e a resposta associada?')) return; const { error: erroResposta } = await supabase.from('confirmacoes').delete().eq('convidado_id', btn.dataset.pessoa); if (erroResposta) return adminAviso(`Não foi possível remover a resposta: ${erroResposta.message}`, true); const { error } = await supabase.from('convidados').delete().eq('id', btn.dataset.pessoa); if (error) adminAviso(`Não foi possível remover: ${error.message}`, true); else { adminAviso('Integrante removido.'); await atualizarIndicadores(); await listarGrupos() } })
    card.querySelectorAll('[data-acao="resposta"]').forEach(select => select.onchange = async () => { const { error } = await supabase.from('confirmacoes').update({ resposta: select.value }).eq('convidado_id', select.dataset.pessoa); if (error) adminAviso(`Não foi possível ajustar a resposta: ${error.message}`, true); else { adminAviso('Resposta administrativa atualizada.'); await atualizarIndicadores(); await listarGrupos() } })
  })
}

if (!supabaseConfigurado) {
  app.innerHTML = '<main class="mensagem"><h1>Configuração necessária</h1><p>Adicione a URL e a chave anon do Supabase ao arquivo .env e reinicie o servidor.</p></main>'
} else if (emRecuperacao) {
  // Aguarda a sessão criada pelo link. Sem ela, o formulário não permite alterar a senha.
  supabase.auth.getSession().then(({ data }) => {
    if (data.session) mostrarTelaRecuperacao()
    else app.innerHTML = '<main class="mensagem"><h1>Link de recuperação inválido</h1><p>Solicite um novo link de redefinição de senha.</p></main>'
  })
} else if (location.pathname === '/admin') carregarPainel()
else carregarConvite()
