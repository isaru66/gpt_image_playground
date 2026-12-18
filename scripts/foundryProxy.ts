import { exec } from 'node:child_process'
import { promisify } from 'node:util'
import type { ProxyOptions } from 'vite'

export function foundryProxy(target: string): ProxyOptions {
  if (!/^https:\/\/[a-z0-9-]+\.services\.ai\.azure\.com\/openai\/v1$/i.test(target)) {
    throw new Error('Expected https://<resource>.services.ai.azure.com/openai/v1')
  }

  return {
    target,
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.slice('/api-proxy'.length),
    async bypass(req, res) {
      const host = `127.0.0.1:${req.socket.localPort}`
      const allowed = req.method === 'GET'
        ? req.url === '/api-proxy/models'
        : req.method === 'POST' && req.headers.origin === `http://${host}`
          && ['/api-proxy/images/generations', '/api-proxy/images/edits'].includes(req.url ?? '')
      if (!res || !allowed || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host
        || req.headers.authorization !== 'Bearer azure-cli') return false

      // 仅在本机代理内获取令牌，由 Azure CLI 管理缓存和续期。
      try {
        const { stdout } = await promisify(exec)(
          'az account get-access-token --scope https://ai.azure.com/.default --query accessToken -o tsv',
          { timeout: 30000, windowsHide: true },
        )
        if (!stdout.trim()) throw new Error('Missing Azure CLI token')
        req.headers.authorization = `Bearer ${stdout.trim()}`
        delete req.headers.cookie
      } catch {
        console.error('Azure CLI authentication failed. Run az login and retry.')
        res.writeHead(502, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Azure CLI authentication failed. Run az login and retry.' } }))
        return req.url
      }
    },
  }
}
