/**
 * CNC Church | Cadastro de membros
 * Script da planilha Google que guarda as fichas, a agenda e o que mais o site precisar.
 * Como instalar: veja o README.md (passo "Ligar a planilha Google").
 *
 * Versão flexível: quando o site passar a mandar um campo novo, o script cria a coluna sozinho
 * no fim do cabeçalho; quando o site usar uma lista nova (ex.: "Ministérios"), o script cria a aba.
 * Assim, mudanças comuns no site não exigem atualizar este script de novo.
 * Colunas e linhas que já existem nunca são reordenadas nem apagadas (só a linha que o site manda excluir).
 */

const VERSAO = 2;
const USUARIO = 'CNC';
const SENHA = 'Jesus';

// Colunas iniciais de cada aba conhecida (a ordem só vale para abas novas ou colunas que faltam)
const COLECOES = {
  Membros: [
    'id', 'nome', 'nascimento', 'telefone', 'estadoCivil', 'igrejaAnterior',
    'batizado', 'serviuMinisterio', 'ministerioAnterior', 'cargo', 'cargoQual',
    'interesseServir', 'interesseQual', 'situacao', 'observacoes', 'criadoEm', 'atualizadoEm',
    'foto', 'servindoCNC'
  ],
  Agenda: [
    'id', 'titulo', 'data', 'inicio', 'fim', 'local', 'tipo', 'ministerio', 'descricao', 'escala', 'cancelado', 'criadoEm', 'atualizadoEm'
  ]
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
    if (pedido.usuario !== USUARIO || pedido.senha !== SENHA) {
      resposta = { ok: false, erro: 'Usuário ou senha incorretos.' };
    } else if (acao === 'entrar') {
      resposta = { ok: true };
    } else if (acao === 'info') {
      resposta = { ok: true, versao: VERSAO };
    // membros
    } else if (acao === 'listar') {
      resposta = { ok: true, registros: listar_('Membros') };
    } else if (acao === 'salvar') {
      resposta = { ok: true, registro: salvar_('Membros', pedido.registro) };
    } else if (acao === 'excluir') {
      excluir_('Membros', pedido.id);
      resposta = { ok: true };
    // agenda
    } else if (acao === 'agendaListar') {
      resposta = { ok: true, compromissos: listar_('Agenda') };
    } else if (acao === 'agendaSalvar') {
      resposta = { ok: true, compromisso: salvar_('Agenda', pedido.compromisso) };
    } else if (acao === 'agendaExcluir') {
      excluir_('Agenda', pedido.id);
      resposta = { ok: true };
    // qualquer outra lista que o site venha a usar (cria a aba se não existir)
    } else if (acao === 'colecaoListar') {
      resposta = { ok: true, registros: listar_(nomeAba_(pedido.colecao)) };
    } else if (acao === 'colecaoSalvar') {
      resposta = { ok: true, registro: salvar_(nomeAba_(pedido.colecao), pedido.registro) };
    } else if (acao === 'colecaoExcluir') {
      excluir_(nomeAba_(pedido.colecao), pedido.id);
      resposta = { ok: true };
    } else {
      resposta = { ok: false, erro: 'Ação desconhecida.' };
    }
  } catch (err) {
    resposta = { ok: false, erro: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(resposta))
    .setMimeType(ContentService.MimeType.JSON);
}

function nomeAba_(nome) {
  nome = String(nome || '').trim();
  if (!NOME_ABA_OK.test(nome)) throw new Error('Nome de lista inválido.');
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

function salvar_(nome, registro) {
  if (!registro || typeof registro !== 'object') throw new Error('Nada para salvar.');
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

function excluir_(nome, id) {
  if (!id) return;
  const aba = aba_(nome);
  const iId = cabecalho_(aba).indexOf('id');
  const ids = aba.getRange(1, iId + 1, aba.getLastRow(), 1).getValues().map(l => String(l[0]));
  const pos = ids.indexOf(String(id));
  if (pos > 0) aba.deleteRow(pos + 1);
}
