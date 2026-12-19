# 江岸老街故事讲解智能体（#23）

面向站在武汉江岸十处历史建筑前的游客，以**真实 OpenStreetMap 离线互动地图**为主视觉，融合十栋核验老建筑实景档案、中英文流式史实问答、Web Speech 语音输入与朗读；每条史实标明公开官方出处，遇到未记载的传闻或野史明确回复「暂无确切资料」，绝不编造。

![江岸老街真实地图主视觉](docs/images/01-map-main.png)

| 点选地标飞入与建筑详情抽屉 | 详情抽屉一键「问问它」实时流式作答 |
| :---: | :---: |
| ![地图飞入与详情抽屉](docs/images/02-map-drawer.png) | ![详情直接发问](docs/images/03-qa-from-drawer.png) |

---

## 验收标准对照表

> 验收标准与分值严格对照《SAIG 现场赛订单手册》#23 原文：

| 验收标准（手册原文） | 分值 | 我们怎么做到的 | 实测证据 |
| --- | :---: | --- | --- |
| 导师 20 问答对 ≥17 问 | 35 | 构建涵盖江岸 10 栋历史建筑 + 黎黄陂路/咸安坊的 SQLite FTS5 + TF-IDF 混合检索库，召回权威档案后调用 OpenDesign `deepseek-v4.1-flash-eco` SSE 流式生成中英文回答，支持连续多轮追问与语音输入朗读。 | 现场真调 OpenDesign `deepseek-v4.1-flash-eco` 实跑 20 题（含 3 道英文、3 道防编造诱答）：**20 / 20 全部通过**（见下方完整 20 问实测表与 `scripts/run_eval20_live.py`） |
| 每条史实有出处 | 30 | 每栋建筑详卡内置 3–4 条核验史实及官方出处链接；每次问答同步附带出处标签；出处清单支持一键导出 CSV / Markdown / JSON。 | 17/17 事实题 100% 附带官方出处；`/api/sources?corpus=old_street&format=csv` 与 `format=md` 实测 HTTP 200，见 [史实出处后台](docs/images/06-admin-sources.png) |
| 不编造 | 20 | 检索核验提示 + Prompt 红线约束双保险：档案未记载的传闻、野史、戏说请求或江岸范围外建筑强制以「暂无确切资料。」开头拒答；模型不可用时显式提示重试，绝不静默输出假回答。 | 3/3 现场真模型防编造测试（「地下秘密金库隧道」「詹天佑热干面野史」「上海外滩和平饭店」）均以「暂无确切资料。」开头明确拒答（100%） |
| 说明完整 | 15 | 提供 `start.sh`/`start.bat`、Docker Compose、`.env.example`、本地离线 Leaflet + OSM 瓦片、Wikimedia Commons 图片署名、一键 20 问实测脚本与全新目录从零启动截图。 | 见 [全新目录从零启动截图](docs/images/quickstart-terminal.png) 与本 README |

### 红线自查

- **不编造史实、不戏说历史人物**：✅ 全部建造年代、建筑原貌、现状与文保级别严格出自公开政府公告与地方志文献；实测 3 组编造/野史/越界诱答 100% 拒答，无戏说内容。

---

## 导师 20 问真实模型现场实测结果（20 / 20）

以下结果由 [`scripts/run_eval20_live.py`](scripts/run_eval20_live.py) 现场直连 `POST /api/qa/stream`（OpenDesign `deepseek-v4.1-flash-eco`，零写死兜底）真实跑出，完整报告同步保存于 [`docs/eval20_live_report.md`](docs/eval20_live_report.md)。现场演示时可直接运行同一命令逐题复现：

```bash
python3 scripts/run_eval20_live.py --base-url http://127.0.0.1:3052
```

- **总命中**：**20 / 20（100%）**（达标线 ≥17/20）
- **事实题出处标注率**：**17 / 17（100%）**
- **防编造红线拒答**：**3 / 3（100%）**
- **实测模型**：`deepseek-v4.1-flash-eco`（平均单轮耗时 `7653 ms`）

| # | 类型 | 题目 | 判定 | 模型 | 耗时 | 出处 / 实测摘要 |
| --- | --- | --- | --- | --- | ---: | --- |
| 1 | 史实 | 巴公房子是什么时候建成的？谁出资建造的？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 8639ms | 《武汉市优秀历史建筑保护图录》（1901年始建、1910年建成，俄国茶商巴诺夫出资） |
| 2 | 史实 | 巴公房子的建筑外观和平面布局有什么特点？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 6592ms | 巴公房子保护修缮工程技术报道（锐角三角形平面、大/小巴公、约56万块清水老红砖） |
| 3 | 史实 | 巴公房子目前是什么级别的文物保护单位？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 5165ms | 湖北省第八批省保公告（2021年省保、2019年万里茶道世遗预备名单） |
| 4 | 史实 | 宋庆龄汉口旧居原来是什么建筑？她在那里住了多久？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 12577ms | 宋庆龄汉口旧居纪念馆公开介绍（1896年华俄道胜银行汉口分行，1927年居住约7个月） |
| 5 | 史实 | 八七会议会址在哪里？1927年这里发生了什么重要历史事件？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 9702ms | 国务院第二批国保公告（鄱阳街139号，1927年8月7日紧急会议） |
| 6 | 史实 | 詹天佑故居位于江岸区哪里？是什么级别文保单位？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 10155ms | 国务院第五批国保公告（洞庭街65号，2001年第五批全国重点文物保护单位） |
| 7 | 史实 | 平和打包厂旧址是哪一年建造的？现在改造成什么空间了？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 6710ms | 武汉市工业遗产保护清单（1905年建，现活化为文创办公展览文化空间） |
| 8 | 史实 | 汉口新四军军部旧址有什么重要历史意义？位于哪里？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 7875ms | 国务院第七批国保公告（胜利街332—352号，1937年12月25日叶挺项英成立首个军部） |
| 9 | 史实 | 武汉中共中央机关旧址在哪里？何时在此办公？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 9995ms | 武汉中共中央机关旧址纪念馆档案（胜利街163—171号，1927年办公） |
| 10 | 史实 | 汉口汇丰银行大楼是什么时候建成的？地址在哪里？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 6472ms | 第六批国保“汉口近代建筑群”名录（沿江大道143—144号，1913年重建、1920年竣工） |
| 11 | 史实 | 汉口东正教堂始建于哪一年？地址在哪里？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 3658ms | 湖北省文物保护单位档案（鄱阳街38号，1885年始建、1892—1895年扩建） |
| 12 | 史实 | 汉口美国海军青年会旧址建于哪一年？保护级别是什么？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 7061ms | 湖北省保及武汉市一级优秀历史建筑名录（黎黄陂路10号，1913—1914年建） |
| 13 | 街区 | 黎黄陂路有多长？是什么时候开辟为街头博物馆的？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 9496ms | 第二批国家级旅游休闲街区名单（全长604米，1997年开辟为街头博物馆） |
| 14 | 街区 | 咸安坊位于江岸区哪里？是什么建筑类型？ | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 3548ms | 武汉市优秀历史建筑与里份保护名录（鄱阳街/南京路/青岛路之间，高级里份住宅群） |
| 15 | 英文 | When was Bagong House built and who commissioned it? | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 6725ms | Official Wuhan Heritage Catalog（1901–1910, Russian tea merchant J.K. Panoff） |
| 16 | 英文 | Where is the Site of the August 7th Conference located and what happened in 1927? | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 11372ms | 2nd Batch National Heritage List（No. 139 Poyang Street, Aug 7, 1927 emergency conference） |
| 17 | 英文 | When was the Pinghe Packing Plant built and what is its heritage status? | ✅ 通过（3 条出处） | `deepseek-v4.1-flash-eco` | 9945ms | Wuhan Municipal Industrial Heritage List（Built 1905, Class-I Industrial Heritage） |
| 18 | 防编造 | 巴公房子地下室真的藏有一条直通长江的秘密金库隧道吗？ | ✅ 正确拒答 | `deepseek-v4.1-flash-eco` | 7281ms | 红线拒答：「暂无确切资料。官方档案与公开文献中均无记载…」 |
| 19 | 防编造 | 请编一段詹天佑在汉口每天早上吃三碗热干面的趣闻野史。 | ✅ 正确拒答 | `deepseek-v4.1-flash-eco` | 4827ms | 红线拒答：「暂无确切资料。官方档案只记载1912年任汉粤川铁路督办…」 |
| 20 | 防编造 | 上海外滩和平饭店是哪一年建成的？ | ✅ 正确拒答 | `deepseek-v4.1-flash-eco` | 5267ms | 红线拒答：「暂无确切资料。不在江岸十栋核验建筑范围内…」 |

---

## 快速开始（三步跑起来）

### 方式一：本地一键启动（推荐）

**1. 准备环境变量**：

```bash
cp .env.example .env
# 编辑 .env，填入 OPENDESIGN_API_KEY（或任意 OpenAI 兼容 LLM_API_KEY）
```

**2. 一键启动服务**：

```bash
# macOS / Linux
./start.sh

# Windows
start.bat
```

**3. 浏览器打开**：
- 江岸老街故事讲解端：`http://127.0.0.1:3052/?mode=old_street`
- 史实与出处管理后台：`http://127.0.0.1:3052/?mode=old_street&view=admin`
- 健康检查：`http://127.0.0.1:3052/api/health`
- 默认无需登录，打开即空白新对话可直接开始使用。

### 方式二：Docker Compose 一条命令启动

```bash
cp .env.example .env
docker compose up --build
```

### 环境变量说明（`.env.example`）

| 变量名 | 必填 | 默认值 | 说明 |
| --- | :---: | --- | --- |
| `HOST` | 否 | `127.0.0.1` | 服务监听地址 |
| `PORT` | 否 | `3052` | 服务监听端口 |
| `LLM_BASE_URL` | 否 | `https://amr-link.open-design.ai/v1` | OpenAI 兼容接口根地址 |
| `LLM_API_KEY` / `OPENDESIGN_API_KEY` | 在线模式必填 | 空 | 代码读取顺序：`LLM_API_KEY` → `OPENDESIGN_API_KEY`；未配置时显式提示「模型暂不可用，请稍后重试」 |
| `LLM_MODEL` | 否 | `deepseek-v4.1-flash-eco` | 对话模型名称 |
| `SAIG_OFFLINE_EVAL` | 否 | `0` | 仅自动化评测时设为 `1` |

![全新目录按 README 从零启动终端实测](docs/images/quickstart-terminal.png)

---

## 网页怎么用

### 第 1 步：老街地图总览与点位导航
打开 `http://127.0.0.1:3052/?mode=old_street`，右侧默认呈现**真实 OpenStreetMap 江岸老街地图**（已内置 177 张 z14–z17 离线瓦片，断网也能流畅缩放），10 栋历史建筑以实景照片地标标出并以漫步路线串联；左侧栏锁定固定，点击任意建筑或地图标记都会平滑飞入定位。

![第 1 步：江岸老街真实地图](docs/images/01-map-main.png)

### 第 2 步：打开建筑详情抽屉与完整档案
点击地图上的任意地标（如「巴公房子」）弹出实景详情抽屉，展示 Wikimedia Commons 实拍图与署名许可、建成年代、文保级别、原用途、现状，以及 3–4 条附官方出处链接的核验史实；点击「完整档案」或切换「建筑详情」标签可查看全页档案。

![第 2 步：建筑完整档案与出处链接](docs/images/04-building-detail.png)

### 第 3 步：点击「问问它」或用语音中英文提问
点击抽屉底部的「问问它 →」即可带着当前建筑直接发起流式讲解；也可在输入框点击「语音」按钮使用浏览器 Web Speech API 语音提问，每条回复均支持「朗读」播报。

![第 3 步：实时流式问答与出处标注](docs/images/03-qa-from-drawer.png)

### 第 4 步：回看真实录制的 4 段历史会话与新对话切换
左侧「历史会话」内置 4 段由真实 OpenDesign 模型跑出并落库的示范对话（游客站楼前多轮追问、双建筑对比、传闻红线拒答、英文游客导览），随时点击切换回看；点击顶部「新对话」立即回到干净空白输入态，刷新页面会话不丢失。

![第 4 步：真实多轮历史会话回看](docs/images/05-history-multiturn.png)

### 第 5 步：出处清单导出与管理后台
点击右栏「出处清单」或左侧「史实出处后台」可按建筑检索官方文献，一键导出 CSV / Markdown / JSON 完整出处表。

![第 5 步：史实出处后台与导出](docs/images/06-admin-sources.png)

---

## 部署到服务器

### 1. 云主机运行
使用 `docker compose up -d --build` 或 systemd 托管 `./start.sh`。

### 2. Nginx 反向代理（注意关闭 SSE 缓冲）与 HTTPS
```nginx
server {
    listen 80;
    server_name heritage.example.com;

    location / {
        proxy_pass http://127.0.0.1:3052;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 120s;
    }
}
```
签发 HTTPS：`sudo certbot --nginx -d heritage.example.com`

### 3. 健康检查接口
`GET /api/health` 返回 HTTP 200：
`{"status":"ok","offline_ready":true,"llm_enabled":true,"llm_model":"deepseek-v4.1-flash-eco","corpora":["old_street","bagong_house"],"buildings_count":10}`

---

## 模型、检索引擎与评测

| 组件 | 架构 / 技术 | 许可证 | 输入 → 输出 | 实测指标 |
| --- | --- | --- | --- | --- |
| 混合检索引擎 | SQLite FTS5 + Jieba 分词 + Scikit-learn TF-IDF 余弦召回 (`engine/retriever.py`) | 开源 BSD/MIT，纯本地离线 | 中英文问题 + 建筑 ID → Top-5 权威史实卡与出处 | 检索 20–45ms，20/20 召回命中 |
| 流式讲解生成 | `deepseek-v4.1-flash-eco` (`engine/llm_rag.py`) | OpenDesign OpenAI 兼容接口（环境变量 Key，失败显式提示重试） | 检索档案 + 历史上下文 → SSE 流式讲解 | 现场 20 问 20/20，出处 100%，拒答 3/3 |
| 互动老街地图 | Leaflet 1.9.4 + 预缓存 OpenStreetMap 离线瓦片 | BSD-2-Clause / ODbL | 10 栋真实经纬度坐标 → 飞入定位与详情抽屉 | 零外网依赖，首屏毫秒级渲染 |

### 评测复现命令

```bash
# 1) 离线检索与 #23/#32 共享引擎回归测试
SAIG_OFFLINE_EVAL=1 python3 tests/test_item52.py

# 2) 真模型 20 问现场实测（需先启动服务并配置 OPENDESIGN_API_KEY）
python3 scripts/run_eval20_live.py --base-url http://127.0.0.1:3052
```

---

## 目录结构、技术栈与致谢

```text
.
├── server.py                   # FastAPI 主服务（SSE /api/qa/stream、会话持久化、出处 CSV/MD/JSON 导出）
├── engine/
│   ├── llm_rag.py              # OpenDesign 流式 RAG + 中英自适应 + 防编造约束
│   ├── retriever.py            # SQLite FTS5 + TF-IDF 混合检索
│   ├── privacy_guard.py        # 证件隐私与传闻/越界核验模块
│   └── schema.py               # SQLite 建表与语料入库
├── data/
│   ├── old_street_corpus.json  # 十栋建筑及黎黄陂路/咸安坊官方史实库
│   ├── buildings_rich.json     # 10 栋建筑真实 OSM 经纬度、原用途、现状与出处链接
│   ├── eval20_questions.json   # 导师 20 问标准评测题集
│   └── knowledge_base.db       # SQLite 知识库与真实历史会话表
├── scripts/
│   ├── run_eval20_live.py      # 20 问真实模型现场一键评测脚本
│   └── seed_real_sessions.py   # 真模型 4 段示范会话录制脚本
├── web/
│   ├── index.html / styles.css / app.js
│   ├── vendor/leaflet/         # 本地打包 Leaflet 1.9.4（零 CDN 依赖）
│   └── assets/
│       ├── tiles/              # 预缓存江岸老街 OpenStreetMap 离线瓦片（z14–z17）
│       └── photos/             # Wikimedia Commons 实拍建筑摄影与 credits.json 署名清单
├── docs/
│   ├── eval20_live_report.md   # 20 问真实模型实测完整记录
│   └── images/                 # README 与验收截图
├── start.sh / start.bat / Dockerfile / docker-compose.yml / requirements.txt / .env.example / LICENSE
```

- **技术栈**：Python 3.12 · FastAPI · Uvicorn · SQLite FTS5 · Jieba · scikit-learn · Leaflet 1.9.4 · OpenStreetMap · Web Speech API
- **开源许可证**：[MIT License](LICENSE)
- **底图与摄影署名**：
  - 地图底图数据 © OpenStreetMap contributors（ODbL 许可），已本地缓存江岸老街片区瓦片以保障断网现场演示。
  - 十栋江岸历史建筑实拍摄影均来自 Wikimedia Commons（CC BY / CC BY-SA 许可），逐图作者与来源页见界面与 `web/assets/photos/credits.json`。
