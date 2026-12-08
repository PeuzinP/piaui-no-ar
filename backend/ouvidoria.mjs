import { execFile } from 'node:child_process'
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { jornadas, pastaDados } from './jornadas.mjs'

const oge = 'atendimento@ouvidoriageral.pi.gov.br'
const detran = 'ouvidoria@detran.pi.gov.br'
const dataHora = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Fortaleza',
})

export function gerarRascunho(incidente) {
  if (!incidente.confirmadoEm) return null
  const jornada = incidente.canal === 'jornada' ? jornadas[incidente.id] : null
  const url = jornada?.url ?? incidente.url
  const passos = jornada?.passos ?? ['Abrir o endereço público em um navegador e observar a resposta da página.']
  const falha = incidente.execucao?.evidencia ?? {
    nome: 'Abrir a página pública', ...incidente.evidenciaConfirmada,
  }
  const evidencia = [falha.http != null ? `HTTP ${falha.http}` : 'Sem resposta HTTP',
    falha.codigoErro, falha.url, falha.detalhe].filter(Boolean).join(' · ')
  const assunto = `Falha no acesso público — ${incidente.nome}`
  const texto = [
    ...(incidente.simulado ? ['SIMULAÇÃO LOCAL — exemplo para demonstração.', ''] : []),
    `Assunto: ${assunto}`, '',
    'O Piauí no Ar, observatório independente de serviços digitais, registrou a ocorrência a seguir.', '',
    `Serviço: ${incidente.nome}`,
    `URL pública: ${url}`,
    `Primeira observação: ${dataHora.format(Date.parse(incidente.detectadoEm))} (horário do Piauí)`,
    `Confirmação: ${dataHora.format(Date.parse(incidente.confirmadoEm))} (horário do Piauí)`,
    `Última etapa bem-sucedida: ${incidente.execucao?.ultimaEtapaBemSucedida ?? 'nenhuma na execução'}`,
    `Etapa afetada: ${falha.nome}`,
    `Impacto observado: o monitor não conseguiu avançar na etapa pública «${falha.nome}».`,
    `Evidência técnica: ${evidencia}`, '',
    'Passos para reproduzir:', ...passos.map((passo, indice) => `${indice + 1}. ${passo}`), '',
    'Solicitamos a verificação da ocorrência e, se possível, informação sobre a regularização.',
  ].join('\n')
  return {
    id: incidente.chave, assunto, texto,
    destinatario: incidente.id === 'detran-cnh' ? detran : oge,
  }
}

function arquivoEnvio(id) {
  return new URL(`ouvidoria-${id.replaceAll(':', '-')}.json`, pastaDados)
}

export async function estadoRascunho(rascunho) {
  try {
    const registro = await readFile(arquivoEnvio(rascunho.id), 'utf8')
    return registro ? JSON.parse(registro) : { estado: 'processando_envio' }
  } catch (erro) {
    if (erro.code !== 'ENOENT') throw erro
    return { estado: 'rascunho_disponivel' }
  }
}

export function criarTransporteLocal(executavel) {
  if (!executavel || !isAbsolute(executavel)) {
    throw new Error('Configure OUVIDORIA_SENDMAIL com o caminho absoluto do transporte local.')
  }
  return ({ destinatario, assunto, texto }) => new Promise((resolve, reject) => {
    const mensagem = [
      `To: ${destinatario}`, `Subject: =?UTF-8?B?${Buffer.from(assunto).toString('base64')}?=`,
      'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64', '', ...Buffer.from(texto).toString('base64').match(/.{1,76}/g), '',
    ].join('\r\n')
    const processo = execFile(executavel, ['-oi', destinatario], { timeout: 30_000 },
      erro => erro ? reject(erro) : resolve())
    processo.stdin.on('error', reject)
    processo.stdin.end(mensagem)
  })
}

export async function encaminharRascunho(rascunho, { aprovado, habilitado, transporte }) {
  if (!habilitado) throw new Error('Envio desativado.')
  if (aprovado !== rascunho.id) throw new Error('A aprovação deve informar a chave exata do incidente.')
  if (rascunho.id === 'demo-renovacao-cnh') throw new Error('Use o transporte simulado para a demonstração.')
  if (!/^(pagina|jornada)-[a-z-]+-\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(rascunho.id) ||
      ![oge, detran].includes(rascunho.destinatario)) {
    throw new Error('Rascunho ou destinatário inválido.')
  }

  await mkdir(pastaDados, { recursive: true })
  const arquivo = arquivoEnvio(rascunho.id)
  const reserva = await open(arquivo, 'wx')
  try {
    await reserva.writeFile(JSON.stringify({ estado: 'processando_envio' }))
  } finally {
    await reserva.close()
  }
  let estado = 'entregue_ao_transporte'
  let falha
  try {
    await transporte(rascunho)
  } catch (erro) {
    estado = 'envio_incerto'
    falha = erro
  }
  const resultado = { estado, registradoEm: new Date().toISOString() }
  const temporario = new URL(arquivo.href + '.tmp')
  await writeFile(temporario, JSON.stringify(resultado), 'utf8')
  await rename(temporario, arquivo)
  if (falha) throw new Error('O transporte falhou. Confira o registro local antes de qualquer nova tentativa.')
  return resultado
}
