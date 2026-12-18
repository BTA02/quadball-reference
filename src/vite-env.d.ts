/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Release tag baked in at build time (set by the deploy workflow). */
  readonly VITE_APP_VERSION?: string;
  /** Short commit SHA baked in at build time (set by the deploy workflow). */
  readonly VITE_APP_COMMIT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
