# 樂研社社課報名

免登入即可瀏覽課程和報名（付款回報與狀態信需執行 `supabase/008-payment-report.sql`）；公開名單只顯示單位與英文名。社員可用 Email 自助取消未繳費的報名；幹部用 `admin.html`（共用密碼）管理。依序再執行 `supabase/003-admin.sql`，然後在 SQL Editor 執行 `select public.set_admin_password('至少4字');`（先執行過 `007-lockout.sql`：連錯 5 次鎖 15 分鐘）。建好資料庫後再執行 `supabase/002-no-login.sql`（下方 Google 登入步驟已不需要）。前端在 `docs/`（無需 build），資料在 Supabase。

## 上線步驟

1. supabase.com 建立專案（Region 選 Tokyo 或 Singapore）。
2. SQL Editor 依序執行 `supabase/schema.sql`、`supabase/courses.sql`。
3. 複製 `supabase/private.example.sql` 為 `supabase/private.sql`，填幹部 email、畢業生 email、匯款帳號，再執行。此檔不進 git。
4. Google Cloud Console 建立 OAuth Client（Web），redirect URI 填 Supabase「Auth > Providers > Google」頁面顯示的 callback URL；把 Client ID/Secret 貼回該頁。
5. Supabase「Auth > Providers」關閉 Email。
6. 把 Project URL 與 anon key 填入 `docs/config.js`，push。
7. GitHub「Settings > Pages」已設為 `main` 分支的 `/docs`，push 即自動部署。網址：https://jackycheung0408.github.io/music-club-signup/
8. Supabase「Auth > URL Configuration」的 Site URL 與 Redirect URLs 填網站網址。

公司網域寫在 `supabase/schema.sql` 的 `is_member()`。

## 每季開新課

在 Supabase Table Editor 的 `courses` 新增列；舊課把 `is_open` 改成 false。

## 測試

    cd test && npm install && npm test
