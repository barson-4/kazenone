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

1. 「字幕を確認する」からアカウントを登録します。
2. 登録したハンドルネームを投稿者へ伝えます。
3. メール確認を求められた場合は、メール内のリンクを開いてからログインします。

## 運用メモ

- アカウントと投稿内容はSupabaseプロジェクトに保存されます。
- 投稿者の登録やログインは不要です。投稿先の確認者名で、確認者の受信箱を振り分けます。
- 確認者の閲覧・更新・削除はデータベースのRow Level Securityで制限します。
- 既存のローカル試作データはSupabaseへ自動移行されません。ブラウザー内に残り、Supabaseには送信されません。
- `supabase-config.js` にあるProject URLとPublishable keyはブラウザー用の公開情報です。Secret key、`service_role` key、Database passwordはソースコードへ入れないでください。

## Supabaseプロジェクトの準備

1. Supabaseでプロジェクトを作り、プランはFreeを選びます。
2. DashboardのSQL Editorで [`supabase/schema.sql`](supabase/schema.sql) を実行します。テーブル、認証プロフィール作成トリガー、RLS、API権限を設定します。
3. AuthenticationのURL Configurationで、Site URLを `https://barson-4.github.io/kazenone/` に設定します。ローカルで登録確認メールを使う場合は、利用する開発用URLもRedirect URLsに追加します。
4. Project URLとPublishable keyを `supabase-config.js` に設定します。Secret keyは使いません。
5. GitHub Pagesから登録・投稿・確認を行うには、変更した静的ファイルをGitHubへpushします。

## ローカルでの確認

静的ファイルをローカルWebサーバーから開きます。`file://` で直接開く代わりに、VS Code Live Serverなどを利用してください。認証メールのリンクで戻れるよう、そのローカルURLをSupabaseのRedirect URLsに登録します。
