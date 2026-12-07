import { useEffect, useState } from 'react'

export default function JornadaPublica({ servicoId, agoraMonitor }) {
  const [relatorio, setRelatorio] = useState(null)
  const [mensagem, setMensagem] = useState('Consultando última execução…')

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

  if (!relatorio) {
    return <p className="service-description"><strong>Jornada pública:</strong> {mensagem}</p>
  }

  const horarioExecucao = Date.parse(relatorio.executadoEm)
  const dataValida = Number.isFinite(horarioExecucao)
  const desatualizada = dataValida && agoraMonitor - horarioExecucao >= 90 * 60_000

  const falha = relatorio.etapas.find(etapa => etapa.passou === false)
  return (
    <div className="jornada" data-estado={desatualizada || mensagem || !dataValida ? 'anterior' : relatorio.concluida ? 'ok' : 'falha'}>
      <p>
        <strong>Jornada pública:</strong>{' '}
        {relatorio.concluida ? (servicoId === 'diario-oficial' ? 'Entrega do PDF verificada' : 'Verificada até a entrada') : 'Não concluída'}
      </p>
      <p>
        {desatualizada && <strong>Jornada desatualizada · </strong>}
        Última execução:{' '}
        {dataValida ? (
          <time dateTime={relatorio.executadoEm}>
            {new Date(horarioExecucao).toLocaleString('pt-BR', {
              timeZone: 'America/Fortaleza',
            })}
          </time>
        ) : (
          'Horário não informado'
        )}
      </p>
      {!relatorio.concluida && falha && (
        <p className="etapa-falha">Etapa com falha: {falha.nome}</p>
      )}
      <details>
        <summary>Ver etapas da jornada pública</summary>
        {mensagem && <p role="status">{mensagem} · Exibindo a última leitura disponível.</p>}
        <ol>
          {relatorio.etapas.map(etapa => (
            <li key={etapa.nome}>
              <strong>{etapa.nome}</strong> · {etapa.passou ? 'Passou' : 'Falhou'}
              {' · '}{etapa.duracaoMs} ms
              {etapa.http != null && ` · HTTP ${etapa.http}`}
              {etapa.detalhe && ` · ${etapa.detalhe}`}
            </li>
          ))}
        </ol>
        {servicoId === 'detran-cnh' ? (
          <p>Login, preenchimento e envio da solicitação: não verificados.</p>
        ) : (
          <p>Verificação limitada ao início da entrega do PDF. Conteúdo não analisado.</p>
        )}
      </details>
    </div>
  )
}