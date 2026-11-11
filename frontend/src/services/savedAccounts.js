
const STORAGE_KEY = 'creditlens_saved_accounts'
const MAX_SAVED_ACCOUNTS = 10

// Get previously saved account identities.
export function getSavedAccounts() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)

    if (!stored) return []

    const accounts = JSON.parse(stored)

    if (!Array.isArray(accounts)) return []

    return accounts.filter(
      account =>
        account &&
        typeof account.email === 'string' &&
        account.email.includes('@')
    )
  } catch (error) {
    console.error('Unable to read saved accounts:', error)
    return []
  }
}

// Remember an account after successful authentication.
export function rememberAccount(email, fullName = '') {
  try {
    const normalizedEmail = email.trim().toLowerCase()

    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      return
    }

    const accounts = getSavedAccounts()

    const updatedAccount = {
      email: normalizedEmail,
      fullName: fullName.trim(),
      lastUsedAt: new Date().toISOString(),
    }

    // Move the most recently used account to the top.
    const updatedAccounts = [
      updatedAccount,
      ...accounts.filter(
        account => account.email !== normalizedEmail
      ),
    ].slice(0, MAX_SAVED_ACCOUNTS)

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(updatedAccounts)
    )
  } catch (error) {
    console.error('Unable to save account:', error)
  }
}

// Remove an account from this browser's saved list.
export function removeSavedAccount(email) {
  try {
    const updatedAccounts = getSavedAccounts().filter(
      account =>
        account.email !== email.trim().toLowerCase()
    )

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(updatedAccounts)
    )
  } catch (error) {
    console.error('Unable to remove saved account:', error)
  }
}
