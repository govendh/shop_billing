import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { ErrorState, LoadingState } from '../components/StateViews';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatINR, formatQty, round2 } from '../utils/format';

export function BillDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const toast = useToast();

  const [bill, setBill] = useState(null);
  const [gstRate, setGstRate] = useState(18);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState('');

  const justCreated = Boolean(location.state?.justCreated);

  const loadBill = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [billData, healthData] = await Promise.all([
        api.getBill(id),
        api.getHealth().catch(() => null),
      ]);
      setBill(billData);
      if (Number.isFinite(Number(healthData?.gstRate))) {
        setGstRate(Number(healthData.gstRate));
      }
    } catch (err) {
      setError(err.message || 'Failed to load bill');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadBill();
  }, [loadBill]);

  async function handleConfirmReturn() {
    setReturning(true);
    setReturnError('');
    try {
      const updated = await api.returnBill(bill._id);
      setBill(updated);
      setConfirmOpen(false);
      toast.success(`Bill #${updated.billNumber} marked as returned and stock restored.`);
    } catch (err) {
      setReturnError(err.message || 'Failed to return bill');
      toast.error(err.message || 'Failed to return bill');
    } finally {
      setReturning(false);
    }
  }

  const discountTotal = Number(bill?.discountTotal || 0);
  const taxableAmount =
    bill?.taxableAmount !== null && bill?.taxableAmount !== undefined
      ? Number(bill.taxableAmount)
      : round2(Number(bill?.subtotal || 0) - discountTotal);

  const createdByLabel = bill?.createdBy?.name
    ? `${bill.createdBy.name} (${bill.createdBy.userId})`
    : 'Unknown user';

  const approvedByLabel = bill?.approvedBy?.name
    ? `${bill.approvedBy.name} (${bill.approvedBy.userId})`
    : 'No approver';

  return (
    <div className="page">
      <div className="detail-toolbar no-print">
        <Link to="/bills" className="btn btn-ghost">
          &larr; Back to Bills
        </Link>

        {bill && (
          <div className="detail-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => window.print()}
            >
              Print Bill
            </button>

            {bill.status === 'active' && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setReturnError('');
                  setConfirmOpen(true);
                }}
              >
                Return Bill
              </button>
            )}
          </div>
        )}
      </div>

      {justCreated && bill && (
        <div className="alert alert-success no-print" role="status">
          Bill <strong>#{bill.billNumber}</strong> saved and approved!
        </div>
      )}

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadBill} />
      ) : bill ? (
        <article className="card invoice-sheet">
          <header className="invoice-header">
            <div className="invoice-shop">
              <h1 className="invoice-shop-name">Hardware Shop</h1>
              <p className="invoice-shop-sub">Tax Invoice / Counter Bill</p>
              <div className="invoice-attribution">
                <span>Created by: <strong>{createdByLabel}</strong></span>
                <span>Approved by: <strong>{approvedByLabel}</strong></span>
                {bill.returnedBy?.name && (
                  <span>
                    Returned by: <strong>{bill.returnedBy.name} ({bill.returnedBy.userId})</strong>
                  </span>
                )}
              </div>
            </div>

            <div className="invoice-meta">
              <div className="invoice-number">Bill #{bill.billNumber}</div>
              <div className="invoice-date">Date: {formatDateTime(bill.createdAt)}</div>
              <div className="invoice-status-row">
                <span
                  className={`badge ${
                    bill.status === 'returned' ? 'badge-neutral' : 'badge-ok'
                  }`}
                >
                  {bill.status === 'returned' ? 'Returned' : 'Active'}
                </span>
                {discountTotal > 0 && (
                  <span className="badge badge-ok">Offer applied</span>
                )}
                {bill.returnedAt && (
                  <span className="muted-note">
                    Returned: {formatDateTime(bill.returnedAt)}
                  </span>
                )}
              </div>
            </div>
          </header>

          <div className="table-wrap">
            <table className="data-table invoice-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item</th>
                  <th>Unit</th>
                  <th className="num">Qty</th>
                  <th className="num">Sold Price</th>
                  <th className="num">Discount</th>
                  <th className="num">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((item, idx) => {
                  const itemDisc = Number(item.discount || 0);
                  return (
                    <tr key={`${item.productId}-${idx}`}>
                      <td>{idx + 1}</td>
                      <td className="fw-medium">{item.name}</td>
                      <td>{item.unit}</td>
                      <td className="num">{formatQty(item.quantity)}</td>
                      <td className="num">{formatINR(item.soldPrice)}</td>
                      <td className="num">
                        {itemDisc > 0 ? `-${formatINR(itemDisc)}` : formatINR(0)}
                      </td>
                      <td className="num fw-medium">{formatINR(item.lineTotal)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {Array.isArray(bill.appliedOffers) && bill.appliedOffers.length > 0 && (
            <div className="invoice-offers">
              <span className="muted-note">Applied offers: </span>
              {bill.appliedOffers.map((o, i) => (
                <span key={i} className="badge badge-ok">
                  {o.name}
                </span>
              ))}
            </div>
          )}

          <div className="invoice-totals">
            <div className="totals-box">
              <div className="total-row">
                <span>Subtotal</span>
                <span>{formatINR(bill.subtotal)}</span>
              </div>
              <div className="total-row">
                <span>Discount</span>
                <span>
                  {discountTotal > 0 ? `-${formatINR(discountTotal)}` : formatINR(0)}
                </span>
              </div>
              <div className="total-row">
                <span>Taxable Amount</span>
                <span>{formatINR(taxableAmount)}</span>
              </div>
              <div className="total-row">
                <span>GST ({gstRate}%)</span>
                <span>{formatINR(bill.gst)}</span>
              </div>
              <div className="total-row grand-total">
                <span>Grand Total</span>
                <span>{formatINR(bill.grandTotal)}</span>
              </div>
            </div>
          </div>

          <footer className="invoice-footer print-only-footer">
            <p>Thank you for shopping with us!</p>
          </footer>
        </article>
      ) : null}

      {confirmOpen && bill && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-title"
        >
          <div className="modal-card">
            <h3 id="return-title" className="modal-title">
              Return Bill #{bill.billNumber}?
            </h3>
            <p className="modal-subtitle">
              This will mark Bill #{bill.billNumber} as <strong>returned</strong> and restore stock for
              all {bill.items.length} line {bill.items.length === 1 ? 'item' : 'items'}. This action
              cannot be undone.
            </p>

            {returnError && (
              <div className="alert alert-error" role="alert">
                {returnError}
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmOpen(false)}
                disabled={returning}
              >
                Keep Bill
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmReturn}
                disabled={returning}
              >
                {returning ? 'Returning...' : 'Confirm Return'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
