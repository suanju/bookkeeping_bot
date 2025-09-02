const { Sequelize } = require('sequelize')

let sequelize

function buildSequelizeFromEnv() {
  const database = process.env.DB_NAME || 'dabai_accounting'
  const username = process.env.DB_USER || 'root'
  const password = process.env.DB_PASS || ''
  const host = process.env.DB_HOST || '127.0.0.1'
  const port = Number(process.env.DB_PORT || '3306')

  return new Sequelize(database, username, password, {
    host,
    port,
    dialect: 'mysql',
    logging: false,
    dialectOptions: {
      // keep connection active
    }
  })
}

async function initDatabase() {
  if (!sequelize) {
    sequelize = buildSequelizeFromEnv()
  }

  try {
    await sequelize.authenticate()
    console.log('[DB] 已连接')
  } catch (error) {
    console.error('[DB] 连接失败:', error)
    throw error
  }
}

function getSequelize() {
  if (!sequelize) {
    sequelize = buildSequelizeFromEnv()
  }
  return sequelize
}

module.exports = {
  initDatabase,
  getSequelize,
}

