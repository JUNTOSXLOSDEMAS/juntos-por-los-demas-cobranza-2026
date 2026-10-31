import type { MetadataRoute } from 'next';

// permite instalar el sistema en el celular con el icono del logo
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Sistema de Cobranza',
    short_name: 'Cobranza',
    description: 'Sistema de administración y cobranza.',
    lang: 'es',
    start_url: '/dashboard/cobranza',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
