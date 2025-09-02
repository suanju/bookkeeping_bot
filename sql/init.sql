SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS bookkeeping_bot
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci
  COMMENT = 'bookkeeping_bot 记账机器人数据库';
USE bookkeeping_bot;

-- 群表
CREATE TABLE IF NOT EXISTS chats (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '内部主键',
  telegram_chat_id BIGINT NOT NULL UNIQUE COMMENT 'Telegram Chat ID',
  chat_type ENUM('private','group','supergroup','channel') NOT NULL COMMENT 'Telegram 群类型',
  title VARCHAR(255) NULL COMMENT '群名称',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB COMMENT='Telegram 群';

-- 用户表（兼容现有 users）
CREATE TABLE IF NOT EXISTS users (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '内部主键',
  telegram_id VARCHAR(64) NOT NULL UNIQUE COMMENT 'Telegram User ID（字符串）',
  username VARCHAR(255) NULL COMMENT 'Telegram @username',
  first_name VARCHAR(255) NULL COMMENT '名',
  last_name VARCHAR(255) NULL COMMENT '姓',
  display_name VARCHAR(255) NULL COMMENT '展示名（用于报表）',
  is_virtual TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否虚拟用户（仅名字入账未绑定）',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB COMMENT='Telegram 用户与虚拟账户';

-- 群设置（单行/群）
CREATE TABLE IF NOT EXISTS chat_settings (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  chat_id BIGINT NOT NULL UNIQUE COMMENT '关联 chats.id',
  allow_all_users TINYINT(1) NOT NULL DEFAULT 0 COMMENT '设置所有人：群里所有人可使用记账',
  cutover_hour INT NOT NULL DEFAULT 0 COMMENT '日切小时，-1=永不刷新，0..23=小时',
  base_rate_cny_per_usdt DECIMAL(20,8) NULL COMMENT '默认汇率：CNY/USDT',
  fee_rate_percent DECIMAL(10,4) NULL COMMENT '默认费率(%)，可负数表示上浮',
  realtime_rate_enabled TINYINT(1) NOT NULL DEFAULT 0 COMMENT '汇率微调/实时模式开关',
  class_mode TINYINT(1) NOT NULL DEFAULT 0 COMMENT '上课/下课状态，1=下课(禁言中)',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  CONSTRAINT fk_chat_settings_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT chk_cutover_hour CHECK (cutover_hour = -1 OR (cutover_hour >= 0 AND cutover_hour <= 23))
) ENGINE=InnoDB COMMENT='每个群的一组业务开关与默认参数';

-- 群操作人（授权白名单）
CREATE TABLE IF NOT EXISTS chat_operators (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  chat_id BIGINT NOT NULL COMMENT '群',
  user_id BIGINT NOT NULL COMMENT '用户',
  operator_alias VARCHAR(100) NULL COMMENT '在群内的操作别名（可选）',
  is_active TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否有效',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  UNIQUE KEY uk_chat_operator (chat_id, user_id),
  KEY idx_chat_operators_chat (chat_id),
  KEY idx_chat_operators_user (user_id),
  CONSTRAINT fk_chat_operators_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_chat_operators_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='群内授权操作人';

-- 群内名字别名映射（名字入款/下发）
CREATE TABLE IF NOT EXISTS user_aliases (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  chat_id BIGINT NOT NULL COMMENT '群',
  user_id BIGINT NOT NULL COMMENT '绑定用户（可为虚拟用户）',
  alias VARCHAR(100) NOT NULL COMMENT '别名（如 张三）',
  is_primary TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否主显示名',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  UNIQUE KEY uk_chat_alias (chat_id, alias),
  KEY idx_user_aliases_user (user_id),
  CONSTRAINT fk_user_aliases_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_user_aliases_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='群内名字到用户的映射';

-- 汇率/费率历史（可群级/全局）
CREATE TABLE IF NOT EXISTS exchange_rates (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  chat_id BIGINT NULL COMMENT '群级汇率，NULL=全局',
  cny_per_usdt DECIMAL(20,8) NOT NULL COMMENT '汇率：CNY/USDT',
  fee_rate_percent DECIMAL(10,4) NULL COMMENT '费率(%)',
  source ENUM('MANUAL','AUTO','ADJUST') NOT NULL DEFAULT 'MANUAL' COMMENT '来源：手动/自动/微调',
  effective_at DATETIME NOT NULL COMMENT '生效时间',
  is_current TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否当前使用（快速查询）',
  operator_user_id BIGINT NULL COMMENT '设置人',
  note VARCHAR(255) NULL COMMENT '备注',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  KEY idx_rates_chat_eff (chat_id, effective_at DESC),
  KEY idx_rates_current (chat_id, is_current),
  CONSTRAINT fk_rates_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_rates_operator FOREIGN KEY (operator_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='汇率与费率历史';

-- 交易表（核心：入款/下发/撤销/修改/删除）
CREATE TABLE IF NOT EXISTS transactions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  chat_id BIGINT NOT NULL COMMENT '所属群',
  subject_user_id BIGINT NULL COMMENT '账单归属用户（可为虚拟/或为空配合 subject_name）',
  subject_name VARCHAR(255) NULL COMMENT '账单归属显示名（当未绑定用户时记录文本）',
  operator_user_id BIGINT NOT NULL COMMENT '操作人（执行指令的人）',
  message_id BIGINT NULL COMMENT 'Telegram 消息ID（用于引用修改/撤销追踪）',
  reply_to_message_id BIGINT NULL COMMENT '被引用消息ID（如修改命令）',
  txn_type ENUM('INCOME','PAYOUT') NOT NULL COMMENT '交易类型：入款/下发',
  currency ENUM('CNY','USDT') NOT NULL COMMENT '币种',
  amount DECIMAL(20,8) NOT NULL COMMENT '原始金额（与 currency 对应）',
  amount_cny DECIMAL(20,8) NULL COMMENT '折合CNY（冗余便于查询）',
  amount_usdt DECIMAL(20,8) NULL COMMENT '折合USDT（冗余便于查询）',
  rate_used DECIMAL(20,8) NULL COMMENT '使用的汇率 CNY/USDT',
  fee_rate_percent DECIMAL(10,4) NULL COMMENT '费率(%) 当时取值',
  fee_amount DECIMAL(20,8) NULL COMMENT '费额（正负皆可）',
  note VARCHAR(255) NULL COMMENT '备注',
  status ENUM('ACTIVE','REVOKED','DELETED') NOT NULL DEFAULT 'ACTIVE' COMMENT '状态：有效/已撤销/已删除',
  edited_from_transaction_id BIGINT NULL COMMENT '若由修改产生，指向被修改的原交易',
  reverted_by_transaction_id BIGINT NULL COMMENT '若被撤销，指向撤销动作对应交易ID（或反向）',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted_at DATETIME NULL COMMENT '软删除时间（配合 status=DELETED）',
  KEY idx_txn_chat_created (chat_id, created_at DESC),
  KEY idx_txn_chat_type_status_created (chat_id, txn_type, status, created_at DESC),
  KEY idx_txn_subject (subject_user_id),
  KEY idx_txn_operator (operator_user_id),
  KEY idx_txn_msg (chat_id, message_id),
  KEY idx_txn_edit_from (edited_from_transaction_id),
  KEY idx_txn_reverted_by (reverted_by_transaction_id),
  CONSTRAINT fk_txn_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_txn_subject_user FOREIGN KEY (subject_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_txn_operator_user FOREIGN KEY (operator_user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_txn_edit_from FOREIGN KEY (edited_from_transaction_id) REFERENCES transactions(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_txn_reverted_by FOREIGN KEY (reverted_by_transaction_id) REFERENCES transactions(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='群内账单记录（入款/下发/修改/撤销）';

-- 交易审计日志（全量对比）
CREATE TABLE IF NOT EXISTS transaction_audit_logs (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  transaction_id BIGINT NOT NULL COMMENT '关联交易',
  action ENUM('CREATE','EDIT','REVOKE','DELETE') NOT NULL COMMENT '动作',
  snapshot_before JSON NULL COMMENT '动作前快照（部分/全量）',
  snapshot_after JSON NULL COMMENT '动作后快照（部分/全量）',
  operator_user_id BIGINT NULL COMMENT '操作者',
  message_id BIGINT NULL COMMENT '对应消息ID',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '记录时间',
  KEY idx_audit_txn_created (transaction_id, created_at),
  KEY idx_audit_operator (operator_user_id),
  CONSTRAINT fk_audit_txn FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_audit_operator FOREIGN KEY (operator_user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='交易审计日志（可回放）';

-- 计时打卡
CREATE TABLE IF NOT EXISTS clock_sessions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  chat_id BIGINT NOT NULL COMMENT '群',
  user_id BIGINT NOT NULL COMMENT '打卡人',
  started_at DATETIME NOT NULL COMMENT '开始时间',
  stopped_at DATETIME NULL COMMENT '停止时间',
  duration_seconds BIGINT NULL COMMENT '持续时长（秒）',
  auto_transaction_id BIGINT NULL COMMENT '若自动记账，关联生成的交易',
  status ENUM('RUNNING','STOPPED','CANCELLED') NOT NULL DEFAULT 'RUNNING' COMMENT '状态',
  note VARCHAR(255) NULL COMMENT '备注',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  KEY idx_clock_chat_user (chat_id, user_id, started_at DESC),
  KEY idx_clock_status (status),
  CONSTRAINT fk_clock_chat FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_clock_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_clock_auto_txn FOREIGN KEY (auto_transaction_id) REFERENCES transactions(id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='计时打卡会话';

-- 示例视图：群内用户余额（入款-下发）
CREATE OR REPLACE VIEW v_chat_user_balances AS
SELECT
  t.chat_id,
  COALESCE(t.subject_user_id, 0) AS subject_user_id,
  SUM(CASE WHEN t.status = 'ACTIVE' AND t.txn_type = 'INCOME' THEN COALESCE(t.amount_cny, 0) ELSE 0 END) -
  SUM(CASE WHEN t.status = 'ACTIVE' AND t.txn_type = 'PAYOUT' THEN COALESCE(t.amount_cny, 0) ELSE 0 END)
    AS balance_cny,
  SUM(CASE WHEN t.status = 'ACTIVE' AND t.txn_type = 'INCOME' THEN COALESCE(t.amount_usdt, 0) ELSE 0 END) -
  SUM(CASE WHEN t.status = 'ACTIVE' AND t.txn_type = 'PAYOUT' THEN COALESCE(t.amount_usdt, 0) ELSE 0 END)
    AS balance_usdt
FROM transactions t
GROUP BY t.chat_id, COALESCE(t.subject_user_id, 0);