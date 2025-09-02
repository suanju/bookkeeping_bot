const { sequelize, Transaction, User, ChatSettings } = require("../../models");
const { createHelpers } = require("../helpers");

module.exports = function registerTransactionCommands(bot) {
  const {
    ensureChat,
    getOrCreateUserFromMsg,
    requireOperator,
    getCurrentFeeRatePercent,
    parseAmountU,
    parsePayout,
    parseFix,
    resolveSubjectByAlias,
    computeAmounts,
    computeFeeAndAmountsForNew,
    sendTodaySummary,
    getFooterInlineKeyboard,
    round2,
  } = createHelpers(bot);

  async function ensureAllowedAndChat(msg) {
    const { chat, allowed } = await requireOperator(msg);
    if (!allowed) {
      await bot.sendMessage(
        chat.telegramChatId,
        "🚫 您不是本群操作人，无法记账。"
      );
      return null;
    }
    return chat;
  }

  // 入款（带名字）：张三 +100 / 张三 +100u
  bot.on("message", async (msg) => {
    if (!msg.text) return;
    const text = msg.text.trim();
    // 避免与“修改+金额”冲突
    if (/^修改\b/i.test(text)) return;
    const m = text.match(/^(.+?)\s*\+(\d+(?:\.\d+)?)(u)?$/i);
    if (!m) return;
    const chat = await ensureAllowedAndChat(msg); if (!chat) return;
    const alias = m[1];
    const amount = Number(m[2]);
    const currency = m[3] ? "USDT" : "CNY";
    const operator = await getOrCreateUserFromMsg(msg.from);
    const subject = await resolveSubjectByAlias(chat, alias);
    const { feePct, netAmount, feeAmount, amountCny, amountUsdt, rateUsed } =
      await computeFeeAndAmountsForNew(chat.id, "INCOME", currency, amount);
    const t = await sequelize.transaction();
    try {
      await Transaction.create(
        {
          chatId: chat.id,
          subjectUserId: subject ? subject.id : operator.id,
          operatorUserId: operator.id,
          messageId: msg.message_id,
          txnType: "INCOME",
          currency,
          amount: netAmount,
          amountCny,
          amountUsdt,
          rateUsed,
          feeRatePercent: feePct,
          feeAmount,
          status: "ACTIVE",
        },
        { transaction: t }
      );
      await t.commit();
      try {
        await sendTodaySummary(chat);
      } catch (summaryError) {
        console.error('发送汇总失败:', summaryError);
        // 汇总失败不影响记账成功，只记录错误
      }
    } catch (e) {
      await t.rollback();
      await bot.sendMessage(chat.telegramChatId, "记账失败，请稍后再试。");
    }
  });

  // 入款：+100 或 +100u（无名，归属操作人）
  // bot.on("message", async (msg) => {
  //   if (!msg.text) return;
  //   const text = msg.text.trim();
  //   // 避免与“修改+金额”冲突
  //   if (/^修改\b/i.test(text)) return;
  //   const amt = parseAmountU(text);
  //   if (!amt) return;
  //   const chat = await ensureAllowedAndChat(msg); if (!chat) return;
  //   const operator = await getOrCreateUserFromMsg(msg.from);
  //   const { feePct, netAmount, feeAmount, amountCny, amountUsdt, rateUsed } =
  //     await computeFeeAndAmountsForNew(
  //       chat.id,
  //       "INCOME",
  //       amt.currency,
  //       amt.amount
  //     );
  //   const t = await sequelize.transaction();
  //   try {
  //     await Transaction.create(
  //       {
  //         chatId: chat.id,
  //         subjectUserId: operator.id,
  //         operatorUserId: operator.id,
  //         messageId: msg.message_id,
  //         txnType: "INCOME",
  //         currency: amt.currency,
  //         amount: netAmount,
  //         amountCny,
  //         amountUsdt,
  //         rateUsed,
  //         feeRatePercent: feePct,
  //         feeAmount,
  //         status: "ACTIVE",
  //       },
  //       { transaction: t }
  //     );
  //     await t.commit();
  //     try {
  //       await sendTodaySummary(chat);
  //     } catch (summaryError) {
  //       console.error('发送汇总失败:', summaryError);
  //       // 汇总失败不影响记账成功，只记录错误
  //     }
  //   } catch (e) {
  //     await t.rollback();
  //     await bot.sendMessage(chat.telegramChatId, "记账失败，请稍后再试。");
  //   }
  // });

  // 下发（带名字）：张三 下发100 / 张三 下发100u
  bot.on("message", async (msg) => {
    if (!msg.text) return;
    const text = msg.text.trim();
    // 避免与“修改+金额”冲突
    if (/^修改\b/i.test(text)) return;
    const m = text.match(/^(.+?)\s*下发(\d+(?:\.\d+)?)(u)?$/);
    if (!m) return;
    const chat = await ensureAllowedAndChat(msg);
    const alias = m[1];
    const amount = Number(m[2]);
    const currency = m[3] ? "USDT" : "CNY";
    const operator = await getOrCreateUserFromMsg(msg.from);
    const subject = await resolveSubjectByAlias(chat, alias);
    const { feePct, netAmount, feeAmount, amountCny, amountUsdt, rateUsed } =
      await computeFeeAndAmountsForNew(chat.id, "PAYOUT", currency, amount);
    const t = await sequelize.transaction();
    try {
      await Transaction.create(
        {
          chatId: chat.id,
          subjectUserId: subject ? subject.id : operator.id,
          operatorUserId: operator.id,
          messageId: msg.message_id,
          txnType: "PAYOUT",
          currency,
          amount: netAmount,
          amountCny,
          amountUsdt,
          rateUsed,
          feeRatePercent: feePct,
          feeAmount,
          status: "ACTIVE",
        },
        { transaction: t }
      );
      await t.commit();
      try {
        await sendTodaySummary(chat);
      } catch (summaryError) {
        console.error('发送汇总失败:', summaryError);
        // 汇总失败不影响记账成功，只记录错误
      }
    } catch (e) {
      await t.rollback();
      await bot.sendMessage(chat.telegramChatId, "记账失败，请稍后再试。");
    }
  });

  // 下发：下发100 或 下发100u（无名，归属操作人）
  bot.on("message", async (msg) => {
    if (!msg.text) return;
    const p = parsePayout(msg.text.trim());
    if (!p) return;
    const chat = await ensureAllowedAndChat(msg);
    const operator = await getOrCreateUserFromMsg(msg.from);
    const { feePct, netAmount, feeAmount, amountCny, amountUsdt, rateUsed } =
      await computeFeeAndAmountsForNew(chat.id, "PAYOUT", p.currency, p.amount);
    const t = await sequelize.transaction();
    try {
      await Transaction.create(
        {
          chatId: chat.id,
          subjectUserId: operator.id,
          operatorUserId: operator.id,
          messageId: msg.message_id,
          txnType: "PAYOUT",
          currency: p.currency,
          amount: netAmount,
          amountCny,
          amountUsdt,
          rateUsed,
          feeRatePercent: feePct,
          feeAmount,
          status: "ACTIVE",
        },
        { transaction: t }
      );
      await t.commit();
      try {
        await sendTodaySummary(chat);
      } catch (summaryError) {
        console.error('发送汇总失败:', summaryError);
        // 汇总失败不影响记账成功，只记录错误
      }
    } catch (e) {
      await t.rollback();
      await bot.sendMessage(chat.telegramChatId, "记账失败，请稍后再试。");
    }
  });

  // 错账修正：入款-1000 或 下发-1000
  bot.on("message", async (msg) => {
    if (!msg.text) return;
    const f = parseFix(msg.text.trim());
    if (!f) return;
    const chat = await ensureAllowedAndChat(msg);
    const operator = await getOrCreateUserFromMsg(msg.from);
    const currency = "CNY";
    const feePct = await getCurrentFeeRatePercent(chat.id);
    const isIncome = f.txnType === "INCOME";
    const netAmount = isIncome ? f.amount * (1 - feePct / 100) : f.amount;
    const feeAmount = isIncome ? f.amount - netAmount : 0;
    const { amountCny, amountUsdt, rateUsed } = await computeAmounts(
      chat.id,
      currency,
      netAmount
    );
    const t = await sequelize.transaction();
    try {
      await Transaction.create(
        {
          chatId: chat.id,
          subjectUserId: operator.id,
          operatorUserId: operator.id,
          messageId: msg.message_id,
          txnType: f.txnType,
          currency,
          amount: netAmount,
          amountCny,
          amountUsdt,
          rateUsed,
          note: "错账修正",
          feeRatePercent: isIncome ? feePct : feePct,
          feeAmount,
          status: "ACTIVE",
        },
        { transaction: t }
      );
      await t.commit();
      try {
        await sendTodaySummary(chat);
      } catch (summaryError) {
        console.error('发送汇总失败:', summaryError);
        // 汇总失败不影响修正成功，只记录错误
      }
    } catch (e) {
      await t.rollback();
      await bot.sendMessage(chat.telegramChatId, "修正失败，请稍后再试。");
    }
  });

  // 引用消息修改金额：回复某条记账消息发送“修改+金额”或“修改金额”
  bot.on("message", async (msg) => {
    if (!msg.text || !msg.reply_to_message) return;
    const m = msg.text.trim().match(/^修改\s*\+?(\d+(?:\.\d+)?)(u)?$/i);
    if (!m) return;
    const chat = await ensureAllowedAndChat(msg);
    const targetMsgId = msg.reply_to_message.message_id;
    const t = await sequelize.transaction();
    try {
      const tx = await Transaction.findOne({
        where: { chatId: chat.id, messageId: targetMsgId, status: "ACTIVE" },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!tx) {
        await t.rollback();
        return bot.sendMessage(
          chat.telegramChatId,
          "🧐 未找到被引用的账单或账单不可修改。"
        );
      }

      const newGrossStr = m[1];
      const suffixU = !!m[2];
      const newGross = Number(newGrossStr);
      if (!Number.isFinite(newGross) || newGross < 0) {
        await t.rollback();
        return bot.sendMessage(chat.telegramChatId, "❓ 金额格式不正确。");
      }

      // 币种校验（暂不支持通过修改指令切换币种）
      if (suffixU && tx.currency !== "USDT") {
        await t.rollback();
        return bot.sendMessage(
          chat.telegramChatId,
          "⚠️ 原记录为CNY，暂不支持改为U。"
        );
      }
      if (!suffixU && tx.currency !== "CNY" && tx.currency !== "USDT") {
        // 正常不会到这里
        await t.rollback();
        return bot.sendMessage(
          chat.telegramChatId,
          "⚠️ 原记录币种异常，无法修改。"
        );
      }

      // 采用原记录的费率与汇率（若无则回退）
      const feePctUsed =
        tx.feeRatePercent != null
          ? Number(tx.feeRatePercent)
          : await getCurrentFeeRatePercent(chat.id);
      const rateUsed = tx.rateUsed != null ? Number(tx.rateUsed) : null;

      let netAmount;
      let feeAmount;
      if (tx.txnType === "INCOME") {
        netAmount = newGross * (1 - feePctUsed / 100);
        feeAmount = newGross - netAmount;
      } else {
        netAmount = newGross;
        feeAmount = 0;
      }

      // 按原币种与记录时的汇率计算冗余字段
      let amountCny = null;
      let amountUsdt = null;
      if (tx.currency === "CNY") {
        amountCny = netAmount;
        amountUsdt = rateUsed ? netAmount / rateUsed : null;
      } else if (tx.currency === "USDT") {
        amountUsdt = netAmount;
        amountCny = rateUsed ? netAmount * rateUsed : null;
      }

      tx.amount = netAmount;
      tx.amountCny = amountCny;
      tx.amountUsdt = amountUsdt;
      tx.feeRatePercent = feePctUsed;
      tx.feeAmount = feeAmount;
      tx.replyToMessageId = targetMsgId;
      await tx.save({ transaction: t });
      await t.commit();

      await bot.sendMessage(
        chat.telegramChatId,
        `✏️ 已修改金额为：${newGross}${suffixU ? "U" : ""}（类型：${
          tx.txnType === "INCOME" ? "入款" : "下发"
        }，币种：${tx.currency}）`
      );
      try {
        await sendTodaySummary(chat);
      } catch (summaryError) {
        console.error('发送汇总失败:', summaryError);
        // 汇总失败不影响修改成功，只记录错误
      }
    } catch (e) {
      await t.rollback();
      await bot.sendMessage(chat.telegramChatId, "❌ 修改失败，请稍后再试。");
    }
  });

  // 撤销最近一条入款
  bot.onText(/^撤销入款$/i, async (msg) => {
    const chat = await ensureAllowedAndChat(msg);
    const t = await sequelize.transaction();
    try {
      const lastIncome = await Transaction.findOne({
        where: { chatId: chat.id, status: "ACTIVE", txnType: "INCOME" },
        order: [["createdAt", "DESC"]],
        include: [{ model: User, as: "SubjectUser" }],
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!lastIncome) {
        await t.rollback();
        return bot.sendMessage(
          chat.telegramChatId,
          "🧐 未找到可撤销的入款记录。"
        );
      }
      lastIncome.status = "REVOKED";
      lastIncome.note =
        (lastIncome.note ? lastIncome.note + "；" : "") + "已撤销";
      await lastIncome.save({ transaction: t });
      await t.commit();
      const who =
        (lastIncome.SubjectUser &&
          (lastIncome.SubjectUser.displayName ||
            lastIncome.SubjectUser.username)) ||
        lastIncome.subjectName ||
        "";
      await bot.sendMessage(
        chat.telegramChatId,
        `🧹 已撤销最近入款：${Number(lastIncome.amount)} ${
          lastIncome.currency
        }${who ? " " + who : ""}`
      );
      try {
        await sendTodaySummary(chat);
      } catch (summaryError) {
        console.error('发送汇总失败:', summaryError);
        // 汇总失败不影响撤销成功，只记录错误
      }
    } catch (e) {
      await t.rollback();
      await bot.sendMessage(chat.telegramChatId, "❌ 撤销失败，请稍后再试。");
    }
  });

  // 撤销最近一条下发
  bot.onText(/^撤销下发$/i, async (msg) => {
    const chat = await ensureAllowedAndChat(msg);
    const t = await sequelize.transaction();
    try {
      const lastPayout = await Transaction.findOne({
        where: { chatId: chat.id, status: "ACTIVE", txnType: "PAYOUT" },
        order: [["createdAt", "DESC"]],
        include: [{ model: User, as: "SubjectUser" }],
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!lastPayout) {
        await t.rollback();
        return bot.sendMessage(
          chat.telegramChatId,
          "🧐 未找到可撤销的下发记录。"
        );
      }
      lastPayout.status = "REVOKED";
      lastPayout.note =
        (lastPayout.note ? lastPayout.note + "；" : "") + "已撤销";
      await lastPayout.save({ transaction: t });
      await t.commit();
      const who =
        (lastPayout.SubjectUser &&
          (lastPayout.SubjectUser.displayName ||
            lastPayout.SubjectUser.username)) ||
        lastPayout.subjectName ||
        "";
      await bot.sendMessage(
        chat.telegramChatId,
        `🧹 已撤销最近下发：${Number(lastPayout.amount)} ${
          lastPayout.currency
        }${who ? " " + who : ""}`
      );
      try {
        await sendTodaySummary(chat);
      } catch (summaryError) {
        console.error('发送汇总失败:', summaryError);
        // 汇总失败不影响撤销成功，只记录错误
      }
    } catch (e) {
      await t.rollback();
      await bot.sendMessage(chat.telegramChatId, "❌ 撤销失败，请稍后再试。");
    }
  });

  // 个人账单：/我 [可选条数]
  bot.onText(/^\/我(?:\s+(\d+))?$/i, async (msg, match) => {
    const chat = await ensureChat(msg)
    let user = await getOrCreateUserFromMsg(msg.from)
    // 若用户在本群存在主别名，优先用该别名绑定的用户，避免与 @别名 记账不一致
    const primaryAlias = await require('../helpers').createHelpers(bot).resolveSubjectByAlias(chat, '@' + (msg.from.username || ''))
    if (primaryAlias) user = primaryAlias
    const limit = Math.max(1, Math.min(Number(match && match[1]) || 10, 50))

    try {
      const settings = await ChatSettings.findOne({ where: { chatId: chat.id } });
      const rows = await Transaction.findAll({
        where: { chatId: chat.id, subjectUserId: user.id, status: 'ACTIVE' },
        order: [['createdAt', 'DESC']],
        limit,
      })

      const incomes = []
      const payouts = []
      for (const r of rows) {
        if (r.txnType === 'INCOME') incomes.push(r); else if (r.txnType === 'PAYOUT') payouts.push(r)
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
        const who = user.displayName || user.username || "";
        // 使用当时费率/汇率，回退到当前设置
        const feePctUsed = r.feeRatePercent != null ? Number(r.feeRatePercent) : 0;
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
        const who = user.displayName || user.username || "";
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
        const showUsdt = r.amountUsdt != null || (r.amountCny != null && rate != null);
        payoutLinesAll.push(
          `时间:${timeStr} 金额:${cny}${showUsdt ? `(${usdt}U)` : ""} 归属:${who}`
        );
      }

      const shouldPayoutCny = round2(totalIncomeNetCny - totalPayoutCny);
      const shouldPayoutUsdt = round2(totalIncomeNetUsdt - totalPayoutUsdt);
      const msgLines = [];
      const incomeLatest = incomeLinesAll.slice(-5);
      msgLines.push("💰 您的入款(" + incomes.length + "笔) 显示最新5笔");
      msgLines.push(incomeLatest.length ? incomeLatest.join("\n") : "暂无入款");
      msgLines.push("");
      const payoutLatest = payoutLinesAll.slice(-5);
      msgLines.push("📤 您的下发(" + payouts.length + "笔) 显示最新5笔");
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

      await bot.sendMessage(chat.telegramChatId, msgLines.join('\n'), { reply_markup: getFooterInlineKeyboard(null, { chat, user }) })
    } catch (e) {
      await bot.sendMessage(chat.telegramChatId, '❌ 查询失败，请稍后再试。')
    }
  })

  // 显示账单：显示账单 [可选条数]
  bot.onText(/^显示账单(?:\s+(\d+))?$/i, async (msg, match) => {
    const chat = await ensureChat(msg);
    const limit = Math.max(1, Math.min(Number(match && match[1]) || 10, 20)); // 默认10条，最多20条

    try {
      const settings = await ChatSettings.findOne({ where: { chatId: chat.id } });
      const transactions = await Transaction.findAll({
        where: { chatId: chat.id, status: 'ACTIVE' },
        include: [
          { model: User, as: 'SubjectUser', attributes: ['username', 'displayName'] },
          { model: User, as: 'OperatorUser', attributes: ['username', 'displayName'] }
        ],
        order: [['createdAt', 'DESC']],
        limit,
      });

      if (transactions.length === 0) {
        return bot.sendMessage(chat.telegramChatId, "📋 暂无账单记录");
      }

      // 获取用于换算的汇率：优先交易时的 rateUsed，回退当前固定汇率
      function getRateFor(txn) {
        if (txn && txn.rateUsed != null) return Number(txn.rateUsed);
        if (settings && settings.baseRateCnyPerUsdt)
          return Number(settings.baseRateCnyPerUsdt);
        return null;
      }

      const msgLines = [];
      msgLines.push(`📋 最近${transactions.length}条账单记录`);
      msgLines.push("");

      for (const txn of transactions) {
        const date = new Date(txn.createdAt);
        const timeStr = `${date.getMonth() + 1}-${date.getDate()} ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        
        // 获取用户名称
        const subjectName = txn.SubjectUser ? 
          (txn.SubjectUser.displayName || txn.SubjectUser.username || '未知用户') : 
          (txn.subjectName || '未知用户');
        
        const operatorName = txn.OperatorUser ? 
          (txn.OperatorUser.displayName || txn.OperatorUser.username || '未知操作员') : 
          '系统';

        // 计算显示金额
        const rate = getRateFor(txn);
        let displayAmount = '';
        if (txn.currency === 'CNY') {
          const cnyAmount = round2(Number(txn.amount));
          const usdtAmount = rate ? round2(Number(txn.amount) / rate) : null;
          displayAmount = `${cnyAmount}CNY${usdtAmount ? ` (${usdtAmount}U)` : ''}`;
        } else if (txn.currency === 'USDT') {
          const usdtAmount = round2(Number(txn.amount));
          const cnyAmount = rate ? round2(Number(txn.amount) * rate) : null;
          displayAmount = `${usdtAmount}U${cnyAmount ? ` (${cnyAmount}CNY)` : ''}`;
        } else {
          displayAmount = `${round2(Number(txn.amount))}${txn.currency}`;
        }

        // 添加手续费信息
        let feeInfo = '';
        if (txn.txnType === 'INCOME' && txn.feeAmount && Number(txn.feeAmount) > 0) {
          const feeRate = txn.feeRatePercent ? `${round2(Number(txn.feeRatePercent))}%` : '';
          feeInfo = ` 费率:${feeRate}`;
        }

        const typeIcon = txn.txnType === 'INCOME' ? '💰' : '📤';
        const typeText = txn.txnType === 'INCOME' ? '入款' : '下发';
        
        msgLines.push(`${typeIcon} ${timeStr} ${typeText} ${displayAmount}${feeInfo}`);
        msgLines.push(`   用户: ${subjectName} | 操作: ${operatorName}`);
        
        // 添加备注信息
        if (txn.note) {
          msgLines.push(`   备注: ${txn.note}`);
        }
        msgLines.push("");
      }

      // 添加统计信息
      const totalIncome = transactions.filter(t => t.txnType === 'INCOME').length;
      const totalPayout = transactions.filter(t => t.txnType === 'PAYOUT').length;
      msgLines.push(`📊 统计: 入款${totalIncome}笔 | 下发${totalPayout}笔`);

      await bot.sendMessage(chat.telegramChatId, msgLines.join('\n'));
    } catch (e) {
      console.error('显示账单失败:', e);
      await bot.sendMessage(chat.telegramChatId, '❌ 显示账单失败，请稍后再试。');
    }
  });
};
