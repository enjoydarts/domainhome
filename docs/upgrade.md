# アップグレード / Upgrade

## アプリケーション

```sh
git pull
pnpm install
pnpm --filter @domainhome/web exec wrangler d1 migrations apply domainhome --remote
pnpm --filter @domainhome/web deploy
pnpm --filter @domainhome/scheduler deploy
```

ローカルで確認するときは `--remote` を `--local` にします。

マイグレーションは追加のみを想定しています。適用済みの `migrations/*.sql` を書き換えないでください。D1 は適用済みのファイルを記録します。

## 秘密情報

`CREDENTIALS_KEY` を変えると、保存済みのレジストラ鍵は復号できません。鍵をローテーションする機能はありません。変える前に接続を切断し、新しい鍵を web と scheduler の両方に入れてから接続を作り直します。

`WEBAUTHN_RP_ID` を変えると既存のパスキーは無効になります。リカバリコードを残したまま変えてください。

## TypeScript

`packages/core`、`apps/web`、`apps/scheduler` の TypeScript は 6.0.3 です。svelte-check 4 が TypeScript 7 を受け付けず、SvelteKit 3.5 が 7.0 を拒否して 7.1 以上を求める、という組み合わせのためです。7.1 が安定版になり svelte-check がそれを受け付けるまでは、三箇所を同じ 6 系に揃えてください。

## データの互換

- 登録日は日付だけ（`YYYY-MM-DD`）で、時刻を付けて保存することがあります。表示は日付のままです。
- お名前.com の WHOIS 列は認識しますが保存しません。
- 同期はドメインを削除しません。欠落は `missing_since` の候補です。

Changing `CREDENTIALS_KEY` makes stored registrar secrets unreadable. There is no key-rotation flow. Disconnect connections, set the new key on both Workers, then create the connections again. Changing `WEBAUTHN_RP_ID` invalidates existing passkeys; keep a recovery code.
