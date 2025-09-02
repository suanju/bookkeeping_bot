const { createHelpers } = require("../helpers")

const PAYMENT_METHOD_MAP = {
  all: undefined,
  bank: "bank",
  alipay: "alipay",
  wechat: "wechat",
}

async function fetchOkxTop10(methodKey) {
  const paymentMethod = PAYMENT_METHOD_MAP[methodKey] || undefined
  const params = new URLSearchParams({
    quoteCurrency: "cny",
    baseCurrency: "usdt",
    side: "sell", // 商家卖USDT，买家用CNY支付
    userType: "merchant",
    limit: "10",
  })
  if (paymentMethod) params.set("paymentMethod", paymentMethod)

  const url = `https://www.okx.com/v3/c2c/tradingOrders/books?${params.toString()}`
  const res = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 DaBaiAccountingBot/1.0",
      "accept": "application/json, text/plain, */*",
    },
    timeout: 10000,
  })
  if (!res.ok) throw new Error(`OKX HTTP ${res.status}`)
  const json = await res.json().catch(() => ({}))

  // 兼容多种结构，尽力提取价格与商家名
  const candidates = []
  function pushItem(price, name) {
    if (price == null) return
    const p = Number(price)
    if (!Number.isFinite(p)) return
    candidates.push({ price: p, name: String(name || "-") })
  }

  // 常见结构 data: [{price, advertiser:{nickName}}]
  if (Array.isArray(json?.data)) {
    for (const it of json.data) {
      pushItem(it.price ?? it.quotePrice ?? it.unitPrice, it?.advertiser?.nickName || it?.user?.nickName || it?.nickName || it?.userName)
      if (Array.isArray(it?.advertisementList)) {
        for (const ad of it.advertisementList) {
          pushItem(ad.price ?? ad.quotePrice ?? ad.unitPrice, ad?.advertiser?.nickName || ad?.user?.nickName || ad?.nickName || ad?.userName)
        }
      }
    }
  } else if (json?.data && typeof json.data === 'object') {
    const arr = json.data.sell || json.data.books || json.data.items || []
    if (Array.isArray(arr)) {
      for (const it of arr) {
        pushItem(it.price ?? it.quotePrice ?? it.unitPrice, it?.advertiser?.nickName || it?.user?.nickName || it?.nickName || it?.userName)
      }
    }
  }

  // 去重并截断Top10（已由limit控制，再保险）
  const seen = new Set()
  const list = []
  for (const c of candidates) {
    const key = `${c.price}|${c.name}`
    if (seen.has(key)) continue
    seen.add(key)
    list.push(c)
    if (list.length >= 10) break
  }
  return list
}

function renderTop10(list, title) {
  if (!list.length) return `${title}\n暂无数据`
  const lines = list.map((it, idx) => {
    const rank = String(idx + 1).padStart(2, '0')
    const price = it.price.toFixed(2)
    return `${rank})  ${price}    ${it.name}`
  })
  return `${title}\n${lines.join('\n')}`
}

function paymentKeyboard(activeKey) {
  function label(key, text) { return (key === activeKey) ? `✅ ${text}` : text }
  return {
    inline_keyboard: [[
      { text: label('all', '所有'), callback_data: 'rate:all' },
      { text: label('bank', '银行卡'), callback_data: 'rate:bank' },
      { text: label('alipay', '支付宝'), callback_data: 'rate:alipay' },
      { text: label('wechat', '微信'), callback_data: 'rate:wechat' },
    ]]
  }
}

module.exports = function registerRateCommands(bot) {
  const { ensureChat, getFooterInlineKeyboard } = createHelpers(bot)

  async function replyTop10(msg, methodKey) {
    const chat = await ensureChat(msg)
    try {
      const list = await fetchOkxTop10(methodKey)
      const methodText = {
        all: '全部支付方式',
        bank: '银行卡',
        alipay: '支付宝',
        wechat: '微信',
      }[methodKey] || '全部支付方式'
      const title = `OKX 商家 ${methodText} 实时交易汇率 Top10`
      const txt = renderTop10(list, title)
      // 合并顶部筛选 + 底部常用按钮
      await bot.sendMessage(chat.telegramChatId, txt, { reply_markup: {
        inline_keyboard: [
          ...paymentKeyboard(methodKey || 'all').inline_keyboard,
          ...getFooterInlineKeyboard(null, { chat }).inline_keyboard,
        ]
      } })
    } catch (e) {
      await bot.sendMessage(chat.telegramChatId, '获取OKX汇率失败，请稍后再试。')
    }
  }

  // 文字指令：最新汇率（默认支付宝）
  bot.onText(/^最新汇率$/i, async (msg) => {
    await replyTop10(msg, 'alipay')
  })

  // 回调按钮：rate:all / rate:bank / rate:alipay / rate:wechat
  bot.on('callback_query', async (q) => {
    const data = q.data || ''
    const m = data.match(/^rate:(all|bank|alipay|wechat)$/)
    if (!m) return
    const methodKey = m[1]
    // 使用原消息的chat与message
    await replyTop10({ chat: q.message.chat }, methodKey)
    // 回答回调以移除“等待”状态
    try { await bot.answerCallbackQuery(q.id) } catch (_) {}
  })
}

