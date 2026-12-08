import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// These document policies are required by browsers before SharedArrayBuffer
// can be used by the Live Concurrency Lab. Keep the permissions-policy
// explicit so a host-level default cannot silently deny the feature.
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Permissions-Policy': 'cross-origin-isolated=(self)',
}

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, open: true, headers: isolationHeaders },
  preview: { headers: isolationHeaders },
})
