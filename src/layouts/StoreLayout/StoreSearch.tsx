import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Icon } from '../../components/ui/Icon'
import './StoreSearch.scss'

export function StoreSearch() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const clearButton = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)

  function open() {
    if (!dialog.current || !input.current) return
    input.current.value = new URLSearchParams(search).get('q') ?? ''
    dialog.current.showModal()
    setExpanded(true)
    input.current.focus()
  }

  function close(restoreFocus: boolean) {
    dialog.current?.close()
    setExpanded(false)
    if (restoreFocus) trigger.current?.focus()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = String(new FormData(event.currentTarget).get('q') ?? '').trim()
    const fromCatalog = pathname === '/shop'
    const params = new URLSearchParams(fromCatalog ? search : '')
    params.delete('page')
    if (term) params.set('q', term)
    else params.delete('q')
    close(false)
    void navigate({ pathname: '/shop', search: params.toString() })
    if (fromCatalog) document.getElementById('contenido')?.focus()
  }

  function handleKeyboard(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') event.stopPropagation()
    if (event.key !== 'Tab') return

    const first = closeButton.current
    const last = clearButton.current
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="icon-control"
        aria-label="Buscar en la tienda"
        aria-haspopup="dialog"
        aria-controls="store-search"
        aria-expanded={expanded}
        onClick={open}
      >
        <Icon name="search" />
      </button>
      <dialog
        ref={dialog}
        className="store-search"
        id="store-search"
        aria-labelledby="store-search-title"
        onKeyDown={handleKeyboard}
        onCancel={(event) => {
          event.preventDefault()
          close(true)
        }}
      >
        <button
          ref={closeButton}
          type="button"
          className="store-search-close icon-control"
          aria-label="Cerrar búsqueda"
          onClick={() => close(true)}
        >
          <Icon name="close" />
        </button>
        <h2 id="store-search-title">Buscar</h2>
        <form onSubmit={submit}>
          <input
            ref={input}
            type="search"
            name="q"
            maxLength={100}
            aria-label="Buscar por nombre o color"
            placeholder="Buscar por nombre o color"
          />
          <button
            className="button-link collection-cta store-search-submit"
            type="submit"
          >
            Ver resultados
          </button>
          <button
            ref={clearButton}
            className="store-search-clear"
            type="button"
            onClick={() => {
              if (input.current) {
                input.current.value = ''
                input.current.focus()
              }
            }}
          >
            Limpiar búsqueda
          </button>
        </form>
      </dialog>
    </>
  )
}
