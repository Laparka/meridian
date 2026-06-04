import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function cspLocalOauth(): Plugin {
  let isLocal = false;
  return {
    name: 'csp-local-oauth',
    config(_, { mode }) {
      const env = loadEnv(mode, process.cwd(), 'VITE_');
      isLocal = env.VITE_API_MODE === 'local';
    },
    transformIndexHtml(html) {
      if (!isLocal) {
        return html.replace(' https://oauth2.googleapis.com', '');
      }
      return html;
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), react(), cspLocalOauth()],
})
