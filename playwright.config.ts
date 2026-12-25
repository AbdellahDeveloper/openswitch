import {defineConfig} from '@playwright/test'
export default defineConfig({
  testDir:'./tests/ui',outputDir:'.local/test-results',workers:1,
  use:{
    channel:'msedge',baseURL:'http://127.0.0.1:4181',viewport:{width:1220,height:800},
    trace:'retain-on-failure',screenshot:'only-on-failure'
  },
  webServer:{command:'bun run vite preview --host 127.0.0.1 --port 4181 --strictPort',url:'http://127.0.0.1:4181'}
})
