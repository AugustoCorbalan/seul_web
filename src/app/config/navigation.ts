export const storeNavigation = [
  { to: '/shop', label: 'Tienda' },
  { to: '/about', label: 'Nosotros' },
  { to: '/track', label: 'Seguir mi pedido' },
] as const

export const footerNavigation = [
  {
    title: 'Tienda',
    links: [
      { to: '/shop', label: 'Remeras Essential' },
      storeNavigation[2],
      { to: '/pack', label: 'Pack x3' },
    ],
  },
  {
    title: 'Nosotros',
    links: [
      { to: '/about', label: 'Nuestra historia' },
      { to: '/about/calidad', label: 'Calidad y materiales' },
    ],
  },
  {
    title: 'Ayuda',
    links: [
      { to: '/size-guide', label: 'Tabla de talles' },
      { to: '/policies/faq', label: 'Preguntas frecuentes' },
      { to: '/policies/envios', label: 'Envíos y retiros' },
      { to: '/policies/cambios', label: 'Cambios y devoluciones' },
      {
        to: '/policies/solicitud',
        label: 'Solicitar devolución / arrepentimiento',
      },
      { to: '/policies/privacidad', label: 'Privacidad' },
      { to: '/policies/terminos', label: 'Términos y condiciones' },
    ],
  },
] as const

export const adminNavigation = [
  { to: '/admin', label: 'Dashboard', title: 'Resumen comercial' },
  { to: '/admin/productos', label: 'Productos', title: 'Productos' },
  { to: '/admin/inventario', label: 'Inventario', title: 'Inventario' },
  { to: '/admin/pedidos', label: 'Pedidos', title: 'Pedidos' },
  { to: '/admin/clientes', label: 'Clientes', title: 'Clientes' },
  { to: '/admin/promociones', label: 'Promociones', title: 'Promociones' },
  {
    to: '/admin/devoluciones',
    label: 'Cambios y devoluciones',
    title: 'Cambios y devoluciones',
  },
  {
    to: '/admin/configuracion',
    label: 'Configuración',
    title: 'Configuración',
  },
] as const
