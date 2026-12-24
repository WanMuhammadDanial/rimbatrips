import { defineConfig, devices } from '@playwright/test';
const launchOptions = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
export default defineConfig({
  testDir: '.', workers: 1, reporter: 'list', use: { baseURL: 'http://localhost:3100', launchOptions, screenshot: 'only-on-failure', timezoneId: 'Asia/Kuala_Lumpur' },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }, { name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: 'npm run local', cwd: '../..', env: { PORT: '3100' }, url: 'http://localhost:3100/api/tours', timeout: 60_000 },
});
