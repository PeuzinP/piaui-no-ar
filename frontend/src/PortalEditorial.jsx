import { useState } from 'react'
import './PortalEditorial.css'

const noticias = [
  {
    tema: 'Saúde digital',
    titulo: 'Telemedicina nas escolas estaduais',
    resumo: 'O Piauí Saúde Digital superou 18 mil atendimentos em escolas da rede estadual.',
    data: '2026-12-06T08:24:00-03:00',
    foto: 'https://www.pi.gov.br/wp-content/uploads/2026/03/WhatsApp-Image-2025-05-21-at-09.17.14-scaled.jpeg',
    credito: 'Letícia Santos',
    url: 'https://www.pi.gov.br/piaui-saude-digital-ja-realizou-mais-de-18-mil-atendimentos-em-escolas-da-rede-estadual/',
  },
  {
    tema: 'Governo digital',
    titulo: 'Etipi reforça a proteção dos serviços digitais',
    resumo: 'A Etipi detalhou medidas para proteger dados e manter a continuidade dos serviços públicos.',
    data: '2026-12-06T07:32:00-03:00',
    foto: 'https://www.pi.gov.br/wp-content/uploads/2026/12/WhatsApp-Image-2026-12-03-at-10.20.26.jpeg',
    credito: 'Ascom Etipi',
    url: 'https://www.pi.gov.br/etipi-fortalece-seguranca-dos-dados-e-aprimora-protecao-dos-servicos-digitais-do-piaui-com-padroes-internacionais/',
  },
]

export const acessos = [
  ['Trânsito', 'Serviços de CNH', 'Renovação, segunda via e processos.', 'https://portal.pi.gov.br/detran/servicos-de-cnh/'],
  ['Trânsito', 'Licenciamento e CRLV', 'Consulte os serviços de veículo do Detran.', 'https://portal.pi.gov.br/detran/'],
  ['Tributos', 'Consulta de IPVA', 'Consulte notificações e emissão de guias.', 'https://www.piauidigital.pi.gov.br/portal/servico/sefaz-ipva'],
  ['Servidor', 'Portal do Servidor', 'Contracheques e informações funcionais.', 'https://pidigital.pi.gov.br/app/app-perfil-servidor'],
  ['Empresas', 'Gov.pi Empresas', 'Serviços estaduais para empresas.', 'https://www.piauidigital.pi.gov.br/'],
  ['Transparência', 'Portal da Transparência', 'Receitas, despesas e dados públicos.', 'https://transparencia.pi.gov.br/'],
  ['Transparência', 'Diário Oficial', 'Edições e atos oficiais do Piauí.', 'https://www.diario.pi.gov.br/'],
  ['Transparência', 'Acesso à informação', 'Busca pública de acesso à informação no Informa.BR.', 'https://falabr.cgu.gov.br/'],
]

const formatarData = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Fortaleza',
})

export function DestaquesDoPortal() {
  const [indice, setIndice] = useState(0)
  const noticia = noticias[indice]

  function navegar(delta) {
    setIndice(atual => (atual + delta + noticias.length) % noticias.length)
  }

  return (
    <section className="portal-editorial" aria-labelledby="portal-destaques">
      <div className="portal-titulo">
        <h2 id="portal-destaques">Notícias dos serviços digitais</h2>
        <a href="https://www.pi.gov.br/category/governo-digital/">Ver publicações oficiais ↗</a>
      </div>

      <div className="portal-slide" aria-live="polite">
        <div className="portal-slide-texto">
          <p className="portal-meta">
            {noticia.tema} · <time dateTime={noticia.data}>{formatarData.format(new Date(noticia.data))}</time>
          </p>
          <h3>{noticia.titulo}</h3>
          <p>{noticia.resumo}</p>
          <a className="portal-cta" href={noticia.url}>Ler na fonte oficial ↗</a>
          <small>Fonte: Secom Piauí · Foto: {noticia.credito}</small>
        </div>
        <img src={noticia.foto} alt="" width="720" height="480" referrerPolicy="no-referrer" />
      </div>

      <div className="portal-controles">
        <button type="button" aria-label="Notícia anterior" onClick={() => navegar(-1)}>←</button>
        <span>{indice + 1} de {noticias.length}</span>
        <button type="button" aria-label="Próxima notícia" onClick={() => navegar(1)}>→</button>
      </div>
    </section>
  )
}

export function AcessosRapidos() {
  return (
    <section className="portal-editorial" aria-labelledby="portal-acessos">
      <div className="portal-titulo">
        <h2 id="portal-acessos">Acessos rápidos</h2>
        <a href="https://pidigital.pi.gov.br/">Ver mais serviços no Gov.pi ↗</a>
      </div>
      <ul className="portal-acessos">
        {acessos.map(([categoria, titulo, resumo, url]) => (
          <li key={titulo}>
            <a href={url}>
              <span className="portal-meta">{categoria}</span>
              <strong>{titulo} <span aria-hidden="true">↗</span></strong>
              <span>{resumo}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
