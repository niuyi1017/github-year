import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createSetup } from './setup.mjs'

// This program is run only by the operator. No registration route is deployed.
const [origin, owner, scope] = process.argv.slice(2)
const cli = process.env.VERCEL_CLI || (process.platform==='win32'?'vercel.exe':'vercel')
const cwd = new URL('.',import.meta.url)
const fields = ['BASE_URL','SESSION_SECRET','GITHUB_APP_CLIENT_ID','GITHUB_APP_CLIENT_SECRET','GITHUB_APP_SLUG']
function run(args, input) {
  const result = spawnSync(cli, [...args, '--scope',scope,'--no-color','--json'], {
    cwd, windowsHide:true, encoding:'utf8', timeout:45_000, input:input??'',
    env:{...process.env,VERCEL_TELEMETRY_DISABLED:'1'}
  })
  // Do not log Vercel responses or pass secrets on the command line.
  if (result.status!==0) throw new Error('Vercel command failed')
  if (input===undefined) return JSON.parse(result.stdout)
}

async function main() {
  if (!/^[a-z0-9-]+$/i.test(scope||'') || !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin||'')) {
    throw new Error('Check arguments')
  }
  const {projectId,projectName} = JSON.parse(readFileSync(new URL('.vercel/project.json',cwd),'utf8'))
  if (!/^prj_[a-zA-Z0-9]+$/.test(projectId) || !/^[a-z0-9-]+$/i.test(projectName)) throw new Error('Link first')
  const target = ['--project',projectId,'--environment','production']
  function verify() {
    const project = run(['project','inspect',projectName])
    const live = run(['inspect',origin])
    if (project.id!==projectId || live.target!=='production' || live.readyState!=='READY' ||
        live.name!==projectName) throw new Error('Wrong Vercel project')
    const {envs} = run(['env','ls',...target])
    if (!Array.isArray(envs) || envs.some(v=>fields.includes(v.key||v.name))) {
      throw new Error('Production configuration already exists')
    }
  }
  const setup = await createSetup({
    deployment:{origin,owner,save:async({appSlug,appClientId,appClientSecret})=>{
      verify()
      console.log('GitHub 已确认创建应用，正在配置 Vercel Production。')
      const values = {
        GITHUB_APP_CLIENT_SECRET:appClientSecret, SESSION_SECRET:randomBytes(32).toString('base64url'),
        BASE_URL:origin, GITHUB_APP_CLIENT_ID:appClientId, GITHUB_APP_SLUG:appSlug
      }
      for (const [key,value] of Object.entries(values)) {
        const secret=key.endsWith('_SECRET')
        try { run(['env','add',key,...target,secret?'--sensitive':'--no-sensitive','--yes'],value) }
        catch {
          console.error('未写入 '+key+'，请保留现有应用并检查生产配置。')
          throw new Error('Vercel configuration failed')
        }
      }
      console.log('已保存生产配置，需要重新部署才能启用登录。')
    }},
    finish(success) {
      clearTimeout(timer)
      setup.server.close()
      if (!success) {
        console.error('未完成。请检查 GitHub 应用和生产环境变量，避免重复注册。')
        process.exitCode=1
      }
    }
  })
  verify()
  setup.server.listen(4179,'127.0.0.1')
  await once(setup.server,'listening')
  const timer = setTimeout(()=>{
    setup.server.close()
    setup.server.closeAllConnections()
    console.error('向导已过期。')
    process.exitCode=1
  },600000)
  console.log('请在 10 分钟内用本人浏览器确认，勿转发。\n'+setup.url)
}
main().catch(()=>{
  console.error('未启动。请检查账号、生产域名、Vercel CLI 登录、项目绑定、生产环境变量及本机 4179 端口。')
  process.exitCode=1
})
