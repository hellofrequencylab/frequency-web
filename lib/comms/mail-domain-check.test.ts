import { describe, it, expect, vi, beforeEach } from 'vitest'

const dns = vi.hoisted(() => ({ resolveMx: vi.fn(), resolve4: vi.fn(), resolve6: vi.fn() }))
vi.mock('node:dns/promises', () => dns)

import { mailDomainVerdict } from './mail-domain-check'

const absent = () => Promise.reject(Object.assign(new Error('nope'), { code: 'ENOTFOUND' }))
const fault = () => Promise.reject(Object.assign(new Error('servfail'), { code: 'ESERVFAIL' }))

beforeEach(() => {
  dns.resolveMx.mockReset()
  dns.resolve4.mockReset()
  dns.resolve6.mockReset()
})

describe('mailDomainVerdict (EMAIL-109)', () => {
  it('takes mail when the domain publishes an MX', async () => {
    dns.resolveMx.mockResolvedValue([{ exchange: 'smtp.google.com', priority: 1 }])
    expect(await mailDomainVerdict('example.com')).toBe('yes')
  })
  it('refuses a null MX', async () => {
    dns.resolveMx.mockResolvedValue([{ exchange: '', priority: 0 }])
    expect(await mailDomainVerdict('example.com')).toBe('no')
  })
  it('falls back to the address record when there is no MX', async () => {
    dns.resolveMx.mockImplementation(absent)
    dns.resolve4.mockResolvedValue(['192.0.2.1'])
    dns.resolve6.mockImplementation(absent)
    expect(await mailDomainVerdict('example.com')).toBe('yes')
  })
  it('says no only when DNS says the domain has nothing', async () => {
    dns.resolveMx.mockImplementation(absent)
    dns.resolve4.mockImplementation(absent)
    dns.resolve6.mockImplementation(absent)
    expect(await mailDomainVerdict('gone.example')).toBe('no')
  })
  it('never says no on a resolver fault', async () => {
    dns.resolveMx.mockImplementation(fault)
    expect(await mailDomainVerdict('example.com')).toBe('unknown')
    dns.resolveMx.mockImplementation(absent)
    dns.resolve4.mockImplementation(fault)
    dns.resolve6.mockImplementation(absent)
    expect(await mailDomainVerdict('example.com')).toBe('unknown')
  })
  it('says no to a name that is not a domain', async () => {
    expect(await mailDomainVerdict('localhost')).toBe('no')
    expect(dns.resolveMx).not.toHaveBeenCalled()
  })
})
