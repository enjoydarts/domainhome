# デプロイ / Deploy

コミット済みの Wrangler 設定は、メンテナの D1 `domainhome` と `https://domainho.me` を指しています。このまま別アカウントへデプロイすると、そのデータベースとルートには届きません。自分のアカウントでは `database_id`、ルート、WebAuthn の値を差し替えてください。

The committed Wrangler config points at the maintainer's D1 database and `https://domainho.me`. Replace `database_id`, the route, and the WebAuthn values before deploying to another account.

## 前提 / Before you deploy

- Workers **Paid**。無料枠の CPU 10ms では同期も CSV 適用も定期実行も終わりません。See the Free-plan warning in the [README](../README.md).
- ひとつの D1 データベースを、web Worker と scheduler Worker の両方にバインドする。
- `CREDENTIALS_KEY` は両方で同じ 32 バイトにする。

## D1

```sh
npx wrangler d1 create domainhome
```

返ってきた `database_id` を、次の両方の `database_id` に書く。

- `apps/web/wrangler.jsonc`
- `apps/scheduler/wrangler.jsonc`

このリポジトリの設定は、2026-12-08 にアカウントへ作った D1 `domainhome` と、カスタムドメイン `domainho.me` を指しています。別アカウントへ出すときは、その `database_id` とルートを自分のものに変えてください。プレースホルダのままデプロイしないでください。

```sh
pnpm --filter @domainhome/web exec wrangler d1 migrations apply domainhome --remote
```

マイグレーションは `migrations/` にあり、両方の Wrangler 設定が同じディレクトリを指します。リモート適用は一度で足ります。

## Secrets

web Worker:

`WEBAUTHN_RP_ID` と `WEBAUTHN_ORIGIN` は秘密ではなく、`apps/web/wrangler.jsonc` の `vars` です。秘密にするのはセットアップトークンと暗号鍵だけです。

```sh
cd apps/web
pnpm exec wrangler secret put SETUP_TOKEN
pnpm exec wrangler secret put CREDENTIALS_KEY
# Namecheap を API で読む場合だけ
# pnpm exec wrangler secret put NAMECHEAP_EGRESS_IP
```

scheduler Worker には `CREDENTIALS_KEY` が必要です。Namecheap をスケジュールするなら `NAMECHEAP_EGRESS_IP` も同じ値にします。セットアップトークンと WebAuthn の値は scheduler では使いません。

```sh
cd apps/scheduler
pnpm exec wrangler secret put CREDENTIALS_KEY
```

`WEBAUTHN_RP_ID` は本番ホスト名、`WEBAUTHN_ORIGIN` は `https://` のオリジンです。ローカル用の `localhost` のままにしないでください。

## Workers

```sh
pnpm --filter @domainhome/web deploy
pnpm --filter @domainhome/scheduler deploy
```

scheduler の Cron は `*/5 * * * *` です。due な同期を最大 2 件、各 1 ページ進め、そのあと通知行を挿入します。画面からの手動同期は web Worker のリクエスト内で 1 ページずつ進みます。

カスタムドメインを付けたあとに、パスキーの RP ID とオリジンをそのホストに合わせて更新してください。既存のパスキーは RP ID が変わると使えません。その場合はリカバリコードで入り、設定からパスキーを追加します。

## After the custom domain

Update `WEBAUTHN_RP_ID` and `WEBAUTHN_ORIGIN` to the production host. Existing passkeys stop working if the RP ID changes. Sign in with a recovery code and add a new passkey from Settings.
