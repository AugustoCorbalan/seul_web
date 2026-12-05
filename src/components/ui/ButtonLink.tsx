import type { LinkProps } from 'react-router'
import { Link } from 'react-router'

export function ButtonLink({ className, ...props }: LinkProps) {
  return (
    <Link
      className={['button-link', className].filter(Boolean).join(' ')}
      {...props}
    />
  )
}
