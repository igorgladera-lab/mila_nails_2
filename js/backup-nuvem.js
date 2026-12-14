/**
 * backup-nuvem.js — v1.16.2
 * Device ID, backup manual/automático na nuvem, indicador, lista e restauração.
 * Depende de: constants, helpers, storage, state.
 */

import {
  LS_DEVICE_ID,
  LS_BACKUP_AUTO,
  LS_BACKUP_PENDENTE,
  CONFIG_DOM_PADRAO
} from "./constants.js";
import { uid, formatDateTimeBR, formatBytes } from "./helpers.js";
import {
  saveTipos, saveAgenda, saveFerias, saveFolgas,
  saveFeriadosCustom, saveConfigDomicilio, saveClientes, saveWhatsapp
} from "./storage.js";
import { state } from "./state.js";

const LS_LAST_CLOUD_BACKUP = "mila_nails_last_cloud_backup";
const LS_ULTIMA_MUDANCA = "mila_nails_backup_ultima_mudanca";

/* =========================================================
   v1.13: DEVICE ID ÚNICO POR APARELHO
   ========================================================= */
export function obterDeviceId(){
  try{
    let id = localStorage.getItem(LS_DEVICE_ID);
    if(id && typeof id === "string" && id.trim().length > 0) return id.trim();
    const novo = "dev_" + uid();
    localStorage.setItem(LS_DEVICE_ID, novo);
    return novo;
  }catch(e){
    return "dev_local";
  }
}

export function descreverDevice(deviceId){
  if(!deviceId || typeof deviceId !== "string") return "Aparelho desconhecido";
  if(deviceId === obterDeviceId()) return "Este aparelho";
  const curto = deviceId.length > 10 ? deviceId.slice(0, 8) + "…" : deviceId;
  return "Outro aparelho (" + curto + ")";
}

/* =========================================================
   v1.12: BACKUP EM NUVEM — UI, ENVIO E RESTAURAÇÃO
   ========================================================= */
export function lerUltimoBackupNuvem(){
  try{
    const raw = localStorage.getItem(LS_LAST_CLOUD_BACKUP);
    if(!raw) return null;
    const obj = JSON.parse(raw);
    if(!obj || typeof obj !== "object" || !obj.timestamp) return null;
    return obj;
  }catch(e){ return null; }
}

export function salvarUltimoBackupNuvem(timestamp, sizeBytes){
  try{
    localStorage.setItem(LS_LAST_CLOUD_BACKUP, JSON.stringify({
      timestamp: timestamp || new Date().toISOString(),
      sizeBytes: typeof sizeBytes === "number" ? sizeBytes : 0
    }));
  }catch(e){}
}

export function atualizarUIBackupNuvem(){
  const infoEl      = document.getElementById("cloudInfo");
  const avisoBackEl = document.getElementById("cloudAvisoBackend");
  const avisoVelhoEl= document.getElementById("cloudAvisoVelho");
  const btnEnviar   = document.getElementById("cloudBtnEnviar");
  const btnVerTodos = document.getElementById("cloudBtnVerTodos");
  if(!infoEl || !btnEnviar || !btnVerTodos) return;

  const cfg = state.whatsapp || {};
  const temConfig = !!(cfg.backendUrl && cfg.apiKey);

  avisoBackEl.style.display = temConfig ? "none" : "flex";
  btnEnviar.disabled    = !temConfig;
  btnVerTodos.disabled  = !temConfig;

  const ultimo = lerUltimoBackupNuvem();
  if(!ultimo){
    infoEl.innerHTML = '<span class="cloud-vazio">Nenhum backup enviado ainda</span>';
    avisoVelhoEl.style.display = "none";
    return;
  }

  const ts = new Date(ultimo.timestamp).getTime();
  const seteDiasMs = 7 * 24 * 60 * 60 * 1000;
  const maisDe7Dias = isFinite(ts) && (Date.now() - ts > seteDiasMs);

  infoEl.innerHTML =
    '<div>Último backup: <span class="cloud-data">' + formatDateTimeBR(ultimo.timestamp) + '</span></div>' +
    (ultimo.sizeBytes > 0 ? '<div class="cloud-size">Tamanho: ' + formatBytes(ultimo.sizeBytes) + '</div>' : '');

  avisoVelhoEl.style.display = maisDe7Dias ? "flex" : "none";
}

export function mostrarStatusNuvem(tipo, texto){
  const el = document.getElementById("cloudStatus");
  if(!el) return;
  el.className = "cloud-status show " + tipo;
  el.textContent = texto;
}

export function esconderStatusNuvem(){
  const el = document.getElementById("cloudStatus");
  if(!el) return;
  el.className = "cloud-status";
  el.textContent = "";
}

export function montarBackupObj(){
  return {
    app: "Mila Nails", version: 10,
    exportedAt: new Date().toISOString(),
    deviceId: obterDeviceId(),
    tipos: state.tipos, agenda: state.agenda,
    ferias: state.ferias, folgas: state.folgas,
    feriados_custom: state.feriadosCustom,
    clientes: state.clientes,
    config_domicilio: state.configDomicilio,
    lembretes_config: {
      modo: state.whatsapp.modo || "manual",
      maxReenvios: typeof state.whatsapp.maxReenvios === "number" ? state.whatsapp.maxReenvios : 2,
      intervaloReenvio: typeof state.whatsapp.intervaloReenvio === "number" ? state.whatsapp.intervaloReenvio : 2
    }
  };
}

export async function enviarBackupParaNuvem(){
  const cfg = state.whatsapp || {};
  const url = (cfg.backendUrl || "").trim().replace(/\/+$/, "");
  const key = (cfg.apiKey || "").trim();
  if(!url || !key){
    mostrarStatusNuvem("erro", "Configure a URL do backend e a API Key em WhatsApp primeiro.");
    return;
  }

  const btnEnviar   = document.getElementById("cloudBtnEnviar");
  const btnVerTodos = document.getElementById("cloudBtnVerTodos");
  btnEnviar.disabled = true; btnVerTodos.disabled = true;
  const textoOriginal = btnEnviar.innerHTML;
  btnEnviar.innerHTML = "⏳ Enviando...";
  mostrarStatusNuvem("info", "Enviando backup para a nuvem...");

  try{
    const dados = montarBackupObj();
    const jsonStr = JSON.stringify(dados);
    const sizeBytes = new Blob([jsonStr]).size;

    const resp = await fetch(url + "/api/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": key },
      body: jsonStr
    });
    const data = await resp.json().catch(() => ({}));
    if(!resp.ok || !data.ok){
      throw new Error(data.error || ("HTTP " + resp.status));
    }

    const ts = data.timestamp || dados.exportedAt || new Date().toISOString();
    salvarUltimoBackupNuvem(ts, sizeBytes);
    limparPendente();
    atualizarUIBackupNuvem();
    mostrarStatusNuvem("ok", "✅ Backup enviado com sucesso!");
  }catch(err){
    mostrarStatusNuvem("erro", "❌ Falha ao enviar backup: " + err.message);
    atualizarIndicadorAuto();
  }finally{
    btnEnviar.innerHTML = textoOriginal;
    atualizarUIBackupNuvem();
  }
}

/* =========================================================
   v1.14: BACKUP AUTOMÁTICO INTELIGENTE
   ========================================================= */
let timerBackupAuto = null;
const DELAY_BACKUP_AUTO_MS = 60 * 1000;

export function autoEstaOn(){
  try{
    const v = localStorage.getItem(LS_BACKUP_AUTO);
    if(v === null) return true;
    return v === "true";
  }catch(e){ return true; }
}

export function setAutoOn(ligado){
  try{ localStorage.setItem(LS_BACKUP_AUTO, ligado ? "true" : "false"); }catch(e){}
}

function temPendente(){
  try{ return localStorage.getItem(LS_BACKUP_PENDENTE) === "true"; }catch(e){ return false; }
}

function setPendente(val){
  try{
    if(val) localStorage.setItem(LS_BACKUP_PENDENTE, "true");
    else localStorage.removeItem(LS_BACKUP_PENDENTE);
  }catch(e){}
}

function getUltimaMudancaTs(){
  try{
    const v = localStorage.getItem(LS_ULTIMA_MUDANCA);
    const n = v ? Number(v) : 0;
    return isFinite(n) ? n : 0;
  }catch(e){ return 0; }
}

function setUltimaMudancaTs(ts){
  try{
    if(ts) localStorage.setItem(LS_ULTIMA_MUDANCA, String(ts));
    else localStorage.removeItem(LS_ULTIMA_MUDANCA);
  }catch(e){}
}

function limparPendente(){
  setPendente(false);
  setUltimaMudancaTs(0);
  if(timerBackupAuto){ clearTimeout(timerBackupAuto); timerBackupAuto = null; }
}

export function marcarMudanca(){
  if(!autoEstaOn()) return;
  const cfg = state.whatsapp || {};
  if(!cfg.backendUrl || !cfg.apiKey) return;

  setPendente(true);
  setUltimaMudancaTs(Date.now());
  atualizarIndicadorAuto();

  if(timerBackupAuto) clearTimeout(timerBackupAuto);
  timerBackupAuto = setTimeout(() => { enviarBackupAuto(); }, DELAY_BACKUP_AUTO_MS);
}

export async function enviarBackupAuto(){
  if(timerBackupAuto){ clearTimeout(timerBackupAuto); timerBackupAuto = null; }
  if(!autoEstaOn()) return;

  const cfg = state.whatsapp || {};
  const url = (cfg.backendUrl || "").trim().replace(/\/+$/, "");
  const key = (cfg.apiKey || "").trim();
  if(!url || !key) return;
  if(!temPendente()) return;

  atualizarIndicadorAuto("enviando");

  try{
    const dados = montarBackupObj();
    const jsonStr = JSON.stringify(dados);
    const sizeBytes = new Blob([jsonStr]).size;

    const resp = await fetch(url + "/api/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": key },
      body: jsonStr
    });
    const data = await resp.json().catch(() => ({}));
    if(!resp.ok || !data.ok) throw new Error(data.error || ("HTTP " + resp.status));

    const ts = data.timestamp || dados.exportedAt || new Date().toISOString();
    salvarUltimoBackupNuvem(ts, sizeBytes);
    limparPendente();
    atualizarUIBackupNuvem();
    atualizarIndicadorAuto("ok");
  }catch(err){
    console.warn("[BackupAuto] Falhou:", err.message);
    atualizarIndicadorAuto("erro");
  }
}

export function atualizarIndicadorAuto(estadoOverride){
  const el = document.getElementById("cloudIndicador");
  if(!el) return;

  const cfg = state.whatsapp || {};
  const temConfig = !!(cfg.backendUrl && cfg.apiKey);
  const autoLigado = autoEstaOn();
  const pendente = temPendente();
  const ultimo = lerUltimoBackupNuvem();

  let classe = "cinza", texto = "", mostrarBotaoForcar = false;

  if(!temConfig){
    classe = "cinza";
    texto = autoLigado ? "⚡ Auto ligado · Configure WhatsApp" : "⏸️ Auto desligado · Configure WhatsApp";
  } else if(estadoOverride === "enviando"){
    classe = "azul";
    texto = "⏳ Enviando backup automático...";
  } else if(pendente){
    const mudancaTs = getUltimaMudancaTs();
    const segRestantes = mudancaTs > 0
      ? Math.max(0, Math.ceil((DELAY_BACKUP_AUTO_MS - (Date.now() - mudancaTs)) / 1000))
      : 60;
    if(estadoOverride === "erro"){
      classe = "laranja";
      texto = "⚠️ Falha ao enviar · Alterações pendentes";
      mostrarBotaoForcar = true;
    } else if(segRestantes > 0){
      classe = "azul";
      texto = "⏳ Alterações pendentes · Envia em ~" + segRestantes + "s";
      mostrarBotaoForcar = true;
    } else {
      classe = "azul";
      texto = "⏳ Alterações pendentes · Pronto para enviar";
      mostrarBotaoForcar = true;
    }
  } else if(ultimo && ultimo.timestamp){
    const ts = new Date(ultimo.timestamp).getTime();
    const diffMin = isFinite(ts) ? Math.floor((Date.now() - ts) / 60000) : 0;
    let tempoRelativo = "agora mesmo";
    if(diffMin >= 1 && diffMin < 60) tempoRelativo = "há " + diffMin + (diffMin === 1 ? " min" : " mins");
    else if(diffMin >= 60 && diffMin < 1440){
      const h = Math.floor(diffMin / 60);
      tempoRelativo = "há " + h + (h === 1 ? " hora" : " horas");
    } else if(diffMin >= 1440){
      const d = Math.floor(diffMin / 1440);
      tempoRelativo = "há " + d + (d === 1 ? " dia" : " dias");
    }
    classe = "verde";
    texto = (autoLigado ? "✅ Sincronizado " : "✅ Último backup ") + tempoRelativo;
  } else {
    classe = "cinza";
    texto = autoLigado ? "⚡ Auto ligado · Nenhum backup ainda" : "⏸️ Auto desligado · Nenhum backup ainda";
  }

  el.className = "cloud-indicador " + classe;
  el.innerHTML = '<span class="cloud-ind-txt">' + texto + '</span>' +
    (mostrarBotaoForcar ? '<button type="button" class="cloud-btn-forcar" id="cloudBtnForcar">Enviar agora</button>' : "");

  const btnForcar = document.getElementById("cloudBtnForcar");
  if(btnForcar) btnForcar.addEventListener("click", () => enviarBackupAuto());
}

export function atualizarToggleAuto(){
  const sw = document.getElementById("cloudSwitchAuto");
  if(!sw) return;
  const on = autoEstaOn();
  sw.classList.toggle("on", on);
  sw.setAttribute("aria-checked", on ? "true" : "false");
}

export function alternarAuto(){
  const novoEstado = !autoEstaOn();
  setAutoOn(novoEstado);
  atualizarToggleAuto();
  if(!novoEstado){
    if(timerBackupAuto){ clearTimeout(timerBackupAuto); timerBackupAuto = null; }
  } else if(temPendente()){
    const mudancaTs = getUltimaMudancaTs();
    const elapsed = mudancaTs > 0 ? (Date.now() - mudancaTs) : DELAY_BACKUP_AUTO_MS;
    const restante = Math.max(1000, DELAY_BACKUP_AUTO_MS - elapsed);
    if(timerBackupAuto) clearTimeout(timerBackupAuto);
    timerBackupAuto = setTimeout(() => enviarBackupAuto(), restante);
  }
  atualizarIndicadorAuto();
}

/* =========================================================
   v1.13: LISTA DE TODOS OS BACKUPS + RESTAURAR + EXCLUIR
   ========================================================= */
export async function abrirListaBackups(openOverlay, closeOverlay, renderGrid){
  const cfg = state.whatsapp || {};
  const url = (cfg.backendUrl || "").trim().replace(/\/+$/, "");
  const key = (cfg.apiKey || "").trim();
  if(!url || !key){
    mostrarStatusNuvem("erro", "Configure a URL do backend e a API Key em WhatsApp primeiro.");
    return;
  }

  const bodyEl = document.getElementById("backupListBody");
  bodyEl.innerHTML = '<div class="backup-list-carregando">⏳ Carregando backups...</div>';
  openOverlay("overlayBackupList");

  try{
    const resp = await fetch(url + "/api/backups", {
      method: "GET", headers: { "X-API-Key": key }
    });
    const data = await resp.json().catch(() => ({}));
    if(!resp.ok || !data.ok) throw new Error(data.error || ("HTTP " + resp.status));

    const lista = Array.isArray(data.backups) ? data.backups : [];
    if(lista.length === 0){
      bodyEl.innerHTML = '<div class="backup-list-empty">☁️ Nenhum backup encontrado na nuvem.<br><br>Toque em <b>"Enviar agora"</b> para criar o primeiro.</div>';
      return;
    }

    bodyEl.innerHTML = "";
    lista.forEach(item => {
      const card = document.createElement("div");
      card.className = "backup-list-item";
      const dataFormatada = formatDateTimeBR(item.timestamp || item.uploadedAt);
      const deviceLabel   = descreverDevice(item.deviceId);
      const tamanhoLabel  = item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : "";

      card.