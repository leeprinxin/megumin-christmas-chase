# 抓住麋鹿惠惠！（Catch Megumin!）

9:16 手機網頁遊戲，使用提供的角色設定圖，搭配繪製的聖誕客廳場景。免安裝前端依賴。

## 線上部署與代管紀錄

- **線上遊玩（Netlify）**：<https://megumin-christmas-chase.netlify.app>
- **GitHub 儲存庫**：<https://github.com/leeprinxin/megumin-christmas-chase>
- **打包與更新**：執行 `npm.cmd run build` 產生乾淨靜態目錄 `dist/` 後，上傳至 Netlify Deploys 即可無痛覆蓋更新。

## 開啟遊戲

```powershell
npm.cmd start
```

瀏覽器開啟 <http://localhost:5173>。Windows 也可以執行 `start-game.cmd`。

手機與電腦連上相同 Wi-Fi 後，使用 `http://電腦的區域網路IP:5173`。開發伺服器監聽所有網路介面，手機連線仍受電腦防火牆與 Wi-Fi 隔離設定影響。請只在可信任的區域網路執行。正式發布時，將 `index.html`、`src/`、`assets/`、`models/live2d.json` 放到靜態網站主機即可。

## 玩法

- 場景共有 12 個獨立禮物物件（位置隨機分布，含 PS5、RTX 5090、HUAWEI Mate XT 三樣大禮），採無上限正計時，勝負完全由捕獲次數與是否守住禮物決定。
- 惠惠開場與每次回場都會從場景外隨機左右進場（首次進場較慢），並隨機挑選地上禮物。移動過程包含假動作停頓、1～3 步小移折返與快慢變速。
- 惠惠隨機花 0.9～1.5 秒拾取（每被抓一次縮短 0.1 秒，最短 0.8 秒），接著加速帶出畫面；完全離場才扣除該份禮物，0.3 秒後從場外返回。
- 離場前成功拔河可搶回手上禮物放回原位，捕獲成功後惠惠會先退回場外，再重新進場。
- 在畫面或底部按鈕上**按住向上滑動**拋出套索（飛行 0.95 秒，落空收繩 1.5 秒），抵達時以惠惠實際位置判定。
- 套中後連點下方按鈕或場景拔河，力氣條拉滿算成功捕獲，累積 3 次獲勝。
- 每次拔河最長 6 秒，後續回合惠惠移動更快（每捕獲一次 +20%）、拉力更大，第三次拔河稍微放寬。所有難度數值集中在 `src/game.js` 的 `CONFIG`，可直接調整。
- 成功結局依三樣大禮是否保住分為 4 種（全保住、缺 PS5、缺 RTX 5090、缺 HUAWEI Mate XT），失敗則為偷光禮物結局；結算卡片支援半透明顯示與一鍵隱藏欣賞完整插圖。
- 桌面支援方向鍵瞄準、空白鍵拋索與連點、Esc 暫停。
- 切換分頁會自動暫停，需手動繼續。背景音樂（`assets/bgm.mp3`）與音效預設開啟，右上角按鈕可一起關閉音樂、音效與震動。

## 角色動畫與 Live2D 交付狀態

目前可以直接玩的角色使用自製 Canvas 三角網格與七根階層式骨骼，包含呼吸、移動、頭部擺動、鹿角、四肢、尾巴、禮物晃動、眨眼與拔河掙扎。

**本專案尚未包含官方 Live2D `.moc3` 模型。** 原始素材只有平面圖片，環境也沒有 Cubism Editor。官方模型必須在 Cubism Editor 建立參數與變形器後匯出，不能把 PNG 或自訂 JSON 改副檔名當成模型。

已完成的 Live2D 製作素材放在 `models/huihui-source/`。

| 檔案 | 內容 |
| --- | --- |
| `huihui-layered.psd` | 可供 Cubism 匯入的 10 層 RGBA PSD |
| `parts/` | 禮物、雙眼、雙鹿角、頭部、尾巴、前臂、後腿與身體的透明 PNG |
| `rig.json` | 骨骼支點、父子關係與建議的 Cubism 參數範圍 |
| `motions/idle.motion3.json` | 呼吸、擺頭與眨眼動作 |
| `motions/struggle.motion3.json` | 拔河掙扎動作 |
| `motions/caught.motion3.json` | 捕獲反應動作 |

PSD 是原圖的可見區域拆層，遮擋區域尚未補畫。正式製作大幅轉頭、關節轉動時需要補畫，閉眼也需要在 Cubism 建立對應變形。動作檔需配合已建立同名參數的模型。`rig.json` 是本專案的來源設定，Cubism 不會自動匯入它。

### 官方 Cubism 模型接入

`src/live2d.js` 已實作 Cubism Web 模型載入與遊戲參數控制，但官方模型分支尚未能以惠惠模型實測。

1. 將匯出的 `huihui.model3.json`、`.moc3` 與貼圖放入 `models/huihui/`，維持模型內部相對路徑。
2. 按照各套件授權放入 Cubism Core、PixiJS 6.x、pixi-live2d-display 0.4.x 的 Cubism 4 瀏覽器建置，對應 `models/live2d.json` 的三個載入路徑。
3. 在 `models/live2d.json` 將 `enabled` 改為 `true`，調整模型縮放比例。預設使用常見的 `ParamAngleX`、`ParamAngleZ`、`ParamBodyAngleX`、`ParamBreath`、雙眼開合參數。

官方模型載入失敗會顯示提示並保留目前的骨骼動畫角色。預設模式完全使用本地資源，不依賴 CDN。

## 檔案結構

```text
index.html                 手機介面與操作按鈕
src/game.js                狀態機、碰撞、拔河與勝負判定
src/rig.js                 階層骨骼、權重與三角網格變形（遊戲、封面、結局）
src/renderer.js            角色、套索、準星、粒子與雪花
src/main.js                觸控、鍵盤、介面與暫停控制
src/live2d.js              官方 Cubism 可選載入器
src/audio.js               本地生成音效
assets/room.webp           聖誕客廳場景（取自 room-reference.jpeg）
assets/how-to-play.webp    玩法說明圖（點擊可放大）
assets/ending-*-huihui.webp 結局角色（去背）
assets/ending-*-bg.webp     結局背景
scripts/                   角色去背與分層 PSD 匯出工具
tests/                     邏輯、骨架與瀏覽器測試
```

## 驗證

```powershell
npm.cmd test
python tests/browser_smoke.py
python tests/browser_edges.py
python tests/browser_gifts.py
```

瀏覽器測試需先啟動遊戲伺服器，並具備 Python Playwright 與 Chrome。涵蓋模擬觸控三次捕獲、勝利畫面、暫停、重玩、音效切換與五種視窗尺寸。另測試鍵盤操作、禮物被偷光的結局、暫停時計、Live2D 載入失敗回退與角色素材缺失提示。禮物測試檢查每幀實際繪製的物件數量、拾取與攜帶、完全離場、再次進場及放慢的套索飛行。測試截圖與結果寫入 `artifacts/`。尚未在實體手機或 Safari 驗證。

重建圖片與 PSD 的工具使用 Pillow、NumPy 與 OpenCV。

```powershell
python scripts/prepare_assets.py
python scripts/export_live2d_sources.py
python scripts/prepare_cover.py
python scripts/prepare_endings.py
```

封面角色使用 `00126-3266869361-Photoroom.png` 的手動去背。結局角色使用 `00022-499449663CC-Photoroom.png`（勝利，含禮物箱）與 `00013-1619399923-Photoroom.png`（失敗）的手動去背；檔案不存在時 `prepare_endings.py` 會改用 OpenCV GrabCut 自動去背。

這些 Python 工具只在重建素材時需要。遊戲執行僅需靜態檔案。

## 素材來源

- 遊戲方向依照提供的 `Gemini_Generated_Image_5oaig05oaig05oai.jpeg`。
- 角色取自提供的 `角色設定圖/Gemini_Generated_Image_s8jcj5s8jcj5s8jc.jpeg`。
- 客廳、介面、繩索、特效與音效由本專案製作。
- Cubism 製作與匯出格式可查閱 <https://docs.live2d.com/>。
