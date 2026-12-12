# 天水圍羽毛球場空位查詢

即時查看天水圍區康文署羽毛球場可租用時段。

資料來源：data.gov.hk 康文署開放數據（每 5 分鐘更新）

涵蓋場館：
- 天水圍體育館
- 屏山天水圍體育館
- 天瑞體育館
- 天暉路體育館

## 本地開發

```bash
npm install
npm run dev
```

開啟 http://localhost:3000

## 部署到 GitHub → Vercel

1. 建立 GitHub repo，把本專案推上去：
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Tin Shui Wai badminton court availability"
   git branch -M main
   git remote add origin https://github.com/你的帳號/tinshuiwai-badminton.git
   git push -u origin main
   ```

2. 到 [vercel.com](https://vercel.com) 登入（可用 GitHub 帳號）
3. 按 **Add New Project** → 選擇剛推上去的 repo
4. 直接 **Deploy**（Framework 會自動偵測為 Next.js，無需改設定）

完成後會得到一個 `xxx.vercel.app` 網址，之後每次 push 到 main 都會自動重新部署。

## 技術

- Next.js (App Router)
- Tailwind CSS
- 直接呼叫 LCSD 開放數據 API
