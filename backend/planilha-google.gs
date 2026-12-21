/**
 * CNC Church | Cadastro de membros
 * Script da planilha Google que guarda as fichas e a agenda.
 * Como instalar: veja o README.md (passo "Ligar a planilha Google").
 */

const USUARIO = 'CNC';
const SENHA = 'Jesus';
const ABA = 'Membros';
const CAMPOS = [
  'id', 'nome', 'nascimento', 'telefone', 'estadoCivil', 'igrejaAnterior',
  'batizado', 'serviuMinisterio', 'ministerioAnterior', 'cargo', 'cargoQual',
  'interesseServir', 'interesseQual', 'situacao', 'observacoes', 'criadoEm', 'atualizadoEm',
  'foto', 'servindoCNC'
];
// Agenda: compromissos da igreja, numa aba separada
const ABA_AGENDA = 'Agenda';
const CAMPOS_AGENDA = [
  'id', 'titulo', 'data', 'inicio', 'fim', 'local', 'tipo', 'ministerio', 'descricao', 'escala', 'cancelado', 'criadoEm', 'atualizadoEm'
];

function doPost(e) {
  let resposta;
  try {
    const pedido = JSON.parse(e.postData.contents);
    if (pedido.usuario !== USUARIO || pedido.senha !== SENHA) {
      resposta = { ok: false, erro: 'Usuário ou senha incorretos.' };
    } else if (pedido.acao === 'listar') {
      resposta = { ok: true, registros: listar_(aba_(), CAMPOS) };
    } else if (pedido.acao === 'salvar') {
      resposta = { ok: true, registro: salvar_(aba_(), CAMPOS, pedido.registro) };
    } else if (pedido.acao === 'excluir') {
      excluir_(aba_(), pedido.id);
      resposta = { ok: true };
    } else if (pedido.acao === 'agendaListar') {
      resposta = { ok: true, compromissos: listar_(abaAgenda_(), CAMPOS_AGENDA) };
    } else if (pedido.acao === 'agendaSalvar') {
      resposta = { ok: true, compromisso: salvar_(abaAgenda_(), CAMPOS_AGENDA, pedido.compromisso) };
    } else if (pedido.acao === 'agendaExcluir') {
      excluir_(abaAgenda_(), pedido.id);
      resposta = { ok: true };
    } else if (pedido.acao === 'entrar') {
      resposta = { ok: true };
    } else {
      resposta = { ok: false, erro: 'Ação desconhecida.' };
    }
  } catch (err) {
    resposta = { ok: false, erro: String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(resposta))
    .setMimeType(ContentService.MimeType.JSON);
}

function abaCom_(nome, campos) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(nome);
  if (!aba) {
    aba = planilha.insertSheet(nome);
    aba.appendRow(campos);
    aba.setFrozenRows(1);
  }
  // Planilhas antigas: acrescenta no cabeçalho as colunas novas (ex.: foto, servindoCNC)
  const cab = aba.getRange(1, 1, 1, Math.max(aba.getLastColumn(), 1)).getValues()[0];
  campos.forEach((c, i) => {
    if (cab[i] !== c) aba.getRange(1, i + 1).setValue(c);
  });
  return aba;
}
function aba_() { return abaCom_(ABA, CAMPOS); }
function abaAgenda_() { return abaCom_(ABA_AGENDA, CAMPOS_AGENDA); }

function listar_(aba, campos) {
  const valores = aba.getDataRange().getDisplayValues();
  const cab = valores.shift();
  return valores.filter(l => l[0]).map(l => {
    const r = {};
    cab.forEach((c, i) => r[c] = l[i]);
    return r;
  });
}

function salvar_(aba, campos, registro) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const agora = new Date().toISOString();
    if (!registro.id) {
      registro.id = Utilities.getUuid();
      registro.criadoEm = agora;
    }
    registro.atualizadoEm = agora;
    const linha = campos.map(c => registro[c] == null ? '' : String(registro[c]));
    const ids = aba.getRange(1, 1, aba.getLastRow(), 1).getValues().map(l => l[0]);
    const pos = ids.indexOf(registro.id);
    // Grava como texto para a planilha não converter datas, horários e telefones
    if (pos > 0) {
      aba.getRange(pos + 1, 1, 1, campos.length).setNumberFormat('@').setValues([linha]);
    } else {
      aba.appendRow(linha);
      aba.getRange(aba.getLastRow(), 1, 1, campos.length).setNumberFormat('@').setValues([linha]);
    }
    return registro;
  } finally {
    lock.releaseLock();
  }
}

function excluir_(aba, id) {
  const ids = aba.getRange(1, 1, aba.getLastRow(), 1).getValues().map(l => l[0]);
  const pos = ids.indexOf(id);
  if (pos > 0) aba.deleteRow(pos + 1);
}
