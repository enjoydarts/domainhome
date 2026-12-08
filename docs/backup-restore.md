# バックアップと復元 / Backup and restore

## 書き出し / Export

管理画面の設定、またはログイン中のセッションから:

- `GET /api/export` — JSON（`version: 1`）
- `GET /api/export?format=csv` — ドメインの fqdn、lifecycle、notes、公開フラグ、公開タイトル、公開 URL

JSON に含まれる表は `settings`、`connections`、`domains`、`observations`、`prices`、`tags`、`domain_tags`、`events`、`notifications`、`jobs`、`fx_rates` です。

次は含めません。

- セッション、パスキー、リカバリコード、WebAuthn チャレンジ、CSV プレビュー
- `ciphertext`、`nonce`、`public_key`、`token_hash`、`code_hash`

ドメインのメモは残します。レジストラの API キーは残りません。接続を作り直す必要があります。レスポンスは `cache-control: no-store` です。

未ログインの `GET /api/export` は 401 です。

## 復元 / Restore

JSON を D1 に戻すボタンやエンドポイントはありません。ファイルをアップロードして表を置き換える処理は、誤ると台帳を消すため入れていません。

復旧の手順:

1. `wrangler d1 export` で D1 本体のスナップショットを別に取る。これが完全な復元元です。DomainHome の JSON は秘密を除いた運用控えです。
2. アプリの JSON から戻すときは、新しい D1 にマイグレーションを適用し、パスキーをセットアップし直す。
3. ドメインの在庫は CSV の再取込で戻す。メモ、タグ、公開設定、手動価格は JSON 側にしか完全な形でない。それらを戻すには、JSON の該当表を確認したうえで `wrangler d1 execute` に渡す SQL をオペレーターが書く。
4. レジストラ接続の暗号文は書き出しに無い。接続を新規作成し、鍵を入れ直す。同期は既存ドメインのメモと公開設定を上書きしない。

There is no in-app restore. A D1 snapshot from `wrangler d1 export` is the full backup. The JSON export is an operator copy without secrets. Re-import inventory from CSV, recreate connections, and register a passkey again. Notes, tags, public fields, and manual prices survive a later registrar resync, but they are not applied automatically from the JSON file.
