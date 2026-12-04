# 本機資源包（自己換圖／音效／名稱）

遊戲入面所有角色動作圖、64×64 卡圖、怪物、特效、10 款音效 + 4 首 BGM、以及 12 角色／16 寵物／33 階級顯示名稱，都可以完全喺自己部機自由替換（絕不上傳至 GitHub）。冇換嘅就用內置原創高精圖繪與合成音效。

## 兩種換法
1. **只係自己部機（三個分頁）**：遊戲大廳 →「🎨 資源」：
   - **🖼 圖片與精靈表**：支援動作精靈表（PNG + `atlas.json`）或**批量自動檔名配對單圖**（如 `blaze.png`、`fire_sword.png`、`pet_fox.png`、`rank_12.png`），存於本機 IndexedDB（`eb_art`），撳「還原」就變返內置。
   - **🔊 音效與音樂**：支援本機 WAV / MP3 / OGG 替換 10 種音效與 4 首 BGM（附即時試聽按鈕），存於本機 IndexedDB（`eb_audio`）。
   - **✏️ 自訂名稱**：直接修改 12 角色、16 寵物及 33 階級名稱（支援 JSON 匯出／匯入），僅儲存於本機存檔 `eb_save_v1`。
2. **放上 GitHub，全部人都見到**：
   - 開資料夾 `art/角色名/`（角色名用下面嘅英文 id），放 `sheet.png` 同 `atlas.json`
   - 喺 `art/manifest.json` 嘅 `packs` 加個 id，例如 `{ "packs": ["blaze", "fx"] }`
   - 兩樣都有嘅話，手機自己匯入嗰份優先

## 英文 id
| 角色 | id | 怪物 | id |
|---|---|---|---|
| 烈仔 | blaze | 史萊姆 | slime |
| 火花 | spark | 蝙蝠 | bat |
| 熾影 | ember | 菇菇射手 | shroom |
| 泡泡 | bubble | 石巨人 | golem |
| 霜霜 | frost | 元素魔王 | boss |
| 滄瀾 | tide | 木人 | dummy |
| 飛翼 | gale | 骷髏兵 | skel |
| 小颯 | swirl | 骷髏弓手 | skel_archer |
| 凌霄 | zephyr | 骷髏騎士 | skel_knight |
| 岩爺 | rock | 石像鬼首領 | gargoyle |
| 蕾蕾 | thorn | 古樹精魔王 | treant |
| 玄盾 | titan | 炎龍領主 | dragon |
| | | 特效 | fx |

## 最易嘅做法：由範本開始
「🎨 美術」→「匯出範本」會出兩個檔：`角色名-sheet.png`（現有美術，每格 96×96）同 `角色名-atlas.json`（每格喺邊）。喺 PNG 上面照住格仔畫，**格仔位置同大細唔好郁**，再匯入就得。改名做 `sheet.png`、`atlas.json` 就可以放上 GitHub。

## atlas.json 格式
```json
{
  "id": "blaze",
  "image": "sheet.png",
  "scale": 1,
  "shadow": true,
  "actions": {
    "idle": { "fps": 4, "frames": [ [ [0,0,96,96,48,82], …一共 8 個方向… ], …下一格… ] },
    "melee": { "fps": 10, "frames": [ … 7 格 … ] }
  }
}
```
- 每一格（frame）＝ 8 個方向嘅框，次序：**0 右、1 右上、2 上、3 左上、4 左、5 左下、6 下、7 右下**
  - 只畫 5 個方向都得：次序「右、右上、上、下、右下」，左邊 3 個自動左右反轉
  - 唔分方向：每格只寫 1 個框（加 `"flipOne": true` 就面向左邊時反轉）
- 每個框 `[x, y, 闊, 高, 腳底x, 腳底y]`：前 4 個係喺 PNG 入面嘅位置；後 2 個係框入面角色腳底（或者特效中心）嘅位置
- `scale`：放大倍數（1 = 1 像素對 1 個遊戲單位，角色大約 64 高）
- `shadow`：`false` 就唔畫遊戲自己嘅影（你張圖自己有影嘅話）

## 角色動作（冇畫嘅動作會用相近嘅代替）
| 動作 | 幾時用 | 範本格數 | 點樣揀格 |
|---|---|---|---|
| idle | 企定 | 4 | 跟時間循環（fps） |
| walk | 行 | 6 | 跟步數 |
| run | 跑（搖桿推到盡／A 鍵） | 6 | 跟步數 |
| melee | 近攻 | 7 | 跟出招進度（原作 7 格，第 3 至 6 格出手） |
| shot | 遠攻 | 4 | 跟出招進度（一半時放出） |
| magic | 魔法 | 4 | 跟出招進度 |
| skill | 技能 | 4 | 循環 |
| guard | 防禦 | 2 | 第 1 格擋緊、第 2 格收招 |
| hurt | 被打 | 2 | 跟時間 |
| down | 彈上半空、倒地、KO | 3 | 跟時間 |

怪物動作：idle、walk、attack、hurt、down（可以唔分方向）。

## 特效（id = fx）
`spark` 擊中火花、`slash` 斬痕、`ring` 衝擊圈、`muzzle` 槍口火光、`guard` 防禦、`boom` 爆炸、`meteor` 隕石、`tornado` 龍捲風、`spike` 地刺、`shot_子彈種類`（fireball、flame、bubble、needle、blade、whirl、rock、thorn、lance、mon、mine）。
- 每格只寫 1 個框，`[x, y, 闊, 高, 中心x, 中心y]`
- `"rotate": true`：跟方向轉（子彈、火花、斬痕）；子彈畫向右
- `"blend": "lighter"`：發光疊加；`"size"`：遊戲預設大細（會跟住縮放）
