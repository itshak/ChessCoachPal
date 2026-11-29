import {defineConfig,devices} from "@playwright/test";
export default defineConfig({
  testDir:".",testMatch:["outage.spec.ts","consent.spec.ts"],workers:1,retries:0,timeout:180_000,
  use:{...devices["Desktop Chrome"],baseURL:"http://localhost:3000"},
});
