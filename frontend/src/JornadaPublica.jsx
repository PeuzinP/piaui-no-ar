import { useEffect, useState } from 'react'
import { Horario } from './DetalheIncidente.jsx'
import ModalServico from './ModalServico.jsx'

const rotulos = {
  falha_servico: 'Falha do serviço',
  bloqueio_monitor: 'Bloqueio ao monitor',
  mudanca_interface: 'Mudança na interface',
  inconclusiva: 'Execução inconclusiva',
}

function EtapaJornada({ etapa, impediuConclusao }) {
  const codigoErro = etapa.codigoErro ?? etapa.detalhe?.match(/\bERR_[A-Z0-9_]+\b/)?.[0]
  const explicacao = codigoErro ? etapa.detalhe?.replace(`: ${codigoErro}.`, '.') : etapa.detalhe
  return (
    <li data-impediu={impediuConclusao || undefined}>
      <div className="modal-etapa-cabecalho">
        <h3>{etapa.nome}</h3>
        <strong>{etapa.passou ? 'Passou' : impediuConclusao ? 'Impediu a conclusão' : 'Falhou'}</strong>
      </div>
      <p className="modal-etapa-medidas">
        {etapa.http != null ? `HTTP ${etapa.http}` : 'Sem código HTTP'}
        {etapa.duracaoMs != null && ` · ${etapa.duracaoMs} ms`}
      </p>
      {explicacao && <p>{explicacao}</p>}
      {(etapa.url || etapa.urlDestino || etapa.urlEvidencia || codigoErro) && (
        <details className="modal-etapa-evidencias">
          <summary>Ver evidências</summary>
          <dl className="modal-etapa-urls">
            {etapa.url && <div><dt>URL da etapa</dt><dd>{etapa.url}</dd></div>}
            {etapa.urlDestino && <div><dt>Destino</dt><dd>{etapa.urlDestino}</dd></div>}
            {etapa.urlEvidencia && etapa.urlEvidencia !== etapa.url && (
              <div><dt>URL da evidência</dt><dd>{etapa.urlEvidencia}</dd></div>
            )}
            {codigoErro && <div><dt>Código do erro</dt><dd><code>{codigoErro}</code></dd></div>}
          </dl>
        </details>
      )}
    </li>
  )
}

export default function JornadaPublica({ servicoId, nome, agoraMonitor, rotuloSucesso }) {
  const [relatorio, setRelatorio] = useState(null)
  const [mensagem, setMensagem] = useState('Consultando última execução…')
  const [gatilho, setGatilho] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const origem = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')

    let consultando = false

    async function carregar() {
      if (consultando) return
      consultando = true
      try {
        const resposta = await fetch(`${origem}/api/jornadas-publicas/${encodeURIComponent(servicoId)}`, {
          signal: controller.signal,
          cache: 'no-store',
        })

        if (resposta.status === 404) {
          setMensagem('Ainda não executada')
          return
        }

        if (!resposta.ok) throw new Error()
        const dados = await resposta.json()
        if (!controller.signal.aborted) {
          setRelatorio(dados)
          setMensagem('')
        }
      } catch {
        if (!controller.signal.aborted) setMensagem('Não foi possível carregar o relatório')
      } finally {
        consultando = false
      }
    }

    carregar()
    const intervalo = setInterval(carregar, 60_000)

    return () => {
      clearInterval(intervalo)
      controller.abort()
    }
  }, [servicoId])

  const horarioExecucao = Date.parse(relatorio?.executadoEm)
  const dataValida = Number.isFinite(horarioExecucao)
  const desatualizada = dataValida && agoraMonitor - horarioExecucao >= 90 * 60_000
  const falha = relatorio?.etapas.find(etapa => etapa.passou === false)
  const resultado = relatorio?.concluida ? rotuloSucesso : rotulos[relatorio?.resultado] ?? 'Não concluída'
  const resultadoEstado = relatorio?.resultado ?? (relatorio?.concluida ? 'sucesso' : 'falha_servico')
  const carregando = mensagem === 'Consultando última execução…'
  const ausente = mensagem === 'Ainda não executada'
  const estado = relatorio
    ? (desatualizada || mensagem || !dataValida ? 'anterior' : resultadoEstado)
    : (carregando ? 'carregando' : ausente ? 'ausente' : 'falha')

  return (
    <div className="service-reading">
      <div className="jornada" data-estado={estado}>
        <p><strong>Jornada pública:</strong> {relatorio ? resultado : mensagem}</p>
        {relatorio && (
          <>
            <p>
              {desatualizada && <strong>Jornada desatualizada · </strong>}
              Última execução: <Horario valor={dataValida ? relatorio.executadoEm : null} />
            </p>
            {mensagem && <p role="status">{mensagem} · Exibindo a última leitura disponível.</p>}
            {falha && <p className="etapa-falha">Etapa com falha: {falha.nome}</p>}
          </>
        )}
      </div>
      <button type="button" className="operational-toggle" aria-haspopup="dialog"
        onClick={evento => setGatilho(evento.currentTarget)}>Jornada pública</button>
      {gatilho && (
        <ModalServico titulo="Jornada pública" servico={nome} gatilho={gatilho} aoFechar={() => setGatilho(null)}>
          {relatorio ? (
            <>
              <div className="jornada modal-jornada-resumo" data-estado={estado}>
                <dl className="modal-jornada-dados">
                  <div><dt>Resultado</dt><dd><strong>{resultado}</strong></dd></div>
                  <div><dt>Última execução</dt><dd><Horario valor={dataValida ? relatorio.executadoEm : null} /></dd></div>
                  <div><dt>Duração total</dt><dd>{relatorio.duracaoMs != null ? `${relatorio.duracaoMs} ms` : 'Sem registro'}</dd></div>
                  <div><dt>Última etapa bem-sucedida</dt><dd>{relatorio.ultimaEtapaBemSucedida ?? relatorio.etapas.findLast(etapa => etapa.passou)?.nome ?? 'Nenhuma'}</dd></div>
                </dl>
                {desatualizada && <p>Jornada desatualizada.</p>}
                {mensagem && <p role="status">{mensagem} · Exibindo a última leitura disponível.</p>}
              </div>
              <ol className="modal-jornada-etapas" role="list">
                {relatorio.etapas.map(etapa => (
                  <EtapaJornada key={etapa.nome} etapa={etapa} impediuConclusao={etapa === falha} />
                ))}
              </ol>
              {servicoId === 'detran-cnh' ? (
                <p className="service-description">Login, preenchimento e envio da solicitação: não verificados.</p>
              ) : servicoId === 'diario-oficial' && (
                <p className="service-description">Verificação limitada ao início da entrega do PDF. Conteúdo não analisado.</p>
              )}
            </>
          ) : <p className={`message ${estado}`} role="status">{mensagem}</p>}
        </ModalServico>
      )}
    </div>
  )
}
