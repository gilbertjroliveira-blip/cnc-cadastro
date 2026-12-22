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

const VERSAO = 4;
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
      resposta = { ok: true, versao: VERSAO, autoAtualiza: true };
    } else if (acao === 'scriptAtualizar') {
      resposta = atualizarScript_(pedido.implantacao);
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

// Rode esta função uma vez no editor (botão Executar): dá as permissões (Drive e atualização automática),
// cria as pastas das mídias e confere se a atualização automática está ligada.
function autorizarDrive() {
  const p = pastasMidia_();
  Logger.log('Pronto! Pasta das mídias: ' + DriveApp.getFolderById(p.raiz).getUrl());
  try {
    api_('get', 'https://script.googleapis.com/v1/projects/' + ScriptApp.getScriptId() + '/content');
    Logger.log('Atualização automática: LIGADA. Daqui para frente o site atualiza este script sozinho.');
  } catch (e) {
    Logger.log('Atualização automática ainda DESLIGADA: ' + e.message);
  }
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


/* =====================================================================
 * ATUALIZAÇÃO AUTOMÁTICA
 * O site pede "scriptAtualizar": o script baixa a versão nova deste arquivo (e do appsscript.json)
 * do GitHub da CNC, confere, instala, cria uma versão nova e passa a implantação do site para ela.
 * Só aceita código deste endereço fixo. Para voltar atrás: Implantar > Gerenciar implantações >
 * Editar > escolha a versão anterior > Implantar.
 * Precisa (uma vez): a chave "API do Google Apps Script" ligada em script.google.com/home/usersettings.
 * ===================================================================== */
const IMPLANTACAO_SITE = 'AKfycbynPAVEG_qQ-QPc7fwvtLJpVIz0ZsgyG6h9Tz5c4_z83GAXZdDPlMJO4ahOXv-qhzl4'; // a implantação que o site usa (o código do endereço /exec)
const ENDERECO_CODIGO = 'https://raw.githubusercontent.com/gilbertjroliveira-blip/cnc-cadastro/main/backend/';

function api_(metodo, url, corpo) {
  const op = { method: metodo, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  if (corpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(corpo); }
  const r = UrlFetchApp.fetch(url, op);
  const txt = r.getContentText();
  let j = {};
  try { j = JSON.parse(txt || '{}'); } catch (e) {}
  if (r.getResponseCode() >= 300) {
    const msg = (j.error && j.error.message) || txt.slice(0, 200);
    if (/not enabled|has not been used|disabled|usersettings/i.test(msg)) {
      throw new Error('API_DESLIGADA: ligue a chave "API do Google Apps Script" em script.google.com/home/usersettings (Google: ' + msg + ')');
    }
    if (/insufficient|scope|permission/i.test(msg)) {
      throw new Error('PERMISSAO: abra o Apps Script, rode "autorizarDrive" e clique em Permitir (Google: ' + r.getResponseCode() + ' ' + metodo.toUpperCase() + ' ' + url.replace(/^.*\/projects\/[^/]+/, '') + ' – ' + msg + ')');
    }
    throw new Error('O Google respondeu: ' + msg);
  }
  return j;
}

// PLANO B: rode esta função no editor (escolha "atualizarAgora" e clique em Executar).
// Ela baixa a versão nova do GitHub, instala e publica, sem precisar copiar e colar nada.
function atualizarAgora() {
  try {
    const r = atualizarScript_('');
    Logger.log(r.atualizado ? 'Pronto! Script atualizado e publicado na versão ' + r.versao + '.' : 'Já está na versão mais nova (' + r.versao + ').');
  } catch (e) {
    Logger.log('Não consegui atualizar: ' + e.message);
  }
}

function baixarTexto_(url) {
  const r = UrlFetchApp.fetch(url + '?t=' + Date.now(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Não consegui baixar o código novo do GitHub (' + r.getResponseCode() + '). Nada foi mudado.');
  return r.getContentText();
}

function atualizarScript_(implantacao) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(20000)) throw new Error('Já tem uma atualização em andamento. Tente de novo em 1 minuto.');
  try {
    const codigo = baixarTexto_(ENDERECO_CODIGO + 'planilha-google.gs');
    const manifesto = baixarTexto_(ENDERECO_CODIGO + 'appsscript.json');
    const m = codigo.match(/^const VERSAO = (\d+);/m);
    if (!m || codigo.indexOf('function doPost(') < 0 || codigo.indexOf('function atualizarScript_(') < 0) {
      throw new Error('O código do GitHub não parece o script da CNC. Nada foi mudado.');
    }
    const nova = Number(m[1]);
    if (nova <= VERSAO) return { ok: true, versao: VERSAO, atualizado: false };
    try { new Function(codigo); JSON.parse(manifesto); }
    catch (e) { throw new Error('O código novo tem um erro (' + e.message + '). Nada foi mudado.'); }

    const id = ScriptApp.getScriptId();
    const base = 'https://script.googleapis.com/v1/projects/' + id;
    // qual implantação o site usa (o código do endereço /exec)
    const lista = (api_('get', base + '/deployments').deployments || [])
      .filter(d => d.deploymentConfig && d.deploymentConfig.versionNumber);
    const alvo = lista.find(d => d.deploymentId === (implantacao || IMPLANTACAO_SITE)) || (lista.length === 1 ? lista[0] : null);
    if (!alvo) throw new Error('Não achei a implantação do site. Nada foi mudado.');

    const atual = api_('get', base + '/content').files || [];
    const nomeCodigo = (atual.find(f => f.type === 'SERVER_JS') || {}).name || 'Código';
    const outros = atual.filter(f => f.type === 'HTML'); // páginas HTML (se houver) continuam
    api_('put', base + '/content', { files: [
      { name: 'appsscript', type: 'JSON', source: manifesto },
      { name: nomeCodigo, type: 'SERVER_JS', source: codigo }
    ].concat(outros) });
    const v = api_('post', base + '/versions', { description: 'Versão ' + nova + ' (atualizada pelo site)' });
    api_('put', base + '/deployments/' + alvo.deploymentId, { deploymentConfig: {
      scriptId: id, versionNumber: v.versionNumber, manifestFileName: 'appsscript',
      description: 'Versão ' + nova + ' (atualizada pelo site)'
    } });
    return { ok: true, versao: nova, atualizado: true };
  } finally {
    trava.releaseLock();
  }
}
