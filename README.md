# DomainHome

単一の管理者のための、自己ホスト型ドメイン台帳です。レジストラの読み取りと CSV 差分で在庫を揃え、メモ・タグ・公開設定は再同期しても残します。公開ポートフォリオは、管理者が公開にした項目だけを出します。

A self-hosted domain ledger for one administrator. It reads registrar inventories and CSV diffs, and it keeps notes, tags, and public settings across resyncs. The public portfolio shows only the rows an administrator has published.

## できること / What it does

- パスキー（WebAuthn）による初回セットアップとログイン。リカバリコードは一度だけ表示する。
- Spaceship、Dynadot、Cloudflare Registrar の一覧を読み取る。Namecheap は固定の出口 IPv4 があるときだけ。
- お名前.com と汎用 CSV、およびドメイン名のテキスト貼り付け。既定は部分取込で、ファイルを「全件」と明示し、行エラーがないときだけ欠落候補にする。
- 欠落ドメインは候補にする。同期も CSV も自動削除しない。
- 期限通知、年額の概算、管理者が入力した為替の参考換算、公開ショーケース、DNS の問い合わせ。

- Passkey setup and login. Recovery codes are shown once.
- Read-only list sync for Spaceship, Dynadot, and Cloudflare Registrar. Namecheap only when a fixed egress IPv4 is configured.
- Onamae.com and generic CSV, plus pasted domain names. Imports are partial unless the file is marked complete and every row is valid.
- A domain missing from a source becomes a candidate. Nothing is deleted automatically.
- Expiry notices, an annual estimate, an operator-entered FX reference, a public showcase, and DNS lookups.

## しないこと / What it does not do

購入、更新、移管、DNS の変更は実装していません。マルチテナント、請求、ドメイン売買もありません。ライブのレジストラ応答はこのリポジトリのテストでは確認していません。`examples/` は合成データです。

Purchases, renewals, transfers, and DNS edits are not implemented. There is no multi-tenant mode, billing, or marketplace. Live registrar responses are not covered by the tests in this repository. Files under `examples/` are synthetic.

## Workers の無料枠 / Workers Free

このアプリは Workers の無料枠で動くことを保証しません。無料枠の CPU 時間は HTTP も Cron も 10ms です。同期と CSV 適用はそれを超えます。スケジュールは `*/5 * * * *` ですが、定期同期を使うなら Workers の有料プランを前提にしてください。`limits.cpu_ms` は設定していません。

This app is not guaranteed to run on the Workers Free plan. Free CPU time is 10ms for both HTTP and Cron Triggers, and a sync or CSV apply exceeds that. The scheduler uses `*/5 * * * *`. Use a Workers Paid plan for scheduled sync. `limits.cpu_ms` is not set.

## 必要環境 / Requirements

- Node.js 22 以上（開発時は 22.12 以降を推奨。SvelteKit 3 の peer は Node 22.17 以上）
- pnpm 10.26
- 本番は Cloudflare Workers と D1。ローカルは Wrangler のローカル D1

TypeScript は **6.0.3** に固定しています。SvelteKit 3.5 は `^6 || ^7.1`、svelte-check 4 は `^5 || ^6` です。公開されている安定版 7.0.2 は Kit が拒否し、7.1 はリリース候補だけだったためです（2026-12-08 時点）。

TypeScript is pinned to **6.0.3**. SvelteKit 3.5 accepts `^6 || ^7.1` and svelte-check 4 accepts `^5 || ^6`. Stable 7.0.2 is rejected by Kit, and 7.1 existed only as a release candidate on 2026-12-08.

## ローカル起動 / Local setup

```sh
pnpm install
cp apps/web/.dev.vars.example apps/web/.dev.vars
# SETUP_TOKEN と CREDENTIALS_KEY を埋める。鍵は 32 バイト。
# openssl rand -base64 32
pnpm --filter @domainhome/web exec wrangler d1 migrations apply domainhome --local
pnpm dev
```

ブラウザで <http://localhost:5173> を開きます。初回はセットアップトークンとパスキーを登録します。`.dev.vars` はコミットしないでください。

Open <http://localhost:5173>. The first visit registers a passkey with the setup token. Do not commit `.dev.vars`.

## コマンド / Scripts

| コマンド | 内容 |
| --- | --- |
| `pnpm test` | core の Vitest と、web の単体テスト、scheduler の型検査 |
| `pnpm check` | 各パッケージの型検査 |
| `pnpm build` | web の Workers 向けビルド |
| `pnpm --filter @domainhome/web test:e2e` | Playwright。ブラウザとビルド済み preview、ローカル D1 が必要。既定の `pnpm test` には含まない |

## ドキュメント / Docs

- [設定](docs/configuration.md)
- [デプロイ](docs/deploy.md)
- [バックアップと復元](docs/backup-restore.md)
- [アップグレード](docs/upgrade.md)
- [レジストラ](docs/registrars.md)
- [合成 CSV](examples/README.md)

## ライセンス / License

[MIT](LICENSE)
