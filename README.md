<div align="center">

<h1>在线族谱 · 世系数字馆</h1>

<p><strong>本地优先 · 零外部数据传出 · 面向中文古今宗谱的数字化整理、原谱研读、世系图谱与家族史料平台</strong></p>

<p>
  <img src="https://img.shields.io/badge/Node.js-24%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 24+" />
  <img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Storage-SQLite%20%E5%86%85%E7%BD%AE-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite 内置存储" />
  <img src="https://img.shields.io/badge/GEDCOM-7.0-8C5A2B?style=flat-square" alt="GEDCOM 7.0" />
  <img src="https://img.shields.io/badge/%E9%9A%90%E7%A7%81-%E6%9C%AC%E5%9C%B0%E4%BC%98%E5%85%88%20%C2%B7%20%E9%9B%B6%E5%A4%96%E4%BC%A0-2C5545?style=flat-square" alt="本地优先 · 零外传" />
  <img src="https://img.shields.io/badge/%E6%B5%8B%E8%AF%95-43%20%E9%A1%B9%E5%8D%95%E6%B5%8B%20%2B%205%20%E5%A5%97%E5%9B%9E%E5%BD%92-4B6B3C?style=flat-square" alt="43 项单测 + 5 套浏览器回归" />
</p>

<p>
  <a href="#界面预览">界面预览</a> ·
  <a href="#核心特性">核心特性</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#系统架构">系统架构</a> ·
  <a href="#数据导入与格式">数据导入与格式</a> ·
  <a href="#隐私与安全">隐私与安全</a> ·
  <a href="#部署与运维">部署与运维</a> ·
  <a href="#开发与测试">开发与测试</a> ·
  <a href="#反馈与交流">反馈交流</a>
</p>

</div>

---

## 为什么做这个项目

传统纸质宗谱难以跨代检索、容易损毁失传；而把家族信息上传到商业家谱平台，则意味着长期承受**隐私外泄、功能付费与停服迁移**的风险。

**在线族谱**坚持第一性原理：所有世系、照片、地志与原谱 PDF **仅存放在你自己的电脑或私有服务器上**，以 Node.js 24 内置 SQLite 单库维护完整版本快照，用一份浏览器界面同时解决 **「竖排古谱提取 → 原页同屏校对 → 多维世系查询 → 脱敏共享协作 → 分卷打印成书」** 的全流程需求。

> 内置**水墨、星图、暗色**三套东方主题与统一视觉表单，支持桌面宽屏与手机自适应阅读，无需配置外部数据库、对象存储或云端 OCR 接口。

---

## 界面预览

> 以下截图均基于 100% 虚构的演示宗谱《清河林氏宗谱》自动渲染生成，不含任何真实个人或家族数据。

<p align="center">
  <img src="docs/screenshots/01-home-ink.png" alt="水墨主题首页 · 电子线装卷首总览与简介" width="96%" />
  <br />
  <sub>水墨主题 · 卷首总览（电子线装封面、三段式简介、地志/纪传/大事记入口与待审纠错角标）</sub>
</p>

| 星图主题 · 世系树 | 暗色主题 · 双视角扇形谱 |
| :---: | :---: |
| <img src="docs/screenshots/02-tree-sky.png" alt="星图主题世系树" width="100%" /><br /><sub>含配偶摘要、支系切换与缩放导航</sub> | <img src="docs/screenshots/03-fan-dark.png" alt="暗色主题扇形谱" width="100%" /><br /><sub>支持后代谱 / 先祖谱、按人数 / 同辈均分</sub> |

| 离线迁徙地图（Natural Earth 底图） | A4 分卷可打印谱书 |
| :---: | :---: |
| <img src="docs/screenshots/04-migration-map.png" alt="离线迁徙地图" width="100%" /><br /><sub>迁徙、分迁、联修连线与原页关联</sub> | <img src="docs/screenshots/05-print-book.png" alt="A4 分卷可打印谱书预览" width="100%" /><br /><sub>支持按房支与世代区间分卷、打印前自动脱敏</sub> |

---

## 核心特性

### 1. 卷首总览与竖排原谱研读

| 能力 | 说明 |
| --- | --- |
| **电子线装卷首** | 首页自动呈献电子线装封面、副题、题辞、三段式简介、家规家训、修谱沿革与章节目录（不改动原 PDF 页码）。 |
| **竖排 PDF 智能提炼** | 基于版面坐标、字号与世代标记解析竖排“氏宗谱”，自动还原内嵌字体的丢失标点；支持一键非破坏性提炼简介、字辈诗首字世代、迁徙路线、先贤传及生卒/历法/享寿/墓葬/字号，并内置可选 **AI 辅助精炼**提示词与 JSON 导入。 |
| **仿真双页翻书阅读** | 宽屏默认右起双页、窄屏单页；支持拖动页角翻页、方向键/页码直跳、书签与断点续读、缩放、全屏、“本页族人”直达，以及超过 150% 或开启减少动态效果时的无动画直翻。 |
| **同屏对照校对** | 族人详情一键进入“原谱 + 编辑表单”分栏对照，核对后自动记录核对时间与原说明，可随时重标为待核对。 |

### 2. 多维世系图谱与亲缘追溯

| 能力 | 说明 |
| --- | --- |
| **世系树 & 双视角扇形谱** | 世系树支持按支系切换、缩放、展开子女数与配偶摘要，虚线区分嗣承；扇形谱同时支持**后代谱**（按人数 / 同辈均分）与**先祖谱**（父左母右向上回溯）。 |
| **六类亲属登记** | 支持双向登记生父、生母、配偶、过继、出继与嗣承，跨代嗣承直连无需补造中间世代；支持将配偶附记关联至独立人物档案且不强行合并同名。 |
| **三模式查亲缘** | 在「谱系」「生亲」「全部亲属」三个范围间一键追溯最短路径，待核对记录自动隔离不参与计算，防止错误推断血缘。 |
| **繁简互通 & 大族谱定位** | 顶部搜人、名录、地志、纪传、大事记与扇形谱均接入常见繁简/异体字与编号大小写不敏感匹配（不篡改谱载原字形）；编辑上代、亲缘查人与档案关联均支持**按世代筛选**。 |

### 3. 文史地志、个人纪传与分卷打印

| 能力 | 说明 |
| --- | --- |
| **离线迁徙地图** | 内置 Natural Earth 本地地形水系底图，零外部请求；支持源流主图与全部足迹切换、点位聚合展开、迁徙/分迁/联修三类连线，未定坐标地点仍可检索对读。 |
| **个人纪传与大事记** | 统一呈现生平、结构化生卒/历法/墓葬、相关地志族事、传记文章与大事记时间线；照片浏览器端离线压缩为 WebP（单张 ≤ 180 KB，全谱 ≤ 12 MB），新照片默认仅管理员可见。 |
| **A4 分卷可打印谱书** | 支持按**全谱 / 单支**及**起始—结束世代区间**导出纵/横向 A4 分页排版（可选卷首字辈、逐世世系表、大事记），管理端默认开启打印前在世与私密脱敏。 |

### 4. 家族协同、隐私防线与版本治理

| 能力 | 说明 |
| --- | --- |
| **服务端强制脱敏** | 支持一键保护在世族人详记、隐藏校对说明与未核对关系、禁止只读端查看原 PDF；单条「私密」与「仅管理员可见备注」在服务端裁剪，且自动排除脱敏占位名对同名统计的污染。 |
| **纠错投稿审核流** | 家人可在族人详情“提纠错”或名录“提交补录建议”（自动记住称呼，`READ_ONLY=1` 时自动关闭），管理端顶部导航实时显示**待处理数量角标**并支持采纳、驳回与删除。 |
| **防死锁编辑与清理** | 修正有子女先祖的世代时自动预览并**联动平移整支后代世代**（防成环、防越界）；删除族人前汇总子女、亲属关系、房支、地志、传记与大事记影响范围，确认后自动一并解除关联。 |
| **版本对比与空间回收** | 最多保留最近 30 个历史版本，支持字段级差异对比与**单条记录级恢复/找回**；支持删除指定旧版或一键清空旧版，同步物理回收孤立原谱 PDF 并执行 SQLite `VACUUM`。 |

---

## 系统架构

```mermaid
flowchart LR
  subgraph IN["多源导入（本地解析 · ≤ 40 MB）"]
    PDF["竖排/横排 PDF<br/>（含本地 Tesseract OCR）"]
    TBL["XLSX / CSV / TXT<br/>（支持挂接已有上代）"]
    STD["GEDCOM 7 (.ged) / JSON"]
  end

  subgraph CORE["核心引擎（src/*.mjs）"]
    PARSE["版面提取与标点还原<br/>简介/字辈/生卒提炼"]
    VALID["模型校验 · 世代平移<br/>关联清理 · 差异回滚"]
  end

  subgraph SRV["Node.js 24 服务端（server.mjs）"]
    DB[("data/family.sqlite<br/>版本快照 + 纠错表")]
    ORIG[("哈希命名原谱 PDF<br/>自动回收孤立文件")]
    AUTH["多级鉴权 · 防爆破限流<br/>只读脱敏按 rev 缓存"]
  end

  subgraph UI["React 19 工作台（按需懒加载分包）"]
    HOME["卷首简介与字辈"]
    CHART["世系树 / 扇形谱 / 查亲缘"]
    READ["双页翻书 & 同屏校对"]
    ATLAS["迁徙地图 / 纪传 / 大事记"]
    PRINT["分卷打印谱书"]
    ADMIN["修谱管理 / 纠错审核"]
  end

  IN --> PARSE --> VALID --> SRV
  DB --> AUTH
  ORIG --> AUTH
  AUTH --> UI
```

---

## 快速开始

### 环境要求

- **Node.js 24+**（使用内置 `node:sqlite`，无需编译原生依赖）
- 首次从源码部署时执行：`npm ci && npm run build`

### 方式一：桌面双击即用

- **Windows**：双击 [`打开族谱.cmd`](打开族谱.cmd)
- **macOS**：双击 [`打开族谱.command`](打开族谱.command)
- 自动启动本地服务并打开浏览器访问 `http://127.0.0.1:4177`

### 方式二：命令行启动

```bash
npm ci
npm run build
npm start
# 访问 http://127.0.0.1:4177
```

### 方式三：家庭局域网手机只读共享

确保电脑与手机位于同一可信家庭网络：

- **Windows**：双击 [`手机只读访问.cmd`](手机只读访问.cmd)
- **命令行**：`npm run lan`

按提示选择网卡后，用手机浏览器访问窗口打印的地址，账号为 `family`，密码每次启动随机生成，关闭窗口即停止共享。

> 局域网临时入口为明文 HTTP，仅限可信内网使用；长期公网或家族多终端访问请走反向代理 HTTPS，见下方 [部署与运维](#部署与运维)。

---

## 数据导入与格式

支持在「修谱管理」中预览后导入以下格式（单文件上限 **40 MB**）：

| 格式 | 替换全谱 | 追加记录 | 特性说明 |
| --- | :---: | :---: | --- |
| **竖排 / 横排 PDF** | 支持 | — | 适配竖排“氏宗谱”坐标识别与标点还原；无文字层扫描件调用本地简体中文 OCR |
| **Excel（.xlsx）** | 支持 | 支持 | 读取首张工作表，**允许引用库中已有上代编号**直接追加合并 |
| **CSV / 制表符 TXT** | 支持 | 支持 | UTF-8 编码，支持多配偶顿号分隔及可选生卒/历法/墓葬/字号/籍贯列 |
| **GEDCOM 7（.ged）** | 支持 | — | 双向导入导出，保留中文、生卒、墓葬、字号、多行生平、`@` 转义与配偶附记 |
| **本站 JSON 备份** | 支持 | — | 完整保留简介、字辈、亲属关系、地志、传记、照片、大事记与隐私设置 |

<details>
<summary>展开查看 CSV 表格模板与命令行首次导入示例</summary>

```csv
编号,姓名,世代,性别,上代编号,排行,配偶,生平,字号,籍贯,出生日期,卒年,历法,墓葬
A1,陈远山,1,男,,,赵氏,,,浙江,1900,1968,公历,祖山南坡
A2,陈云,2,女,A1,长女,,,,,,,,
```

- `姓名`、`世代` 必填；建立亲属关系建议明确提供 `编号` 和 `上代编号`。
- 表格追加时，新记录编号不可与现有库重复；若引用了库中已有上代，预览区会自动识别为仅允许追加合并并校验世代相邻。
- **空库命令行批量导入**（库内已有数据时自动拒绝覆盖）：

```bash
node server.mjs --import "/path/to/your-genealogy.pdf"
```

</details>

---

## 隐私与安全

- **三档访问角色**：支持单密码只读锁（`READ_ONLY=1`）、双账号管理/族人模式（`JIAPU_DUAL_AUTH=1`，`admin` + `family`）以及独立访客只读账号（`VIEWER_NAME` / `VIEWER_PASSWORD`，禁用纠错投稿）。开放非回环地址监听时强制要求密码至少 **12 位**。
- **认证防爆破与反代安全**：认证前先校验「客户端地址 + 账号」（5 次）与「地址总量」（20 次）失败冷却锁，并严格仅在回环地址下信任反向代理传入的 `x-real-ip`；访客锁定不影响管理员正常登录。
- **跨站与静态资源防护**：写操作统一校验 `Origin` 与 `Sec-Fetch-Site`；投稿接口按真实地址限流（15 次 / 分钟，定时清理内存）；严格配置 `CSP`、`X-Content-Type-Options: nosniff`、`Cache-Control: no-store`，静态路径异常编码安全返回 `400`。
- **只读脱敏边界**：开启隐私策略后，服务端在 `/api/book` 按 `rev` 缓存并强制裁剪受限人物详记、内部备注、核对日志、受限关系与未授权照片；开启禁止查看原谱时，`/api/source/*` 直接返回 `403`。注意：**原谱 PDF 图片本身不会被程序打码，若 PDF 内含隐私信息请勿对只读端开放原谱下载。**
- **数据主权**：`data/`、`dist/`、`*.sqlite`、`*.pdf` 与 `.env*` 均已加入 `.gitignore`，严禁将含真实家族数据的数据库或打包文件公开分发。

---

## 部署与运维

### 云服务器离线一键部署（宝塔 Linux）

- 详细步骤见：[`deploy/宝塔部署.md`](deploy/宝塔部署.md)
- 打包仅更新代码：`npm run pack:linux`
- 打包代码 + 当前本地数据（**私密包，勿公开**）：`npm run pack:linux -- --with-data`
- 升级前自动停服备份至 `/var/backups/jiapu/`，并自动轮转**仅保留最近 10 份**备份目录，防止小容量云盘写满。

### 常用环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DATA_DIR` | `data` | 数据库与原谱 PDF 存储目录 |
| `HOST_IP` | `127.0.0.1` | 监听地址（非回环须配 ≥ 12 位密码） |
| `PORT` | `4177` | 服务端口 |
| `READ_ONLY` | `0` | 设为 `1` 进入只读锁模式（关闭写入与纠错投稿） |
| `JIAPU_DUAL_AUTH` | `0` | 设为 `1` 启用双账号（`BOOK_PASSWORD` + `ADMIN_PASSWORD`） |
| `VIEWER_NAME` / `VIEWER_PASSWORD` | 空 | 可选独立访客只读账号（无投稿权） |

---

## 开发与测试

```bash
# 运行全部单元测试（43 项）
npm test

# 构建生产包（已对阅读器、打印、档案、纪传等重模块按需懒加载分包，主包 < 500 kB）
npm run build

# 运行 5 套 Playwright 浏览器端到端回归（需安装 Chrome，可用 CHROME_PATH 指定路径）
npm run test:browser     # 导入、编辑、删除、回滚、查亲缘、概览、三主题与响应式
npm run test:reader      # 双页翻书、拖页中断、目录、缩放、书签、全屏与减少动画
npm run test:archive     # 迁徙地图连线、纪传照片权限、大事记、原谱回查与恢复
npm run test:relations   # 独立配偶、双向编辑、双亲路径、手机布局与解除关系
npm run test:features    # 隐私脱敏、纠错审核、打印谱书、GEDCOM 7 与差异单条回滚
```

<details>
<summary>展开查看核心目录结构</summary>

```text
jiapu/
├── server.mjs               # Node.js 24 HTTP 服务、SQLite、鉴权防爆破、只读缓存与 PDF 回收
├── src/
│   ├── model.mjs            # 数据校验、唯一编号、世代子树平移、删除关联清理与增量校验
│   ├── book.mjs             # 竖排 PDF 坐标解析、标点还原、卷首/生平自动提炼引擎
│   ├── privacy.mjs          # 隐私配置校验、姓名脱敏与只读响应深裁剪
│   ├── research.mjs         # 繁简/异体字检索规范化、统计核查与亲缘路径计算
│   ├── relations.mjs        # 六类亲属登记、防环校验与多路径查找
│   ├── gedcom.mjs           # GEDCOM 7.0 导入导出与容错提示
│   ├── diff.mjs             # 历史版本差异对比与单条记录级回滚
│   ├── imports.mjs          # PDF / Excel / CSV / TXT / GED / JSON 统一导入与 OCR
│   ├── archive.mjs          # 地志、纪传、大事记校验与 WebP 照片校验
│   ├── heritage.mjs         # 卷首简介校验与字辈首字世代推断
│   ├── fan-model.mjs        # 后代/先祖双视角扇形谱几何布局
│   ├── main.jsx             # 应用主入口（路由切换、懒加载边界、同屏校对、纠错角标）
│   └── *.jsx / *.css        # 卷首、图谱、阅读器、地志、纪传、打印、管理与三套主题样式
├── deploy/                  # 离线打包、systemd 服务、数据库迁移备份与宝塔部署文档
├── scripts/                 # 启动器、局域网共享、离线资源构建与 5 套浏览器回归脚本
├── tests/                   # 43 项 Node 原生单元测试
└── public/                  # Natural Earth 离线底图、许可证与静态资源
```

</details>

---

## 延伸阅读与开源致谢

- 演进与对照：[中外族谱项目对照和演进建议](族谱设计参考.md) · [功能排查与后续建议](功能排查.md) · [宝塔 Linux 离线部署指南](deploy/宝塔部署.md)
- 布局与组件：
  - 基于 [family-chart](https://github.com/donatso/family-chart) 的 `calculateTree` 与 D3 缩放定制世系布局（见[随包许可证](public/family-chart-LICENSE.txt)）
  - 基于 [StPageFlip](https://github.com/Nodlik/StPageFlip)（`page-flip 2.0.7`）翻页几何定制 Canvas 真实 PDF 双页翻书（见[翻书组件许可证](public/page-flip-LICENSE.txt)）
  - 地理底图采用 [Natural Earth](public/atlas-sources.txt) 离线数据，PDF 渲染与离线中文 OCR 分别由 `pdfjs-dist` 与 `tesseract.js` 提供
- 背景插画：水墨、晨光与暗色山水背景由 `scripts/landscape.py`、`scripts/daylight.py` 与 `scripts/dusk.py` 离线生成，启动运行无需 Python 环境

---

## 反馈与交流

欢迎在使用、古谱解析适配或私有部署过程中提出建议与问题（提交前请务必脱敏，**勿上传真实族谱数据或密码**）：

- **缺陷反馈**：前往 [Issues · 问题反馈](https://github.com/SW1109/jiapu/issues/new?template=bug-report.md)
- **功能建议**：前往 [Issues · 功能建议](https://github.com/SW1109/jiapu/issues/new?template=feature-request.md)
- **使用交流**：前往 [Discussions 讨论区](https://github.com/SW1109/jiapu/discussions)
