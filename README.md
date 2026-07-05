# 單字卡

一個極簡的靜態單字卡網站，適合放在 GitHub Pages 上使用。網站會讀取 Google Apps Script API，從 Google Sheet 取得 worksheet 清單與單字資料，並轉成可翻面的背誦卡片。

## 功能

- 手機優先的黑白灰介面
- 可直接切換 Google Sheet 裡的 worksheet，例如 `D1`、`D2`
- 點卡片或按「翻面」查看中文
- 支援上一張、下一張、再背、我會了
- 切換 worksheet 時有 loading 狀態
- 背誦紀錄存在瀏覽器的 `localStorage`

## 資料來源
在 [app.js](./app.js) 裡可以修改：

```js
const SCRIPT_URL = "你的 Apps Script Web App URL";
```

## API 格式

取得 worksheet 清單：

```text
GET /exec?action=getSheets
```

回傳格式：

```json
{
  "status": "success",
  "sheets": ["D1", "D2"]
}
```

取得指定 worksheet 的單字：

```text
GET /exec?sheet=D1
```

回傳格式：

```json
{
  "status": "success",
  "sheet": "D1",
  "total": 127,
  "data": [
    {
      "id": 1,
      "word": "application form",
      "chinese": "申請書"
    }
  ]
}
```

