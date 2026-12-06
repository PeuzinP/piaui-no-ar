import { useEffect, useState } from 'react'

export default function JornadaPublica({ servicoId }) {
  const [relatorio, setRelatorio] = useState(null)
  const [mensagem, setMensagem] = useState('Consultando última execução…')

  useEffect(() => {
    const controller = new AbortController()
    const origem = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')

    async function carregar() {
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
        setRelatorio(await resposta.json())
      } catch {
        if (!controller.signal.aborted) setMensagem('Não foi possível carregar o relatório')
      }
    }

    carregar()
    return () => controller.abort()
  }, [servicoId])

  if (!relatorio) {
    return <p className="service-description"><strong>Jornada pública:</strong> {mensagem}</p>
  }

  return (
    <div className="service-description">
      <p>
        <strong>Jornada pública:</strong>{' '}
        {relatorio.concluida ? (servicoId === 'diario-oficial' ? 'Entrega do PDF verificada' : 'Verificada até a entrada') : 'Não concluída'}
      </p>
      <details>
        <summary>Ver etapas da jornada pública</summary>
        <p>
          Última execução:{' '}
          <time dateTime={relatorio.executadoEm}>
            {new Date(relatorio.executadoEm).toLocaleString('pt-BR', {
              timeZone: 'America/Fortaleza',
            })}
          </time>
        </p>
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