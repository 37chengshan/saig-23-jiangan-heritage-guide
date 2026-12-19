<p align="center"><img src="docs/icon.svg" width="64" alt=""></p>
<h1 align="center">江岸老街故事讲解智能体</h1>

**评测口径**：20 道题与 5 条拒答为本地自测，不是盲测。离线脚本检查实体、语言、关键词和引用；在线脚本用“暂无确切资料”等短语判定拒答，不代替人工史实审核。线上回答是否调用模型取决于服务配置。

在江岸老街点一栋建筑，听一段讲解，再顺着回答里的出处回查史料。

[▶ 在线体验](https://heritage.citygenius.top/) · [🏠 数命平台总站](https://hub.citygenius.top/) · ▶ 演示视频：待补

## 对照赛题

| 要求 | 实现方式 | 状态 |
| --- | --- | :---: |
| 覆盖 10 栋老建筑的问答，支持语音 | 地图上可选 10 栋建筑，支持麦克风提问、预录讲解与在线朗读。 | ✅ |
| 每条史实标出处，没把握就说“暂无确切资料” | 资料不足时提示「暂无确切资料」。15 张事实卡均有引用，但部分链接只到发布机构首页，需按标题复查。 | ⚠️ |
| 中英文都可 | 建筑资料和问答支持中英文，讲解可暂停、继续。 | ✅ |

### 验收标准

| 标准 | 分值 | 实测证据 |
| --- | ---: | --- |
| 导师 20 问答对 ≥17 问 | 35 | `python tests/test_item52.py` 对 20 道老街样题设 ≥17 的断言，现场题尚需导师验证。 |
| 每条史实有出处 | 30 | [语料](data/old_street_corpus.json) 的 15/15 张事实卡含引用；[出处清单](docs/出处清单.md) 可逐条对照。 |
| 不编造 | 20 | [缺乏依据时拒答](docs/images/02-refusal-and-map-1440.png)。再试问未记载的私人逸事，核对是否拒答。 |
| 说明完整 | 15 | [一页说明](docs/一页说明.md)、[资料后台](docs/images/06-admin-sources.png) 和下方启动步骤。 |

## 架构

![江岸老街故事讲解智能体架构图](docs/architecture.png)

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

打开 [本地页面](http://127.0.0.1:3052/)。点「巴公房子」→「听讲解」，再点「问晴晴」，输入「巴公房子是哪年建成的？」。切换页面会暂停播放。可在 [官方出处表](http://127.0.0.1:3052/?page=sources) 查证。运行样题前在虚拟环境中补装 `python -m pip install "httpx>=0.27,<1"`。

## 目录结构

```text
.
├── Dockerfile
├── LICENSE
├── README.md
├── data/
│   ├── bagong_hotel_corpus.json
│   ├── buildings_rich.json
│   ├── eval20_questions.json
│   └── old_street_corpus.json
├── docker-compose.yml
├── docs/
│   ├── architecture.html
│   ├── architecture.png
│   ├── eval20_live_report.md
│   ├── icon.svg
│   ├── images/
│   ├── 一页说明.md
│   └── 出处清单.md
├── engine/
│   ├── __init__.py
│   ├── llm_rag.py
│   ├── privacy_guard.py
│   ├── retriever.py
│   └── schema.py
├── requirements.txt
├── scripts/
│   ├── run_eval20_live.py
│   └── seed_real_sessions.py
├── server.py
├── start.bat
├── start.sh
├── tests/
│   └── test_item52.py
└── web/
    ├── app.js
    ├── assets/
    ├── index.html
    ├── photos/
    ├── styles.css
    └── vendor/
```

## 合规与红线

- **不编造史实、不戏说历史人物**：检索事实卡后再回答，拒绝无依据的传闻与戏说请求，见 `engine/privacy_guard.py`。引用只到机构首页时，以原文为准，不把推测当作事实。

## 截图

![老街地图](docs/images/01-map-main.png)

![地标档案](docs/images/04-building-detail.png)

![英文朗读](docs/images/07-en-structured-tts.png)

![传闻拒答](docs/images/02-refusal-and-map-1440.png)

![来源详情](docs/images/03-sources-drawer-1440.png)
