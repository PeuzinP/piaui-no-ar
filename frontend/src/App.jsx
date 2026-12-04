import { useEffect, useState } from 'react'
import './App.css'

const statusInfo = {
  available: { label: 'Disponível', className: 'available' },
  slow: { label: 'Resposta lenta', className: 'slow' },
  unavailable: { label: 'Indisponível', className: 'unavailable' },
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
        setServices(data)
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

  const servicosFiltrados = services.filter((service) =>
    (!categoria || service.category === categoria) &&
    service.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .includes(
        busca
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim(),
      ),
  )

  const checkedCount = services.filter(
    (service) => service.status !== 'not_checked',
  ).length

  return (
    <main className="page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Piauí no Ar, início">
          <span className="brand-mark">PI</span>
          <span>Piauí <strong>no Ar</strong></span>
        </a>
        <span className="topbar-label">OBSERVATÓRIO INDEPENDENTE</span>
      </header>

      <section className="hero">
        <p className="eyebrow"><span /> SERVIÇOS DIGITAIS DO PIAUÍ</p>
        <h1>Os serviços públicos<br />mais perto de você.</h1>
        <p className="hero-copy">
          Acompanhe informações sobre o acesso a serviços digitais do Piauí
          em um só lugar.
        </p>
        <p className="notice">
          Projeto independente e educacional. Sem vínculo oficial com o Governo do Piauí.
        </p>
      </section>

      <section className="summary" aria-label="Resumo do catálogo">
        <article className="summary-card">
          <span>Serviços listados</span>
          <strong>{loading ? '—' : services.length}</strong>
        </article>
        <article className="summary-card">
          <span>Com checagem registrada</span>
          <strong>{loading ? '—' : checkedCount}</strong>
        </article>
        <article className="summary-card">
          <span>Estado do monitor</span>
          <strong className="summary-text">Em preparação</strong>
        </article>
      </section>

      <section className="services">
        <div className="section-heading">
          <div>
            <p className="eyebrow">CATÁLOGO PILOTO</p>
            <h2>Serviços digitais</h2>
          </div>
          <span className="service-count">
            {loading ? 'Carregando…' : `${services.length} serviços`}
          </span>
        </div>

        {loading && <p className="message">Carregando os serviços…</p>}
        {error && <p className="message error">{error}</p>}

        {!loading && !error && (
          <>
            <label htmlFor="busca-servicos">Buscar serviço</label>
            <input
              id="busca-servicos"
              type="search"
              placeholder="Digite o nome de um serviço"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />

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

            {servicosFiltrados.length === 0 && (
              <p className="message">Nenhum serviço encontrado para essa busca.</p>
            )}
          </>
        )}

        {!loading && !error && (
          <div className="service-list">
            {servicosFiltrados.map((service) => {
              const status = statusInfo[service.status] ?? {
                label: 'Ainda sem checagem',
                className: 'pending',
              }

              return (
                <article className="service-card" key={service.id}>
                  <div className="service-card-top">
                    <span className="service-category">Serviço público digital</span>
                    <span className={`status ${status.className}`}>
                      <span className="status-dot" />
                      {status.label}
                    </span>
                  </div>

                  <h3>{service.name}</h3>
                  <p className="service-description">
                    A disponibilidade deste serviço ainda não foi monitorada.
                  </p>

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

      <section className="services" aria-labelledby="titulo-diagnostico">
        <h2 id="titulo-diagnostico">Diagnóstico da aplicação</h2>
        <h3>Execução no GitHub Actions</h3>

        {erroGithub && <p className="message error">{erroGithub}</p>}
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

      <footer className="footer">
        Os estados exibidos dependem de verificações técnicas e podem não refletir
        a experiência de todos os cidadãos.
      </footer>
    </main>
  )
}

export default App
