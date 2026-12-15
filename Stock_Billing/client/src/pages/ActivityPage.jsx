import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatDateTime, formatINR } from '../utils/format';

const ACTION_LABELS = {
  PRODUCT_ADDED: 'Product Added',
  PRODUCT_UPDATED: 'Product Updated',
  STOCK_ADDED: 'Stock Added',
  BILL_CREATED: 'Bill Created',
  BILL_RETURNED: 'Bill Returned',
  USER_ADDED: 'User Added',
  USER_UPDATED: 'User Updated',
  OFFER_CREATED: 'Offer Created',
  OFFER_UPDATED: 'Offer Updated',
};

function formatAuditDetails(log) {
  const d = log.details || {};
  switch (log.action) {
    case 'BILL_CREATED':
      return `Bill #${d.billNumber} — ${formatINR(d.grandTotal)}${
        d.discountTotal > 0 ? ` (Discount: ${formatINR(d.discountTotal)})` : ''
      }`;
    case 'BILL_RETURNED':
      return `Bill #${d.billNumber} returned (${formatINR(d.grandTotal)})`;
    case 'STOCK_ADDED':
      return `${d.name}: +${d.quantityAdded} ${d.unit || ''} (Stock: ${d.newStock})`;
    case 'PRODUCT_ADDED':
      return `${d.name} (${formatINR(d.price)} / ${d.unit}, Stock: ${d.stock})`;
    case 'PRODUCT_UPDATED':
      return `${d.name} updated`;
    case 'USER_ADDED':
      return `${d.name} (${d.createdUserId})`;
    case 'USER_UPDATED':
      return `User ${d.targetUserId} updated`;
    case 'OFFER_CREATED':
      return `${d.name} (${d.scope}, ${d.type === 'percent' ? `${d.value}%` : formatINR(d.value)})`;
    case 'OFFER_UPDATED':
      return `${d.name} updated`;
    default:
      return log.entityType;
  }
}

export function ActivityPage() {
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadActivity = useCallback(async (filterUserId) => {
    setLoading(true);
    setError('');
    try {
      const [auditData, userList] = await Promise.all([
        api.getAuditLogs({ limit: 100, userId: filterUserId }),
        api.getUsers(true),
      ]);
      setLogs(auditData);
      setUsers(userList);
    } catch (err) {
      setError(err.message || 'Failed to load activity log');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActivity(selectedUserId);
  }, [selectedUserId, loadActivity]);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Activity &amp; Audit Trail</h1>
          <p className="page-subtitle">
            Track every product edit, restock, bill approval, return, and offer change.
          </p>
        </div>

        <label className="field filter-field">
          <span>Filter by User</span>
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
          >
            <option value="">All Users</option>
            {users.map((u) => (
              <option key={u._id} value={u.userId}>
                {u.name} ({u.userId})
              </option>
            ))}
          </select>
        </label>
      </div>

      <section className="card" aria-labelledby="activity-table-heading">
        <div className="card-header-row">
          <h2 id="activity-table-heading" className="card-title">
            Recent Events ({logs.length})
          </h2>
        </div>

        {loading ? (
          <LoadingState rows={6} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadActivity(selectedUserId)} />
        ) : logs.length === 0 ? (
          <EmptyState
            title="No activity recorded yet"
            description="Counter actions will appear here automatically."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log._id}>
                    <td className="nowrap">{formatDateTime(log.createdAt)}</td>
                    <td>
                      <div className="fw-medium">{log.userName}</div>
                      <div className="muted-note">{log.userId}</div>
                    </td>
                    <td>
                      <span className="badge badge-neutral">
                        {ACTION_LABELS[log.action] || log.action}
                      </span>
                    </td>
                    <td>{formatAuditDetails(log)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
