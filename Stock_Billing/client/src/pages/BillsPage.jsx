import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { EmptyState, ErrorState, LoadingState } from '../components/StateViews';
import { formatDateTime, formatINR, formatQty } from '../utils/format';

export function BillsPage() {
  const [bills, setBills] = useState([]);
  const [todayReport, setTodayReport] = useState(null);
  const [bestSellers, setBestSellers] = useState({ month: '', items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBillsAndReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [billList, todayData, bestSellerData] = await Promise.all([
        api.getBills(),
        api.getTodayReport(),
        api.getBestSellersReport(),
      ]);
      setBills(billList);
      setTodayReport(todayData);
      setBestSellers(bestSellerData);
    } catch (err) {
      setError(err.message || 'Failed to load bills and reports');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBillsAndReports();
  }, [loadBillsAndReports]);

  function renderProfitValue() {
    if (!todayReport) return 'n/a';
    if (todayReport.profitStatus === 'na' || todayReport.estimatedProfit === null) {
      return 'n/a';
    }
    return formatINR(todayReport.estimatedProfit);
  }

  function renderProfitNote() {
    if (!todayReport) return '';
    if (todayReport.profitStatus === 'na') {
      return 'No cost prices on today’s items';
    }
    if (todayReport.profitStatus === 'partial') {
      return `${todayReport.missingCostItemsCount} item(s) without cost: n/a`;
    }
    if (todayReport.profitStatus === 'empty') {
      return 'No active sales today';
    }
    return 'Taxable revenue minus cost';
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Bills &amp; Sales Reports</h1>
          <p className="page-subtitle">
            Today&apos;s counter summary, profit overview, best sellers, and past invoices.
          </p>
        </div>
        <Link to="/new-bill" className="btn btn-primary">
          + New Bill
        </Link>
      </div>

      {loading ? (
        <LoadingState variant="cards" rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadBillsAndReports} />
      ) : (
        <>
          <div className="dashboard-cards">
            <section className="card stat-card" aria-labelledby="stat-sales">
              <h2 id="stat-sales" className="stat-label">
                Today&apos;s Sales
              </h2>
              <div className="stat-value stat-primary">
                {formatINR(todayReport?.totalSales || 0)}
              </div>
              <div className="muted-note">
                IST Date: {todayReport?.date || '—'}
              </div>
            </section>

            <section className="card stat-card" aria-labelledby="stat-count">
              <h2 id="stat-count" className="stat-label">
                Bills Today
              </h2>
              <div className="stat-value">{todayReport?.billCount || 0}</div>
              <div className="muted-note">Active bills only</div>
            </section>

            <section className="card stat-card" aria-labelledby="stat-discount">
              <h2 id="stat-discount" className="stat-label">
                Discount Given
              </h2>
              <div className="stat-value">
                {formatINR(todayReport?.discountGiven || 0)}
              </div>
              <div className="muted-note">Offers &amp; manual discounts</div>
            </section>

            <section className="card stat-card" aria-labelledby="stat-profit">
              <h2 id="stat-profit" className="stat-label">
                Estimated Profit
              </h2>
              <div className="stat-value stat-success">{renderProfitValue()}</div>
              <div className="muted-note">{renderProfitNote()}</div>
            </section>
          </div>

          <section className="card" aria-labelledby="best-sellers-heading">
            <div className="card-header-row">
              <h2 id="best-sellers-heading" className="card-title">
                Best Sellers This Month
              </h2>
              {bestSellers.month && (
                <span className="badge badge-neutral">{bestSellers.month}</span>
              )}
            </div>

            {bestSellers.items.length === 0 ? (
              <p className="muted-note">No active sales recorded this month yet.</p>
            ) : (
              <ol className="best-sellers-list best-sellers-compact">
                {bestSellers.items.map((item, idx) => (
                  <li key={item.productId || idx} className="best-seller-row">
                    <div className="best-seller-left">
                      <span className="rank-pill">{idx + 1}</span>
                      <span className="fw-medium">{item.name}</span>
                    </div>
                    <div className="best-seller-right">
                      <span className="fw-medium">
                        {formatQty(item.totalQuantity)} {item.unit}
                      </span>
                      <span className="muted-note">{formatINR(item.totalRevenue)}</span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card" aria-labelledby="past-bills-heading">
            <div className="card-header-row">
              <h2 id="past-bills-heading" className="card-title">
                Past Bills ({bills.length})
              </h2>
            </div>

            {bills.length === 0 ? (
              <EmptyState
                title="No bills yet"
                description="Create your first counter bill to see invoices and sales reports here."
                action={
                  <Link to="/new-bill" className="btn btn-primary">
                    Create First Bill
                  </Link>
                }
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Bill No.</th>
                      <th>Date &amp; Time</th>
                      <th>Created By</th>
                      <th className="num">Discount</th>
                      <th className="num">Grand Total</th>
                      <th>Status</th>
                      <th className="actions-col">View</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bills.map((bill) => {
                      const discount = Number(bill.discountTotal || 0);
                      return (
                        <tr key={bill._id}>
                          <td className="fw-medium">
                            <Link to={`/bills/${bill._id}`} className="row-link">
                              #{bill.billNumber}
                            </Link>
                          </td>
                          <td>{formatDateTime(bill.createdAt)}</td>
                          <td>
                            {bill.createdBy?.name
                              ? `${bill.createdBy.name} (${bill.createdBy.userId})`
                              : 'Unknown user'}
                          </td>
                          <td className="num">
                            {discount > 0 ? (
                              <span className="badge badge-ok">-{formatINR(discount)}</span>
                            ) : (
                              formatINR(0)
                            )}
                          </td>
                          <td className="num fw-medium">{formatINR(bill.grandTotal)}</td>
                          <td>
                            <span
                              className={`badge ${
                                bill.status === 'returned' ? 'badge-neutral' : 'badge-ok'
                              }`}
                            >
                              {bill.status === 'returned' ? 'Returned' : 'Active'}
                            </span>
                          </td>
                          <td className="actions-col">
                            <Link to={`/bills/${bill._id}`} className="btn btn-sm btn-secondary">
                              Open
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
