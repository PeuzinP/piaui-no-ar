export function agruparIncidentes(checagens) {
  const ordenadas = [...checagens].sort(
    (a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt),
  )
  const incidentes = []
  let aberto = null
  let sucessoAnterior = false

  for (const checagem of ordenadas) {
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
        }
        incidentes.push(aberto)
      }

      aberto.falhasConsecutivas += 1
      aberto.ultimaFalhaEm = checagem.checkedAt
      aberto.ultimoErro = checagem.erroChecagem ?? null
      aberto.ultimoHttp = checagem.httpStatus ?? null
    } else if (passou) {
      if (aberto) {
        aberto.estado = 'recuperado'
        aberto.recuperadoEm = checagem.checkedAt
        aberto = null
      }
      sucessoAnterior = true
    }
  }

  return incidentes.reverse()
}