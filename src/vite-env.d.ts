/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Strapi CMS base URL (content GET requests). */
  readonly VITE_API_BASE_URL?: string;
  /** High Spirits CRM public API base URL (form submissions only). */
  readonly VITE_CRM_API_BASE_URL?: string;
  readonly VITE_MAPBOX_TOKEN?: string;
  readonly VITE_APP_NAME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
