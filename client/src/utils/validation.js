// Matches the server rule: 8+ characters with at least one letter and one number.
export function passwordProblem(password) {
  if (password.length < 8) return 'Password must be at least 8 characters'
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must contain a letter and a number'
  if (new TextEncoder().encode(password).length > 72) return 'Password cannot exceed 72 bytes'
  return ''
}
