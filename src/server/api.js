const express = require('express')
const cors = require('cors')
const { Op } = require('sequelize')
const { Transaction, User, ChatOperator, Chat } = require('./models')
const e = require('express')

const app = express()
const PORT = process.env.API_PORT || 3001

app.use(cors())
app.use(express.json())

function formatDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${month}-${day} ${hours}:${minutes}`
}

function formatAmount(amount, currency, rateUsed) {
  if (currency === 'USDT') {
    return `${amount} U |${(amount * rateUsed).toFixed(2)}CNY`
  }
  return `${amount} CNY |${(amount / rateUsed).toFixed(2)}U`
}

app.get('/api/bills', async (req, res) => {
  try {
    const { chatId, date, startDate, endDate, username } = req.query
    
    if (!chatId) {
      return res.status(400).json({ error: '缺少 chatId 参数' })
    }

    // 先根据 telegram_chat_id 查找 chat 记录
    const chat = await Chat.findOne({
      where: {
        telegramChatId: parseInt(chatId)
      }
    })

    if (!chat) {
      return res.status(404).json({ error: '聊天群组不存在' })
    }

    // 处理时间范围查询（使用半开区间 [start, end)）
    let createdAtFilter
    if (startDate && endDate) {
      // 按传入时间精确过滤：包含 start，排除 end
      const start = new Date(startDate)
      const end = new Date(endDate)
      createdAtFilter = { [Op.gte]: start, [Op.lt]: end }
    } else if (date) {
      // 单日：从当天 00:00 到次日 00:00（不包含）
      const targetDate = new Date(date)
      const start = new Date(targetDate)
      start.setHours(0, 0, 0, 0)
      const end = new Date(start)
      end.setDate(end.getDate() + 1)
      createdAtFilter = { [Op.gte]: start, [Op.lt]: end }
    } else {
      // 默认今天：从今天 00:00 到明天 00:00（不包含）
      const today = new Date()
      const start = new Date(today)
      start.setHours(0, 0, 0, 0)
      const end = new Date(start)
      end.setDate(end.getDate() + 1)
      createdAtFilter = { [Op.gte]: start, [Op.lt]: end }
    }

    // 构建查询条件，使用 chat.id 而不是 telegram_chat_id
    const whereCondition = {
      chatId: chat.id,
      createdAt: createdAtFilter,
      status: 'ACTIVE'
    }

    // 如果提供了username，先查找用户并添加用户ID条件
    if (username) {
      const user = await User.findOne({
        where: {
          username: username
        }
      })

      if (!user) {
        return res.status(404).json({ error: '用户不存在' })
      }
      
      whereCondition.subjectUserId = user.id
    }

    const transactions = await Transaction.findAll({
      where: whereCondition,
      include: [
        {
          model: User,
          as: 'SubjectUser',
          attributes: ['username', 'displayName']
        },
        {
          model: User,
          as: 'OperatorUser',
          attributes: ['username', 'displayName']
        }
      ],
      order: [['createdAt', 'DESC']]
    })

    const addData = []
    const downData = []
    let nofeeTotalAmount = 0
    let nofeeTotalAmountU = 0
    let totalAmount = 0
    let totalAmountU = 0
    let totalDowned = 0
    let totalDownedU = 0

    for (const txn of transactions) {
      const dateStr = formatDate(txn.createdAt)
      const amount = parseFloat(txn.amount) + parseFloat(txn.feeAmount)
      const nofeeAmount = parseFloat(txn.amount)
      const formattedAmount = formatAmount(amount, txn.currency, txn.rateUsed)
      
      const subjectName = txn.subjectName || 
        (txn.SubjectUser ? `${txn.SubjectUser.username || txn.SubjectUser.displayName}` : '')
      
      const operatorName = txn.OperatorUser ? 
        (txn.OperatorUser.username ? `${txn.OperatorUser.username}` : txn.OperatorUser.displayName) : 'all'

      const rateUsed = `1CNY = ${txn.rateUsed ? txn.rateUsed : 1}U`
      if (txn.txnType === 'INCOME') {
        addData.push({
          date: dateStr,
          amount: formattedAmount,
          user: subjectName,
          opt: operatorName,
          rateUsed: rateUsed
        })
        if(txn.currency === 'USDT'){
          totalAmount += amount * txn.rateUsed
          totalAmountU += amount
          nofeeTotalAmount += nofeeAmount * txn.rateUsed
          nofeeTotalAmountU += nofeeAmount
        }else{
          totalAmount += amount
          totalAmountU += amount / txn.rateUsed
          nofeeTotalAmount += nofeeAmount
          nofeeTotalAmountU += nofeeAmount / txn.rateUsed
        }
      } else if (txn.txnType === 'PAYOUT') {
        downData.push({
          date: dateStr,
          amount: formattedAmount,
          user: subjectName,
          opt: operatorName,
          rateUsed: rateUsed
        })
        if(txn.currency === 'USDT'){
          totalDowned += amount * txn.rateUsed
          totalDownedU += amount
        }else{
          totalDowned += amount
          totalDownedU += amount / txn.rateUsed
        }
      }
    }

    const userStats = {}
    for (const txn of transactions) {
      const subjectName = txn.subjectName || 
        (txn.SubjectUser ? `${txn.SubjectUser.username || txn.SubjectUser.displayName}` : '')
      
      if (!userStats[subjectName]) {
        userStats[subjectName] = { up: 0, downed: 0, uptUsdt: 0, downedtUsdt: 0, count: 0,rateUsed:0 }
      }
      
      const amount = parseFloat(txn.amount) + parseFloat(txn.feeAmount)
      if (txn.txnType === 'INCOME') {
        if(txn.currency === 'USDT'){
          userStats[subjectName].up += amount * txn.rateUsed
          userStats[subjectName].uptUsdt += amount
        }else{
          userStats[subjectName].up += amount
          userStats[subjectName].uptUsdt += amount / txn.rateUsed
        }
      } else {
        if(txn.currency === 'USDT'){
          userStats[subjectName].downed += amount * txn.rateUsed
          userStats[subjectName].downedtUsdt += amount
        }else{
          userStats[subjectName].downed += amount
          userStats[subjectName].downedtUsdt += amount / txn.rateUsed
        }
      }
      userStats[subjectName].count++
      userStats[subjectName].rateUsed = txn.rateUsed
      
    }

    const userTotalData = Object.entries(userStats).map(([user, stats]) => ({
      user,
      up: `${stats.up.toFixed(2)} CNY | ${stats.uptUsdt.toFixed(2)}U`,
      downed: `${stats.downed.toFixed(2)} CNY | ${stats.downedtUsdt.toFixed(2)}U`,
      un_down: `${(stats.up - stats.downed).toFixed(2)} CNY | ${(stats.uptUsdt - stats.downedtUsdt).toFixed(2)}U`,
      count: stats.count,
      rateUsed: stats.rateUsed
    }))

    const optStats = {}
    for (const txn of transactions) {
      const operatorName = txn.OperatorUser ? 
        (txn.OperatorUser.username ? `${txn.OperatorUser.username}` : txn.OperatorUser.displayName) : 'all'
      
      if (!optStats[operatorName]) {
        optStats[operatorName] = { up: 0, downed: 0, uptUsdt: 0, downedtUsdt: 0, count: 0 }
      }
      
      const amount = parseFloat(txn.amount) + parseFloat(txn.feeAmount)
      if (txn.txnType === 'INCOME') {
        if(txn.currency === 'USDT'){
          optStats[operatorName].up += amount * txn.rateUsed
          optStats[operatorName].uptUsdt += amount
        }else{
          optStats[operatorName].up += amount
          optStats[operatorName].uptUsdt += amount / txn.rateUsed
        }
      } else {
        if(txn.currency === 'USDT'){
          optStats[operatorName].downed += amount * txn.rateUsed
          optStats[operatorName].downedtUsdt += amount
        }else{
          optStats[operatorName].downed += amount
          optStats[operatorName].downedtUsdt += amount / txn.rateUsed
        }
      }
      optStats[operatorName].count++
    }

    const optTotalData = Object.entries(optStats).map(([opt, stats]) => ({
      opt,
      up: `${stats.up.toFixed(2)} CNY | ${stats.uptUsdt.toFixed(2)}U`,
      downed: `${stats.downed.toFixed(2)} CNY | ${stats.downedtUsdt.toFixed(2)}U`,
      un_down: `${(stats.up - stats.downed).toFixed(2)} CNY | ${(stats.uptUsdt - stats.downedtUsdt).toFixed(2)}U`,
      count: stats.count
    }))


    const totalData = {
      needDown: Number(nofeeTotalAmount).toFixed(2),
      downed: Number(totalDowned).toFixed(2),
      undown: Number(nofeeTotalAmount - totalDowned).toFixed(2),
      totalAmount: Number(totalAmount).toFixed(2),
      needDownU: Number(nofeeTotalAmountU).toFixed(2),
      downedU: Number(totalDownedU).toFixed(2),
      undownU: Number(nofeeTotalAmountU - totalDownedU).toFixed(2),
      totalAmountU: Number(totalAmountU).toFixed(2)
    }

    res.json({
      totalData,
      addData,
      downData,
      userTotalData,
      optTotalData
    })

  } catch (error) {
    console.error('[API] 获取账单数据失败:', error)
    res.status(500).json({ error: '服务器内部错误' })
  }
})

app.get('/api/chats', async (req, res) => {
  try {
    const { Chat } = require('./models')
    
    const chats = await Chat.findAll({
      include: [{
        model: require('./models').ChatSettings,
        attributes: ['title']
      }],
      order: [['createdAt', 'DESC']]
    })

    const chatList = chats.map(chat => ({
      id: chat.telegramChatId,
      title: chat.title || `聊天 ${chat.telegramChatId}`,
      type: chat.chatType
    }))

    res.json(chatList)
  } catch (error) {
    console.error('[API] 获取聊天列表失败:', error)
    res.status(500).json({ error: '服务器内部错误' })
  }
})

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

function startApiServer() {
  app.listen(PORT, () => {
    console.log(`[API] 服务器已启动，端口: ${PORT}`)
  })
}

module.exports = { startApiServer }
