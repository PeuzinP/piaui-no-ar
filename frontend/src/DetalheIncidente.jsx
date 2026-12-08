import { useState } from 'react'

export function Horario({ valor }) {
  return valor ? (
    <time dateTime={valor}>{new Date(valor).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}</time>
  ) : 'Sem registro'
}

const estadosOuvidoria = {
  rascunho_disponivel: 'Rascunho disponível',
  processando_envio: 'Envio iniciado pelo operador',
  entregue_ao_transporte: 'Entregue ao transporte de e-mail',
  envio_incerto: 'Envio a verificar',
}

export default function DetalheIncidente({ incidente, id }) {
  const [copia, setCopia] = useState('')
  const execucao = incidente.execucao
  const anteriores = execucao?.etapas.filter(etapa => etapa.passou) ?? []
  const evidencia = execucao?.evidencia
  const http = evidencia?.http ?? incidente.ultimoHttp
  const codigo = evidencia?.codigoErro ?? incidente.ultimoErro
  const rascunho = incidente.ouvidoria

  async function copiar() {
    try {
      await navigator.clipboard.writeText(rascunho.texto)
      setCopia('Texto copiado.')
    } catch {
      const campo = document.getElementById(`${id}-rascunho`)
      campo.focus()
      campo.select()
      setCopia('Texto selecionado para cópia pelo teclado.')
    }
  }

  return (
    <div id={id} className="incident-detail">
      <ol className="incident-timeline">
        <li data-state="success">
          <h3>O que funcionou</h3>
          {anteriores.length > 0 ? (
            <ul>{anteriores.map(etapa => <li key={etapa.nome}>
              {etapa.nome}{etapa.http != null && ` · HTTP ${etapa.http}`}
            </li>)}</ul>
          ) : (
            <p>{incidente.ultimoSucessoEm
              ? <>A página respondeu em <Horario valor={incidente.ultimoSucessoEm} />.</>
              : 'Nenhuma etapa bem-sucedida registrada nesta execução.'}</p>
          )}
        </li>
        <li data-state="failure">
          <h3>Onde falhou</h3>
          <p><strong>{execucao?.primeiraEtapaComFalha ?? 'Abrir a página pública'}</strong></p>
          <p>{http != null ? `HTTP ${http}` : 'Sem resposta HTTP'}{codigo && <> · <code>{codigo}</code></>}</p>
          {evidencia?.detalhe && <p>{evidencia.detalhe}</p>}
          {evidencia?.url && <p>{evidencia.url}</p>}
        </li>
        <li>
          <h3>Quando aconteceu</h3>
          <dl>
            <div><dt>Primeira observação</dt><dd><Horario valor={incidente.detectadoEm} /></dd></div>
            <div><dt>Última falha</dt><dd><Horario valor={incidente.ultimaFalhaEm} /></dd></div>
            {incidente.confirmadoEm && (
              <div><dt>Confirmação</dt><dd><Horario valor={incidente.confirmadoEm} /></dd></div>
            )}
            {execucao?.duracaoMs != null && (
              <div><dt>Duração da última execução</dt><dd>{execucao.duracaoMs} ms</dd></div>
            )}
          </dl>
        </li>
        <li>
          <h3>Ouvidoria</h3>
          {rascunho ? (
            <div className="incident-draft">
              <p><strong>{estadosOuvidoria[rascunho.estado] ?? 'Situação desconhecida'}</strong></p>
              <p>Destinatário oficial · {rascunho.destinatario}</p>
              {!incidente.simulado && <p>Identificador · <code>{rascunho.id}</code></p>}
              <label htmlFor={`${id}-rascunho`}>Texto para e-mail ou Fala.BR</label>
              <textarea id={`${id}-rascunho`} readOnly rows={6} value={rascunho.texto} />
              <button className="operational-toggle" type="button" onClick={copiar}>Copiar rascunho</button>
              <p role="status">{copia}</p>
            </div>
          ) : (
            <p>Aguardando confirmação da mesma falha em duas observações.</p>
          )}
        </li>
      </ol>
    </div>
  )
}
