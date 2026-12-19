import { defineConfig } from 'vite'

// Usa a mesma porta configurada para o retorno do link de recuperação do Supabase.
export default defineConfig({
  server: { port: 3000, strictPort: true },
})
