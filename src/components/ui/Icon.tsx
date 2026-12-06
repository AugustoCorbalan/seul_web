const shapes = {
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V6a4 4 0 0 1 8 0v4" />
    </>
  ),
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  search: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="m15 15 6 6" />
    </>
  ),
  cart: (
    <>
      <path d="M2 3h3l3 13h12l2-10H6" />
      <circle cx="9" cy="20" r="1" />
      <circle cx="19" cy="20" r="1" />
    </>
  ),
  truck: (
    <>
      <path d="M6 17H3V5h12v12h-5m5-8h4l3 3v5h-2m-5 0h1" />
      <circle cx="8" cy="17" r="2" />
      <circle cx="18" cy="17" r="2" />
    </>
  ),
  parcel: <path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4" />,
  dashboard: <path d="M3 3h18v18H3zM3 10h18M10 10v11" />,
}

export function Icon({ name }: { name: keyof typeof shapes }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </svg>
  )
}
