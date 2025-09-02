const { DataTypes } = require('sequelize')
const { getSequelize } = require('../lib/db')

const sequelize = getSequelize()

// Users（兼容 sql/init.sql 的更完整结构）
const User = sequelize.define('User', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  telegramId: { field: 'telegram_id', type: DataTypes.STRING(64), allowNull: false, unique: true },
  username: { type: DataTypes.STRING(255), allowNull: true },
  firstName: { field: 'first_name', type: DataTypes.STRING(255), allowNull: true },
  lastName: { field: 'last_name', type: DataTypes.STRING(255), allowNull: true },
  displayName: { field: 'display_name', type: DataTypes.STRING(255), allowNull: true },
  isVirtual: { field: 'is_virtual', type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'users',
  timestamps: true,
  underscored: true,
})

// Chats
const Chat = sequelize.define('Chat', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  telegramChatId: { field: 'telegram_chat_id', type: DataTypes.BIGINT, allowNull: false, unique: true },
  chatType: { field: 'chat_type', type: DataTypes.ENUM('private', 'group', 'supergroup', 'channel'), allowNull: false },
  title: { type: DataTypes.STRING(255), allowNull: true },
}, {
  tableName: 'chats',
  timestamps: true,
  underscored: true,
})

// Chat Settings
const ChatSettings = sequelize.define('ChatSettings', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  chatId: { field: 'chat_id', type: DataTypes.BIGINT, allowNull: false, unique: true },
  allowAllUsers: { field: 'allow_all_users', type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  cutoverHour: { field: 'cutover_hour', type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  baseRateCnyPerUsdt: { field: 'base_rate_cny_per_usdt', type: DataTypes.DECIMAL(20, 8), allowNull: true },
  feeRatePercent: { field: 'fee_rate_percent', type: DataTypes.DECIMAL(10, 4), allowNull: true },
  realtimeRateEnabled: { field: 'realtime_rate_enabled', type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  classMode: { field: 'class_mode', type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'chat_settings',
  timestamps: true,
  underscored: true,
})

// Chat Operators
const ChatOperator = sequelize.define('ChatOperator', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  chatId: { field: 'chat_id', type: DataTypes.BIGINT, allowNull: false },
  userId: { field: 'user_id', type: DataTypes.BIGINT, allowNull: false },
  operatorAlias: { field: 'operator_alias', type: DataTypes.STRING(100), allowNull: true },
  isActive: { field: 'is_active', type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: 'chat_operators',
  timestamps: true,
  underscored: true,
})

// User Aliases
const UserAlias = sequelize.define('UserAlias', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  chatId: { field: 'chat_id', type: DataTypes.BIGINT, allowNull: false },
  userId: { field: 'user_id', type: DataTypes.BIGINT, allowNull: false },
  alias: { type: DataTypes.STRING(100), allowNull: false },
  isPrimary: { field: 'is_primary', type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'user_aliases',
  timestamps: true,
  underscored: true,
})

// Transactions（扩展字段）
const Transaction = sequelize.define('Transaction', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  chatId: { field: 'chat_id', type: DataTypes.BIGINT, allowNull: false },
  subjectUserId: { field: 'subject_user_id', type: DataTypes.BIGINT, allowNull: true },
  subjectName: { field: 'subject_name', type: DataTypes.STRING(255), allowNull: true },
  operatorUserId: { field: 'operator_user_id', type: DataTypes.BIGINT, allowNull: false },
  messageId: { field: 'message_id', type: DataTypes.BIGINT, allowNull: true },
  replyToMessageId: { field: 'reply_to_message_id', type: DataTypes.BIGINT, allowNull: true },
  txnType: { field: 'txn_type', type: DataTypes.ENUM('INCOME', 'PAYOUT'), allowNull: false },
  currency: { type: DataTypes.ENUM('CNY', 'USDT'), allowNull: false },
  amount: { type: DataTypes.DECIMAL(20, 8), allowNull: false },
  amountCny: { field: 'amount_cny', type: DataTypes.DECIMAL(20, 8), allowNull: true },
  amountUsdt: { field: 'amount_usdt', type: DataTypes.DECIMAL(20, 8), allowNull: true },
  rateUsed: { field: 'rate_used', type: DataTypes.DECIMAL(20, 8), allowNull: true },
  feeRatePercent: { field: 'fee_rate_percent', type: DataTypes.DECIMAL(10, 4), allowNull: true },
  feeAmount: { field: 'fee_amount', type: DataTypes.DECIMAL(20, 8), allowNull: true },
  note: { type: DataTypes.STRING(255), allowNull: true },
  status: { type: DataTypes.ENUM('ACTIVE', 'REVOKED', 'DELETED'), allowNull: false, defaultValue: 'ACTIVE' },
  editedFromTransactionId: { field: 'edited_from_transaction_id', type: DataTypes.BIGINT, allowNull: true },
  revertedByTransactionId: { field: 'reverted_by_transaction_id', type: DataTypes.BIGINT, allowNull: true },
  deletedAt: { field: 'deleted_at', type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'transactions',
  timestamps: true,
  underscored: true,
  paranoid: false,
})

// Associations
Chat.hasOne(ChatSettings, { foreignKey: 'chatId' })
ChatSettings.belongsTo(Chat, { foreignKey: 'chatId' })

Chat.hasMany(ChatOperator, { foreignKey: 'chatId' })
ChatOperator.belongsTo(Chat, { foreignKey: 'chatId' })
User.hasMany(ChatOperator, { foreignKey: 'userId' })
ChatOperator.belongsTo(User, { foreignKey: 'userId' })

Chat.hasMany(Transaction, { foreignKey: 'chatId' })
Transaction.belongsTo(Chat, { foreignKey: 'chatId' })
User.hasMany(Transaction, { as: 'SubjectTransactions', foreignKey: 'subjectUserId' })
User.hasMany(Transaction, { as: 'OperatedTransactions', foreignKey: 'operatorUserId' })
Transaction.belongsTo(User, { as: 'SubjectUser', foreignKey: 'subjectUserId' })
Transaction.belongsTo(User, { as: 'OperatorUser', foreignKey: 'operatorUserId' })

Chat.hasMany(UserAlias, { foreignKey: 'chatId' })
UserAlias.belongsTo(Chat, { foreignKey: 'chatId' })
User.hasMany(UserAlias, { foreignKey: 'userId' })
UserAlias.belongsTo(User, { foreignKey: 'userId' })

module.exports = {
  sequelize,
  User,
  Chat,
  ChatSettings,
  ChatOperator,
  UserAlias,
  Transaction,
}

