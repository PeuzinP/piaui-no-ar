import JornadaPublica from './JornadaPublica.jsx'
import JornadaSimulada from './JornadaSimulada.jsx'
import { acessos } from './PortalEditorial.jsx'
import { useEffect, useState } from 'react'
import './App.css'

const plataformasSemMonitoramento = acessos.map(([category, name, description, url]) => ({
  id: `catalogo-${new URL(url).hostname}-${new URL(url).pathname}`,
  category,
  name,
  description,
  url,
  status: 'not_checked',
  somenteCatalogo: true,
}))

function montarCatalogo(servicos) {
  const urlsMonitoradas = new Set(servicos.map(servico => servico.url))
  return [
    ...servicos,
    ...plataformasSemMonitoramento.filter(servico => !urlsMonitoradas.has(servico.url)),
  ]
}

const mensagensChecagem = {
  CERT_HAS_EXPIRED: 'Certificado TLS expirado',
  ENOTFOUND: 'Falha de DNS',
  EAI_AGAIN: 'Falha temporária de DNS',
  ECONNREFUSED: 'Conexão recusada',
  ECONNRESET: 'Conexão interrompida',
  TimeoutError: 'Tempo limite excedido',
  ETIMEDOUT: 'Tempo limite excedido',
  UND_ERR_CONNECT_TIMEOUT: 'Tempo limite de conexão excedido',
}

const statusInfo = {
  available: { label: 'Disponível', className: 'available' },
  online: { label: 'Disponível', className: 'available' },
  slow: { label: 'Resposta lenta', className: 'slow' },
  unavailable: { label: 'Indisponível', className: 'unavailable' },
  offline: { label: 'Indisponível', className: 'unavailable' },
}

function HistoricoServico({ id, abrirPorPadrao = false }) {
  const [checagens, setChecagens] = useState([])
  const [incidente, setIncidente] = useState(null)
  const [estado, setEstado] = useState('carregando')

  async function abrirHistorico(evento) {
    if (!evento.currentTarget.open) return
    setEstado('carregando')

    try {
      const apiOrigin = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')
      const resposta = await fetch(
        `${apiOrigin}/api/services/${encodeURIComponent(id)}/history`,
        { cache: 'no-store' },
      )
      if (!resposta.ok) throw new Error('Falha ao consultar histórico')

      const dados = await resposta.json()
      setChecagens(dados.checagens.slice(0, 5))
        setIncidente(dados.incidentes?.[0] ?? null)
      setEstado('pronto')
    } catch {
      setEstado('erro')
    }
  }

  return (
    <details open={abrirPorPadrao || undefined} onToggle={abrirHistorico}>
      <summary>Checagens recentes</summary>
      {estado === 'pronto' && incidente && (
        <div className="service-description">
          <p>
            <strong>
              {incidente.estado === 'aberto' ? 'Incidente aberto' : 'Incidente recuperado'}
            </strong>
            {' · '}{incidente.falhasConsecutivas}{' '}
            {incidente.falhasConsecutivas === 1 ? 'falha consecutiva' : 'falhas consecutivas'}
          </p>
          <p>
            Primeira falha no histórico:{' '}
            <time dateTime={incidente.detectadoEm}>
              {new Date(incidente.detectadoEm).toLocaleString('pt-BR', {
                timeZone: 'America/Fortaleza',
              })}
            </time>
            {incidente.inicioIncerto && ' · O início pode ser anterior ao histórico disponível.'}
          </p>
          <p>
            Última falha:{' '}
            {mensagensChecagem[incidente.ultimoErro] ??
              (incidente.ultimoHttp != null ? `HTTP ${incidente.ultimoHttp}` : 'Sem resposta HTTP')}
          </p>
          {incidente.recuperadoEm && (
            <p>
              Recuperação observada:{' '}
              <time dateTime={incidente.recuperadoEm}>
                {new Date(incidente.recuperadoEm).toLocaleString('pt-BR', {
                  timeZone: 'America/Fortaleza',
                })}
              </time>
            </p>
          )}
        </div>
      )}
      {estado === 'carregando' && <p>Carregando histórico…</p>}
      {estado === 'erro' && <p>Não foi possível carregar o histórico. Feche e abra para tentar novamente.</p>}
      {estado === 'pronto' && (
        checagens.length === 0 ? (
          <p>Nenhuma checagem nas últimas 24 horas.</p>
        ) : (
          <ul>
            {checagens.map((checagem) => (
              <li key={checagem.checkedAt}>
                <time dateTime={checagem.checkedAt}>
                  {new Date(checagem.checkedAt).toLocaleString('pt-BR', {
                    timeZone: 'America/Fortaleza',
                  })}
                </time>
                {checagem.status === 'online' ? ' · Disponível' : ' · Indisponível'}
                {checagem.httpStatus != null
                  ? ` · HTTP ${checagem.httpStatus}`
                  : ` · ${mensagensChecagem[checagem.erroChecagem] ?? 'Sem resposta HTTP'}`}
                {checagem.responseTimeMs != null && ` · ${checagem.responseTimeMs} ms`}
              </li>
            ))}
          </ul>
        )
      )}
    </details>
  )
}

function FilaDeIncidentes() {
  const [incidentes, setIncidentes] = useState(null)
  const [erro, setErro] = useState(false)
  const [selecionado, setSelecionado] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const origem = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')
    let consultando = false

    async function carregar() {
      if (consultando) return
      consultando = true

      try {
        const resposta = await fetch(`${origem}/api/incidentes/abertos`, {
          signal: controller.signal,
        })
        if (!resposta.ok) throw new Error()

        const { incidentes: atuais } = await resposta.json()
        if (controller.signal.aborted) return

        setIncidentes(atuais)
        setErro(false)
        setSelecionado(id => atuais.some(incidente => incidente.id === id) ? id : null)
      } catch {
        if (!controller.signal.aborted) setErro(true)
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
  }, [])

  return (
    <section className="incident-queue" aria-labelledby="titulo-incidentes">
      <h2 id="titulo-incidentes">Incidentes abertos</h2>

      {erro && (
        <p role="status">
          {incidentes
            ? 'Não foi possível atualizar a fila. Exibindo a última leitura.'
            : 'Não foi possível carregar a fila de incidentes.'}
        </p>
      )}
      {!erro && incidentes === null && <p>Carregando incidentes…</p>}
      {!erro && incidentes?.length === 0 && (
        <p>Nenhum incidente aberto no histórico recente.</p>
      )}

      {incidentes?.length > 0 && (
        <ul className="incident-queue-list">
          {incidentes.map(incidente => {
            const aberto = selecionado === incidente.id
            const evidencia = mensagensChecagem[incidente.ultimoErro] ??
              (incidente.ultimoHttp != null ? `HTTP ${incidente.ultimoHttp}` : 'Sem resposta HTTP')

            return (
              <li key={incidente.id}>
                <div className="incident-queue-row">
                  <div>
                    <strong>{incidente.nome}</strong>
                    <p>
                      {evidencia} · {incidente.falhasConsecutivas}{' '}
                      {incidente.falhasConsecutivas === 1 ? 'falha consecutiva' : 'falhas consecutivas'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="operational-toggle"
                    aria-expanded={aberto}
                    aria-label={aberto
                      ? `Fechar histórico de ${incidente.nome}`
                      : `Ver histórico de ${incidente.nome}`}
                    onClick={() => setSelecionado(aberto ? null : incidente.id)}
                  >
                    {aberto ? 'Fechar histórico' : 'Ver histórico'}
                  </button>
                </div>
                {aberto && <HistoricoServico id={incidente.id} abrirPorPadrao />}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function App() {
  const [services, setServices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('')
  const [diagnostico, setDiagnostico] = useState(null)
  const [erroDiagnostico, setErroDiagnostico] = useState('')
  const [githubActions, setGithubActions] = useState(null)
  const [erroGithub, setErroGithub] = useState('')

  useEffect(() => {
    async function loadServices() {
      try {
        const response = await fetch('/api/services')

        if (!response.ok) {
          throw new Error('A API respondeu com um erro.')
        }

        const data = await response.json()
        setServices(montarCatalogo(data))
      } catch {
        setError('Não foi possível carregar os serviços. Confira se o back-end está ativo.')
      } finally {
        setLoading(false)
      }
    }

    loadServices()
  }, [])

  useEffect(() => {
    async function carregarDiagnostico() {
      try {
        const resposta = await fetch('/api/diagnostics')
        if (!resposta.ok) throw new Error('Falha ao consultar diagnóstico')
        setDiagnostico(await resposta.json())
      } catch {
        setErroDiagnostico('Não foi possível carregar o diagnóstico.')
      }
    }

    carregarDiagnostico()
  }, [])

  useEffect(() => {
    async function carregarGithubActions() {
      try {
        const resposta = await fetch('/api/github-actions')
        if (!resposta.ok) throw new Error('Falha ao consultar GitHub Actions')
        setGithubActions(await resposta.json())
      } catch {
        setErroGithub('Não foi possível consultar o GitHub Actions agora.')
      }
    }

    carregarGithubActions()
  }, [])

  const resultadoGithubAntigo = githubActions?.inicio
    ? Date.now() - new Date(githubActions.inicio).getTime() > 48 * 60 * 60 * 1000
    : false

  const categorias = [...new Set(services.map((service) => service.category).filter(Boolean))]

  const buscaNormalizada = busca
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

  const [agoraMonitor, setAgoraMonitor] = useState(Date.now)
  const [somenteProblemas, setSomenteProblemas] = useState(false)

  function classificarAtencao(service) {
    const horario = Date.parse(service.checkedAt)
    if (!Number.isFinite(horario)) return null
    if (agoraMonitor - horario > 30 * 60_000) return 'desatualizada'

    if (service.erroChecagem || service.httpStatus >= 400 ||
        ['offline', 'unavailable'].includes(service.status)) {
      return 'falha'
    }

    return null
  }

  const falhasDetectadas = services.filter(service => classificarAtencao(service) === 'falha').length
  const checagensDesatualizadas = services.filter(service => classificarAtencao(service) === 'desatualizada').length

  const servicosFiltrados = services.filter((service) =>
    (!somenteProblemas || classificarAtencao(service) !== null) &&
    (!categoria || service.category === categoria) &&
    [service.name, service.description || ''].some((texto) =>
      texto
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes(buscaNormalizada),
    ),
  )


  useEffect(() => {
    let ativo = true
    let consultando = false

    async function atualizarCatalogo() {
      if (consultando) return
      consultando = true
      setAgoraMonitor(Date.now())

      try {
        const apiOrigin = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')
        const resposta = await fetch(`${apiOrigin}/api/services`, { cache: 'no-store' })
        if (!resposta.ok) return

        const dados = await resposta.json()
        if (ativo) {
          setServices(montarCatalogo(dados))
          setError('')
        }
      } catch {
        // Mantém a última leitura do catálogo se a API falhar.
      } finally {
        consultando = false
      }
    }

    const intervalo = setInterval(atualizarCatalogo, 60_000)
    return () => {
      ativo = false
      clearInterval(intervalo)
    }
  }, [])

  const checkedCount = services.filter(
    (service) => service.status !== 'not_checked',
  ).length

  const ultimoHorario = services.reduce((ultimo, servico) => {
    const horario = Date.parse(servico.checkedAt)
    return Number.isFinite(horario) ? Math.max(ultimo, horario) : ultimo
  }, 0)

  return (
    <main className="page" id="inicio-painel">
      <a className="atalho" href="#catalogo">Pular para o catálogo</a>

      <header className="topbar">
        <a className="brand" href="#inicio-painel" aria-label="Piauí no Ar, início">
          <svg width="38" height="38" viewBox="0 0 44 44"
            aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
            <path fill="#eac18b" fillRule="evenodd"
              d="M3 35l4-14 5-10 9-4 10 2 6 9 4 17h-9l-2-10-4-7-6-1-5 5-3 13H3z" />
            <path d="M17 32h5v-6h5" fill="none" stroke="#d2f582"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="17" cy="32" r="2" fill="#d2f582" />
            <circle cx="27" cy="26" r="2.5" fill="#d2f582" />
          </svg>
          <span>Piau&iacute; no Ar</span>
        </a>
        <nav aria-label="Navegação do painel">
          <a href="#titulo-incidentes">Incidentes</a>
          <a href="#catalogo">Serviços</a>
          <a href="#monitor" onClick={() => { document.getElementById('monitor').open = true }}>
            Diagnóstico
          </a>
        </nav>
      </header>

      <div className="hero">
        <div>
          <h1>Painel de operações</h1>
          <p>Disponibilidade das páginas e resultados das jornadas públicas do Piauí.</p>
        </div>
        {ultimoHorario > 0 && (
          <div className="ultima-leitura">
            <span>Última checagem de página</span>
            <time dateTime={new Date(ultimoHorario).toISOString()}>
              {new Date(ultimoHorario).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}
            </time>
          </div>
        )}
      </div>

      <div className="visao-geral">
      <section className="operational-strip" aria-labelledby="titulo-atencao">
        <div>
          <h2 id="titulo-atencao">Atenção operacional</h2>
          <ul className="operational-metrics">
            <li><strong>{loading || error ? '—' : checkedCount}</strong> Serviços monitorados</li>
            <li><strong>{loading || error ? '—' : falhasDetectadas}</strong> Páginas com falha</li>
            <li><strong>{loading || error ? '—' : checagensDesatualizadas}</strong> Checagens antigas</li>
          </ul>
        </div>
        <button
          className="operational-toggle"
          type="button"
          disabled={loading || Boolean(error)}
          aria-controls="catalogo"
          aria-pressed={somenteProblemas}
          onClick={() => {
            setSomenteProblemas(ativo => !ativo)
            document.getElementById('titulo-catalogo').focus()
          }}
        >
          {somenteProblemas
            ? `Ver todos (${services.length})`
            : `Ver problemas (${falhasDetectadas + checagensDesatualizadas})`}
        </button>
      </section>

      <FilaDeIncidentes />
      </div>

      <section className="services" id="catalogo" aria-labelledby="titulo-catalogo">
        <div className="section-heading">
          <div>
            <h2 id="titulo-catalogo" tabIndex={-1}>Serviços digitais</h2>
          </div>
          <span className="service-count" role="status">
            {loading
              ? 'Carregando…'
              : `${servicosFiltrados.length} ${
                  servicosFiltrados.length === 1 ? 'serviço' : 'serviços'
                }`}
          </span>
        </div>

        {loading && <p className="message">Carregando os serviços…</p>}
        {error && <p className="message error">{error}</p>}

        {!loading && !error && (
          <>
            <div className="filtros"><div>
            <label htmlFor="busca-servicos">Buscar serviço</label>
            <input
              id="busca-servicos"
              type="search"
              placeholder="Busque por nome ou descrição"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />

            </div><div>
            <label htmlFor="categoria-servicos">Categoria</label>
            <select
              id="categoria-servicos"
              value={categoria}
              onChange={(event) => setCategoria(event.target.value)}
            >
              <option value="">Todas as categorias</option>
              {categorias.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            </div></div>

            {(busca || categoria || somenteProblemas) && (
              <div className="filtros-ativos">
                <span>{somenteProblemas ? 'Exibindo páginas com falha ou checagem antiga' : 'Catálogo filtrado'}</span>
                <button type="button" onClick={() => {
                  setBusca('')
                  setCategoria('')
                  setSomenteProblemas(false)
                  document.getElementById('busca-servicos').focus()
                }}>Limpar filtros</button>
              </div>
            )}

            {servicosFiltrados.length === 0 && (
              <p className="message">Nenhum serviço encontrado para essa busca.</p>
            )}
          </>
        )}

        {!loading && !error && (
          <div className="service-list">
            {servicosFiltrados.map((service) => {
              const desatualizada = classificarAtencao(service) === 'desatualizada'
              const status = desatualizada
                ? { label: 'Checagem desatualizada', className: 'pending' }
                : statusInfo[service.status] ?? {
                label: 'Ainda sem checagem',
                className: 'pending',
              }

              return (
                <article className="service-card" key={service.id}>
                  <div className="service-card-top">
                    <span className="service-category">{service.category || 'Serviço público digital'}</span>
                    <span className={`status ${status.className}`}>
                      <span className="status-dot" />
                      {'Página: '}
                      {service.somenteCatalogo
                        ? 'Sem monitoramento'
                        : !desatualizada && service.erroChecagem
                          ? mensagensChecagem[service.erroChecagem] ?? 'Sem resposta HTTP'
                          : status.label}
                    </span>
                  </div>

                  <h3>{service.name}</h3>
                  {service.description && <p>{service.description}</p>}
                  {['detran-cnh', 'diario-oficial'].includes(service.id) ? (
                    <JornadaPublica servicoId={service.id} agoraMonitor={agoraMonitor} />
                  ) : (
                    <p className="service-description">
                      <strong>Jornada pública:</strong> Ainda não verificada
                    </p>
                  )}
                  {new URLSearchParams(window.location.search).get('demo') === 'jornada' && (
                    <JornadaSimulada servicoId={service.id} />
                  )}
                  <p className="service-description">
                    {service.checkedAt ? (
                      <>
                        Última checagem:{' '}
                        <time dateTime={service.checkedAt}>
                          {new Date(service.checkedAt).toLocaleString('pt-BR', {
                            timeZone: 'America/Fortaleza',
                          })}
                        </time>
                        {service.httpStatus != null
                          ? ` · HTTP ${service.httpStatus}`
                          : ' · Sem resposta HTTP'}
                        {service.responseTimeMs != null && ` · ${service.responseTimeMs} ms`}
                      </>
                    ) : (
                      'A disponibilidade deste serviço ainda não foi monitorada.'
                    )}
                  </p>

                  {!service.somenteCatalogo && <HistoricoServico id={service.id} />}

                  <a
                    className="service-link"
                    href={service.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Acessar página oficial <span aria-hidden="true">↗</span>
                  </a>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <details className="services" id="monitor">
        <summary>Saúde do monitor</summary>
      <section className="services" aria-labelledby="titulo-diagnostico">
        <h2 id="titulo-diagnostico">Diagnóstico da aplicação</h2>
        <h3>Execução no GitHub Actions</h3>

        {erroGithub && <p className="message error">{erroGithub}</p>}
        {githubActions?.desatualizado && (
          <p className="message" role="status">
            {githubActions.avisoAtualizacao}
            {githubActions.consultadoEm && (
              <> Última consulta bem-sucedida: {new Date(githubActions.consultadoEm).toLocaleString('pt-BR', {
                timeZone: 'America/Fortaleza',
              })}.</>
            )}
          </p>
        )}
        {!erroGithub && !githubActions && <p>Consultando GitHub Actions…</p>}
        {githubActions && !githubActions.disponivel && <p>{githubActions.motivo}</p>}

        {githubActions?.disponivel && (
          <>
            <p>
              {githubActions.estado !== 'completed'
                ? 'Execução em andamento'
                : githubActions.resultado === 'success'
                  ? 'Execução concluída com sucesso'
                  : githubActions.resultado === 'failure'
                    ? 'Execução concluída com falha'
                    : `Execução concluída: ${githubActions.resultado || 'resultado desconhecido'}`}
            </p>
            <p>
              Iniciada em {new Date(githubActions.inicio).toLocaleString('pt-BR')}
              {' · '}Branch {githubActions.branch}
            </p>
            {resultadoGithubAntigo && (
              <p className="message">
                A última execução começou há mais de 48 horas. Confira o histórico no GitHub.
              </p>
            )}
            <a href={githubActions.link} target="_blank" rel="noreferrer">
              Ver execução no GitHub
            </a>
          </>
        )}

        <h3>Execução local</h3>
        <p>Resultado da última execução local dos testes do Piauí no Ar.</p>

        {erroDiagnostico && <p className="message error">{erroDiagnostico}</p>}
        {!erroDiagnostico && !diagnostico && <p>Carregando diagnóstico…</p>}
        {diagnostico && !diagnostico.disponivel && <p>{diagnostico.motivo}</p>}

        {diagnostico?.disponivel && (
          <>
            <p>
              Executado em {new Date(diagnostico.inicio).toLocaleString('pt-BR')}
              {' · '}{diagnostico.total} testes
            </p>
            <ul>
              {diagnostico.testes.map((teste, indice) => (
                <li key={`${teste.nome}-${indice}`}>
                  {teste.nome} — {
                    teste.status === 'passed'
                      ? 'Passou'
                      : teste.status === 'failed'
                        ? 'Falhou'
                        : teste.status
                  }
                  {teste.duracaoMs != null && ` (${teste.duracaoMs} ms)`}
                  {teste.etapa && <p>Etapa: {teste.etapa}</p>}
                  {teste.detalhe && <p>{teste.detalhe}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      </details>

      <footer className="footer">
        Piauí no Ar é um projeto independente, sem vínculo oficial com o Governo do Piauí.
        Os estados exibidos dependem de verificações técnicas e podem não refletir
        a experiência de todos os cidadãos.
      </footer>
    </main>
  )
}

export default App
