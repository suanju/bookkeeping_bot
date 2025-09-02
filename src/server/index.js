require("dotenv").config();

const { initDatabase } = require("./lib/db");
const { createBot } = require("./lib/telegram");
const { startApiServer } = require("./api");

async function start() {
  try {
    await initDatabase();
  } catch (err) {
    console.error("[DB] 初始化失败:", err);
    process.exit(1);
  }

  try {
    // 启动API服务器
    startApiServer();

    const bot = createBot();
    console.log("[TG] 机器人已启动");

    // 全局日志：错误
    bot.on("polling_error", (err) => {
      console.error("[TG][polling_error]", err);
    });
    bot.on("webhook_error", (err) => {
      console.error("[TG][webhook_error]", err);
    });

    // 全局日志：所有 message（含开始记账等文本）
    bot.on("message", async (msg) => {
      try {
        console.log(
          "[TG][message]",
          JSON.stringify({
            chat: {
              id: msg.chat && msg.chat.id,
              type: msg.chat && msg.chat.type,
              title: msg.chat && (msg.chat.title || msg.chat.username || ""),
            },
            from: {
              id: msg.from && msg.from.id,
              username: msg.from && msg.from.username,
            },
            text: msg.text,
            date: msg.date,
            message_id: msg.message_id,
          })
        );
      } catch (e) {
        console.warn("[TG][message] log failed:", e);
      }

      const chatId = msg.chat.id;
      if (msg.text === "/start") {
        await bot.sendMessage(
          chatId,
          "欢迎使用 记账机器人！\n输入 /help 查看帮助。"
        );
        return;
      }
      if (msg.text === "/help") {
        await bot.sendMessage(
          chatId,
          `🤖 bookkeeping_bot 记账机器人使用说明

📋 基础设置
1️⃣ 拉机器人进群后发送：开始记账
2️⃣ 设置操作人：设置操作人 @张三 （被设置为操作人的需要发送“申请操作人”命令才可被设置为操作人）
3️⃣ 删除操作人：删除操作人 @李四
4️⃣ 显示操作人：查看当前操作人列表

💰 记账操作
5️⃣ 入款格式：
   • +1000     → 入款1000元
   • +1000u    → 入款1000 USDT
   • 张三+100  → 为张三入款100元

6️⃣ 出款格式：
   • 下发1000   → 出款1000元
   • 下发1000u  → 出款1000 USDT
   • 张三 下发100 → 为张三出款100元

📊 查询功能
7️⃣ 显示账单：显示账单 [条数] - 查看最近账单记录
8️⃣ 最新汇率：显示今天的汇率情况
9️⃣ /我：查询自己个人的入款和下发记录

⚙️ 系统设置
🔟 设置汇率：设置汇率10（1CNY=10U）
1️⃣1️⃣ 设置费率：设置费率5（费率5%，设置费率-5为上浮5%）

🔄 记录管理
1️⃣2️⃣ 修改记录：引用消息发送"修改500"修改金额
1️⃣3️⃣ 撤销入款：撤销最近一条入款记录
1️⃣4️⃣ 撤销下发：撤销最近一条下发记录
1️⃣5️⃣ 删除账单：删除本群账单

🎮 群组功能
1️⃣6️⃣ 上课：机器人回复上课
1️⃣7️⃣ 下课：机器人回复下课并禁言群组

💡 使用提示：
• 支持人民币(CNY)和USDT两种货币
• 自动汇率转换显示
• 支持按用户名记账
• 支持批量操作和统计查询`
        );
        return;
      }
    });

    // 加载命令模块
    require("./routes/commands")(bot);
  } catch (err) {
    console.error("[TG] 启动失败:", err);
    process.exit(1);
  }
}

start();
