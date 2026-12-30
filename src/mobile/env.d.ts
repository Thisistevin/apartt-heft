/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** só em desenvolvimento: `http://localhost:8787` (npm run mobile:mock) */
  readonly VITE_GITHUB_API?: string
}
