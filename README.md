<div align="center">

<h1>antigravity-zh-tw</h1>

<p><strong>Google Antigravity 台灣繁體中文介面、模型額度、用量分析與即時工作階段統計工具包</strong></p>

<p>
  <a href="#快速安裝">快速安裝</a> ·
  <a href="#windows-一鍵安裝推薦">Windows 一鍵安裝</a> ·
  <a href="#按需安裝與常用指令">按需安裝</a> ·
  <a href="#自訂與解除安裝">自訂與卸載</a> ·
  <a href="#致謝與授權條款">致謝與授權</a> ·
  <a href="#english-overview">English</a>
</p>

<p>
  不修改 Antigravity 安裝檔本體，透過本機 CDP 即時注入。<br>
  預設保留 Antigravity 原生字體與行內程式碼配色，並提供 Windows 一鍵安裝／卸載批次檔與設定頁一鍵熱更新。
</p>

<p>
  <a href="https://github.com/c112147133-sudo/antigravity-zh-tw/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/c112147133-sudo/antigravity-zh-tw/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Antigravity&message=2.30.x%20~%202.38.0%2B&color=2B7FFF&labelColor=363636" alt="Antigravity 2.30.x ~ 2.38.0+">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=platform&message=Windows%20%C2%B7%20macOS%20%C2%B7%20Linux&color=4B5563&labelColor=363636" alt="Windows · macOS · Linux">
  <img src="https://img.shields.io/static/v1?label=version&message=v1.5.2&color=2B7FFF&labelColor=363636" alt="version v1.5.2">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

## 繁體中文版核心特色

- **完整台灣繁體中文在地化**：基於 OpenCC `s2twp` 並針對台灣開發用語精修，涵蓋 `2,379` 組主介面與原生右鍵選單詞條、懸停統計卡片、用量分析頁面（`zh-TW` 的 `萬`／`億` 單位格式）與設定面板，同時保留英文模型名稱、專案名與分支名不誤翻。
- **預設保留原生字體與色彩**：預設將 `modules.theme` 設為 `false`，不會覆寫 Antigravity 原生深色／淺色字體、字級、粗細與行內程式碼色彩；若想體驗 Codex 晝夜配色，仍可在設定面板一鍵開啟。
- **Windows 一鍵批次檔防呆**：內建純 ASCII 撰寫的 `install_tw.bat` 與 `uninstall_tw.bat`，支援放置於中文路徑資料夾；若偵測不到 Node.js（或版本低於 `22.13.0`），可引導透過 Windows 內建 `winget` 一鍵安裝 LTS 版，並以四階段進度條完成建置、安裝、健康檢查與即時視窗驗證。

| 模組 | 核心功能 | 本版預設狀態 |
| :--- | :--- | :--- |
| **繁體中文介面與右鍵選單** | 內建 `2,379` 組台灣用語詞條，涵蓋主介面、Swarm 看板與 Electron 原生右鍵選單，`WeakMap` 原地更新且關閉即還原英文 | **預設開啟** |
| **即時工作階段狀態與用量統計** | 對話底部四態狀態圓點、一／二級懸停統計面板（`tok/s`、上下文占比、快取命中率）與每輪統計，支援分屏多對話與可選 SSH Remote | **預設開啟** |
| **模型額度（面板 + 側邊欄）** | 顯示 `5h` / `7d` 剩餘額度與重置時間，提供多種顯示樣式；開啟用量分析後點選側邊欄額度可直接跳轉 | **預設開啟** |
| **原生設定面板與熱更新** | 嵌入 **系統設定 → Codex 佈景主題**，即時熱重載至 `user/config.json`，支援從本倉庫檢查並一鍵更新 | **預設內建** |
| **Codex 晝夜佈景主題與自訂字型** | 純白（`codex-pure-white`）／炭灰（`codex-dark`）配色與本機字型分區指定 | **預設關閉**（保留原生字體，可按需開啟） |
| **用量與分析** | 檢視本機或 SSH 主機的 Token 總覽、每日趨勢、分時／日曆熱力圖、模型／專案分布與逐筆請求紀錄 | **預設關閉**（按需開啟） |
| **側欄活動檢視（Activity View）** | 按 `Ctrl+Alt+U` / `⌥⌘U` 切換，將待處理、異常、未讀與執行中對話置頂並按日期分組 | **預設關閉**（按需開啟） |
| **輸入框下一句預測** | 回覆結束後於空輸入框顯示 Ghost Text，按 `Tab` / `→` 補全 | **預設關閉**（按需開啟） |

---

## 快速安裝

> **前置需求**：**Node.js >= 22.13.0**（使用內建 `node:sqlite`，無需額外 `npm install`）與 Google Antigravity（`2.30.x` ~ `2.38.0+`，支援 Windows / macOS / Linux）。
> 檔案部署至 `~/.gemini/antigravity/codex-theme`，**不修改 Antigravity 原始安裝檔**。

### Windows 一鍵安裝（推薦）

1. 點選本倉庫右上角 **Code → Download ZIP** 解壓縮，或執行：
   ```bash
   git clone https://github.com/c112147133-sudo/antigravity-zh-tw.git
   ```
2. 進入資料夾，直接**雙擊執行 `install_tw.bat`**（不需系統管理員權限，路徑含中文字元亦可正常執行）。
3. 腳本會自動檢查 Node.js 版本（若未安裝或版本過舊，會詢問是否透過 Windows 內建 `winget` 一鍵安裝 LTS 版），接著依序建置清單、安裝常駐服務、執行 `doctor` 健康檢查並驗證目前視窗。
4. 若先前已在未啟用 CDP 除錯埠的狀態下開啟 Antigravity，依提示**關閉並重新啟動 Antigravity 一次**即可生效。

> **若先前曾安裝過原作者的簡體中文版**：
> 安裝器預設會保留 `~/.gemini/antigravity/codex-theme/user/config.json`，因此原本開啟的佈景主題設定會被保留。若想套用本版的「保留原生字體」預設設定，可在安裝後到 **系統設定 → Codex 佈景主題** 關閉「Codex 晝夜佈景主題」，或改執行：
> ```bash
> node install.mjs install --sync-user
> ```

### macOS / Linux（或 Windows 命令列）安裝

```bash
git clone https://github.com/c112147133-sudo/antigravity-zh-tw.git
cd antigravity-zh-tw
node install.mjs install
node --disable-warning=ExperimentalWarning install.mjs doctor
```

### AI 一鍵安裝

將下方提示詞直接貼給 Antigravity、Claude Code、Codex 或 Cursor：

> 請讀取 `https://github.com/c112147133-sudo/antigravity-zh-tw.git`，使用 `git clone --depth=1 --filter=blob:none --sparse` 拉取核心檔案（參考倉庫內的 `SKILL.md`，跳過 `assets/` 與 `tests/`；如需只安裝部分功能可追加 `--only` 參數），執行 `node install.mjs install`、`node --disable-warning=ExperimentalWarning install.mjs doctor` 與 `verify` 完成安裝並確認即時注入正常。

---

## 按需安裝與常用指令

透過 `--only` 可從 `i18n`、`metrics`、`fixes`、`theme`、`suggest`、`activity`、`analytics` 自由組合：

```bash
# 範例：僅啟用繁體中文介面與即時統計，完全不安裝佈景主題樣式
node install.mjs install --only i18n,metrics
```

<details>
<summary>展開：常用維運、更新、回滾與驗證指令</summary>

| 指令 | 用途 |
| :--- | :--- |
| `install_tw.bat`（Windows） | 四階段一鍵建置、安裝、健康檢查與即時視窗驗證 |
| `uninstall_tw.bat`（Windows） | 一鍵停止背景常駐程式、移除自啟動並還原英文原生介面 |
| `node install.mjs install [--only <features>] [--minimal] [--sync-user]` | 部署外掛並註冊系統背景自啟服務 |
| `node install.mjs update [--check]` | 從本倉庫檢查並執行 SHA-256 校驗熱更新（自動備份 `core.prev/`，保留 `user/`） |
| `node install.mjs relaunch` | 以 `--remote-debugging-port=0` 重啟 Antigravity 並驗證注入 |
| `node --disable-warning=ExperimentalWarning install.mjs doctor` | 檢查 Node 版本、CDP 埠、`core/manifest.json` 雜湊與即時視窗狀態 |
| `node --disable-warning=ExperimentalWarning install.mjs verify [--safe-mode]` | 執行單次注入驗證；`--safe-mode` 略過 `user/` 自訂腳本以便排錯 |
| `node install.mjs rollback` / `uninstall` | 回滾至上一版 `core/` 備份 / 停止服務並還原英文介面與原生樣式 |
| `node install.mjs build-manifest` | 修改 `core/` 後重建 SHA-256 雜湊清單 |
| `npm run check` / `npm test` | 檢查所有 `.mjs` 與前端組裝腳本語法，並執行單元與衛生測試 |

</details>

---

## 自訂與解除安裝

### 個人設定熱重載（免重啟）
所有個人化檔案皆位於 `~/.gemini/antigravity/codex-theme/user/`，修改後約 2–3 秒自動熱重載且升級時不會被覆蓋：
- `user/config.json`：各模組開關與顯示偏好（也可直接在設定頁切換）。
- `user/i18n.override.json`：追加或覆蓋個人偏好的翻譯詞條。
- `user/custom.css` / `user/custom.js`：自訂額外樣式或腳本。

### 解除安裝
- **Windows**：直接雙擊執行 **`uninstall_tw.bat`**，並重新開啟一次 Antigravity 即可完整還原。
- **macOS / Linux / 命令列**：執行 `node install.mjs uninstall`。
- 解除安裝會停止背景常駐程式、移除開機自啟項目與 CDP 啟動參數，並保留 `user/` 與 `backups/` 以防誤刪；若需徹底清除，手動刪除 `~/.gemini/antigravity/codex-theme` 即可。

---

## 致謝與授權條款

本專案為台灣繁體中文在地化與預設設定微調版本，改編自 [nkjDSLcvanv/antigravity-codex-theme](https://github.com/nkjDSLcvanv/antigravity-codex-theme)（MIT License），特此致謝原作者與社群貢獻者（`@isdou`、`@xiaoxiami-zyx`、`@chunbin1`、`@tz8899`、`@Fly-Pluche`、`@buaazp`、`@zjp007` 等）。

早期 CDP 注入、`WeakMap` 原地文字替換與 SQLite 讀取方案亦參考 [Anarcadia/chuanban-antigravity-theme-patch](https://github.com/Anarcadia/chuanban-antigravity-theme-patch)（MIT）。

本專案依 [MIT License](LICENSE) 開源，完整保留原始版權聲明。

---

## English Overview

`antigravity-zh-tw` is a Traditional Chinese (Taiwan, `zh-TW`) localization and telemetry toolkit for Google Antigravity (`2.30.x` – `2.38.0+`), adapted from `antigravity-codex-theme` without modifying the application bundle.

- **Full `zh-TW` localization**: `2,379` UI and native context-menu entries, localized telemetry tooltip cards, and `zh-TW` compact number formatting (`萬` / `億`) in Usage & Analytics.
- **Native font & code colors preserved by default**: `modules.theme` defaults to `false` so Antigravity's native typography and colored inline code badges stay untouched (the Codex light/dark theme remains toggleable in Settings).
- **Windows one-click scripts**: Pure-ASCII `install_tw.bat` and `uninstall_tw.bat` with automatic Node.js `>= 22.13.0` checks and Unicode path safety.
- **Cross-platform**: Supports Windows, macOS, and Linux under the MIT License.
