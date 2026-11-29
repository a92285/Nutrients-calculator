# 食光日誌 — 每日營養素紀錄與 AI 飲食顧問

繁體中文個人每日熱量與三大營養素（蛋白質、脂肪、碳水化合物）紀錄工具。結合多模態 AI 拍照／文字餐點拆解、人工確認微調、個人化下一餐搭配顧問與跨裝置雲端同步，同時內建「個人日常模式」與「公開展示模式（Demo Mode）」雙軌安全架構。

<!-- 部署完成後可在此放上你的 Live Demo 網址與畫面截圖 -->
<!-- **[線上 Live Demo 體驗連結](https://your-demo-url.example.com)** -->

---

## 核心功能

- **拍照／拖曳／貼上與文字快速解析**：支援手機拍照、桌機拖曳圖片或直接 `Ctrl+V` 貼上食物照片與文字備註，由後端呼叫 Gemini 多模態模型拆解單項食物與營養素明細。
- **結構化品項拆解與人工確認卡片**：AI 分析結果不直接盲存，先進入確認卡片供使用者檢視「包裝標示 / 精確克數 / 外食估算」來源分類、增刪或微調各品項克數與熱量，並即時檢核三大營養素換算一致性。
- **熱量估計尺度（寬鬆／標準／保守）**：針對未標示用油的外食份量可自訂估計尺度，包裝標示與精確克數食材則嚴格依標示計算，並與「下一餐顧問」同步套用。
- **常用食物組合預設（Food Presets）**：可將常吃固定搭配存成預設組合；輸入完全符合時免呼叫 AI 直接秒速帶入，與其他食物混搭時則自動提供精準基準給模型加總。
- **下一餐智慧搭配顧問**：依據當日剩餘熱量、蛋白質／脂肪／碳水缺口與已吃餐點，生成 3 組台灣常見（超商／外食／自煮）具明確份量的搭配方案，一鍵帶入確認卡片。
- **七日趨勢與跨裝置同步**：提供每日進度儀表板與近七日達標統計；支援純本機 `localStorage` 免登入即用，設定 Firebase 後即可用 Google 帳號跨裝置即時同步。

---

## 架構與工程安全亮點

```text
Browser (React + TypeScript + Tailwind CSS)
  ├── Runtime Policy Sync (GET /api/app-config)
  ├── Local-First Storage (localStorage) + Optional Firebase Auth / Firestore
  └── HTTPS POST (/api/analyze-food, /api/meal-advice)
         │
         ▼
Express Backend Proxy (server.ts)
  ├── Demo Mode Guard (DEMO_MODE=true)
  │     ├── Sliding-Window IP Rate Limiter (每分鐘 + 每日上限, HTTP 429 + Retry-After)
  │     └── 強制鎖定標準模式，改用獨立 DEMO_GEMINI_API_KEY
  ├── Gemini Routing Engine (src/server/geminiRouting.ts)
  │     ├── 標準模式：gemini-4-hydrogen -> gemini-3.8-flash -> gemini-3.5-flash-lite 自動降級
  │     └── 高精度模式（僅個人模式）：gemini-4-hydrogen / gemini-4-neon
  └── Secret Redaction（所有錯誤回應皆自動遮罩 API 金鑰）
```

1. **所有 AI 金鑰嚴格隔離於後端**：前端完全不引入 `@google/genai`，也不接觸任何 Gemini API Key；後端錯誤格式化器會先遮罩金鑰再回傳訊息。
2. **雙軌運作模式（日常使用與公開作品集互不干擾）**：
   - **個人日常模式（預設 `DEMO_MODE=false`）**：使用 `FREE_GEMINI_API_KEY` 與 `PAID_GEMINI_API_KEY`，完整開放標準／高精度切換。
   - **公開展示模式（`DEMO_MODE=true`）**：強制鎖定標準模式（忽略前端傳入的 `usePaidApi: true`）、改用獨立申請的免費 `DEMO_GEMINI_API_KEY`，並啟用記憶體滑動視窗 IP 限流（預設每分鐘 5 次、每日 30 次），避免公開展示站消耗個人額度或產生付費帳單。
3. **零門檻啟動與彈性 Firebase 載入**：前端優先讀取 `VITE_FIREBASE_*` 環境變數，若未設定則自動回退至本地 `firebase-applet-config.json`；兩者皆未設定時自動切換為純本機體驗模式，下載程式碼即可直接啟動不報錯。
4. **強化版 Firestore 安全規則**：`firestore.rules` 採全域預設拒絕（Default-Deny）、驗證電子郵件與擁有者隔離（`request.auth.uid == userId`）、欄位白名單（零 PII 儲存）與數值上下界檢查，並附帶自動化測試案例。

---

## 技術棧

- **前端**：React 19、TypeScript、Vite、Tailwind CSS v4、Lucide Icons
- **後端**：Node.js、Express、`tsx`、`@google/genai` SDK
- **資料與認證（選填）**：Firebase Authentication（Google 登入）、Cloud Firestore（嚴格 Security Rules）、瀏覽器 `localStorage` 離線／訪客模式
- **測試與品質**：Node 內建 `node:test` 單元測試（營養計算、模型路由與降級、Demo 限流器）、TypeScript 嚴格型別檢查、`@firebase/eslint-plugin-security-rules`

---

## 快速開始（本機開發）

### 1. 安裝相依套件

```bash
npm install
```

### 2. 建立環境變數檔 `.env`

```bash
cp .env.example .env
```

編輯 `.env`，至少填入一組免費 Gemini API Key 即可啟動（不需先設定 Firebase 就能完整體驗）：

```env
# 個人開發／日常模式
DEMO_MODE=false
FREE_GEMINI_API_KEY=你的免費_Gemini_API_Key
# PAID_GEMINI_API_KEY=（選填，開啟高精度模式時需要）
```

若要在本機模擬**公開展示模式（Demo Mode）**：

```env
DEMO_MODE=true
DEMO_GEMINI_API_KEY=另外申請的獨立免費_Gemini_API_Key
DEMO_RATE_LIMIT_PER_MIN=5
DEMO_RATE_LIMIT_PER_DAY=30
```

### 3. 啟動開發伺服器

```bash
npm run dev
```

開啟瀏覽器前往 `http://localhost:3000`。

### 4. 執行測試與建置檢查

```bash
# 執行後端路由、限流器與營養計算單元測試
npx tsx --test src/server/demoGuard.test.ts src/server/geminiRouting.test.ts src/server/foodAnalysisCalc.test.ts src/utils/nutrition.test.ts

# TypeScript 型別檢查與正式版建置
npm run lint
npm run build
```

---

## 部署指南：個人日常版 vs. 公開作品集 Demo 版

本專案支援以**同一份程式碼**部署到兩個獨立環境（如 Google Cloud Run、Render、Railway）：

| 環境變數 | 個人日常環境 | 公開作品集 Live Demo |
|---|---|---|
| `DEMO_MODE` | `false`（或不填） | `true` |
| `FREE_GEMINI_API_KEY` | 個人免費 Key | 不需填寫 |
| `PAID_GEMINI_API_KEY` | 個人付費 Key（選填） | **不要填寫** |
| `DEMO_GEMINI_API_KEY` | 不需填寫 | 另外申請的獨立免費 Key |
| `DEMO_RATE_LIMIT_PER_MIN` | 不適用 | `5`（可自訂） |
| `DEMO_RATE_LIMIT_PER_DAY` | 不適用 | `30`（可自訂） |
| `VITE_FIREBASE_*` | 填入個人 Firebase 專案（或保留本地設定檔） | **建議留空**（純本機免登入體驗，免設定白名單網域） |

建置與啟動指令（雲端平台設定）：

- **Build Command**：`npm run build`
- **Start Command**：`npm run start`

---

## 上傳 GitHub 前的安全檢查清單

`.gitignore` 已預先排除 `.env*` 與 `firebase-applet-config.json`，推送至公開 GitHub 前建議執行一次確認：

```bash
git status
```

確認待提交清單中**不包含**：
- `.env` / `.env.local`
- `firebase-applet-config.json`（只會提交不含真實資料的 `firebase-applet-config.example.json`）
- `.aistudio/` 暫存目錄
