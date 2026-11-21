
import { supabase } from '../lib/supabase'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

export async function getCreditAssessment(applicationId) {
  if (!applicationId) {
    throw new Error('Application ID is missing. Please submit your application first.')
  }

  // Get the currently logged-in user's Supabase session.
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession()

  if (sessionError) {
    throw new Error('Unable to verify your login session.')
  }

  if (!session) {
    throw new Error('Your session has expired. Please sign in again.')
  }

  // Send only the application ID and authentication token.
  // The backend retrieves the saved form data from Supabase.
  const response = await fetch(`${API_BASE_URL}/predict`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({
      applicationId,
    }),
  })

  let result

  try {
    result = await response.json()
  } catch {
    throw new Error('The assessment server returned an invalid response.')
  }

  if (!response.ok) {
    throw new Error(
      result.detail || 'Unable to generate the credit assessment.'
    )
  }

  return result
}
