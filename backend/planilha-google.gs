/**
 * CNC Church | Cadastro de membros
 * Script da planilha Google que guarda as fichas.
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

function doPost(e) {
  let resposta;
  try {
    const pedido = JSON.parse(e.postData.contents);
    if (pedido.usuario !== USUARIO || pedido.senha !== SENHA) {
      resposta = { ok: false, erro: 'Usuário ou senha incorretos.' };
    } else if (pedido.acao === 'listar') {
      resposta = { ok: true, registros: listar_() };
    } else if (pedido.acao === 'salvar') {
      resposta = { ok: true, registro: salvar_(pedido.registro) };
    } else if (pedido.acao === 'excluir') {
      excluir_(pedido.id);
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

function aba_() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(ABA);
  if (!aba) {
    aba = planilha.insertSheet(ABA);
    aba.appendRow(CAMPOS);
    aba.setFrozenRows(1);
  }
  // Planilhas antigas: acrescenta no cabeçalho as colunas novas (ex.: foto)
  const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
  CAMPOS.forEach((c, i) => {
    if (cab[i] !== c) aba.getRange(1, i + 1).setValue(c);
  });
  return aba;
}

function listar_() {
  const valores = aba_().getDataRange().getDisplayValues();
  const cab = valores.shift();
  return valores.filter(l => l[0]).map(l => {
    const r = {};
    cab.forEach((c, i) => r[c] = l[i]);
    return r;
  });
}

function salvar_(registro) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const aba = aba_();
    const agora = new Date().toISOString();
    if (!registro.id) {
      registro.id = Utilities.getUuid();
      registro.criadoEm = agora;
    }
    registro.atualizadoEm = agora;
    const linha = CAMPOS.map(c => registro[c] == null ? '' : String(registro[c]));
    const ids = aba.getRange(1, 1, aba.getLastRow(), 1).getValues().map(l => l[0]);
    const pos = ids.indexOf(registro.id);
    // Grava como texto para a planilha não converter datas e telefones
    if (pos > 0) {
      aba.getRange(pos + 1, 1, 1, CAMPOS.length).setNumberFormat('@').setValues([linha]);
    } else {
      aba.appendRow(linha);
      aba.getRange(aba.getLastRow(), 1, 1, CAMPOS.length).setNumberFormat('@').setValues([linha]);
    }
    return registro;
  } finally {
    lock.releaseLock();
  }
}

function excluir_(id) {
  const aba = aba_();
  const ids = aba.getRange(1, 1, aba.getLastRow(), 1).getValues().map(l => l[0]);
  const pos = ids.indexOf(id);
  if (pos > 0) aba.deleteRow(pos + 1);
}
