const TelegramBot = require('node-telegram-bot-api')

function createBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) {
    throw new Error('缺少 TELEGRAM_BOT_TOKEN')
  }
  const bot = new TelegramBot(token, { polling: true })
  return bot
}

module.exports = { createBot }

