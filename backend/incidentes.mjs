export function semRespostaHttp(checagem) {
  return checagem?.outcome === 'no_response' ||
    (checagem != null && checagem.httpStatus == null && Boolean(checagem.erroChecagem))
}

export function agruparIncidentes(checagens) {
  const ordenadas = [...checagens].sort(
    (a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt),
  )
  const incidentes = []
  let aberto = null
  let sucessoAnterior = null
  let assinaturaAnterior

  for (const checagem of ordenadas) {
    if (semRespostaHttp(checagem)) continue
    const falhou = ['offline', 'unavailable'].includes(checagem.status)
    const passou = ['online', 'available', 'slow'].includes(checagem.status)

    if (falhou) {
      if (!aberto) {
        aberto = {
          estado: 'aberto',
          detectadoEm: checagem.checkedAt,
          inicioIncerto: !sucessoAnterior,
          ultimaFalhaEm: checagem.checkedAt,
          falhasConsecutivas: 0,
          recuperadoEm: null,
          ultimoSucessoEm: sucessoAnterior,
        }
        incidentes.push(aberto)
      }

      aberto.falhasConsecutivas += 1
      aberto.ultimaFalhaEm = checagem.checkedAt
      aberto.ultimoErro = checagem.erroChecagem ?? null
      aberto.ultimoHttp = checagem.httpStatus ?? null
      const assinatura = checagem.httpStatus >= 500 ? `HTTP ${checagem.httpStatus}` : null
      if (assinatura && assinaturaAnterior === assinatura && aberto.ultimaObservacaoEm !== checagem.checkedAt) {
        aberto.confirmadoEm ??= checagem.checkedAt
        aberto.evidenciaConfirmada ??= { http: checagem.httpStatus, codigoErro: checagem.erroChecagem }
      }
      aberto.ultimaObservacaoEm = checagem.checkedAt
      assinaturaAnterior = assinatura
    } else if (passou) {
      if (aberto) {
        aberto.estado = 'recuperado'
        aberto.recuperadoEm = checagem.checkedAt
        aberto = null
      }
      sucessoAnterior = checagem.checkedAt
      assinaturaAnterior = null
    }
  }

  return incidentes.reverse()
}
