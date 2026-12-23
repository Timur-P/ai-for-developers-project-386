import { defineConfig } from '@hey-api/openapi-ts'

export default defineConfig({
  input: './openapi/openapi.yaml',
  output: 'frontend/src/client/generated',
  plugins: [
    {
      name: '@hey-api/client-fetch',
      runtimeConfigPath: './frontend/src/client/runtime.ts',
    },
    '@hey-api/typescript',
    '@hey-api/sdk',
  ],
})
