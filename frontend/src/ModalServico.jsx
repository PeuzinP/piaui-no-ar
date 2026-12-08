import { useId, useLayoutEffect, useRef } from 'react'

export default function ModalServico({ titulo, servico, gatilho, aoFechar, children }) {
  const dialogo = useRef(null)
  const id = useId()

  useLayoutEffect(() => {
    const elemento = dialogo.current
    elemento.showModal()
    return () => {
      if (elemento.open) elemento.close()
    }
  }, [])

  function fechar(evento) {
    if (evento.currentTarget.open) return
    gatilho.focus({ preventScroll: true })
    aoFechar()
  }

  function conterFoco(evento) {
    if (evento.key !== 'Tab') return
    const controles = [...evento.currentTarget.querySelectorAll(
      'button:not([disabled]), a[href], summary, [tabindex="0"]',
    )].filter(elemento => elemento.getClientRects().length)
    const primeiro = controles[0]
    const ultimo = controles.at(-1)
    if (evento.shiftKey && document.activeElement === primeiro) {
      evento.preventDefault()
      ultimo.focus()
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault()
      primeiro.focus()
    }
  }

  return (
    <dialog ref={dialogo} className="modal-servico" aria-labelledby={`${id}-tipo ${id}-nome`}
      onClose={fechar} onKeyDown={conterFoco}>
      <header className="modal-servico-cabecalho">
        <div>
          <p id={`${id}-tipo`}>{titulo}</p>
          <h2 id={`${id}-nome`}>{servico}</h2>
        </div>
        <button type="button" className="operational-toggle" onClick={() => dialogo.current.close()}>
          Fechar
        </button>
      </header>
      <div className="modal-servico-corpo" tabIndex={0} role="region" aria-label={`Detalhes de ${servico}`}>
        {children}
      </div>
    </dialog>
  )
}
