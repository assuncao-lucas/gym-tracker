import { describe, expect, it } from 'vitest'
import { accountError } from './accountContext'

describe('accountError', () => {
  it('maps Supabase Auth error codes to app messages', () => {
    expect(accountError({ code: 'invalid_credentials', name: 'AuthApiError', status: 400 })).toBe('invalidCredentials')
    expect(accountError({ code: 'same_password', name: 'AuthApiError', status: 422 })).toBe('samePassword')
    expect(accountError({ code: 'user_already_exists', name: 'AuthApiError', status: 422 })).toBe('emailTaken')
    expect(accountError({ code: 'weak_password', name: 'AuthWeakPasswordError', status: 422 })).toBe('weakPassword')
    expect(accountError({ code: 'email_not_confirmed', name: 'AuthApiError', status: 400 })).toBe('notConfirmed')
    expect(accountError({ code: 'over_request_rate_limit', name: 'AuthApiError', status: 429 })).toBe('rateLimited')
  })

  it('treats failed requests as no connection, anything else as unknown', () => {
    expect(accountError({ code: undefined, name: 'AuthRetryableFetchError', status: 0 })).toBe('network')
    expect(accountError({ code: 'something_new', name: 'AuthApiError', status: 500 })).toBe('unknown')
  })
})
