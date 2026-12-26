# EECS 280 Study Hub 交接说明

给接手这个项目的 AI 助手。用中文向用户汇报，简短直接。

## 这是什么
一个在本机运行的 EECS 280（C++17）学习站：12 套讲义练习（138 题，其中 17 道编程题）、43 道编程题、28 道"预测结果"、18 个模拟器、路线图、项目指南和一个 Playground。C++ 代码由本机的 `clang++` 编译和运行。

它由一个网页版改写而来。网页版在浏览器里跑 WebAssembly 版 Clang，存档在云端；这里换成了本机编译器和本地文件。界面和题目沿用原版。

## 运行
```bash
python3 eecs280_study_hub.py              # 启动并打开浏览器，默认端口 8820
python3 eecs280_study_hub.py --no-open --port 18990   # 测试时用
```
也可以在访达里双击 `start.command`。需要 Python 3.9 以上和苹果的命令行工具（`xcode-select --install`）。没有第三方依赖，也没有构建步骤。

## 文件
| 文件 | 作用 |
|---|---|
| `eecs280_study_hub.py` | 本机网页服务、存档 |
| `cpp.py` | 编译、运行、把崩溃报告翻译成人话、给出判定 |
| `runtime.cpp` | 链接进每个程序：查内存泄漏、`new`/`delete[]` 混用、内存上限 |
| `app.js`、`index.html` | 页面。模拟器、路线图和项目指南的内容也在 `app.js` 里 |
| `explanations.json` | 209 题的提示、讲解、错因和考点。AI 提前写好 |
| `online.js`、`cppworker.js`、`cpprunner.js`、`online-runtime.cpp`、`vercel.json`、`.vercelignore` | 只给网站版用 |
| `content.json` | 题目：`PROBS`、`DRILLS`、`CONSTJ`、`LECTURES` |
| `check.py` | 核对所有标准答案和讲解 |
| `progress.json` | 用户的代码、答案和进度。首次保存时生成，不进 git |

## 一次 Run 的流程
1. `app.js` 的 `CPP.run` 把代码发到 `/api/run`。判分题会带上 `test`。
2. `cpp.run` 把"用户代码 + `CHECKS` + 测试"拼成一个文件。测试里的 `assert(` 会换成 `CHECK(`，所以一条失败后还会继续。
3. 用课程参数加 AddressSanitizer 和 UndefinedBehaviorSanitizer 编译，在临时文件夹里运行。
4. `judge` 从输出里取出每条检查、泄漏和崩溃位置，返回一个判定。页面只负责显示。

判分题用 `-Werror`，警告就算编译失败，和课程一致。Playground 只显示警告，照样运行，因为有些练习程序是故意写错的。

## 题目数据的约定
- 编程题：`starter`、`sol`、`test`。`test` 自带 `main`，用 `assert(...)` 写检查。
- 讲义题的 `t`：`mc` 单选（`ans` 是下标）、`multi` 多选（下标数组）、`fill` 填空（`blanks[].a` 是可接受的答案，`mode` 决定比较方式）、`lines` 找错行（行号从 1 开始）、`code` 编程。
- `DRILLS` 的 `kind`：`output`、`compile`（应编译失败）、`ub`（应报未定义行为）。
- `explanations.json` 的键是编程题和预测题的 `id`，或者讲义题的"讲义号.下标"，例如 `4.0`。字段：`hint`、`explain`、`concept`；选择题有 `wrong`（每个错误选项的原因，按下标），其他题有 `traps`（常见错误）。内容当作 HTML 插入，只用 `<code>` 标签。改了选项的顺序，就要一起改 `wrong`。
- 存档的键：`p.` 编程题状态、`code.` 代码、`d.` 预测题、`c.` 概念、`s.` 项目步骤、`f.` 标记、`lec.` 成绩、`lm.` 错题、`sess.` 暂停的练习。讲义题按"讲义号-下标"记录，所以**不要改变已有题目的顺序**，新题加在末尾。

## 网站版（Vercel）
同一份代码也能当静态网站发布。页面请求 `api/state`，得到 404 就进入网站版，由 `online.js` 代替 `cpp.py` 的工作：
- 在 Vercel 里导入这个仓库，直接 Deploy。不用选框架，不用填构建命令，也没有环境变量或密钥。
- `vercel.json` 关掉了构建，并发送页面的安全规则（CSP）。`.vercelignore` 让本机专用的文件不上传。
- 进度只存在那个浏览器的 `localStorage` 里，不和本机版互通。
- C++ 在浏览器里编译：`cppworker.js` 从 jsDelivr 加载 `@yowasp/clang`（第一次运行时下载约 100 MB），`cpprunner.js` 运行程序，限时 6 秒。
- 148 项检查里有 146 项结果一致。`exceptions` 题和 `d21` 用到 `throw`，网站版的编译器不支持，页面会说明。
- 网站版没有 AddressSanitizer：崩溃时多半给不出行号，有些悬空指针查不出来。
- `judge` 在 `cpp.py` 和 `online.js` 里各有一份，返回的字段相同。改一处时要看另一处。
- 已用一个按 `vercel.json` 发送响应头的静态服务器测过，还没有在真正的 Vercel 上验证。

## 讲解面板
每道题下面的 "Explain this question" 只显示 `explanations.json` 里提前写好的内容，不调用 AI。限时测试交卷前，这个按钮是隐藏的，免得泄露答案（`index.html` 里的 `.qlist.testmode` 规则）。

## 不要破坏的设计
- **只用标准库**，并兼容 Python 3.9（Mac 自带的版本）。
- **安全**：这个服务会执行代码，所以只监听 `127.0.0.1`，检查 `Host`，并要求 POST 带 `X-EECS280-Hub` 请求头，防止其他网站借浏览器调用它。不要放宽，也不要加跨域许可。
- **限制**：编译 30 秒、运行 6 秒、输出 2 MB、`new` 共 512 MB。页面关掉时，正在跑的程序会被结束。
- **`runtime.o` 必须排在链接命令的最前面**，这样它最后析构，全局变量才不会被误报为泄漏。
- Mac 自带的 clang 查不了泄漏，所以要靠 `runtime.cpp`，不能只靠 AddressSanitizer。
- **存档**：每个键按时间戳 `t` 合并，新的覆盖旧的。服务断开时，改动留在浏览器的 `localStorage`，恢复后自动补存。
- **`progress.json` 是用户的数据**：不要删除、覆盖或提交。测试时先把整个文件夹复制到别处再跑。

## 改完后的检查
```bash
python3 check.py
```
约 20 秒，应输出 `209 explanations, 0 wrong` 和 `148 checks, 0 failed`。改过 `.py` 文件，再用 `/usr/bin/python3` 跑一遍。改过 `app.js`，先查语法，再在浏览器里点一遍：

```bash
node --check app.js
```

## 现状
- 60 份标准答案在 Python 3.13.7 和 3.9.6 上全部通过，没有一份起始代码会误判为通过。编译器是 Apple clang 21。
- 12 套讲义练习在浏览器里全部答对时，都得 100%。

## 已知限制
- 只在 macOS（Apple 芯片）上测过。
- 讲解由 AI 写成，没有经过老师核对，可能出错。
- 进度不跨设备同步。要换电脑，把 `progress.json` 一起拷过去。
- 用户的程序以用户自己的权限运行，没有沙盒。

## 版权
题目根据 EECS 280 的讲义和 Amir Kamil 的课程笔记改编。把仓库或内容公开之前，先问用户。
