# レジストラ / Registrars

実装は公開ドキュメントに書かれた読み取りに限定しています。購入、更新、移管、ネームサーバー変更の API は呼んでいません。ここにある「未確認」は、このリポジトリのテストがライブの顧客アカウントを使っていない、という意味です。応答の形を推測で足してはいません。

Adapters call documented read endpoints only. They do not purchase, renew, transfer, or edit nameservers. "Unverified" means the tests in this repository did not call a live customer account. Response fields were not invented.

## Spaceship

ドメイン一覧と価格の問い合わせを実装しています。価格の問い合わせは POST ですが、読み取りとして扱っています。ライブ応答は未確認です。接続を作るとその旨を表示します。

List and pricing query are implemented from the public docs. The pricing call is an HTTP POST used as a read. A live response has not been verified.

## Dynadot

API3 の `list_domain` と `tld_price` だけです。REST のドメイン一覧は未確認で使っていません。API3 は廃止予定です。`RenewOption` は自動更新フラグに写しません。

Only API3 `list_domain` and `tld_price`. The REST domain list is not used. API3 is scheduled for retirement. `RenewOption` is not mapped to auto-renew.

## Cloudflare Registrar

登録ドメインの一覧を GET します。そのトークンが書き込みも許す権限のまま発行されることがあります。このアプリはそのエンドポイントへの GET だけを送ります。この一覧だけではネームサーバーと更新価格は取れません。ライブ応答は未確認です。

The app GETs the registration list. A Cloudflare API token may still be allowed to write; this app does not send those calls. That list endpoint does not provide nameservers or a renewal price. A live response has not been verified.

## Namecheap

`NAMECHEAP_EGRESS_IP` が Worker にあるときだけ `ClientIp` にその値を使います。画面から固定 IP を保存しても、アダプタはそれを捨てて環境変数だけを見ます。Workers の出口は固定 IP ではないため、未設定なら API は呼ばず、次回同期も予約しません。CSV を使ってください。ライブ接続は未確認です。

`ClientIp` comes only from `NAMECHEAP_EGRESS_IP`. A value stored on the connection is ignored. Workers egress is not a fixed address. Without the variable, the API is not called and no sync is scheduled. Use CSV. A live connection has not been verified.

## お名前.com / Onamae

一覧 API はありません。ドメインリスト CSV だけです。2026-12-08 に観察した書き出しは CP932（BOM なし）、引用符付き、LF、25 列です。日付は `YYYY/MM/DD`、真偽は `有` / `無`、状態の一例は `稼動中`、ネームサーバーは `ネームサーバー1` から `ネームサーバー13` です。WHOIS の列は無視します。価格列はありません。グループ名は、そのドメインを新規作成するときのタグにだけ使います。

コミットしてよい見本は `examples/onamae.csv`（UTF-8、`example.jp` と `example.co.jp`）です。本物の書き出しはコミットしないでください。

There is no list API. The observed export is CP932 without a BOM, quoted, LF, 25 columns. Dates are `YYYY/MM/DD`. Booleans are `有` / `無`. Nameservers use `ネームサーバー1` through `ネームサーバー13`. WHOIS columns are ignored. There is no price column. A group name becomes a tag only when the domain row is created. The committed fixture is `examples/onamae.csv`. Do not commit a real export.

## 失敗した同期 / Failed syncs

ページがすべて成功するまでステージングに置き、ドメイン表は成功時にだけ更新します。一部のページが失敗したジョブは「欠落」にしません。恒久エラーはステージングを捨て、既存ドメインは触らず、次の同期を 6 時間遅らせます。再試行はレート制限、タイムアウト、ネットワーク、一時不可で、最大 5 回です。

Pages stay in staging until the whole list succeeds. A partial or failed page does not mark domains missing. A permanent failure drops staging, leaves domains in place, and delays the next sync by 6 hours. Retryable failures are rate limits, timeouts, network errors, and unavailable responses, up to 5 attempts.

## CSV

既定は部分取込です。画面の「全件」を付け、かつ行エラーがゼロのときだけ、その接続に無いドメインを欠落候補にします。新しいドメインの公開はオフ、ライフサイクルは `held` です。再取込はメモ、タグ、公開設定、手動価格を残します。
