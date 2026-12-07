import { useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { Icon } from './Icon'
import './MediaDialog.scss'

interface MediaDialogProps {
  title: string
  label: string
  trigger: ReactNode
  triggerClassName?: string
  wide?: boolean
  children: ReactNode
}

export function MediaDialog({
  title,
  label,
  trigger,
  triggerClassName,
  wide,
  children,
}: MediaDialogProps) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const closer = useRef<HTMLButtonElement>(null)

  function close() {
    dialog.current?.close()
    opener.current?.focus()
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => {
          dialog.current?.showModal()
          closer.current?.focus()
        }}
      >
        {trigger}
      </button>
      <dialog
        id={id}
        ref={dialog}
        className={wide ? 'media-dialog media-dialog--wide' : 'media-dialog'}
        aria-labelledby={id + '-title'}
        onCancel={(event) => {
          event.preventDefault()
          close()
        }}
        onKeyDown={(event) => {
          // The close button is the only focusable control in the media dialog.
          if (event.key === 'Tab') {
            event.preventDefault()
            closer.current?.focus()
          }
        }}
      >
        <div className="media-dialog-header">
          <h2 id={id + '-title'}>{title}</h2>
          <button
            ref={closer}
            className="icon-control"
            aria-label="Cerrar"
            type="button"
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </dialog>
    </>
  )
}
