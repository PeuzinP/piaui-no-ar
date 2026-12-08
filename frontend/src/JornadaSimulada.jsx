import { useEffect, useState } from 'react'
import ModalServico from './ModalServico.jsx'

export default function JornadaSimulada({ servicoId, nome }) {
  const [relatorio, setRelatorio] = useState(null)
  const [erro, setErro] = useState('')
  const [gatilho, setGatilho] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const origem = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')

    async function carregar() {
      try {
        const resposta = await fetch(`${origem}/api/jornada-demo/${encodeURIComponent(servicoId)}`, {
          signal: controller.signal,
        })
        if (resposta.status === 404) {
          setErro('Execute a jornada local do Playwright para gerar o relatório.')
          return
        }
        if (!resposta.ok) throw new Error()
        setRelatorio(await resposta.json())
      } catch {
        if (!controller.signal.aborted) {
          setErro('Não foi possível carregar o relatório da jornada.')
        }
      }
    }

    carregar()
    return () => controller.abort()
  }, [servicoId])

  if (erro || !relatorio) {
    return <p className="service-description">{erro || 'Carregando relatório da jornada…'}</p>
  }

  const { etapas, executadoEm } = relatorio
  const falhas = etapas.flatMap(etapa => etapa.tentativas).filter(tentativa => !tentativa.passou)
  const concluida = etapas.every(etapa => etapa.tentativas.at(-1)?.passou)
  const resumo = !concluida
    ? 'Não concluída'
    : falhas.length
      ? `Concluída após ${falhas.length} ${falhas.length === 1 ? 'falha' : 'falhas'}`
      : 'Concluída na primeira tentativa'
  return (
    <div className="service-description">
      <p><strong>Jornada simulada:</strong> {resumo}</p>

      <button type="button" className="operational-toggle" aria-haspopup="dialog"
        onClick={evento => setGatilho(evento.currentTarget)}>Ver etapas da simulação</button>
      {gatilho && (
      <ModalServico titulo="Jornada simulada" servico={nome} gatilho={gatilho} aoFechar={() => setGatilho(null)}>
        <p>Playwright executado em aplicação local às {new Date(executadoEm).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}. Nenhum login ou pedido foi enviado ao Gov.pi.</p>

        <ol>
          {etapas.map(etapa => {
            const ultima = etapa.tentativas.at(-1)

            return (
              <li key={etapa.nome}>
                <strong>{etapa.nome}</strong>
                {' · '}
                {ultima.passou
                  ? `Passou na ${etapa.tentativas.length}ª tentativa`
                  : 'Não concluída'}
                <ul>
                  {etapa.tentativas.map((tentativa, indice) => (
                    <li key={indice}>
                      Tentativa {indice + 1}: {tentativa.passou ? 'Passou' : 'Falhou'}
                      {' · '}HTTP {tentativa.http} · {tentativa.duracaoMs} ms
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ol>


      </ModalServico>
      )}
    </div>
  )
}
