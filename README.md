# 節拍小屋 · Chiikawa 拍子機

一個可愛風格的 H5 拍子機（Metronome），單頁應用、無需建置、開啟 `index.html` 即用。

## 功能

- **速度 40–208 BPM**：滑桿、加減鈕（行動裝置長按連續調整）、點拍測速（Tap Tempo），播放中即時生效，並顯示對應速度術語（Largo → Prestissimo）
- **三種聲音開關**：
  - 節拍聲 —— 木魚風格噠噠聲，每拍響
  - 音調聲 —— 柔和正弦音高（普通拍 G5、重拍 C6）
  - 重音鈴 —— 每小節第一拍的鈴聲（基頻 + 泛音衰減）
- **拍號選擇**：2／3／4／6 拍，重音鈴與節拍指示點連動
- **角色動畫**：SVG 小白熊隨節拍跳動（重拍跳更高、張嘴、星星閃爍），平時隨機眨眼；點擊角色可試聽
- **無外部音檔**：所有聲音由 Web Audio API 即時合成，使用前視排程器（lookahead scheduler）保證節拍精準
- 設定（BPM／拍號／開關）自動保存於 `localStorage`
- 支援 `prefers-reduced-motion`、鍵盤操作（空白鍵播放／停止）、觸控友善（≥44px 目標）

## 本地開發

```bash
npm install
npm run dev        # vite dev server
```

不裝依賴也可以：直接用任意靜態伺服器（或瀏覽器）開啟 `index.html`。

## 結構

```
index.html      # 全部 UI 與樣式（單頁）
src/main.js     # 音訊引擎、排程器、動畫、互動邏輯
```

## 技術

純前端：原生 HTML/CSS/JS（ES Module），Web Audio API，Vite（僅作為開發伺服器）。字體：M PLUS Rounded 1c（Google Fonts）。
