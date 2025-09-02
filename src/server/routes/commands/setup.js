const { ChatSettings, ChatOperator, Transaction } = require("../../models");
const { createHelpers } = require("../helpers");

module.exports = function registerSetupCommands(bot) {
  const { ensureChat, isAdmin, isOperator, findUserByMention, getOrCreateUserFromMsg } = createHelpers(bot);

  // 开始记账：初始化群
  bot.onText(/^开始记账$/i, async (msg) => {
    const chat = await ensureChat(msg);
    await bot.sendMessage(
      chat.telegramChatId,
      "已初始化本群记账。使用“设置操作人 @用户”来授权可记账成员。 被设置为操作人的需要发送“申请操作人”命令才可被设置为操作人"
    );
  });

  // 申请操作人
  bot.onText(/^申请操作人$/i, async (msg) => {
    const chat = await ensureChat(msg);
    // 确保创建/更新申请者的真实用户记录（telegramId为真实ID）
    await getOrCreateUserFromMsg(msg.from);
    await bot.sendMessage(
      chat.telegramChatId,
      "申请操作人成功，请等待管理员审核。"
    );
  });

  // 设置汇率
  bot.onText(/^设置汇率\s*([\-\d\.]+)$/i, async (msg, match) => {
    const chatId = msg.chat.id;
    const allowed = (await isAdmin(chatId, msg.from.id)) || (await isOperator(chatId, msg.from.id));
    if (!allowed) {
      return bot.sendMessage(chatId, "只有群管理或操作人可以设置汇率。");
    }
    const chat = await ensureChat(msg);
    const rate = Number(match[1]);
    if (!Number.isFinite(rate) || rate <= 0) {
      return bot.sendMessage(chatId, "汇率格式不正确。");
    }
    const [settings] = await ChatSettings.findOrCreate({
      where: { chatId: chat.id },
      defaults: {},
    });
    settings.baseRateCnyPerUsdt = rate;
    await settings.save();
    await bot.sendMessage(chatId, `汇率设置成功! 当前汇率: ${rate}`);
  });

  // 设置费率（百分数，可负数）。支持“设置费率10%”或“设置费率10”。
  bot.onText(
    /^设置费率\s*([\-]?\d+(?:\.\d+)?)(?:\s*(?:%|％))?$/i,
    async (msg, match) => {
      const chatId = msg.chat.id;
      const allowed = (await isAdmin(chatId, msg.from.id)) || (await isOperator(chatId, msg.from.id));
      if (!allowed) {
        return bot.sendMessage(chatId, "只有群管理或操作人可以设置费率。");
      }
      const chat = await ensureChat(msg);
      const pct = Number(match[1]);
      if (!Number.isFinite(pct)) {
        return bot.sendMessage(chatId, "费率格式不正确。");
      }
      const [settings] = await ChatSettings.findOrCreate({
        where: { chatId: chat.id },
        defaults: {},
      });
      settings.feeRatePercent = pct;
      await settings.save();
      await bot.sendMessage(chatId, `费率设置成功! 当前费率: ${pct} %`);
    }
  );

  // 设置操作人
  bot.onText(/^设置操作人\s+(.+)$/i, async (msg, match) => {
    const chatId = msg.chat.id;
    if (!(await isAdmin(chatId, msg.from.id))) {
      return bot.sendMessage(chatId, "只有群管理可以设置操作人。");
    }
    const chat = await ensureChat(msg);
    const targetText = match[1];
    const user = await findUserByMention(msg, targetText);
    if (!user) {
      return bot.sendMessage(
        chatId,
        "未识别的用户，请使用带有可点击用户的 @ 提及方式。"
      );
    }
    await ChatOperator.upsert({
      chatId: chat.id,
      userId: user.id,
      isActive: true,
    });
    await bot.sendMessage(
      chatId,
      `已设置操作人：${
        user.username ? "@" + user.username : user.displayName || user.id
      }`
    );
  });

  // 删除操作人
  bot.onText(/^删除操作人\s+(.+)$/i, async (msg, match) => {
    const chatId = msg.chat.id;
    if (!(await isAdmin(chatId, msg.from.id))) {
      return bot.sendMessage(chatId, "只有群管理可以删除操作人。");
    }
    const chat = await ensureChat(msg);
    const targetText = match[1];
    const user = await findUserByMention(msg, targetText);
    if (!user) {
      return bot.sendMessage(
        chatId,
        "未识别的用户，请使用带有可点击用户的 @ 提及方式。"
      );
    }
    const op = await ChatOperator.findOne({
      where: { chatId: chat.id, userId: user.id },
    });
    if (!op) {
      return bot.sendMessage(chatId, "该用户不是操作人。");
    }
    op.isActive = false;
    await op.save();
    await bot.sendMessage(
      chatId,
      `已删除操作人：${
        user.username ? "@" + user.username : user.displayName || user.id
      }`
    );
  });

  // 显示操作人
  bot.onText(/^显示操作人$/i, async (msg) => {
    const chat = await ensureChat(msg);
    const ops = await ChatOperator.findAll({
      where: { chatId: chat.id, isActive: true },
      include: [{ model: require("../../models").User }],
    });
    if (ops.length === 0) {
      return bot.sendMessage(chat.telegramChatId, "当前没有已授权的操作人。");
    }
    const lines = ops.map(
      (o) =>
        `- ${
          o.User.username
            ? "@" + o.User.username
            : o.User.displayName || o.User.id
        }`
    );
    await bot.sendMessage(
      chat.telegramChatId,
      `已授权操作人：\n${lines.join("\n")}`
    );
  });

  // 删除账单（真删除本群全部ACTIVE交易）
  bot.onText(/^删除账单$/i, async (msg) => {
    const chatId = msg.chat.id;
    if (!(await isAdmin(chatId, msg.from.id))) {
      return bot.sendMessage(chatId, "只有群管理可以删除账单。");
    }
    const chat = await ensureChat(msg);
    const count = await Transaction.destroy({
      where: { chatId: chat.id, status: "ACTIVE" },
    });
    await bot.sendMessage(chatId, `已删除本群账单：${count} 条。`);
  });
};
