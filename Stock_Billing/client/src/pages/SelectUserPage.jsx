import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { useToast } from '../context/ToastContext';
import { useCurrentUser } from '../context/UserContext';

export function SelectUserPage() {
  const { selectUser } = useCurrentUser();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.getUsers();
      setUsers(list);
    } catch (err) {
      setError(err.message || 'Failed to load counter users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleAddUser(e) {
    e.preventDefault();
    setFormError('');

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    if (!cleanName) {
      setFormError('User name is required');
      return;
    }
    if (!/^\d{10}$/.test(cleanPhone)) {
      setFormError('Phone number must be exactly 10 digits');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createUser({ name: cleanName, phone: cleanPhone });
      setName('');
      setPhone('');
      toast.success(`Added counter user ${created.name} (${created.userId})`);
      await loadUsers();
    } catch (err) {
      setFormError(err.message);
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="gate-shell">
      <div className="gate-container">
        <div className="gate-header">
          <div className="brand-mark brand-mark-lg" aria-hidden="true">
            HS
          </div>
          <h1>Who is at the counter?</h1>
          <p className="page-subtitle">
            Select your profile to start billing and track every change on the counter audit log.
          </p>
        </div>

        <section className="card" aria-labelledby="active-users-heading">
          <h2 id="active-users-heading" className="card-title">
            Active Counter Staff
          </h2>

          {loading ? (
            <LoadingState variant="cards" rows={2} />
          ) : error ? (
            <ErrorState message={error} onRetry={loadUsers} />
          ) : users.length === 0 ? (
            <EmptyState
              title="No active users found"
              description="Add a counter user below to get started."
            />
          ) : (
            <div className="user-cards-grid">
              {users.map((user) => (
                <button
                  key={user._id}
                  type="button"
                  className="user-select-card"
                  onClick={() => selectUser(user)}
                >
                  <div className="user-select-top">
                    <span className="user-select-avatar" aria-hidden="true">
                      {user.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="badge badge-neutral">{user.userId}</span>
                  </div>
                  <div className="user-select-name">{user.name}</div>
                  <div className="user-select-phone">{user.phone}</div>
                  <div className="user-select-cta">Enter Counter &rarr;</div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="add-user-heading">
          <h2 id="add-user-heading" className="card-title">
            Add User
          </h2>
          <form className="add-user-form" onSubmit={handleAddUser} noValidate>
            <div className="form-grid">
              <label className="field">
                <span>Staff Name</span>
                <input
                  type="text"
                  placeholder="e.g. Ramesh"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <label className="field">
                <span>Phone (10 digits)</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9876543212"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            </div>

            {formError && (
              <div className="alert alert-error" role="alert">
                {formError}
              </div>
            )}

            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Adding...' : 'Add User'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
