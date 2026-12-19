import { createHash } from 'node:crypto'
import { semRespostaHttp } from '../incidentes.mjs'

const resultadosJornada = ['sucesso', 'falha_servico', 'bloqueio_monitor', 'mudanca_interface', 'inconclusiva']
const estadosHttp = ['online', 'offline', 'available', 'unavailable', 'slow', 'not_checked']
const categoriasErro = ['dns', 'tls', 'timeout', 'transport', 'unknown']
const servidorLegado = 'https://portaldoservidor.pi.gov.br/'

export function erroPersistencia(code, mensagem) {
  return Object.assign(new Error(mensagem), { code })
}

function invalido(mensagem) {
  throw erroPersistencia('REGISTRO_INVALIDO', mensagem)
}

export function texto(valor, campo) {
  if (typeof valor !== 'string' || !valor.trim()) invalido(`Campo obrigatório: ${campo}.`)
  return valor
}

function objeto(valor, campo) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(valor))) invalido(`Objeto esperado: ${campo}.`)
  return valor
}

function dominio(valor, campo, valores) {
  if (valor != null && !valores.includes(valor)) invalido(`Valor inválido: ${campo}.`)
}

function opcional(valor, campo, validar) {
  if (valor != null && !validar(valor)) invalido(`Valor inválido: ${campo}.`)
}

function instante(valor, campo) {
  if (valor == null) return null
  const partes = typeof valor === 'string' &&
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.exec(valor)
  if (!partes || !Number.isFinite(Date.parse(valor))) invalido(`Data ISO inválida ou sem fuso explícito: ${campo}.`)
  const [ano, mes, dia, hora, minuto] = partes.slice(1, 6).map(Number)
  const segundo = Number(partes[6] ?? 0)
  const bissexto = ano % 4 === 0 && (ano % 100 !== 0 || ano % 400 === 0)
  const dias = [31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (mes < 1 || mes > 12 || dia < 1 || dia > dias[mes - 1] ||
    hora > 23 || minuto > 59 || segundo > 59) invalido(`Data inválida: ${campo}.`)
  return Date.parse(valor)
}

function statusHttp(valor, campo) {
  opcional(valor, campo, item => Number.isInteger(item) && item >= 100 && item <= 599)
}

function duracao(valor, campo) {
  opcional(valor, campo, item => Number.isFinite(item) && item >= 0)
}

const string = valor => typeof valor === 'string'
const booleano = valor => typeof valor === 'boolean'

// Canonicaliza valores JSON sem perder dados por coerção silenciosa.
export function canonico(valor) {
  const ancestrais = new Set()
  function ordenar(item) {
    if (item === null || ['string', 'boolean', 'undefined'].includes(typeof item)) return item
    if (Number.isFinite(item)) return item
    if (typeof item !== 'object' || ancestrais.has(item)) invalido('Conteúdo incompatível com JSON.')
    ancestrais.add(item)
    let ordenado
    if (Array.isArray(item)) {
      ordenado = item.map(ordenar)
    } else {
      objeto(item, 'conteúdo JSON')
      ordenado = Object.fromEntries(Object.keys(item).sort().map(chave => [chave, ordenar(item[chave])]))
    }
    ancestrais.delete(item)
    return ordenado
  }
  try {
    return JSON.stringify(ordenar(valor))
  } catch (erro) {
    if (erro instanceof RangeError || erro instanceof TypeError) invalido('Conteúdo incompatível com JSON.')
    throw erro
  }
}

function hash(valor) {
  return createHash('sha256').update(canonico(valor)).digest('hex')
}

function validarHttp(registro, idOriginal, data) {
  dominio(registro.status, 'status', estadosHttp)
  dominio(registro.outcome, 'outcome', ['no_response', 'http_response'])
  dominio(registro.errorCategory, 'errorCategory', categoriasErro)
  statusHttp(registro.httpStatus, 'httpStatus')
  duracao(registro.responseTimeMs, 'responseTimeMs')
  opcional(registro.urlChecada, 'urlChecada', string)
  opcional(registro.erroChecagem, 'erroChecagem', string)
  const attemptId = registro.attemptId == null ? null : texto(registro.attemptId, 'attemptId')
  const roundId = registro.roundId == null ? null : texto(registro.roundId, 'roundId')
  if (registro.schemaVersion != null) {
    if (registro.schemaVersion !== 2) invalido('Versão HTTP desconhecida.')
    const semResposta = registro.httpStatus == null
    const alias = registro.id === 'portal-servidor-legado' && registro.urlChecada === servidorLegado &&
      attemptId === `${roundId}:portal-servidor`
    if (!roundId || !attemptId || (attemptId !== `${roundId}:${idOriginal}` && !alias) || data === null ||
      registro.outcome !== (semResposta ? 'no_response' : 'http_response') ||
      registro.status !== (!semResposta && registro.httpStatus >= 200 && registro.httpStatus < 300 ? 'online' : 'offline') ||
      (!semResposta && (registro.errorCategory != null || registro.erroChecagem != null))) {
      invalido('Tentativa HTTP V2 inconsistente.')
    }
  }
  return { attemptId, roundId }
}

function validarEtapa(etapa, campo, resumo = false) {
  objeto(etapa, campo)
  texto(etapa.nome, `${campo}.nome`)
  if (resumo) opcional(etapa.passou, `${campo}.passou`, booleano)
  else if (typeof etapa.passou !== 'boolean') invalido(`Valor inválido: ${campo}.passou.`)
  statusHttp(etapa.http, `${campo}.http`)
  duracao(etapa.duracaoMs, `${campo}.duracaoMs`)
  dominio(etapa.resultado, `${campo}.resultado`, resultadosJornada)
  opcional(etapa.interfaceEsperada, `${campo}.interfaceEsperada`, booleano)
  for (const chave of ['codigoErro', 'detalhe', 'url', 'urlDestino', 'urlEvidencia']) {
    opcional(etapa[chave], `${campo}.${chave}`, string)
  }
}

function validarJornada(registro, data) {
  if (!Array.isArray(registro.etapas) || data === null) invalido('Relatório de jornada sem etapas ou horário.')
  if (typeof registro.concluida !== 'boolean') invalido('Valor inválido: concluida.')
  dominio(registro.resultado, 'resultado', resultadosJornada)
  duracao(registro.duracaoMs, 'duracaoMs')
  opcional(registro.origem, 'origem', string)
  for (const [i, etapa] of registro.etapas.entries()) validarEtapa(etapa, `etapas[${i}]`)
  if (registro.evidencia != null) validarEtapa(registro.evidencia, 'evidencia', true)
}

export function normalizarObservacao(entrada) {
  const { canal, registro: bruto, identidade, origens = [] } = objeto(entrada, 'observação')
  const registro = objeto(JSON.parse(canonico(objeto(bruto, 'registro'))), 'registro')
  const idOriginal = texto(registro.id, 'registro.id')
  if (!['pagina', 'jornada'].includes(canal)) invalido('Canal inválido.')
  if (!Array.isArray(origens)) invalido('Origens inválidas.')
  const pagina = canal === 'pagina'
  const data = instante(pagina ? registro.checkedAt : registro.executadoEm, pagina ? 'checkedAt' : 'executadoEm')
  if (pagina && registro.id === 'portal-servidor' && !registro.urlChecada) {
    opcional(registro.urlChecada, 'urlChecada', string)
    registro.id = 'portal-servidor-legado'
    registro.urlChecada = servidorLegado
  }
  const servicoId = registro.id
  const { attemptId, roundId } = pagina ? validarHttp(registro, idOriginal, data) : { attemptId: null, roundId: null }
  if (!pagina) validarJornada(registro, data)
  // Sem attemptId, o legado HTTP não fornece uma chave natural confiável.
  // A jornada tem a mesma chave natural usada pelo agrupador V2.1: serviço e executadoEm literal.
  const chave = pagina
    ? attemptId === null ? `http-legado:v1:${hash(registro)}` : `http:${attemptId}`
    : `jornada:v1:${hash([servicoId, registro.executadoEm])}`
  if (identidade != null && identidade !== chave) invalido('Identidade incompatível com o registro.')
  const http = pagina ? registro.httpStatus ?? null : null
  return {
    identidade: chave, canal, servicoId, data, attemptId, roundId, http,
    legada: Number(pagina && registro.schemaVersion == null && !semRespostaHttp(registro)),
    resultado: pagina ? null : registro.resultado ?? null,
    registro: canonico(registro),
    origens: origens.map(item => {
      const origem = objeto(item, 'origem')
      const sha256 = texto(origem.sha256, 'sha256')
      if (!/^[0-9a-f]{64}$/.test(sha256)) invalido('SHA-256 inválido.')
      return { fonte: texto(origem.fonte, 'fonte'), sha256, posicao: texto(origem.posicao, 'posicao') }
    }),
  }
}

export function normalizarTransicao(entrada) {
  const { identidade, observacaoId, tipo, ocorridoEm, incidente: bruto } = objeto(entrada, 'transição')
  const incidente = objeto(bruto, 'incidente')
  const { chave, canal, id, estado } = incidente
  if (!['pagina', 'jornada'].includes(canal) ||
    !['aberto', 'confirmado', 'atualizado', 'recuperado', 'substituido'].includes(tipo) ||
    (tipo === 'recuperado' || tipo === 'substituido' ? estado !== tipo : estado !== 'aberto') ||
    (canal === 'pagina' && estado === 'substituido')) invalido('Transição incompatível com canal ou estado.')
  for (const campo of ['detectadoEm', 'confirmadoEm', 'recuperadoEm', 'ultimaFalhaEm', 'ultimoSucessoEm', 'ultimaObservacaoEm']) {
    instante(incidente[campo], campo)
  }
  opcional(incidente.inicioIncerto, 'inicioIncerto', booleano)
  opcional(incidente.falhasConsecutivas, 'falhasConsecutivas', item => Number.isInteger(item) && item >= 0)
  statusHttp(incidente.ultimoHttp, 'ultimoHttp')
  opcional(incidente.ultimoErro, 'ultimoErro', string)
  return {
    identidade: texto(identidade, 'identidade'), observacaoId: texto(observacaoId, 'observacaoId'),
    chave: texto(chave, 'incidente.chave'), canal, servicoId: texto(id, 'incidente.id'),
    tipo, estado, data: instante(ocorridoEm, 'ocorridoEm'), registro: canonico(incidente),
  }
}
