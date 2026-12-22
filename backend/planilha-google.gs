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

const VERSAO = 5;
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
      resposta = { ok: true, versao: VERSAO, autoAtualiza: typeof CNC_CARREGADOR !== 'undefined' };
    } else if (acao === 'scriptAtualizar') {
      if (typeof CNC_CARREGADOR === 'undefined') throw new Error('CARREGADOR: falta colar o carregador no Apps Script (passo a passo no README).');
      resposta = { ok: true, versao: CNC_CARREGADOR.recarregar(), atualizado: true };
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
    // mídias (fotos e arquivos no Google Drive)
    } else if (/^midia[A-Za-z]+$/.test(String(acao))) {
      resposta = midia_(acao, pedido);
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

/* =====================================================================
 * MÍDIAS: fotos e arquivos no Google Drive da conta dona desta planilha.
 * Na primeira vez o script cria sozinho a pasta "Mídias CNC Church" no Drive, com
 * "Arquivos da igreja" e "Álbuns" dentro. Cada álbum é uma pasta dentro de "Álbuns".
 * As fotos ficam na qualidade original. A pasta fica como "qualquer pessoa com o link
 * pode ver" para as fotos aparecerem rápido no site (ninguém acha sem o link).
 * Fotos colocadas direto no Drive, dentro dessas pastas, também aparecem no site.
 * ===================================================================== */
const MIDIA_MAX_BYTES = 20 * 1024 * 1024; // 20 MB por arquivo enviado pelo site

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
