<p align="center"><img src="docs/icon.svg" width="64" alt=""></p>
<h1 align="center">江岸老街故事讲解智能体</h1>

[打开老街导览](https://heritage.citygenius.top/) · [数命平台总站](https://hub.citygenius.top/) · [演示视频](https://c.wss.ink/f/oupilc8i6pa)（有效至 2026 年 12 月 26 日） · [架构图](docs/architecture.png)

![江岸老街故事讲解智能体架构图](docs/architecture.png)

## 多人同时访问

最近的问答记录由访客共享，继续同一段对话可能覆盖彼此的内容。请各自点「新对话」提问，不要输入个人信息；新对话也会出现在共享记录中。

## 地图与语音导览

在地图上选择巴公房子、平和打包厂等 10 栋建筑中的一栋，打开档案，听一段讲解。可以用中英文打字或通过麦克风提问，朗读时可暂停和继续。

## 问答与出处

选择「巴公房子」，问「它是哪年建成的？」，再追问「当时用作什么？」。回答附有出处，点击可查看资料名称和发布机构。部分链接指向机构首页，可按[出处清单](docs/出处清单.md)中的标题查找原文。没有可靠记载的问题会提示「暂无确切资料」。

## 架构

[下载交互图源](docs/architecture.html)（保存后用浏览器打开）

- 前端：原生 JavaScript 和 Leaflet 显示 OpenStreetMap 地图，点击实景标记查看概览、档案与出处。
- 后端：FastAPI 通过 `/api/qa/stream` 分段返回结果；`/api/sources` 可导出 JSON、CSV 或 Markdown。
- 存储：建筑与事实卡从 JSON 导入 SQLite，结合 FTS5、Jieba 和 TF-IDF 检索。
- 模型：OpenDesign 的 `deepseek-v4.1-flash-eco` 依据检索结果组织语言。匹配讲解优先播放预制音频，新内容由 DeepSeek TTS 分段合成，语音转写用 DeepSeek ASR。

## 快速开始

准备 Python 3.12。实时问答需 `OPENDESIGN_API_KEY`，在线语音用 `DEEPSEEK_TTS_API_KEY`。仅在服务端配置；无语音凭据时无法在线合成新讲解。变量名及示例见 [.env.example](.env.example)。

```bash
bash start.sh
```

打开[本地导览](http://127.0.0.1:3052/)，可在[出处表](http://127.0.0.1:3052/?page=sources)查阅资料。

在独立副本中运行本地样题：

```bash
source .venv/bin/activate
python -m pip install "httpx>=0.27,<1"
python tests/test_item52.py
```

[网页](web/) · [接口](server.py) · [资料检索](engine/) · [测试](tests/)

## 截图

![老街地图](docs/images/01-map-main.png)

![地标档案](docs/images/04-building-detail.png)

![英文朗读](docs/images/07-en-structured-tts.png)

![传闻拒答](docs/images/02-refusal-and-map-1440.png)

![来源详情](docs/images/03-sources-drawer-1440.png)
