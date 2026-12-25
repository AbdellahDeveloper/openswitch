// Match the Pages mount point. A missing asset must return 404, not the homepage.
export default {
  base: new URL(process.env.SITE_URL || 'https://abdellahdeveloper.github.io/openswitch/').pathname.replace(/\/+$/,'')+'/',
  appType: 'mpa',
  build: {outDir: '.local/site'},
  preview: {host:'127.0.0.1'},
}
