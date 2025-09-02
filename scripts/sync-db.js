require('dotenv').config()
const { sequelize } = require('../src/server/models')

async function main() {
  try {
    await sequelize.authenticate()
    console.log('[DB] 已连接')
    await sequelize.sync({ alter: true })
    console.log('[DB] 同步完成')
    process.exit(0)
  } catch (err) {
    console.error('[DB] 同步失败:', err)
    process.exit(1)
  }
}

main()

