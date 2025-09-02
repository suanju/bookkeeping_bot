# DaBai Accounting - 大白记账机器人

[![Node.js](https://img.shields.io/badge/Node.js-18+-green.svg)](https://nodejs.org/)
[![MySQL](https://img.shields.io/badge/MySQL-8.0+-blue.svg)](https://www.mysql.com/)
[![Telegram](https://img.shields.io/badge/Telegram-Bot-blue.svg)](https://core.telegram.org/bots/)

一个功能强大的Telegram群组记账机器人，支持多币种、汇率管理、费率计算和实时汇率查询。

## 🚀 主要功能

### 💰 记账功能
- **入款记录**: 支持人名+金额格式（如：张三+100、+1000u）
- **出款记录**: 支持下发命令（如：下发1000、张三 下发100）
- **多币种支持**: 人民币(CNY)和USDT双币种记账
- **自动汇率转换**: 实时计算CNY和USDT的等值金额
- **费率管理**: 可设置正负费率，支持上浮和下调

### 👥 权限管理
- **操作人授权**: 群管理员可设置指定成员为记账操作人
- **申请机制**: 被授权用户需主动申请才能获得操作权限
- **权限验证**: 严格的权限控制，确保记账安全

### 📊 查询统计
- **账单查询**: 查看最近交易记录
- **个人统计**: 查询个人入款和出款记录
- **今日汇总**: 自动发送当日交易汇总
- **汇率查询**: 实时查询OKX平台USDT/CNY汇率

### ⚙️ 系统设置
- **汇率设置**: 可手动设置CNY/USDT汇率
- **费率配置**: 支持百分比费率设置
- **群组管理**: 支持私聊、群聊、超级群等多种聊天类型

## 🏗️ 技术架构

### 后端技术栈
- **Node.js**: 服务器运行环境
- **Express**: Web API框架
- **Sequelize**: ORM数据库操作
- **MySQL**: 主数据库
- **node-telegram-bot-api**: Telegram Bot API客户端

### 前端技术栈
- **Vite**: 现代化构建工具
- **原生JavaScript**: 轻量级前端实现

### 数据库设计
- **多表关联**: 群组、用户、交易、汇率等核心表
- **事务支持**: 确保数据一致性
- **索引优化**: 提升查询性能

## 📋 系统要求

- **Node.js**: 18.0 或更高版本
- **MySQL**: 8.0 或更高版本
- **操作系统**: Windows/macOS/Linux
- **网络**: 可访问Telegram API和OKX API

## 🛠️ 安装部署

### 1. 克隆项目
```bash
git clone <repository-url>
cd bookkeeping_bot
```

### 2. 安装依赖
```bash
npm install
```

### 3. 环境配置
创建 `.env` 文件并配置以下环境变量：
```env
# Telegram Bot配置
TELEGRAM_BOT_TOKEN=your_bot_token_here

# 数据库配置
DB_HOST=localhost
DB_PORT=3306
DB_NAME=dabai_accounting
DB_USER=your_db_user
DB_PASSWORD=your_db_password

# 服务器配置
PORT=3000
NODE_ENV=development
```

### 4. 数据库初始化
```bash
# 创建数据库和表结构
mysql -u root -p < sql/init.sql

# 同步数据库模型
npm run db:sync
```

### 5. 启动服务
```bash
# 开发模式（同时启动服务器和前端）
npm run dev

# 仅启动服务器
npm run dev:server

# 仅启动前端
npm run dev:web

# 生产模式
npm start
```

## 📖 使用说明

### 基础设置

#### 1. 开始记账
在群内发送：`开始记账`
- 初始化群组记账功能
- 创建群组配置记录

#### 2. 设置操作人
管理员发送：`设置操作人 @用户名`
- 授权指定用户为记账操作人
- 被授权用户需发送"申请操作人"确认

#### 3. 申请操作人
被授权用户发送：`申请操作人`
- 确认获得操作权限
- 开始记账操作

### 记账操作

#### 入款格式
```
张三+100      → 为张三入款100元
+1000        → 为操作人入款1000元
张三+100u    → 为张三入款100 USDT
+1000u       → 为操作人入款1000 USDT
```

#### 出款格式
```
张三 下发100   → 为张三出款100元
下发1000      → 出款1000元
张三 下发100u → 为张三出款100 USDT
下发1000u     → 出款1000 USDT
```

### 查询功能

#### 账单查询
```
显示账单        → 显示最近10条记录
显示账单 20    → 显示最近20条记录
```

#### 个人统计
```
/我            → 查询个人入款和出款记录
```

#### 汇率查询
```
最新汇率        → 显示当前USDT/CNY汇率
```

### 系统设置

#### 汇率设置
```
设置汇率10     → 设置1 CNY = 10 USDT
```

#### 费率设置
```
设置费率5      → 设置5%费率
设置费率-5     → 设置-5%费率（上浮5%）
```

### 记录管理

#### 修改记录
引用消息发送：`修改500`
- 修改被引用消息的金额为500

#### 撤销操作
```
撤销入款       → 撤销最近一条入款记录
撤销下发       → 撤销最近一条出款记录
```

#### 删除账单
```
删除账单       → 删除本群所有账单记录
```

## 🔧 开发指南

### 项目结构
```
bookkeeping_bot/
├── src/
│   ├── server/           # 后端服务器代码
│   │   ├── api.js        # API服务器
│   │   ├── index.js      # 主入口文件
│   │   ├── lib/          # 核心库文件
│   │   ├── models/       # 数据模型
│   │   └── routes/       # 命令路由
│   └── web/              # 前端代码
├── sql/                  # 数据库脚本
├── scripts/              # 工具脚本
└── package.json          # 项目配置
```

### 添加新命令
1. 在 `src/server/routes/commands/` 下创建新文件
2. 导出命令注册函数
3. 在 `src/server/routes/commands.js` 中注册新命令

### 数据库模型
- 使用Sequelize ORM
- 支持事务和关联查询
- 自动时间戳管理

## 📝 更新日志

### v0.1.0
- 基础记账功能
- 多币种支持
- 权限管理系统
- 汇率查询功能
- Web管理界面

## 🤝 贡献指南

1. Fork 项目
2. 创建功能分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 打开 Pull Request

## 📄 许可证

本项目采用 MIT 许可证 - 查看 [LICENSE](LICENSE) 文件了解详情

## 📞 联系方式

如有问题或建议，请通过以下方式联系：
- 项目Issues: [GitHub Issues](https://github.com/your-repo/issues)
- 邮箱: your-email@example.com

## 🙏 致谢

感谢所有为这个项目做出贡献的开发者和用户！

---

**注意**: 使用本机器人前，请确保遵守相关法律法规和Telegram使用条款。
