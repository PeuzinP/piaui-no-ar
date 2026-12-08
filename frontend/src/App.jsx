import JornadaPublica from './JornadaPublica.jsx'
import JornadaSimulada from './JornadaSimulada.jsx'
import ModalServico from './ModalServico.jsx'
import DetalheIncidente, { Horario } from './DetalheIncidente.jsx'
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

function HistoricoServico({ id, nome }) {
  const [gatilho, setGatilho] = useState(null)
  return (
    <>
      <button type="button" className="operational-toggle" aria-haspopup="dialog"
        onClick={evento => setGatilho(evento.currentTarget)}>Checagens recentes</button>
      {gatilho && (
        <ModalServico titulo="Checagens recentes" servico={nome} gatilho={gatilho} aoFechar={() => setGatilho(null)}>
          <HistoricoChecagens id={id} />
        </ModalServico>
      )}
    </>
  )
}

function HistoricoChecagens({ id }) {
  const [checagens, setChecagens] = useState([])
  const [incidente, setIncidente] = useState(null)
  const [estado, setEstado] = useState('carregando')

  useEffect(() => {
    const controller = new AbortController()
    async function consultar() {
      const apiOrigin = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')
      try {
        const resposta = await fetch(`${apiOrigin}/api/services/${encodeURIComponent(id)}/history`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!resposta.ok) throw new Error('Falha ao consultar histórico')
        const dados = await resposta.json()
        if (controller.signal.aborted) return
        setChecagens(dados.checagens.slice(0, 5))
        setIncidente(dados.incidentes?.[0] ?? null)
        setEstado('pronto')
      } catch {
        if (!controller.signal.aborted) setEstado('erro')
      }
    }
    consultar()
    return () => controller.abort()
  }, [id])

  return (
    <>
      {estado === 'pronto' && incidente && (
        <div className="historico-incidente">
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
      {estado === 'carregando' && <p className="message loading" role="status">Carregando histórico…</p>}
      {estado === 'erro' && (
        <p className="message error" role="status">Não foi possível carregar o histórico. Feche e abra para tentar novamente.</p>
      )}
      {estado === 'pronto' && (
        checagens.length === 0 ? (
          <p className="message empty" role="status">Nenhuma checagem nas últimas 24 horas.</p>
        ) : (
          <table className="historico-tabela" role="table" aria-label="Últimas checagens de página">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Horário</th>
                <th scope="col" role="columnheader">Resultado</th>
                <th scope="col" role="columnheader">HTTP</th>
                <th scope="col" role="columnheader">Latência</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {checagens.map(checagem => (
                <tr key={checagem.checkedAt} role="row">
                  <td role="cell"><span aria-hidden="true">Horário</span><Horario valor={checagem.checkedAt} /></td>
                  <td role="cell">
                    <span aria-hidden="true">Resultado</span>
                    <div>
                      <strong>{statusInfo[checagem.status]?.label ?? 'Sem informação'}</strong>
                      {checagem.erroChecagem && <p>{mensagensChecagem[checagem.erroChecagem] ?? checagem.erroChecagem}</p>}
                    </div>
                  </td>
                  <td role="cell"><span aria-hidden="true">HTTP</span>
                    {checagem.httpStatus != null ? `HTTP ${checagem.httpStatus}` : 'Sem resposta'}
                  </td>
                  <td role="cell"><span aria-hidden="true">Latência</span>
                    {checagem.responseTimeMs != null ? `${checagem.responseTimeMs} ms` : 'Sem registro'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}
    </>
  )
}

function CartaoIncidente({ incidente, aberto, aoAlternar }) {
  const id = `detalhe-${incidente.chave ?? incidente.id}`
  const evidencia = mensagensChecagem[incidente.ultimoErro] ??
    (incidente.ultimoHttp != null ? `HTTP ${incidente.ultimoHttp}` : 'Sem resposta HTTP')
  const atual = incidente.atual !== false
  const estado = incidente.simulado ? 'Simulação local' : !atual ? 'Leitura anterior'
    : incidente.confirmadoEm ? 'Falha confirmada' : 'Em observação'
  const tipo = incidente.simulado ? 'simulacao' : !atual ? 'anterior'
    : incidente.confirmadoEm ? 'falha' : 'observacao'
  return (
    <li className="incident-card" data-tipo={tipo}>
      <div className="incident-queue-row">
        <div>
          <p className="incident-tags">
            <span className="incident-badge">{estado}</span>
            <span>{incidente.canal === 'jornada' ? 'Jornada pública' : 'Página'}</span>
          </p>
          <strong className="incident-name">{incidente.nome}</strong>
          <p>{incidente.execucao?.primeiraEtapaComFalha ?? evidencia}</p>
          <p className="incident-time">Última falha · <Horario valor={incidente.ultimaFalhaEm} /></p>
        </div>
        <button type="button" className="operational-toggle"
          aria-expanded={aberto} aria-controls={aberto ? id : undefined}
          aria-label={`${aberto ? 'Fechar detalhes de' : 'Ver detalhes de'} ${incidente.nome}`}
          onClick={aoAlternar}>
          {aberto ? 'Fechar detalhes' : 'Ver detalhes'}
        </button>
      </div>
      {aberto && <DetalheIncidente incidente={incidente} id={id} />}
    </li>
  )
}

function FilaDeIncidentes({ modoDemo }) {
  const [incidentes, setIncidentes] = useState(null)
  const [avisos, setAvisos] = useState([])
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
        const endpoint = modoDemo ? '/api/ouvidoria/demo' : '/api/incidentes/abertos'
        const resposta = await fetch(`${origem}${endpoint}`, {
          signal: controller.signal,
        })
        if (!resposta.ok) throw new Error()

        const dados = await resposta.json()
        const atuais = modoDemo ? [dados] : dados.incidentes
        if (controller.signal.aborted) return

        setIncidentes(atuais)
        setAvisos(dados.avisos ?? [])
        setErro(false)
        setSelecionado(chave => atuais.some(item => (item.chave ?? item.id) === chave) ? chave : null)
      } catch {
        if (!controller.signal.aborted) setErro(true)
      } finally {
        consultando = false
      }
    }

    carregar()
    const intervalo = modoDemo ? null : setInterval(carregar, 60_000)

    return () => {
      clearInterval(intervalo)
      controller.abort()
    }
  }, [modoDemo])

  return (
    <section className="incident-queue" aria-labelledby="titulo-incidentes">
      <div className="section-heading">
        <h2 id="titulo-incidentes" tabIndex={-1}>{modoDemo ? 'Demonstração de ouvidoria' : 'Incidentes abertos'}</h2>
        {incidentes && <span className="service-count">{incidentes.length} {incidentes.length === 1 ? 'ocorrência' : 'ocorrências'}</span>}
      </div>

      {erro && (
        <p className="message error" role="status">
          {incidentes
            ? 'Não foi possível atualizar a fila. Exibindo a última leitura.'
            : 'Não foi possível carregar a fila de incidentes.'}
        </p>
      )}
      {avisos.map(aviso => <p className="message error" role="status" key={aviso}>{aviso}</p>)}
      {!erro && incidentes === null && <p className="message loading" role="status">Carregando incidentes…</p>}
      {!erro && incidentes?.length === 0 && (
        <p className="message empty">Nenhum incidente aberto no histórico recente.</p>
      )}

      {incidentes?.length > 0 && (
        <ul className="incident-queue-list">
          {incidentes.map(incidente => {
            const chave = incidente.chave ?? incidente.id
            const aberto = selecionado === chave
            return (
              <CartaoIncidente key={chave} incidente={incidente} aberto={aberto}
                aoAlternar={() => setSelecionado(aberto ? null : chave)} />
            )
          })}
        </ul>
      )}
    </section>
  )
}

function App() {
  const modoDemo = new URLSearchParams(window.location.search).get('demo')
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

  const [agoraMonitor, setAgoraMonitor] = useState(Date.now)
  const [somenteProblemas, setSomenteProblemas] = useState(false)
  const [avisoCatalogo, setAvisoCatalogo] = useState(false)
  const resultadoGithubAntigo = githubActions?.inicio
    ? agoraMonitor - new Date(githubActions.inicio).getTime() > 48 * 60 * 60 * 1000
    : false

  const categorias = [...new Set(services.map((service) => service.category).filter(Boolean))]

  const buscaNormalizada = busca
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

  function classificarAtencao(service) {
    const horario = Date.parse(service.checkedAt)
    if (!Number.isFinite(horario)) return null
    if (agoraMonitor - horario >= 30 * 60_000) return 'desatualizada'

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
    const controller = new AbortController()
    let consultando = false
    let leuCatalogo = false

    async function atualizarCatalogo() {
      if (consultando) return
      consultando = true
      setAgoraMonitor(Date.now())

      try {
        const apiOrigin = (import.meta.env.VITE_API_ORIGIN || '').replace(/\/$/, '')
        const resposta = await fetch(`${apiOrigin}/api/services`, { cache: 'no-store', signal: controller.signal })
        if (!resposta.ok) throw new Error()

        const dados = await resposta.json()
        if (!controller.signal.aborted) {
          setServices(montarCatalogo(dados))
          setError('')
          setAvisoCatalogo(false)
          leuCatalogo = true
        }
      } catch {
        if (!controller.signal.aborted) {
          if (leuCatalogo) setAvisoCatalogo(true)
          else setError('Não foi possível carregar os serviços. Confira se o back-end está ativo.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
        consultando = false
      }
    }

    atualizarCatalogo()
    const intervalo = setInterval(atualizarCatalogo, 60_000)
    return () => {
      controller.abort()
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
      <a className="atalho" href="#titulo-incidentes">Pular para os incidentes</a>

      <header className="topbar">
        <a className="brand" href="#inicio-painel" aria-label="Piauí no Ar, início">
          <svg width="38" height="38" viewBox="0 0 44 44"
            aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
            <path fill="#d2f582" fillRule="evenodd"
              d="M3 35l4-14 5-10 9-4 10 2 6 9 4 17h-9l-2-10-4-7-6-1-5 5-3 13H3z" />
            <path d="M17 32h5v-6h5" fill="none" stroke="#f3f8f6"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="17" cy="32" r="2" fill="#f3f8f6" />
            <circle cx="27" cy="26" r="2.5" fill="#f3f8f6" />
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
        <p className="rail-caption">Observatório independente<br />Piauí, Brasil</p>
      </header>

      <div className="conteudo-painel">
      <div className="hero">
        <div>
          <p>Serviços públicos digitais do Piauí</p>
          <h1>O que precisa de atenção agora?</h1>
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
      <FilaDeIncidentes modoDemo={modoDemo === 'ouvidoria'} />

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

        {loading && <p className="message loading" role="status">Carregando os serviços…</p>}
        {error && <p className="message error">{error}</p>}
        {avisoCatalogo && <p className="message error" role="status">Catálogo sem atualização. Exibindo a última leitura.</p>}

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
              <p className="message empty">Nenhum serviço encontrado para essa busca.</p>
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
                    <a className="service-link" href={service.url} target="_blank" rel="noreferrer">
                      Acessar página oficial <span aria-hidden="true">↗</span>
                    </a>
                  </div>

                  <h3>{service.name}</h3>
                  {service.description && <p>{service.description}</p>}
                  <div className="service-states">
                    <div className="service-reading">
                      <div className={`page-reading ${status.className}`} data-antiga={desatualizada || undefined}>
                        <strong>
                          {'Página: '}
                          {service.somenteCatalogo
                            ? 'Sem monitoramento'
                            : !desatualizada && service.erroChecagem
                              ? mensagensChecagem[service.erroChecagem] ?? 'Sem resposta HTTP'
                              : status.label}
                        </strong>
                        {service.checkedAt ? (
                          <p>
                            Última checagem: <Horario valor={service.checkedAt} />
                            {service.httpStatus != null ? ` · HTTP ${service.httpStatus}` : ' · Sem resposta HTTP'}
                            {service.responseTimeMs != null && ` · ${service.responseTimeMs} ms`}
                          </p>
                        ) : <p>Sem leitura de disponibilidade.</p>}
                        {desatualizada && <p>Último resultado: {statusInfo[service.status]?.label ?? 'Sem informação'}.</p>}
                        {service.falhaAtualizacao && <p>Atualização falhou · {mensagensChecagem[service.falhaAtualizacao.codigo] ?? 'Sem resposta HTTP'}</p>}
                      </div>
                      {!service.somenteCatalogo && <HistoricoServico id={service.id} nome={service.name} />}
                    </div>
                    {service.jornadaPublica ? (
                      <JornadaPublica servicoId={service.id} nome={service.name} agoraMonitor={agoraMonitor}
                        rotuloSucesso={service.jornadaPublica} />
                    ) : (
                      <div className="jornada" data-estado="ausente">
                        <p><strong>Jornada pública:</strong> Ainda não verificada</p>
                      </div>
                    )}
                  </div>
                  {modoDemo === 'jornada' && (
                    <div className="simulacao"><JornadaSimulada servicoId={service.id} nome={service.name} /></div>
                  )}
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
      </div>
    </main>
  )
}

export default App
