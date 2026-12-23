import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Ludo',
    short_name: 'Ludo',
    description: 'A 3D Ludo game for two to four players',
    start_url: '/',
    display: 'standalone',
    background_color: '#12312e',
    theme_color: '#12312e',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
