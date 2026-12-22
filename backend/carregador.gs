/**
 * CNC Church | Carregador do script da planilha
 *
 * Cole ESTE arquivo no Apps Script da planilha (uma vez só). Ele busca o código de verdade
 * (backend/planilha-google.gs) no GitHub da CNC e roda. Assim, toda melhoria publicada no GitHub
 * chega sozinha, em até 10 minutos, sem precisar colar nada de novo nem publicar nova versão.
 *
 * Segurança: só aceita código deste endereço fixo, confere se ele está inteiro e sem erro antes de usar,
 * e guarda a última versão boa. Se o GitHub sair do ar ou vier código com erro, continua com a última boa.
 */
const CNC_CODIGO_URL = 'https://raw.githubusercontent.com/gilbertjroliveira-blip/cnc-cadastro/main/backend/planilha-google.gs';
const CNC_MINUTOS = 10; // de quanto em quanto tempo procura código novo

function doPost(e) { return cnc_().doPost(e); }

// Rode no editor (escolha "autorizarDrive" e clique em Executar) para dar as permissões e criar as pastas das mídias.
function autorizarDrive() { cnc_().autorizarDrive(); }

// Rode no editor se quiser puxar o código novo do GitHub na hora (normalmente não precisa).
function atualizarAgora() { Logger.log('Pronto! Código na versão ' + recarregarCnc_() + '.'); }

let CNC_ = null;
function cnc_() {
  if (!CNC_) CNC_ = montarCnc_(codigoCnc_(false));
  return CNC_;
}

function montarCnc_(codigo) {
  const carregador = { recarregar: recarregarCnc_ };
  return new Function('CNC_CARREGADOR', codigo + '\nreturn { doPost: doPost, autorizarDrive: autorizarDrive, VERSAO: VERSAO };')(carregador);
}

function recarregarCnc_() {
  const codigo = codigoCnc_(true);
  return Number((codigo.match(/^const VERSAO = (\d+);/m) || [])[1]) || 0;
}

// Devolve o código: da memória (10 min), ou baixa do GitHub; se falhar, usa a última versão boa guardada.
function codigoCnc_(forcar) {
  const cache = CacheService.getScriptCache();
  if (!forcar) {
    const c = cache.get('cnc_codigo');
    if (c) return c;
  }
  let codigo = null, problema = '';
  try {
    const r = UrlFetchApp.fetch(CNC_CODIGO_URL + '?t=' + Date.now(), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('GitHub respondeu ' + r.getResponseCode());
    const novo = r.getContentText();
    if (!/^const VERSAO = \d+;/m.test(novo) || novo.indexOf('function doPost(') < 0) throw new Error('o código baixado não parece o da CNC');
    montarCnc_(novo); // confere se roda (erro de digitação etc.) antes de aceitar
    codigo = novo;
    guardarBom_(codigo);
  } catch (err) {
    problema = String(err && err.message || err);
    codigo = lerBom_();
    if (!codigo) throw new Error('Não consegui buscar o código no GitHub: ' + problema);
  }
  try { cache.put('cnc_codigo', codigo, CNC_MINUTOS * 60); } catch (e) {}
  if (forcar && problema) throw new Error('Não consegui buscar o código novo (' + problema + '). Continuo com a última versão boa.');
  return codigo;
}

// A última versão boa fica nas propriedades do script, em pedaços (limite de 9 KB por pedaço).
function guardarBom_(codigo) {
  const props = PropertiesService.getScriptProperties();
  const antigo = Number(props.getProperty('cnc_pedacos') || 0);
  const tam = 8000, n = Math.ceil(codigo.length / tam), dados = { cnc_pedacos: String(n) };
  for (let i = 0; i < n; i++) dados['cnc_p' + i] = codigo.slice(i * tam, (i + 1) * tam);
  props.setProperties(dados);
  for (let i = n; i < antigo; i++) props.deleteProperty('cnc_p' + i);
}
function lerBom_() {
  const props = PropertiesService.getScriptProperties();
  const n = Number(props.getProperty('cnc_pedacos') || 0);
  if (!n) return null;
  let s = '';
  for (let i = 0; i < n; i++) s += props.getProperty('cnc_p' + i) || '';
  return s;
}
