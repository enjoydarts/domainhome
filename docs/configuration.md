# 設定 / Configuration

日本語の手順のあと、同じ内容を英語で書きます。The English section follows the Japanese one.

## 環境変数

`apps/web/.dev.vars`（ローカル）または Worker の secret / var（本番）に置きます。クライアントへは送りません。

| 名前 | 必須 | 意味 |
| --- | --- | --- |
| `SETUP_TOKEN` | 初回セットアップ | 最初のパスキー登録時に一度だけ照合する。照合後も値は残るが、資格情報が既にあると再セットアップは拒否される |
| `CREDENTIALS_KEY` | 必須 | 接続シークレットの AES-GCM 鍵。`openssl rand -base64 32` の 32 バイト。web と scheduler で同じ値にする |
| `WEBAUTHN_RP_ID` | 必須 | パスキーの RP ID。ローカルは `localhost`。本番はサイトのホスト名（ポートなし） |
| `WEBAUTHN_ORIGIN` | 必須 | オリジン。ローカルは `http://localhost:5173`。本番は `https://` のオリジン |
| `NAMECHEAP_EGRESS_IP` | Namecheap のみ | Namecheap に登録した固定の出口 IPv4。未設定なら Namecheap の API は呼ばず、自動同期もしない |

接続ごとの API キーは D1 に暗号文で保存します。平文の鍵、nonce、セッション、リカバリコードはバックアップ JSON に含めません。

管理画面の設定（ロケール、テーマ、タイムゾーン、基準通貨、通知の日数、ショーケース）は D1 の `settings` です。初期値は日本語、`Asia/Tokyo`、JPY、通知 30/14/7/1 日です。

## SvelteKit 3

設定は `apps/web/vite.config.ts` の `sveltekit()` にあります。`svelte.config.js` はありません。アプリ内の共有モジュールは `package.json` の `imports` により `#lib/...` です。`$lib` は Kit 3 で削除されています。

## Environment variables

Put these in `apps/web/.dev.vars` locally, or in Worker secrets and vars in production. They are not sent to the browser.

| Name | Required | Meaning |
| --- | --- | --- |
| `SETUP_TOKEN` | First setup | Compared once when the first passkey is registered. Setup is rejected after a credential exists |
| `CREDENTIALS_KEY` | Yes | AES-GCM key for connection secrets. 32 bytes from `openssl rand -base64 32`. Use the same value on the web Worker and the scheduler |
| `WEBAUTHN_RP_ID` | Yes | Passkey RP ID. `localhost` locally. The site hostname in production, without a port |
| `WEBAUTHN_ORIGIN` | Yes | Origin. `http://localhost:5173` locally. The `https://` origin in production |
| `NAMECHEAP_EGRESS_IP` | Namecheap only | The fixed egress IPv4 whitelisted at Namecheap. Without it, the Namecheap API is not called and Namecheap is not scheduled |

Per-connection API keys are stored as ciphertext in D1. Backup JSON omits plaintext keys, nonces, sessions, and recovery-code hashes.

Operator settings (locale, theme, time zone, base currency, notice thresholds, showcase) live in the D1 `settings` table. Defaults are Japanese, `Asia/Tokyo`, JPY, and notice bands of 30, 14, 7, and 1 days.

## SvelteKit 3

Kit options live in `sveltekit()` inside `apps/web/vite.config.ts`. There is no `svelte.config.js`. Shared modules use the `imports` map in `package.json` (`#lib/...`). `$lib` was removed in Kit 3.
