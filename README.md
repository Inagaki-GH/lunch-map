# lunch-map

ランチマップの静的フロントエンドを AWS で動作確認するための Terraform リポジトリです。

アプリケーションは `app/` に統合しています。Terraform とアプリをこのリポジトリで管理します。

## 前提

- Terraform 専用リポジトリ: `/Users/tabito/develop/git/lunch-map`
- Terraform CLI: `1.17.2`（`.terraform-version`）
- AWS provider: `6.74.0`（`.terraform.lock.hcl`）
- Terraform の認証 profile: `default`（`aws login --profile default`）
- Terraform apply: 手動
- Terraform state: 既存の S3 バケット `inagaki-tfbackend`、リージョン `us-east-1`、AWS アカウント `301781285295`、key `lunch-map`
- Organizations / SCP の追加制約なし
- 外部 Terraform module は使わない
- ルート設定値は `locals` で管理する
- AWS リソース名は `lunch-[用途]` を基本にする

## 設計案

- 現行アプリは HTML / CSS / JavaScript の静的フロントエンドなので、S3 と CloudFront で配信する構成にしています。
- S3 バケットは公開せず、CloudFront OAC 経由の読み取りだけを許可します。
- 独自ドメインは設定せず、CloudFront のデフォルトドメインを使います。
- Terraform は配信基盤を作成します。アプリのファイルはローカルから AWS CLI で手動同期します。
- AWS環境への同期・CloudFront更新は依頼者が明示的に指示した場合だけ実施します。通常の修正確認はローカルで行います。
- AWS リソース名 `lunch-map-site-301781285295` は、S3 バケット名の重複を避けるためアカウント ID を付けています。

## 今後の検討事項

- CloudFront の配信範囲は日本での確認を想定して `PriceClass_200` に仮置きしています。利用場所とコストを確認して変更してください。
- CloudFront は公開配信です。S3 オリジンへの直接アクセスは拒否しますが、閲覧者の IP 制限や WAF は設定していません。
- 口コミの API、認証、データベースはこの構成に含めていません。
- `inagaki-tfbackend` と `lunch-map-site-301781285295` のバケットが指定アカウントに存在し、想定リージョンで利用できることは未確認です。

## 実行

### アプリのローカル起動

リポジトリルートで次を実行します。

```bash
cd app
npm run dev
```

ブラウザで `http://127.0.0.1:4173` を開きます。依存パッケージのインストールは不要です。

### 店舗管理画面のローカル起動

リポジトリルートで `node admin/serve.mjs` を実行し、ブラウザで
`http://127.0.0.1:4175/` を開きます。登録済み店舗を選ぶか、利用者が書き出した
1店舗分のリクエストJSONを読み込みます。変更内容を確認して保存すると、
`app/data/stores.json` に反映されます。ランチマップを再読み込みして表示を確認できます。

管理画面はローカル専用です。サーバーは `127.0.0.1` で待ち受け、
管理画面のファイルは `app/` の外に置いています。

### Terraform / AWS

AWS CLI の `default` profile でログインした後、Terraform リポジトリのルートで実行します。

```bash
aws login --profile default
terraform init
terraform plan
terraform apply
```

apply の完了後、CloudFront の URL と S3 バケット名を確認します。

```bash
terraform output -raw cloudfront_url
terraform output -raw site_bucket_name
```

現行アプリのファイルを同期し、CloudFront のキャッシュを無効化します。コマンドは Terraform リポジトリのルートから実行します。

```bash
aws s3 sync ./app/ "s3://$(terraform output -raw site_bucket_name)/" --profile default --exclude "README.md" --exclude "DEVELOPMENT_HANDOFF.md" --exclude "package.json" --exclude "scripts/*" --exclude ".git/*" --exclude "node_modules/*"
aws cloudfront create-invalidation --distribution-id "$(terraform output -raw cloudfront_distribution_id)" --paths "/*" --profile default
```

アクセス先は `terraform output -raw cloudfront_url` の URL です。CloudFront の初回作成には反映まで時間がかかります。

## state バケットの権限

S3 backend の state key と lock file を読み書きできる権限が必要です。Terraform は `use_lockfile = true` を使います。既存 backend バケット自体の作成や変更は行いません。

## クリーンアップ

S3 バケットは `force_destroy` を有効にしていません。Terraform 管理外で同期したファイルを先に削除してから `terraform destroy` を実行してください。state バケットと state object はこのリポジトリでは削除しません。
