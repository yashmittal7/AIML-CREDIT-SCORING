
import { supabase } from '../lib/supabase'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

export async function getCreditAssessment(formData) {
  // Get the currently logged-in user's Supabase session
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

  // Send the application and authentication token to FastAPI
  const response = await fetch(`${API_BASE_URL}/predict`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ formData }),
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(
      result.detail || 'Unable to generate the credit assessment.'
    )
  }

  return result
}
