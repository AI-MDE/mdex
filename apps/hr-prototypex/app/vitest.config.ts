import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['tests/dashboard.test.ts','tests/provisioning.test.ts','tests/startup.test.ts','tests/assignment-requests.test.ts','tests/capacity.test.ts'],testTimeout:240000,hookTimeout:240000,fileParallelism:false}});
