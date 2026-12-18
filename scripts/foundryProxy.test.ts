import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { expect, it } from 'vitest'
import { foundryProxy } from './foundryProxy'

const target = 'https://example.services.ai.azure.com/openai/v1'

it('拒绝向非 Foundry 地址发送令牌', () => {
  expect(() => foundryProxy(`${target}.example.com`)).toThrow()
  expect(() => foundryProxy(target.replace('https:', 'http:'))).toThrow()
})

it('拒绝跨站生成请求和未授权的代理路径', async () => {
  const proxy = foundryProxy(target)
  const socket = new Socket()
  Object.defineProperties(socket, { localPort: { value: 5173 }, remoteAddress: { value: '127.0.0.1' } })
  const req = new IncomingMessage(socket)
  const res = new ServerResponse(req)
  req.method = 'POST'
  req.url = '/api-proxy/images/generations'
  req.headers = { host: '127.0.0.1:5173', authorization: 'Bearer azure-cli', origin: 'https://example.org' }
  await expect(proxy.bypass!(req, res, proxy)).resolves.toBe(false)
  req.headers.origin = 'http://127.0.0.1:5173'
  req.url = '/api-proxy/responses'
  await expect(proxy.bypass!(req, res, proxy)).resolves.toBe(false)
})
