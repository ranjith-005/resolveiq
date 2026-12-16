// Turns the server's per-field errors ([{ field, message }]) into { field: message }.
export function fieldErrorsOf(error) {
  const map = {}
  for (const item of error?.errors ?? []) {
    if (item?.field && !map[item.field]) map[item.field] = item.message
  }
  return map
}

// Field errors that no input on the form displays, so the banner can still show them.
export function unmatchedErrors(error, shownFields = []) {
  return (error?.errors ?? []).filter((e) => !shownFields.includes(e.field))
}
