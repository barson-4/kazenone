# 字幕ポスト - 風の音

動画制作を支援する字幕投稿サイトです。投稿者は字幕テキストを提出し、確認者は自分のハンドルネーム宛ての投稿を確認します。

## サイト

[字幕ポストを開く](https://barson-4.github.io/kazenone/)

## 利用方法

### 投稿者

1. 確認者から指定されたハンドルネームを「確認者」に入力します。
2. 作品名、提出者名、字幕の言語を入力します。
3. SRT / VTT などのタイムコード付き字幕、またはテキストのみの字幕を貼り付けます。
4. 内容を確認して提出します。

### 確認者

1. 「受け取る」からGoogleでログインします。初回のみ、確認者ハンドルネームを登録します。
2. 登録したハンドルネームを投稿者へ伝えます。

## 運用メモ

- アカウントと投稿内容はSupabaseプロジェクトに保存されます。
- 投稿者の登録やログインは不要です。投稿先の確認者名で、確認者の受信箱を振り分けます。
- 確認者の閲覧・更新・削除はデータベースのRow Level Securityで制限します。
- 確認者がアカウントを削除すると、その確認者宛ての字幕投稿も削除し、ハンドルネームを再利用可能にします。
- 既存のローカル試作データはSupabaseへ自動移行されません。ブラウザー内に残り、Supabaseには送信されません。
- `supabase-config.js` にあるProject URLとPublishable keyはブラウザー用の公開情報です。Secret key、`service_role` key、Database passwordはソースコードへ入れないでください。

## Supabaseプロジェクトの準備

1. Supabaseでプロジェクトを作り、プランはFreeを選びます。
2. DashboardのSQL Editorで [`supabase/schema.sql`](supabase/schema.sql) を実行します。テーブル、認証プロフィール作成トリガー、RLS、API権限を設定します。
3. AuthenticationのURL Configurationで、Site URLを `https://barson-4.github.io/kazenone/` に設定します。ローカルでGoogleログインを試す場合は、利用する開発用URLもRedirect URLsに追加します。
4. Project URLとPublishable keyを `supabase-config.js` に設定します。Secret keyは使いません。
5. Google OAuthを有効にする場合は、既存DBではSQL Editorで [`supabase/google-oauth-migration.sql`](supabase/google-oauth-migration.sql) を一度実行します。新規DBでは上記schema.sqlに含まれます。
6. Google Cloud ConsoleでWeb application型OAuthクライアントを作成し、Authorized JavaScript originsに `https://barson-4.github.io` とローカル開発元（例：`http://127.0.0.1:8000`）を設定します。Authorized redirect URIにはSupabase DashboardのAuthentication > Providers > Googleに表示されるCallback URLを登録します。
7. Supabase DashboardのAuthentication > Providers > Googleでプロバイダーを有効にし、GoogleのClient IDとClient Secretを設定します。Secretはソースコードやチャットに貼らないでください。
8. Authentication > URL ConfigurationのRedirect URLsに `https://barson-4.github.io/kazenone/` とローカル開発URLを追加します。
9. GitHub Pagesから登録・投稿・確認を行うには、変更した静的ファイルをGitHubへpushします。

## 確認者アカウント削除の準備

1. 既存DBではSQL Editorで [`supabase/account-deletion-migration.sql`](supabase/account-deletion-migration.sql) を一度実行します。過去に削除済み扱いとなったハンドルネーム宛ての提出物も削除し、ハンドルネーム予約テーブルを取り除きます。
2. Edge Functionsで **Deploy a new function > Via Editor** を選び、関数名を `delete-reviewer-account` にします。
3. [`supabase/functions/delete-reviewer-account/index.ts`](supabase/functions/delete-reviewer-account/index.ts) の内容をエディターへ貼り付け、JWT検証を有効にしたままDeployします。
4. この関数はログイン中のユーザー自身だけを削除します。Supabase Edge Functionsが提供するサーバー側の `SUPABASE_SECRET_KEYS` を使い、Secret keyをブラウザーやGitHubへ置きません。
5. 削除ボタンを使う前に、SQL migrationとEdge Functionの両方をSupabaseへ適用してください。削除時はAuthユーザー削除と同じDB処理内で宛先の提出物を削除し、プロフィール削除後にハンドルネームを開放します。

## ローカルでの確認

静的ファイルをローカルWebサーバーから開きます。`file://` で直接開く代わりに、VS Code Live Serverなどを利用してください。Google認証後に戻れるよう、そのローカルURLをSupabaseのRedirect URLsに登録します。
