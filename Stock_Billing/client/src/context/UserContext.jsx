import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredUser, setStoredUser } from '../api/client';

const UserContext = createContext(null);

export function UserProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(() => getStoredUser());
  const [checkingUser, setCheckingUser] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function validateStored() {
      const stored = getStoredUser();
      if (!stored) {
        if (!cancelled) setCheckingUser(false);
        return;
      }

      try {
        const activeUsers = await api.getUsers();
        const match = activeUsers.find((u) => u.userId === stored.userId);
        if (!cancelled) {
          if (match) {
            const normalized = {
              _id: match._id,
              userId: match.userId,
              name: match.name,
              phone: match.phone,
            };
            setStoredUser(normalized);
            setCurrentUser(normalized);
          } else {
            setStoredUser(null);
            setCurrentUser(null);
          }
        }
      } catch {
        // Keep stored user if server temporarily unreachable so error state displays on page
      } finally {
        if (!cancelled) setCheckingUser(false);
      }
    }

    validateStored();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectUser = useCallback((user) => {
    const normalized = {
      _id: user._id,
      userId: user.userId,
      name: user.name,
      phone: user.phone,
    };
    setStoredUser(normalized);
    setCurrentUser(normalized);
  }, []);

  const clearUser = useCallback(() => {
    setStoredUser(null);
    setCurrentUser(null);
  }, []);

  return (
    <UserContext.Provider value={{ currentUser, checkingUser, selectUser, clearUser }}>
      {children}
    </UserContext.Provider>
  );
}

export function useCurrentUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error('useCurrentUser must be used within UserProvider');
  return ctx;
}
