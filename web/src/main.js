const app = document.querySelector('#app')
app.innerHTML = `
  <main style="font-family: system-ui, Arial; padding: 24px">
    <h1>DaBai Accounting</h1>
    <p>前端占位页面。Telegram 机器人在 Node 端运行中。</p>
    <ol>
      <li>复制 .env.example 为 .env 并填写 <code>TELEGRAM_BOT_TOKEN</code> 与数据库信息</li>
      <li>运行 <code>npm run db:sync</code> 初始化数据库</li>
      <li>运行 <code>npm run dev</code> 同时启动前端与机器人</li>
    </ol>
  </main>
`

