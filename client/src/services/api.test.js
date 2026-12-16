import { AxiosError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import api, { ApiError, setUnauthorizedHandler, tokenStore } from './api'

// Fake transport: answers every request with `status` and `body`.
function respondWith(status, body) {
  api.defaults.adapter = async (config) => {
    const response = { data: body, status, statusText: '', headers: {}, config }
    if (status >= 400) throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response)
    return response
  }
}

afterEach(() => {
  setUnauthorizedHandler(null)
})

describe('api client', () => {
  it('sends the stored token and unwraps { success, data }', async () => {
    tokenStore.set('abc')
    let sentAuth
    api.defaults.adapter = async (config) => {
      sentAuth = config.headers.Authorization
      return { data: { success: true, data: { user: { name: 'A' } } }, status: 200, headers: {}, config }
    }
    await expect(api.get('/auth/me')).resolves.toEqual({ user: { name: 'A' } })
    expect(sentAuth).toBe('Bearer abc')
  })

  it('rejects with the server message and field errors', async () => {
    respondWith(400, { success: false, message: 'Validation failed', errors: [{ field: 'title', message: 'Title is required' }] })
    const error = await api.post('/tickets', {}).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(error.message).toBe('Validation failed')
    expect(error.errors).toEqual([{ field: 'title', message: 'Title is required' }])
  })

  it('clears the token and calls the handler on 401', async () => {
    tokenStore.set('expired')
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    respondWith(401, { success: false, message: 'Token has expired, please log in again' })
    await expect(api.get('/tickets')).rejects.toThrow('Token has expired')
    expect(tokenStore.get()).toBeNull()
    expect(handler).toHaveBeenCalledWith('Token has expired, please log in again')
  })

  it('keeps the session for a wrong current password (400) and a failed login (401)', async () => {
    tokenStore.set('valid')
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    respondWith(400, { success: false, message: 'Validation failed', errors: [{ field: 'currentPassword', message: 'Current password is incorrect' }] })
    await expect(api.patch('/auth/me', { currentPassword: 'x', newPassword: 'abcdef12' })).rejects.toThrow()
    respondWith(401, { success: false, message: 'Invalid email or password' })
    await expect(api.post('/auth/login', {})).rejects.toThrow('Invalid email or password')
    expect(tokenStore.get()).toBe('valid')
    expect(handler).not.toHaveBeenCalled()
  })
})
