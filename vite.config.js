/** @type {import('vite').UserConfig} */
const config = {
  root: 'web',
  server: {
    port: 5173,
    open: true
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true
  }
}

module.exports = config

