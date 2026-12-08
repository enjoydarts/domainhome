# Synthetic fixtures

These files are fake. They are safe to commit.

`generic.csv` follows the generic column contract in the product spec.

`onamae.csv` uses the column layout of an Onamae.com domain-list export observed on 2026-12-08:

- encoding of the real download was CP932 (no BOM), quoted fields, LF line endings
- this committed file is UTF-8 so it can be read in git
- the parser accepts UTF-8 and CP932
- dates are `YYYY/MM/DD` (date only, no time)
- booleans are `有` / `無`
- the operational status in that export was `稼動中`
- nameservers are split across `ネームサーバー1` … `ネームサーバー13`
- the export has no price columns

`onamae-synthetic.csv` is an earlier guessed layout. It is not an Onamae export. The parser still reads it when `ドメイン名` is present, but nameserver data in that older guess is not in the numbered columns.

Do not commit a real registrar export.
