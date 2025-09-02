const { ChatSettings } = require("../../models");
const { createHelpers } = require("../helpers");

module.exports = function registerAdminCommands(bot) {
  const { ensureChat, isAdmin } = createHelpers(bot);

  // 上课：解除群禁言
  bot.onText(/^上课$/i, async (msg) => {
    const chatId = msg.chat.id;
    
    // 检查权限：只有群管理员可以控制禁言
    if (!(await isAdmin(chatId, msg.from.id))) {
      return bot.sendMessage(chatId, "🚫 只有群管理员可以控制上课/下课。");
    }

    try {
      // 解除群禁言
      await bot.setChatPermissions(chatId, {
        can_send_messages: true,
        can_send_media_messages: true,
        can_send_polls: true,
        can_send_other_messages: true,
        can_add_web_page_previews: true,
        can_invite_users: true,
        can_pin_messages: true,
        can_change_info: true
      });

      // 更新群设置状态
      const chat = await ensureChat(msg);
      const [settings] = await ChatSettings.findOrCreate({
        where: { chatId: chat.id },
        defaults: {},
      });
      settings.classMode = false;
      await settings.save();

      await bot.sendMessage(chatId, "📚 上课了！群聊已解除禁言。");
    } catch (error) {
      console.error("上课命令执行失败:", error);
      await bot.sendMessage(chatId, "❌ 操作失败，请检查机器人权限或稍后重试。");
    }
  });

  // 下课：群禁言
  bot.onText(/^下课$/i, async (msg) => {
    const chatId = msg.chat.id;
    
    // 检查权限：只有群管理员可以控制禁言
    if (!(await isAdmin(chatId, msg.from.id))) {
      return bot.sendMessage(chatId, "🚫 只有群管理员可以控制上课/下课。");
    }

    try {
      // 设置群禁言
      await bot.setChatPermissions(chatId, {
        can_send_messages: false,
        can_send_media_messages: false,
        can_send_polls: false,
        can_send_other_messages: false,
        can_add_web_page_previews: false,
        can_invite_users: false,
        can_pin_messages: false,
        can_change_info: false
      });

      // 更新群设置状态
      const chat = await ensureChat(msg);
      const [settings] = await ChatSettings.findOrCreate({
        where: { chatId: chat.id },
        defaults: {},
      });
      settings.classMode = true;
      await settings.save();

      await bot.sendMessage(chatId, "🔇 下课了！群聊已禁言。发送\"上课\"可解除禁言。");
    } catch (error) {
      console.error("下课命令执行失败:", error);
      await bot.sendMessage(chatId, "❌ 操作失败，请检查机器人权限或稍后重试。");
    }
  });

  // 查看当前群状态
  bot.onText(/^群状态$/i, async (msg) => {
    const chatId = msg.chat.id;
    
    // 检查权限：只有群管理员可以查看状态
    if (!(await isAdmin(chatId, msg.from.id))) {
      return bot.sendMessage(chatId, "🚫 只有群管理员可以查看群状态。");
    }

    try {
      const chat = await ensureChat(msg);
      const settings = await ChatSettings.findOne({ where: { chatId: chat.id } });
      
      const isMuted = settings ? settings.classMode : false;
      const status = isMuted ? "🔇 已禁言" : "📚 正常";
      
      await bot.sendMessage(chatId, `📊 群状态：${status}\n\n发送"上课"解除禁言\n发送"下课"设置禁言`);
    } catch (error) {
      console.error("查看群状态失败:", error);
      await bot.sendMessage(chatId, "❌ 获取群状态失败，请稍后重试。");
    }
  });
}; 