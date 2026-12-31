/**
 * CNC Church | Cadastro de membros
 * Script da planilha Google que guarda as fichas, a agenda e o que mais o site precisar.
 * Como instalar: veja o README.md (passo "Ligar a planilha Google").
 *
 * Este arquivo NÃO é colado no Apps Script: lá fica só o backend/carregador.gs, que busca este código
 * no GitHub (guarda uma cópia por 10 minutos) e roda. Assim o script se atualiza sozinho a cada mudança aqui.
 *
 * Versão flexível: quando o site passar a mandar um campo novo, o script cria a coluna sozinho
 * no fim do cabeçalho; quando o site usar uma lista nova (ex.: "Ministérios"), o script cria a aba.
 * Assim, mudanças comuns no site não exigem atualizar este script de novo.
 * Colunas e linhas que já existem nunca são reordenadas nem apagadas (só a linha que o site manda excluir).
 */

const VERSAO = 11;

/* Acessos: cada pessoa da equipe tem usuário e senha fixos, guardados na aba "Acessos" desta planilha
 * (só quem é dono da planilha vê). O primeiro administrador entra com o usuário abaixo; a senha dele
 * não fica escrita aqui (só a "impressão digital" dela), e na primeira entrada ele vira uma linha da aba. */
const ADMIN_INICIAL = { usuario: 'gilberto', nome: 'Gilberto', hash: 'fc613b4dfd6736a7bd268c8a0e74ed0d1c04a959f59dd74ef2874983fd443fc9' };
const PERMISSOES = ['membros.ver', 'membros.editar', 'membros.excluir', 'agenda.ver', 'agenda.editar', 'agenda.excluir',
  'escala.ver', 'escala.editar', 'escmidia.ver', 'escmidia.editar', 'escinter.ver', 'escinter.editar', 'midias.ver', 'midias.editar', 'midias.excluir', 'exportar.ver', 'sensiveis.ver'];
const PERFIS = ['admin', 'pastor', 'secretaria', 'escala', 'escmidia', 'escinter', 'midia', 'consulta', 'personalizado'];
const CAMPOS_SENSIVEIS = ['telefone', 'observacoes', 'obsTravada'];      // só quem tem "sensiveis.ver" vê
const ABAS_RESERVADAS = ['Acessos', 'Historico', 'PedidosSenha']; // o site não lê nem grava estas pelo caminho genérico
const TENTATIVAS = 3, BLOQUEIO_SEG = 15 * 60;

// Colunas iniciais de cada aba conhecida (a ordem só vale para abas novas ou colunas que faltam)
const COLECOES = {
  Membros: [
    'id', 'nome', 'nascimento', 'telefone', 'estadoCivil', 'igrejaAnterior',
    'batizado', 'serviuMinisterio', 'ministerioAnterior', 'cargo', 'cargoQual',
    'interesseServir', 'interesseQual', 'situacao', 'observacoes', 'criadoEm', 'atualizadoEm',
    'foto', 'servindoCNC', 'fotoOriginal', 'obsTravada'
  ],
  Agenda: [
    'id', 'titulo', 'data', 'inicio', 'fim', 'local', 'tipo', 'ministerio', 'descricao', 'escala', 'cancelado', 'criadoEm', 'atualizadoEm'
  ],
  Acessos: ['id', 'usuario', 'nome', 'senha', 'perfil', 'permissoes', 'ativo', 'telefone', 'membroId', 'compartilhado', 'pessoas', 'ultimoAcesso', 'criadoEm', 'atualizadoEm', 'fichasTravadas'],
  Historico: ['id', 'quando', 'usuario', 'nome', 'area', 'acao', 'alvo', 'detalhe', 'dados'],
  PedidosSenha: ['id', 'quando', 'usuario', 'nome', 'resolvido', 'criadoEm', 'atualizadoEm']
};
const CAMPOS_PADRAO = ['id', 'criadoEm', 'atualizadoEm'];
const NOME_ABA_OK = /^[A-Za-zÀ-ÿ0-9 _-]{1,40}$/;   // nomes de abas que o site pode criar
const NOME_CAMPO_OK = /^[A-Za-z][A-Za-z0-9_]{0,39}$/; // nomes de colunas que o site pode criar
const MAX_COLUNAS = 80;

function doPost(e) {
  let resposta;
  try {
    const pedido = JSON.parse(e.postData.contents);
    const acao = pedido.acao;
    // as duas únicas ações sem login: "Esqueci minha senha" na tela de entrar
    if (acao === 'senhaPedido') resposta = pedidoSenha_(pedido);
    else if (acao === 'senhaContato') resposta = { ok: true, telefone: contato_() };
    else resposta = rotear_(acao, pedido, autenticar_(pedido));
  } catch (err) {
    resposta = { ok: false, erro: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(resposta))
    .setMimeType(ContentService.MimeType.JSON);
}

function rotear_(acao, pedido, quem) {
  if (acao === 'entrar') {
    try { salvar_('Acessos', { id: quem.id, ultimoAcesso: new Date().toISOString() }); } catch (e) {}
    registrar_(quem, 'acesso', 'entrou no site', '', '', null, 60);
    return { ok: true, usuario: quem.usuario, nome: quem.nome, perfil: quem.perfil, admin: quem.admin, permissoes: quem.admin ? PERMISSOES : quem.perm, fichasTravadas: quem.travadas };
  }
  if (acao === 'info') return { ok: true, versao: VERSAO, autoAtualiza: typeof CNC_CARREGADOR !== 'undefined' };
  if (acao === 'scriptAtualizar') {
    exigir_(quem, 'admin');
    if (typeof CNC_CARREGADOR === 'undefined') throw new Error('CARREGADOR: falta colar o carregador no Apps Script (passo a passo no README).');
    return { ok: true, versao: CNC_CARREGADOR.recarregar(), atualizado: true };
  }
  // membros
  if (acao === 'listar') return { ok: true, registros: listar_('Membros').map(r => esconder_(quem, r)) };
  if (acao === 'salvar') {
    exigir_(quem, 'membros.editar');
    fichaLivre_(quem, (pedido.registro || {}).id);
    // observação travada: só o administrador escreve, muda ou apaga
    const opc = { quem: quem, protegidos: (pode_(quem, 'sensiveis.ver') ? [] : CAMPOS_SENSIVEIS).concat(['fotoOriginal'], quem.admin ? [] : ['obsTravada']) };
    const reg = Object.assign({}, pedido.registro || {}); delete reg.fotoOriginal; // a foto original só muda pelo fotoMembroEnviar
    if (!quem.admin) delete reg.obsTravada;
    let salvo = salvar_('Membros', reg, opc);
    if (salvo.fotoOriginal && (!salvo.foto || (opc.antigo && opc.antigo.foto !== salvo.foto))) { // tirou ou trocou a foto
      lixoFotoOriginal_(salvo.fotoOriginal);
      salvo = salvar_('Membros', { id: salvo.id, fotoOriginal: '' }, { soCampos: ['fotoOriginal'] });
    }
    if (!opc.antigo) registrar_(quem, 'membros', 'criou a ficha de', salvo.nome, '');
    else { const d = diferencas_(opc.antigo, salvo); if (d.length) registrar_(quem, 'membros', 'editou a ficha de', salvo.nome, d, null, 10); }
    return { ok: true, registro: esconder_(quem, salvo) };
  }
  if (acao === 'fotoMembroEnviar') { // a foto de perfil na qualidade original (para mandar no WhatsApp)
    exigir_(quem, 'membros.editar');
    fichaLivre_(quem, pedido.id);
    const r = listar_('Membros').filter(x => x.id === String(pedido.id || ''))[0];
    if (!r) throw new Error('Ficha não encontrada.');
    const bytes = Utilities.base64Decode(String(pedido.dados || ''));
    if (!bytes.length) throw new Error('Foto vazia.');
    if (bytes.length > MIDIA_MAX_BYTES) throw new Error('Foto maior que 20 MB.');
    const tipo = /^image\/(jpeg|png|webp|heic|heif)$/.test(String(pedido.tipo)) ? String(pedido.tipo) : 'image/jpeg';
    const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif' }[tipo];
    const arq = pastaFotosMembros_().createFile(Utilities.newBlob(bytes, tipo, String(r.nome || 'membro').replace(/[\/\\]/g, '-').slice(0, 80) + ' - ' + r.id.slice(0, 8) + ext));
    if (r.fotoOriginal) lixoFotoOriginal_(r.fotoOriginal);
    salvar_('Membros', { id: r.id, fotoOriginal: arq.getId() }, { soCampos: ['fotoOriginal'] });
    return { ok: true, fotoOriginal: arq.getId() };
  }
  if (acao === 'fotoMembroBaixar') {
    exigir_(quem, 'membros.ver');
    const r = listar_('Membros').filter(x => x.id === String(pedido.id || ''))[0];
    if (!r || !r.fotoOriginal) throw new Error('Esta ficha não tem a foto original guardada.');
    const a = arquivoFotoMembro_(r.fotoOriginal);
    return { ok: true, nome: a.getName(), tipo: a.getMimeType(), dados: Utilities.base64Encode(a.getBlob().getBytes()) };
  }
  if (acao === 'excluir') {
    exigir_(quem, 'membros.excluir');
    fichaLivre_(quem, pedido.id);
    const tirado = excluir_('Membros', pedido.id);
    if (tirado) registrar_(quem, 'membros', 'excluiu a ficha de', tirado.nome, '', tirado);
    return { ok: true };
  }
  // agenda (a escala do mês fica dentro de cada compromisso, no campo "escala")
  if (acao === 'agendaListar') return { ok: true, compromissos: listar_('Agenda') };
  if (acao === 'agendaSalvar') {
    exigir_(quem, 'agenda.editar', 'escala.editar', 'escmidia.editar', 'escinter.editar');
    const opc = { quem: quem };
    if (!pode_(quem, 'agenda.editar')) opc.soCampos = ['escala']; // quem só cuida da escala não muda o resto do dia
    if (!pode_(quem, 'agenda.editar') && !pode_(quem, 'escala.editar')) {
      // líder só da Mídia e/ou da Intercessão: mexe só nas funções da escala dele, num dia que já existe
      const comp = pedido.compromisso || {};
      const antigo = listar_('Agenda').filter(x => x.id === String(comp.id || ''))[0];
      if (!antigo) throw new Error('Você não tem permissão para isso. Fale com o responsável.');
      const minhas = (pode_(quem, 'escmidia.editar') ? FUNCOES_MIDIA_ : []).concat(pode_(quem, 'escinter.editar') ? FUNCOES_INTER_ : []);
      pedido.compromisso = { id: antigo.id, escala: escalaSoDe_(antigo.escala, comp.escala, minhas) };
    }
    const c = salvar_('Agenda', pedido.compromisso, opc);
    const alvo = (c.titulo || 'Culto') + ' · ' + dataCurta_(c.data);
    if (!opc.antigo) registrar_(quem, 'agenda', 'criou na agenda', alvo, '', null, 5);
    else {
      const d = diferencas_(opc.antigo, c);
      if (d.length && d.every(x => x[0] === 'escala')) registrar_(quem, 'escala', 'mexeu na escala de', alvo, '', null, 30);
      else if (d.length) registrar_(quem, 'agenda', 'editou na agenda', alvo, d.filter(x => x[0] !== 'escala').concat(d.some(x => x[0] === 'escala') ? [['escala', '', '(mudou)']] : []), null, 10);
    }
    return { ok: true, compromisso: c };
  }
  if (acao === 'agendaExcluir') {
    exigir_(quem, 'agenda.excluir');
    const tirado = excluir_('Agenda', pedido.id);
    if (tirado) registrar_(quem, 'agenda', 'excluiu da agenda', (tirado.titulo || '') + ' · ' + dataCurta_(tirado.data), '', tirado);
    return { ok: true };
  }
  // outras listas (hoje: "Escala", com as regras e a marca de publicada)
  if (acao === 'colecaoListar') return { ok: true, registros: listar_(nomeAba_(pedido.colecao)) };
  if (acao === 'colecaoSalvar' || acao === 'colecaoExcluir') {
    const nome = nomeAba_(pedido.colecao);
    const idReg = String((pedido.registro || {}).id || pedido.id || '');
    const grupo = (idReg.match(/^(?:pub-)?(midia|inter)-/) || [])[1];
    if (nome === 'Escala' && grupo) exigir_(quem, 'escala.editar', grupo === 'midia' ? 'escmidia.editar' : 'escinter.editar');
    else exigir_(quem, nome === 'Escala' ? 'escala.editar' : 'admin');
    if (acao === 'colecaoExcluir') { excluir_(nome, pedido.id); registrar_(quem, 'escala', 'mudou as regras da escala', '', '', null, 30); return { ok: true }; }
    const r = salvar_(nome, pedido.registro, { quem: quem });
    const pub = String(r.id).match(/^pub-(?:(midia|inter)-)?(\d{4})-(\d{2})$/);
    if (pub) registrar_(quem, 'escala', 'publicou a escala ' + (pub[1] === 'midia' ? 'da Mídia de' : pub[1] === 'inter' ? 'da Intercessão de' : 'de'), MESES_[+pub[3] - 1] + ' de ' + pub[2], '', null, 30);
    else registrar_(quem, 'escala', 'mudou as regras da escala', '', '', null, 30);
    return { ok: true, registro: r };
  }
  // mídias (fotos e arquivos no Google Drive)
  if (/^midia[A-Za-z]+$/.test(String(acao))) return midiaComPermissao_(acao, pedido, quem);
  // equipe: só o administrador
  if (/^(equipe|historico|pedido)[A-Za-z]+$/.test(String(acao))) { exigir_(quem, 'admin'); return equipe_(acao, pedido, quem); }
  return { ok: false, erro: 'Ação desconhecida.' };
}

/* ===================== ACESSOS E PERMISSÕES ===================== */
const norm_ = t => String(t == null ? '' : t).trim().toLowerCase();
const MESES_ = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function dataCurta_(iso) { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] : ''; }
function sha256_(t) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function acessos_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('cnc_acessos');
  if (c) return JSON.parse(c);
  const lista = listar_('Acessos');
  try { cache.put('cnc_acessos', JSON.stringify(lista), 300); } catch (e) {}
  return lista;
}
function esquecerAcessos_() { try { CacheService.getScriptCache().remove('cnc_acessos'); } catch (e) {} }
const ativo_ = a => a.ativo !== 'Não';
const adminAtivo_ = a => a.perfil === 'admin' && ativo_(a);

function autenticar_(pedido) {
  const u = norm_(pedido.usuario), s = norm_(pedido.senha); // maiúsculas e minúsculas tanto faz
  if (!u || !s) throw new Error('Usuário ou senha incorretos.');
  const cache = CacheService.getScriptCache();
  if (cache.get('bloq_' + u)) throw new Error('Muitas tentativas com a senha errada. Espere 15 minutos e tente de novo.');
  const lista = acessos_();
  let a = lista.filter(x => norm_(x.usuario) === u)[0];
  // primeira entrada do administrador: cria a linha dele na aba "Acessos"
  if (!a && u === ADMIN_INICIAL.usuario && !lista.some(adminAtivo_) && sha256_(s) === ADMIN_INICIAL.hash) {
    a = salvar_('Acessos', { usuario: ADMIN_INICIAL.usuario, nome: ADMIN_INICIAL.nome, senha: String(pedido.senha).trim(),
      perfil: 'admin', permissoes: PERMISSOES.join(','), ativo: 'Sim' });
    esquecerAcessos_();
  }
  if (!a || norm_(a.senha) !== s) {
    const n = Number(cache.get('tent_' + u) || 0) + 1;
    if (n >= TENTATIVAS) {
      cache.put('bloq_' + u, '1', BLOQUEIO_SEG); cache.remove('tent_' + u);
      if (a) registrar_({ usuario: a.usuario, nome: a.nome }, 'seguranca', 'errou a senha 3 vezes', '', 'Acesso bloqueado por 15 minutos');
      throw new Error('Senha errada 3 vezes. Por segurança, espere 15 minutos e tente de novo.');
    }
    cache.put('tent_' + u, String(n), BLOQUEIO_SEG);
    throw new Error('Usuário ou senha incorretos.');
  }
  if (!ativo_(a)) throw new Error('Seu acesso está bloqueado. Fale com o responsável.');
  cache.remove('tent_' + u);
  return { id: a.id, usuario: a.usuario, nome: a.nome || a.usuario, perfil: a.perfil, admin: a.perfil === 'admin',
    perm: String(a.permissoes || '').split(',').map(x => x.trim()).filter(x => PERMISSOES.indexOf(x) >= 0),
    travadas: a.perfil === 'admin' ? [] : listaIds_(a.fichasTravadas), membroId: String(a.membroId || '') };
}
// fichas que este acesso pode ver, mas não pode mexer (o administrador escolhe na aba Equipe)
function listaIds_(v) { try { const l = JSON.parse(v || '[]'); return Array.isArray(l) ? l.map(String).filter(Boolean).slice(0, 200) : []; } catch (e) { return []; } }
function fichaLivre_(quem, id) {
  if (id && quem.travadas && quem.travadas.indexOf(String(id)) >= 0) throw new Error('Esta ficha está travada para o seu acesso: você pode ver, mas não pode mudar nada nela. Fale com o responsável.');
}
function pode_(quem, p) { return quem.admin || (p !== 'admin' && quem.perm.indexOf(p) >= 0); }
// basta ter uma das permissões
function exigir_(quem) {
  const ps = [].slice.call(arguments, 1);
  if (!ps.some(p => pode_(quem, p))) throw new Error('Você não tem permissão para isso. Fale com o responsável.');
}
function esconder_(quem, r) {
  // observação travada: só o administrador e a própria pessoa (acesso ligado à ficha dela) veem
  const veTravada = quem.admin || (quem.membroId && quem.membroId === String(r.id));
  const c = {}; Object.keys(r).forEach(k => {
    c[k] = k === 'obsTravada' ? (veTravada ? r[k] : '') : (!pode_(quem, 'sensiveis.ver') && CAMPOS_SENSIVEIS.indexOf(k) >= 0 ? '' : r[k]); });
  return c;
}
// o que mudou: [[campo, antes, depois], ...]
function diferencas_(antigo, novo) {
  const pular = ['id', 'criadoEm', 'atualizadoEm', 'criadoPor', 'atualizadoPor', 'fotoOriginal'];
  const curto = v => { v = String(v == null ? '' : v); return v.length > 160 ? v.slice(0, 157) + '...' : v; };
  return Object.keys(novo).filter(k => pular.indexOf(k) < 0 && String(antigo[k] == null ? '' : antigo[k]) !== String(novo[k] == null ? '' : novo[k]))
    .map(k => k === 'foto' ? [k, antigo[k] ? '(foto)' : '', novo[k] ? '(foto nova)' : ''] : k === 'escala' ? [k, '', '(mudou)'] : [k, curto(antigo[k]), curto(novo[k])]);
}

// Guarda quem fez o quê. Nunca atrapalha a ação: se falhar, só não registra.
// juntarMin: se a mesma pessoa repetir a mesma coisa nesse tempo, só atualiza a hora (ex.: vários cliques na escala).
function registrar_(quem, area, acao, alvo, detalhe, dados, juntarMin) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return;
  try {
    const aba = aba_('Historico');
    const cab = cabecalho_(aba);
    const agora = new Date().toISOString();
    if (dados) { dados = JSON.parse(JSON.stringify(dados)); if (JSON.stringify(dados).length > 45000) delete dados.foto; }
    const l = { id: Utilities.getUuid(), quando: agora, usuario: quem.usuario, nome: quem.nome, area: area, acao: acao, alvo: alvo || '',
      detalhe: typeof detalhe === 'string' ? detalhe : JSON.stringify(detalhe), dados: dados ? JSON.stringify(dados) : '' };
    const ult = aba.getLastRow();
    if (juntarMin && ult > 1) {
      const v = aba.getRange(ult, 1, 1, cab.length).getDisplayValues()[0], o = {};
      cab.forEach((c, i) => { o[c] = v[i]; });
      if (o.usuario === l.usuario && o.area === area && o.acao === acao && o.alvo === l.alvo && Date.now() - new Date(o.quando).getTime() < juntarMin * 60000) {
        if (/^\d+$/.test(o.detalhe) && /^\d+$/.test(l.detalhe)) l.detalhe = String(+o.detalhe + +l.detalhe);
        else if (!l.detalhe) l.detalhe = o.detalhe;
        else if (o.detalhe.charAt(0) === '[' && l.detalhe.charAt(0) === '[') { // junta as mudanças: guarda o "antes" mais antigo
          try {
            const velho = JSON.parse(o.detalhe), novo = JSON.parse(l.detalhe);
            novo.forEach(m => { const v = velho.filter(x => x[0] === m[0])[0]; if (v) m[1] = v[1]; });
            velho.forEach(v => { if (!novo.some(m => m[0] === v[0])) novo.unshift(v); });
            l.detalhe = JSON.stringify(novo.filter(m => m[1] !== m[2]));
          } catch (e) {}
        }
        aba.getRange(ult, cab.indexOf('quando') + 1).setNumberFormat('@').setValue(agora);
        aba.getRange(ult, cab.indexOf('detalhe') + 1).setNumberFormat('@').setValue(String(l.detalhe).slice(0, 45000));
        return;
      }
    }
    aba.getRange(ult + 1, 1, 1, cab.length).setNumberFormat('@').setValues([cab.map(c => c in l ? String(l[c]).slice(0, 45000) : '')]);
  } catch (e) {
  } finally { lock.releaseLock(); }
}

// "Esqueci minha senha": vira um pedido que aparece para o administrador na aba Equipe
function pedidoSenha_(pedido) {
  const u = norm_(pedido.usuario).slice(0, 60);
  if (!u) throw new Error('Escreva seu usuário ou seu nome.');
  const cache = CacheService.getScriptCache();
  if (cache.get('ped_' + u)) return { ok: true };
  const total = Number(cache.get('ped_total') || 0);
  if (total >= 30) return { ok: true }; // muitos pedidos numa hora: ignora (proteção contra abuso)
  cache.put('ped_total', String(total + 1), 3600); cache.put('ped_' + u, '1', 1800);
  const a = acessos_().filter(x => norm_(x.usuario) === u || norm_(x.nome) === u)[0];
  if (listar_('PedidosSenha').some(p => p.resolvido !== 'Sim' && norm_(p.usuario) === norm_(a ? a.usuario : u))) return { ok: true };
  salvar_('PedidosSenha', { quando: new Date().toISOString(), usuario: a ? a.usuario : u, nome: a ? a.nome : '', resolvido: '' });
  return { ok: true };
}
function contato_() {
  const a = acessos_().filter(x => adminAtivo_(x) && String(x.telefone || '').replace(/\D/g, '').length >= 10)[0];
  return a ? String(a.telefone).replace(/\D/g, '') : '';
}

function equipe_(acao, pedido, quem) {
  if (acao === 'equipeListar') {
    return { ok: true, acessos: listar_('Acessos'), permissoes: PERMISSOES,
      pedidos: listar_('PedidosSenha').filter(p => p.resolvido !== 'Sim') };
  }
  if (acao === 'equipeSalvar') {
    const n = pedido.acesso || {};
    const lista = listar_('Acessos');
    const antigo = n.id ? lista.filter(x => x.id === n.id)[0] : null;
    if (n.id && !antigo) throw new Error('Acesso não encontrado.');
    const r = { id: n.id || undefined };
    r.usuario = norm_(n.usuario);
    if (!/^[a-z0-9._-]{3,40}$/.test(r.usuario)) throw new Error('Usuário inválido: use letras sem acento, números e ponto (ex.: ana.souza).');
    if (lista.some(x => x.id !== n.id && norm_(x.usuario) === r.usuario)) throw new Error('Já existe alguém com o usuário "' + r.usuario + '".');
    r.nome = String(n.nome || '').trim().slice(0, 80) || r.usuario;
    const senha = String(n.senha || '').trim();
    if (senha) { if (senha.length < 4) throw new Error('A senha precisa ter pelo menos 4 letras ou números.'); r.senha = senha.slice(0, 60); }
    else if (!antigo) throw new Error('Escolha a senha.');
    r.perfil = PERFIS.indexOf(n.perfil) >= 0 ? n.perfil : 'personalizado';
    const perm = (Array.isArray(n.permissoes) ? n.permissoes : String(n.permissoes || '').split(',')).map(x => String(x).trim()).filter(x => PERMISSOES.indexOf(x) >= 0);
    r.permissoes = (r.perfil === 'admin' ? PERMISSOES : perm).join(',');
    r.ativo = n.ativo === 'Não' ? 'Não' : 'Sim';
    r.telefone = String(n.telefone || '').replace(/\D/g, '').slice(0, 13);
    r.membroId = String(n.membroId || '').slice(0, 60);
    // acesso compartilhado: várias pessoas (ex.: os pastores) usam o mesmo usuário e senha
    r.compartilhado = n.compartilhado === 'Sim' ? 'Sim' : '';
    let pessoas = [];
    try { pessoas = (Array.isArray(n.pessoas) ? n.pessoas : JSON.parse(n.pessoas || '[]')).slice(0, 10)
      .map(x => ({ id: String(x.id || '').slice(0, 60), nome: String(x.nome || '').trim().slice(0, 80), tel: String(x.tel || '').replace(/\D/g, '').slice(0, 13) })).filter(x => x.nome); } catch (e) {}
    if (r.compartilhado && pessoas.length < 2) throw new Error('No acesso compartilhado, escolha pelo menos 2 pessoas.');
    r.pessoas = r.compartilhado ? JSON.stringify(pessoas) : '';
    if ('fichasTravadas' in n) r.fichasTravadas = r.perfil === 'admin' ? '' : JSON.stringify(listaIds_(Array.isArray(n.fichasTravadas) ? JSON.stringify(n.fichasTravadas) : n.fichasTravadas));
    if (r.compartilhado) { r.membroId = ''; r.telefone = r.telefone || (pessoas.filter(x => x.tel.length >= 10)[0] || {}).tel || ''; }
    // sempre precisa sobrar pelo menos um administrador ativo
    const depois = lista.filter(x => x.id !== n.id).concat([r]);
    if (!depois.some(adminAtivo_)) throw new Error('Precisa ficar pelo menos um administrador ativo.');
    if (antigo && antigo.id === quem.id && (r.perfil !== 'admin' || r.ativo === 'Não')) throw new Error('Você não pode tirar o seu próprio acesso de administrador.');
    const salvo = salvar_('Acessos', r);
    esquecerAcessos_();
    if (!antigo) registrar_(quem, 'equipe', 'criou o acesso de', salvo.nome, 'Perfil: ' + salvo.perfil);
    else {
      const d = [];
      if (antigo.usuario !== salvo.usuario) d.push(['usuário', antigo.usuario, salvo.usuario]);
      if (antigo.perfil !== salvo.perfil) d.push(['perfil', antigo.perfil, salvo.perfil]);
      const pa = String(antigo.permissoes || '').split(','), pn = String(salvo.permissoes || '').split(',');
      pn.filter(x => x && pa.indexOf(x) < 0).forEach(x => d.push([x, 'não', 'sim']));
      pa.filter(x => x && pn.indexOf(x) < 0).forEach(x => d.push([x, 'sim', 'não']));
      if (antigo.ativo !== salvo.ativo) d.push(['acesso', antigo.ativo === 'Não' ? 'bloqueado' : 'ativo', salvo.ativo === 'Não' ? 'bloqueado' : 'ativo']);
      if (senha && antigo.senha !== salvo.senha) d.push(['senha', '', '(trocada)']);
      const nomes = x => { try { return JSON.parse(x || '[]').map(y => y.nome).join(', '); } catch (e) { return ''; } };
      if (nomes(antigo.pessoas) !== nomes(salvo.pessoas)) d.push(['pessoas', nomes(antigo.pessoas), nomes(salvo.pessoas)]);
      const qt = x => listaIds_(x).length;
      if (String(antigo.fichasTravadas || '[]') !== String(salvo.fichasTravadas || '[]')) d.push(['fichas travadas', String(qt(antigo.fichasTravadas)), String(qt(salvo.fichasTravadas))]);
      if (d.length) registrar_(quem, 'equipe', 'mudou o acesso de', salvo.nome, d);
    }
    return { ok: true, acesso: salvo };
  }
  if (acao === 'equipeExcluir') {
    const lista = listar_('Acessos');
    const a = lista.filter(x => x.id === pedido.id)[0];
    if (!a) return { ok: true };
    if (a.id === quem.id) throw new Error('Você não pode apagar o seu próprio acesso.');
    if (!lista.filter(x => x.id !== a.id).some(adminAtivo_)) throw new Error('Precisa ficar pelo menos um administrador ativo.');
    excluir_('Acessos', a.id); esquecerAcessos_();
    registrar_(quem, 'equipe', 'apagou o acesso de', a.nome, '');
    return { ok: true };
  }
  if (acao === 'historicoListar') {
    const lista = listar_('Historico');
    const max = Math.min(Number(pedido.max) || 500, 2000);
    return { ok: true, historico: lista.slice(-max).reverse().map(h => {
      const r = { id: h.id, quando: h.quando, usuario: h.usuario, nome: h.nome, area: h.area, acao: h.acao, alvo: h.alvo, detalhe: h.detalhe };
      if (h.dados && h.area === 'membros') r.restaurar = true;
      return r;
    }) };
  }
  if (acao === 'historicoRestaurar') {
    const aba = aba_('Historico'), cab = cabecalho_(aba);
    const v = aba.getDataRange().getDisplayValues();
    const i = v.findIndex((l, k) => k > 0 && l[cab.indexOf('id')] === pedido.id);
    if (i < 1) throw new Error('Registro não encontrado no histórico.');
    const dados = v[i][cab.indexOf('dados')];
    if (!dados || v[i][cab.indexOf('area')] !== 'membros') throw new Error('Esta ficha já foi restaurada.');
    const reg = JSON.parse(dados);
    if (listar_('Membros').some(r => r.id === reg.id)) throw new Error('Esta ficha já está na lista.');
    const salvo = salvar_('Membros', reg, { quem: quem });
    aba.getRange(i + 1, cab.indexOf('dados') + 1).setValue('');
    registrar_(quem, 'membros', 'restaurou a ficha de', salvo.nome, '');
    return { ok: true, registro: salvo };
  }
  if (acao === 'pedidoResolver') {
    salvar_('PedidosSenha', { id: String(pedido.id || ''), resolvido: 'Sim' });
    return { ok: true };
  }
  throw new Error('Ação desconhecida.');
}

function midiaComPermissao_(acao, pedido, quem) {
  const VER = ['midiaInfo', 'midiaAlbuns', 'midiaArquivos', 'midiaBaixar'], EXCLUIR = ['midiaAlbumExcluir', 'midiaExcluir'];
  exigir_(quem, VER.indexOf(acao) >= 0 ? 'midias.ver' : EXCLUIR.indexOf(acao) >= 0 ? 'midias.excluir' : 'midias.editar');
  const nomePasta = id => { try { return DriveApp.getFolderById(id).getName(); } catch (e) { return ''; } };
  const antes = acao === 'midiaAlbumExcluir' ? nomePasta(pedido.id) : '';
  const r = midia_(acao, pedido);
  if (acao === 'midiaAlbumSalvar') registrar_(quem, 'midias', (pedido.album || {}).id ? 'editou o álbum' : 'criou o álbum', r.album.tema, '', null, (pedido.album || {}).id ? 10 : 0);
  if (acao === 'midiaAlbumExcluir') registrar_(quem, 'midias', 'apagou o álbum', antes, '');
  if (acao === 'midiaEnviar' || (acao === 'midiaEnvioParte' && r.pronto)) registrar_(quem, 'midias', 'enviou arquivos em', nomePasta(acao === 'midiaEnviar' ? pedido.pasta : r.pasta), '1', null, 30);
  if (acao === 'midiaExcluir') registrar_(quem, 'midias', 'apagou arquivos', '', String((pedido.ids || [pedido.id]).length), null, 10);
  if (acao === 'midiaMover') registrar_(quem, 'midias', 'moveu arquivos para', nomePasta(pedido.pasta), String((pedido.ids || [pedido.id]).length), null, 10);
  if (acao === 'midiaRenomear') registrar_(quem, 'midias', 'renomeou o arquivo', r.arquivo.nome, '');
  return r;
}

// escalas de cada líder: quem só tem a da Mídia (ou da Intercessão) muda só estas funções do dia
const FUNCOES_MIDIA_ = ['midia', 'projecao'], FUNCOES_INTER_ = ['intercessao', 'intersecao'];
function chaveFuncao_(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function escalaSoDe_(antigaTxt, novaTxt, minhas) {
  const ler = t => { try { const o = JSON.parse(t || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
  const antiga = ler(antigaTxt), nova = typeof novaTxt === 'object' && novaTxt ? novaTxt : ler(novaTxt), out = {};
  Object.keys(antiga).forEach(k => { if (minhas.indexOf(chaveFuncao_(k)) < 0) out[k] = antiga[k]; });
  Object.keys(nova).forEach(k => { if (minhas.indexOf(chaveFuncao_(k)) >= 0) out[k] = nova[k]; });
  return Object.keys(out).length ? JSON.stringify(out) : '';
}
function nomeAba_(nome) {
  nome = String(nome || '').trim();
  if (!NOME_ABA_OK.test(nome) || ABAS_RESERVADAS.some(r => norm_(r) === norm_(nome))) throw new Error('Nome de lista inválido.');
  return nome;
}

// Abre a aba (cria se não existir) e garante as colunas iniciais, acrescentando no fim as que faltam
function aba_(nome) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const base = COLECOES[nome] || CAMPOS_PADRAO;
  let aba = planilha.getSheetByName(nome);
  if (!aba) {
    aba = planilha.insertSheet(nome);
    aba.appendRow(base);
    aba.setFrozenRows(1);
    return aba;
  }
  garantirColunas_(aba, base);
  return aba;
}

function cabecalho_(aba) {
  const n = aba.getLastColumn();
  if (!n) return [];
  const cab = aba.getRange(1, 1, 1, n).getValues()[0].map(String);
  while (cab.length && !cab[cab.length - 1]) cab.pop();
  return cab;
}

function garantirColunas_(aba, campos) {
  const cab = cabecalho_(aba);
  const faltam = campos.filter(c => cab.indexOf(c) < 0);
  if (!faltam.length) return cab;
  if (cab.length + faltam.length > MAX_COLUNAS) throw new Error('Colunas demais na aba ' + aba.getName() + '.');
  faltam.forEach((c, i) => aba.getRange(1, cab.length + i + 1).setValue(c));
  return cab.concat(faltam);
}

function listar_(nome) {
  const aba = aba_(nome);
  const valores = aba.getDataRange().getDisplayValues();
  const cab = valores.shift() || [];
  const iId = cab.indexOf('id');
  return valores.filter(l => l[iId]).map(l => {
    const r = {};
    cab.forEach((c, i) => { if (c) r[c] = l[i]; });
    return r;
  });
}

// opc (opcional): quem (carimba criadoPor/atualizadoPor), soCampos (numa linha que já existe, só muda estes campos),
// protegidos (numa linha que já existe, estes campos não mudam). Depois, opc.antigo = a linha como estava (ou null).
function salvar_(nome, registro, opc) {
  if (!registro || typeof registro !== 'object') throw new Error('Nada para salvar.');
  registro = JSON.parse(JSON.stringify(registro));
  delete registro.criadoPor; delete registro.atualizadoPor;
  if (opc && opc.quem) { registro.criadoPor = opc.quem.nome; registro.atualizadoPor = opc.quem.nome; }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const aba = aba_(nome);
    const agora = new Date().toISOString();
    if (!registro.id) {
      registro.id = Utilities.getUuid();
      registro.criadoEm = agora;
    }
    registro.atualizadoEm = agora;
    // campos novos que o site mandou viram colunas novas no fim
    const cab = garantirColunas_(aba, Object.keys(registro).filter(c => NOME_CAMPO_OK.test(c)));
    const iId = cab.indexOf('id');
    const ids = aba.getRange(1, iId + 1, aba.getLastRow(), 1).getValues().map(l => String(l[0]));
    const pos = ids.indexOf(String(registro.id));
    const antiga = pos > 0 ? aba.getRange(pos + 1, 1, 1, cab.length).getValues()[0] : [];
    if (opc) {
      opc.antigo = null;
      if (pos > 0) {
        opc.antigo = {}; cab.forEach((c, i) => { if (c) opc.antigo[c] = antiga[i] == null ? '' : String(antiga[i]); });
        delete registro.criadoPor;
        if (opc.soCampos) Object.keys(registro).forEach(k => { if (opc.soCampos.concat(['id', 'atualizadoEm', 'atualizadoPor']).indexOf(k) < 0) delete registro[k]; });
        (opc.protegidos || []).forEach(k => { delete registro[k]; });
      }
    }
    // o que o site não mandou continua como estava na planilha
    const linha = cab.map((c, i) => c in registro
      ? (registro[c] == null ? '' : String(registro[c]))
      : (antiga[i] == null ? '' : String(antiga[i])));
    // grava como texto para a planilha não converter datas, horários e telefones
    const linhaNum = pos > 0 ? pos + 1 : aba.getLastRow() + 1;
    aba.getRange(linhaNum, 1, 1, cab.length).setNumberFormat('@').setValues([linha]);
    const salvo = {};
    cab.forEach((c, i) => { if (c) salvo[c] = linha[i]; });
    return salvo;
  } finally {
    lock.releaseLock();
  }
}

// apaga a linha e devolve como ela era (para o histórico poder restaurar)
function excluir_(nome, id) {
  if (!id) return null;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const aba = aba_(nome);
    const cab = cabecalho_(aba);
    const iId = cab.indexOf('id');
    const ids = aba.getRange(1, iId + 1, aba.getLastRow(), 1).getValues().map(l => String(l[0]));
    const pos = ids.indexOf(String(id));
    if (pos < 1) return null;
    const v = aba.getRange(pos + 1, 1, 1, cab.length).getDisplayValues()[0], r = {};
    cab.forEach((c, i) => { if (c) r[c] = v[i]; });
    aba.deleteRow(pos + 1);
    return r;
  } finally { lock.releaseLock(); }
}

/* =====================================================================
 * MÍDIAS: fotos e arquivos no Google Drive da conta dona desta planilha.
 * Na primeira vez o script cria sozinho a pasta "Mídias CNC Church" no Drive, com
 * "Arquivos da igreja" e "Álbuns" dentro. Cada álbum é uma pasta dentro de "Álbuns".
 * As fotos ficam na qualidade original. A pasta fica como "qualquer pessoa com o link
 * pode ver" para as fotos aparecerem rápido no site (ninguém acha sem o link).
 * Fotos colocadas direto no Drive, dentro dessas pastas, também aparecem no site.
 * ===================================================================== */
const MIDIA_MAX_BYTES = 20 * 1024 * 1024; // 20 MB por arquivo enviado de uma vez
const MIDIA_MAX_GRANDE = 500 * 1024 * 1024; // até 500 MB enviando em pedaços (vídeos)
const MIDIA_PEDACO = 4 * 1024 * 1024; // tamanho de cada pedaço (múltiplo de 256 KB, como o Drive pede)

// Fotos de perfil na qualidade original: pasta só do dono da planilha (não fica com link aberto)
function pastaFotosMembros_() { return pastaGuardada_('fotosMembros', 'Fotos dos membros CNC (originais)', null); }
function arquivoFotoMembro_(id) {
  const a = DriveApp.getFileById(id), pasta = pastaFotosMembros_().getId(), pais = a.getParents();
  while (pais.hasNext()) if (pais.next().getId() === pasta) return a;
  throw new Error('Foto fora da pasta das fotos dos membros.');
}
function lixoFotoOriginal_(id) { try { arquivoFotoMembro_(id).setTrashed(true); } catch (e) {} }

// Rode esta função uma vez no editor (botão Executar) para dar permissão ao Drive e criar as pastas.
function autorizarDrive() {
  const p = pastasMidia_();
  Logger.log('Pronto! Pasta das mídias: ' + DriveApp.getFolderById(p.raiz).getUrl());
}

function pastaGuardada_(chave, nome, mae) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(chave);
  if (id) {
    try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {}
  }
  const it = mae ? mae.getFoldersByName(nome) : DriveApp.getRootFolder().getFoldersByName(nome);
  const f = it.hasNext() ? it.next() : (mae ? mae.createFolder(nome) : DriveApp.createFolder(nome));
  props.setProperty(chave, f.getId());
  return f;
}
function compartilhar_(item) {
  try { item.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
}
function pastasMidia_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const raiz = pastaGuardada_('midiaRaiz', 'Mídias CNC Church', null);
    if (raiz.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) compartilhar_(raiz);
    const arquivos = pastaGuardada_('midiaArquivos', 'Arquivos da igreja', raiz);
    const albuns = pastaGuardada_('midiaAlbuns', 'Álbuns', raiz);
    return { raiz: raiz.getId(), arquivos: arquivos.getId(), albuns: albuns.getId() };
  } finally { lock.releaseLock(); }
}
// só deixa mexer em pastas da área de mídias: "Arquivos da igreja" ou um álbum
function pastaMidia_(id, p) {
  if (id === p.arquivos) return DriveApp.getFolderById(id);
  const f = DriveApp.getFolderById(id);
  const pais = f.getParents();
  while (pais.hasNext()) if (pais.next().getId() === p.albuns) return f;
  throw new Error('Pasta fora da área de mídias.');
}
function arquivoMidia_(id, p) {
  const a = DriveApp.getFileById(id);
  const pais = a.getParents();
  while (pais.hasNext()) { try { pastaMidia_(pais.next().getId(), p); return a; } catch (e) {} }
  throw new Error('Arquivo fora da área de mídias.');
}
function infoArquivo_(a) {
  return { id: a.getId(), nome: a.getName(), tipo: a.getMimeType(), tamanho: a.getSize(), criado: a.getDateCreated().toISOString() };
}
function lerMeta_(pasta) {
  try { return JSON.parse(pasta.getDescription() || '{}') || {}; } catch (e) { return {}; }
}
function infoAlbum_(pasta, contar) {
  const m = lerMeta_(pasta);
  const nome = pasta.getName();
  const dm = nome.match(/^(\d{4}-\d{2}-\d{2})\s*·?\s*(.*)$/);
  const al = {
    id: pasta.getId(), tema: m.tema || (dm ? dm[2] : nome) || nome, data: m.data || (dm ? dm[1] : pasta.getDateCreated().toISOString().slice(0, 10)),
    tipo: m.tipo || '', descricao: m.descricao || '', capa: m.capa || '', compromisso: m.compromisso || '',
    criado: pasta.getDateCreated().toISOString()
  };
  if (contar) {
    let qtd = 0, tamanho = 0; const amostra = [];
    const it = pasta.getFiles();
    while (it.hasNext()) {
      const a = it.next(); qtd++; tamanho += a.getSize();
      if (amostra.length < 3 && /^(image|video)\//.test(a.getMimeType())) amostra.push(a.getId());
    }
    al.qtd = qtd; al.tamanho = tamanho; al.amostra = amostra;
  }
  return al;
}
function nomePastaAlbum_(al) {
  return (al.data ? al.data + ' · ' : '') + String(al.tema || 'Álbum').replace(/[\/\\]/g, '-').slice(0, 90);
}

function midia_(acao, pedido) {
  const p = pastasMidia_();
  if (acao === 'midiaInfo') {
    let usado = 0, limite = 0;
    try { usado = DriveApp.getStorageUsed(); limite = DriveApp.getStorageLimit(); } catch (e) {}
    return { ok: true, pastas: p, usado: usado, limite: limite, link: DriveApp.getFolderById(p.raiz).getUrl() };
  }
  if (acao === 'midiaAlbuns') {
    const lista = [];
    const it = DriveApp.getFolderById(p.albuns).getFolders();
    while (it.hasNext()) lista.push(infoAlbum_(it.next(), true));
    return { ok: true, albuns: lista };
  }
  if (acao === 'midiaArquivos') {
    const pasta = pastaMidia_(pedido.pasta, p);
    const lista = [];
    const it = pasta.getFiles();
    while (it.hasNext()) lista.push(infoArquivo_(it.next()));
    const r = { ok: true, arquivos: lista, link: pasta.getUrl() };
    if (pedido.pasta !== p.arquivos) r.album = infoAlbum_(pasta, false);
    return r;
  }
  if (acao === 'midiaAlbumSalvar') {
    const al = pedido.album || {};
    const lock = LockService.getScriptLock(); lock.waitLock(15000);
    try {
      let pasta;
      if (al.id) pasta = pastaMidia_(al.id, p);
      else { pasta = DriveApp.getFolderById(p.albuns).createFolder(nomePastaAlbum_(al)); compartilhar_(pasta); }
      const m = lerMeta_(pasta);
      ['tema', 'data', 'tipo', 'descricao', 'capa', 'compromisso'].forEach(c => { if (c in al) m[c] = String(al[c] == null ? '' : al[c]).slice(0, 300); });
      pasta.setDescription(JSON.stringify(m));
      pasta.setName(nomePastaAlbum_(m));
      return { ok: true, album: infoAlbum_(pasta, true) };
    } finally { lock.releaseLock(); }
  }
  if (acao === 'midiaAlbumExcluir') {
    pastaMidia_(pedido.id, p).setTrashed(true); // vai para a lixeira do Drive (30 dias para recuperar)
    return { ok: true };
  }
  if (acao === 'midiaEnviar') {
    const pasta = pastaMidia_(pedido.pasta, p);
    const bytes = Utilities.base64Decode(String(pedido.dados || ''));
    if (!bytes.length) throw new Error('Arquivo vazio.');
    if (bytes.length > MIDIA_MAX_BYTES) throw new Error('Arquivo maior que 20 MB: coloque direto na pasta do Drive.');
    const nome = String(pedido.nome || 'foto').replace(/[\/\\]/g, '-').slice(0, 120);
    const a = pasta.createFile(Utilities.newBlob(bytes, String(pedido.tipo || 'application/octet-stream'), nome));
    compartilhar_(a);
    return { ok: true, arquivo: infoArquivo_(a) };
  }
  // arquivos grandes (vídeos, fotos pesadas): vão em pedaços direto para o Drive, na qualidade original
  if (acao === 'midiaEnvioIniciar') {
    const pasta = pastaMidia_(pedido.pasta, p);
    const total = Math.floor(Number(pedido.tamanho) || 0);
    if (total <= 0) throw new Error('Arquivo vazio.');
    if (total > MIDIA_MAX_GRANDE) throw new Error('Arquivo maior que ' + Math.round(MIDIA_MAX_GRANDE / 1048576) + ' MB: coloque direto na pasta do Drive.');
    const nome = String(pedido.nome || 'arquivo').replace(/[\/\\]/g, '-').slice(0, 120);
    const tipo = String(pedido.tipo || 'application/octet-stream').slice(0, 100);
    const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
      method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': tipo, 'X-Upload-Content-Length': String(total) },
      payload: JSON.stringify({ name: nome, parents: [pasta.getId()], mimeType: tipo })
    });
    const h = r.getHeaders(), url = h.Location || h.location;
    if (r.getResponseCode() !== 200 || !url) throw new Error('O Drive não aceitou começar o envio (' + r.getResponseCode() + ').');
    const chave = Utilities.getUuid();
    CacheService.getScriptCache().put('up_' + chave, JSON.stringify({ url: url, total: total, pasta: pasta.getId() }), 21600);
    return { ok: true, envio: chave, pedaco: MIDIA_PEDACO };
  }
  if (acao === 'midiaEnvioParte') {
    const s = JSON.parse(CacheService.getScriptCache().get('up_' + String(pedido.envio || '')) || 'null');
    if (!s) throw new Error('O envio demorou demais e expirou. Tente de novo.');
    const bytes = pedido.consultar ? [] : Utilities.base64Decode(String(pedido.dados || ''));
    const ini = Math.floor(Number(pedido.inicio) || 0);
    const r = UrlFetchApp.fetch(s.url, {
      method: 'put', contentType: 'application/octet-stream', muteHttpExceptions: true,
      headers: { 'Content-Range': bytes.length ? 'bytes ' + ini + '-' + (ini + bytes.length - 1) + '/' + s.total : 'bytes */' + s.total },
      payload: bytes.length ? bytes : ''
    });
    const code = r.getResponseCode();
    if (code === 308) { const m = /bytes=0-(\d+)/.exec(String(r.getHeaders().Range || r.getHeaders().range || '')); return { ok: true, pronto: false, recebido: m ? Number(m[1]) + 1 : 0 }; }
    if (code === 200 || code === 201) {
      const a = DriveApp.getFileById(JSON.parse(r.getContentText()).id);
      compartilhar_(a); CacheService.getScriptCache().remove('up_' + pedido.envio);
      return { ok: true, pronto: true, arquivo: infoArquivo_(a), pasta: s.pasta };
    }
    throw new Error('O Drive recusou uma parte do arquivo (' + code + '). Tente de novo.');
  }
  if (acao === 'midiaExcluir') {
    (pedido.ids || [pedido.id]).forEach(id => arquivoMidia_(id, p).setTrashed(true));
    return { ok: true };
  }
  if (acao === 'midiaMover') {
    const destino = pastaMidia_(pedido.pasta, p);
    (pedido.ids || [pedido.id]).forEach(id => arquivoMidia_(id, p).moveTo(destino));
    return { ok: true };
  }
  if (acao === 'midiaRenomear') {
    const a = arquivoMidia_(pedido.id, p);
    const ext = (a.getName().match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0];
    let nome = String(pedido.nome || a.getName()).replace(/[\/\\]/g, '-').slice(0, 120);
    if (ext && !nome.toLowerCase().endsWith(ext.toLowerCase())) nome += ext; // mantém a extensão (.jpg, .png...)
    a.setName(nome);
    return { ok: true, arquivo: infoArquivo_(a) };
  }
  if (acao === 'midiaBaixar') { // o arquivo inteiro, para o site compartilhar no WhatsApp
    const a = arquivoMidia_(pedido.id, p);
    if (a.getSize() > 30 * 1024 * 1024) throw new Error('Arquivo grande demais para compartilhar pelo site. Use Baixar.');
    return { ok: true, nome: a.getName(), tipo: a.getMimeType(), dados: Utilities.base64Encode(a.getBlob().getBytes()) };
  }
  throw new Error('Ação desconhecida.');
}
