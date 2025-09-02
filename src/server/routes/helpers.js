const { Op } = require("sequelize");
const {
  User,
  Chat,
  ChatSettings,
  ChatOperator,
  UserAlias,
  Transaction,
} = require("../models");

// 工具集合工厂：根据 bot 生成带权限与上下文能力的工具方法
function createHelpers(bot) {
  // 规范化用户名：去掉前导 @
  function normalizeUsername(name) {
    return (name || "").replace(/^@+/, "");
  }

  // 初始化/获取群信息，并确保存在一条默认群设置
  async function ensureChat(msg) {
    const tgChat = msg.chat;
    const [chat] = await Chat.findOrCreate({
      where: { telegramChatId: tgChat.id },
      defaults: {
        chatType: tgChat.type,
        title: tgChat.title || tgChat.username || "",
      },
    });
    await ChatSettings.findOrCreate({
      where: { chatId: chat.id },
      defaults: {},
    });
    return chat;
  }

  // 获取或创建用户（含展示名填充）
  async function getOrCreateUserFromMsg(from) {
    const [user] = await User.findOrCreate({
      where: { telegramId: String(from.id) },
      defaults: {
        username: normalizeUsername(from.username) || "",
        firstName: from.first_name || "",
        lastName: from.last_name || "",
        displayName:
          [from.first_name, from.last_name].filter(Boolean).join(" ") ||
          from.username ||
          "",
      },
    });
    return user;
  }

  // 群管理员判定（creator/administrator）
  async function isAdmin(chatId, userId) {
    try {
      const member = await bot.getChatMember(chatId, userId);
      return (
        member &&
        (member.status === "creator" || member.status === "administrator")
      );
    } catch (e) {
      return false;
    }
  }

  // 群操作人判定（chat_operators.is_active=1）
  async function isOperator(chatId, userId) {
    try {
      const chat = await Chat.findOne({ where: { telegramChatId: chatId } });
      if (!chat) return false;
      const user = await User.findOne({ where: { telegramId: String(userId) } });
      if (!user) return false;
      const op = await ChatOperator.findOne({
        where: { chatId: chat.id, userId: user.id, isActive: true },
      });
      return !!op;
    } catch (e) {
      return false;
    }
  }

  // 权限判定：
  // 1) allowAllUsers=1 -> 放行
  // 2) 群管理员 -> 放行
  // 3) chat_operators 中激活 -> 放行
  async function requireOperator(msg) {
    const chat = await ensureChat(msg);
    const settings = await ChatSettings.findOne({ where: { chatId: chat.id } });
    if (settings && settings.allowAllUsers) {
      return { chat, allowed: true };
    }
    if (await isAdmin(chat.telegramChatId, msg.from.id)) {
      return { chat, allowed: true };
    }
    const user = await getOrCreateUserFromMsg(msg.from);
    const op = await ChatOperator.findOne({
      where: { chatId: chat.id, userId: user.id, isActive: true },
    });
    return { chat, allowed: !!op };
  }

  // 解析 @提及或 text_mention，返回 User
  async function findUserByMention(msg, nameText) {
    // 1) 如果是回复某人的消息，直接用被回复用户
    if (msg.reply_to_message && msg.reply_to_message.from) {
      return await getOrCreateUserFromMsg(msg.reply_to_message.from);
    }
    if (msg.entities && Array.isArray(msg.entities)) {
      for (const ent of msg.entities) {
        if (ent.type === "text_mention" && ent.user) {
          const u = ent.user;
          const user = await getOrCreateUserFromMsg({
            id: u.id,
            username: normalizeUsername(u.username),
            first_name: u.first_name,
            last_name: u.last_name,
          });
          return user;
        }
      }
    }
    const at = (nameText || "").trim();
    const m = at.match(/^@([A-Za-z0-9_]{5,})$/);
    if (m) {
      const username = m[1];
      const user = await User.findOne({ where: { username } });
      if (user) return user;
    }
    // 2) 最后回退：基于别名解析（必要时创建虚拟用户并建立映射）
    const chat = await ensureChat(msg);
    const userViaAlias = await resolveSubjectByAlias(chat, at);
    if (userViaAlias) return userViaAlias;
    return null;
  }

  // 解析：+100 / +100u / +(-100)
  function parseAmountU(text) {
    const m = text.match(/^\+?(\-?\d+(?:\.\d+)?)(u)?$/i);
    if (!m) return null;
    return { amount: Number(m[1]), currency: m[2] ? "USDT" : "CNY" };
  }

  // 解析：下发100 / 下发100u / 下发-100
  function parsePayout(text) {
    const m = text.match(/^下发(\-?\d+(?:\.\d+)?)(u)?$/);
    if (!m) return null;
    return { amount: Number(m[1]), currency: m[2] ? "USDT" : "CNY" };
  }

  // 解析：入款-100 / 下发-100（错账修正）
  function parseFix(text) {
    let m = text.match(/^入款\-(\d+(?:\.\d+)?)$/);
    if (m) return { txnType: "INCOME", amount: -Number(m[1]) };
    m = text.match(/^下发\-(\d+(?:\.\d+)?)$/);
    if (m) return { txnType: "PAYOUT", amount: -Number(m[1]) };
    return null;
  }

  // 根据别名解析用户；若不存在则创建虚拟用户并绑定别名
  async function resolveSubjectByAlias(chat, aliasText) {
    const alias = (aliasText || "").trim();
    if (!alias) return null;
    if (!chat || !chat.id) {
      // 缺少 chat 时不创建别名，回退由调用方决定归属
      return null;
    }
    
    let username = null;
    // 若为 @username 形式，优先绑定到已存在的用户
    const m = alias.match(/^@([A-Za-z0-9_]{5,})$/);
    if (m) {
      username = m[1];
      const user = await User.findOne({ where: { username } });
      if (user) {
        // 确保别名映射存在
        const existed = await UserAlias.findOne({
          where: { chatId: chat.id, alias },
        });
        if (!existed) {
          await UserAlias.create({
            chatId: chat.id,
            userId: user.id,
            alias,
            isPrimary: false,
          });
        } else if (existed.userId !== user.id) {
          existed.userId = user.id;
          await existed.save();
        }
        return user;
      }
    }
    const existing = await UserAlias.findOne({
      where: { chatId: chat.id, alias },
      include: [{ model: User }],
    });
    if (existing) return existing.User;
    const user = await User.create({
      telegramId: `v_${chat.id}_${Date.now()}`,
      username: normalizeUsername(username || alias),
      displayName: alias,
      isVirtual: true,
    });
    await UserAlias.create({
      chatId: chat.id,
      userId: user.id,
      alias,
      isPrimary: true,
    });
    return user;
  }

  // 金额换算（CNY/USDT），依据群设置的 base_rate_cny_per_usdt
  async function computeAmounts(chatId, currency, amount) {
    const settings = await ChatSettings.findOne({ where: { chatId } });
    const rate =
      settings && settings.baseRateCnyPerUsdt
        ? Number(settings.baseRateCnyPerUsdt)
        : null;
    if (!rate) {
      return {
        amountCny: currency === "CNY" ? amount : null,
        amountUsdt: currency === "USDT" ? amount : null,
        rateUsed: null,
      };
    }
    if (currency === "CNY") {
      return { amountCny: amount, amountUsdt: amount / rate, rateUsed: rate };
    } else {
      return { amountCny: amount * rate, amountUsdt: amount, rateUsed: rate };
    }
  }

  // 读取当前费率百分比（可为负），默认 0
  async function getCurrentFeeRatePercent(chatId) {
    const settings = await ChatSettings.findOne({ where: { chatId } });
    if (!settings || settings.feeRatePercent == null) return 0;
    return Number(settings.feeRatePercent) || 0;
  }

  // 计算用于新建交易时的 费用/净额/换算金额
  // 入款：按费率折扣；下发：不扣费
  async function computeFeeAndAmountsForNew(
    chatId,
    txnType,
    currency,
    grossAmount
  ) {
    const feePct = await getCurrentFeeRatePercent(chatId);
    const isIncome = txnType === "INCOME";
    const netAmount = isIncome ? grossAmount * (1 - feePct / 100) : grossAmount;
    const feeAmount = isIncome ? grossAmount - netAmount : 0;
    const { amountCny, amountUsdt, rateUsed } = await computeAmounts(
      chatId,
      currency,
      netAmount
    );
    return { feePct, netAmount, feeAmount, amountCny, amountUsdt, rateUsed };
  }

  function computeDayStart(cutoverHour) {
    const now = new Date();
    const start = new Date(now);
    start.setHours(cutoverHour || 0, 0, 0, 0);
    if (cutoverHour !== -1 && now < start) {
      start.setDate(start.getDate() - 1);
    }
    return start;
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  // 底部常用按钮：完整账单 / 大白开发 / 使用说明
  function getFooterInlineKeyboard(params = null, context = null) {
    let billUrl = process.env.BILL_URL;
    
    // 构建默认参数
    let defaultParams = {};
    
    // 如果提供了上下文对象，自动构建相关参数
    if (context && typeof context === 'object') {
      // 添加 chatId 参数
      if (context.chat && context.chat.telegramChatId) {
        defaultParams.chatId = context.chat.telegramChatId;
      }
      
      // 添加 username 参数（个人账单时）
      if (context.user && context.user.username) {
        defaultParams.username = context.user.username;
      }
      
      // 设置日期范围：startDate为今天，endDate为明天
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      
      const todayStr = today.toISOString().split('T')[0]; // 格式: YYYY-MM-DD
      const tomorrowStr = tomorrow.toISOString().split('T')[0]; // 格式: YYYY-MM-DD
      
      defaultParams.startDate = todayStr;
      defaultParams.endDate = tomorrowStr;
    }
    
    // 合并默认参数和传入的参数，传入的参数优先级更高
    const finalParams = { ...defaultParams, ...(params || {}) };
    
    // 如果有参数，将其拼接到 billUrl 后面
    if (Object.keys(finalParams).length > 0) {
      const queryString = Object.keys(finalParams)
        .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(finalParams[key])}`)
        .join('&');
      billUrl = billUrl + (billUrl.includes('?') ? '&' : '?') + queryString;
    }
    
    const devUser = (process.env.DEV_TG_USERNAME || "dabai_dev").replace(
      /^@/,
      ""
    );
    const helpUser = (process.env.HELP_TG_USERNAME || "dabai_help").replace(
      /^@/,
      ""
    );
    return {
      inline_keyboard: [
        [
          { text: "完整账单", url: billUrl },
          { text: "大白开发", url: `https://t.me/${devUser}` },
          { text: "使用说明", url: `https://t.me/${helpUser}` },
        ],
      ],
    };
  }

  // 发送当日汇总（含入款/下发）。
  // 行内明细使用“交易当时”的费率与汇率：优先用 transaction.feeRatePercent 与 rateUsed。
  // 列表仅展示各自最新5条；汇总统计按当日全部有效交易计算。
  async function sendTodaySummary(chat) {
    const settings = await ChatSettings.findOne({ where: { chatId: chat.id } });
    const cutoverHour = settings ? settings.cutoverHour : 0;
    const dayStart =
      cutoverHour === -1 ? new Date(0) : computeDayStart(cutoverHour);
    const rows = await Transaction.findAll({
      where: {
        chatId: chat.id,
        status: "ACTIVE",
        createdAt: { [Op.gte]: dayStart },
      },
      order: [["createdAt", "ASC"]],
      include: [{ model: User, as: "SubjectUser" }],
    });

    const incomes = [];
    const payouts = [];
    for (const r of rows) {
      if (r.txnType === "INCOME") incomes.push(r);
      else if (r.txnType === "PAYOUT") payouts.push(r);
    }

    // 获取用于换算的汇率：优先交易时的 rateUsed，回退当前固定汇率
    function getRateFor(txn) {
      if (txn && txn.rateUsed != null) return Number(txn.rateUsed);
      if (settings && settings.baseRateCnyPerUsdt)
        return Number(settings.baseRateCnyPerUsdt);
      return null;
    }

    let totalIncomeOrigCny = 0;
    let totalIncomeNetCny = 0;
    let totalIncomeNetUsdt = 0;
    const incomeLinesAll = [];
    for (const r of incomes) {
      const ts = new Date(r.createdAt);
      const timeStr = ts.toTimeString().slice(0, 8);
      const who =
        (r.SubjectUser &&
          (r.SubjectUser.displayName || r.SubjectUser.username)) ||
        r.subjectName ||
        "";
      // 使用当时费率/汇率，回退到当前设置
      const feePctUsed =
        r.feeRatePercent != null ? Number(r.feeRatePercent) : 0;
      const rate = getRateFor(r);
      const feeBe = r.currency === "CNY" ? 1 : (rate || 0);
      const feeAmountOrigCny = (r.feeAmount != null ? Number(r.feeAmount) : 0) * feeBe;
      const netCny =
        r.amountCny != null
          ? Number(r.amountCny)
          : r.amountUsdt != null && rate != null
          ? Number(r.amountUsdt) * rate
          : 0;
      const netUsdt =
        r.amountUsdt != null
          ? Number(r.amountUsdt)
          : r.amountCny != null && rate != null
          ? Number(r.amountCny) / rate
          : 0;
      const grossCny = netCny + feeAmountOrigCny;

      totalIncomeOrigCny += grossCny;
      totalIncomeNetCny += netCny;
      totalIncomeNetUsdt += netUsdt;

      incomeLinesAll.push(
        `时间:${timeStr} 金额:${round2(grossCny)}*${round2(1 - feePctUsed / 100)} = ${round2(netCny)}CNY  ${round2(netUsdt)}U  归属:${who}`
      );
    }

    let totalPayoutCny = 0;
    let totalPayoutUsdt = 0;
    const payoutLinesAll = [];
    for (const r of payouts) {
      const ts = new Date(r.createdAt);
      const timeStr = ts.toTimeString().slice(0, 8);
      const who =
        (r.SubjectUser &&
          (r.SubjectUser.displayName || r.SubjectUser.username)) ||
        r.subjectName ||
        "";
      const rate = getRateFor(r);
      const netCny =
        r.amountCny != null
          ? Number(r.amountCny)
          : r.amountUsdt != null && rate != null
          ? Number(r.amountUsdt) * rate
          : 0;
      const netUsdt =
        r.amountUsdt != null
          ? Number(r.amountUsdt)
          : r.amountCny != null && rate != null
          ? Number(r.amountCny) / rate
          : 0;

      totalPayoutCny += netCny;
      totalPayoutUsdt += netUsdt;

      const cny = round2(netCny);
      const usdt = round2(netUsdt);
      const showUsdt =
        r.amountUsdt != null || (r.amountCny != null && rate != null);
      payoutLinesAll.push(
        `时间:${timeStr} 金额:${cny}${showUsdt ? `(${usdt}U)` : ""} 归属:${who}`
      );
    }

    const shouldPayoutCny = round2(totalIncomeNetCny);
    const shouldPayoutUsdt = round2(totalIncomeNetUsdt);
    const msgLines = [];
    const incomeLatest = incomeLinesAll.slice(-5);
    msgLines.push("💰 今日入款(" + incomes.length + "笔) 显示最新5笔");
    msgLines.push(incomeLatest.length ? incomeLatest.join("\n") : "暂无入款");
    msgLines.push("");
    const payoutLatest = payoutLinesAll.slice(-5);
    msgLines.push("📤 今日下发(" + payouts.length + "笔) 显示最新5笔");
    msgLines.push(payoutLatest.length ? payoutLatest.join("\n") : "暂无下发");
    msgLines.push("");
    msgLines.push(
      "🧾 总入款金额: " +
        round2(totalIncomeOrigCny) +
        (settings && settings.feeRatePercent != null
          ? ` 费率: ${round2(Number(settings.feeRatePercent))}%`
          : "") +
        (settings && settings.baseRateCnyPerUsdt
          ? ` 固定汇率: ${Number(settings.baseRateCnyPerUsdt)}`
          : "")
    );
    msgLines.push(`⚖️ 应下发: ${shouldPayoutCny} | ${shouldPayoutUsdt}U`);
    msgLines.push(
      `✅ 已下发: ${round2(totalPayoutCny)} | ${round2(totalPayoutUsdt)}U`
    );
    msgLines.push(
      `⏳ 未下发: ${round2(shouldPayoutCny - totalPayoutCny)} | ${round2(shouldPayoutUsdt - totalPayoutUsdt)}U`
    );
    await bot.sendMessage(chat.telegramChatId, msgLines.join("\n"), {
      reply_markup: getFooterInlineKeyboard(null, { chat }),
    });
  }

  return {
    ensureChat,
    getOrCreateUserFromMsg,
    isAdmin,
    isOperator,
    requireOperator,
    getCurrentFeeRatePercent,
    computeFeeAndAmountsForNew,
    findUserByMention,
    parseAmountU,
    parsePayout,
    parseFix,
    resolveSubjectByAlias,
    computeAmounts,
    computeDayStart,
    round2,
    sendTodaySummary,
    getFooterInlineKeyboard,
  };
}

module.exports = { createHelpers };
