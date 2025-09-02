const registerSetupCommands = require('./commands/setup')
const registerTransactionCommands = require('./commands/transactions')
const registerRateCommands = require('./commands/rates')
const registerAdminCommands = require('./commands/admin')

module.exports = function registerCommands(bot) {
  registerSetupCommands(bot)
  registerTransactionCommands(bot)
  registerRateCommands(bot)
  registerAdminCommands(bot)
}
