/// <reference types="@sveltejs/kit" />

declare global {
  namespace App {
    interface Locals {
      locale: 'ja' | 'en';
      theme: 'light' | 'dark' | 'system';
      adminId: string | null;
    }
  }
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      SETUP_TOKEN?: string;
      CREDENTIALS_KEY?: string;
      WEBAUTHN_RP_ID?: string;
      WEBAUTHN_ORIGIN?: string;
      NAMECHEAP_EGRESS_IP?: string;
    }
  }
}

export {};
