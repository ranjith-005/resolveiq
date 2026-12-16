import { createContext } from 'react'

// { user, loading, sessionMessage, login, register, logout, setUser }, provided by <AuthProvider>.
export const AuthContext = createContext(null)
